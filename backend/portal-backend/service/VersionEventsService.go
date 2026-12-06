package service

import (
	"context"
	"encoding/json"
	"net/http"
	"sync"
	"time"

	"github.com/Netcracker/qubership-apihub/backend/portal-backend/cache"
	"github.com/Netcracker/qubership-apihub/backend/portal-backend/exception"
	"github.com/Netcracker/qubership-apihub/backend/portal-backend/metrics"
	"github.com/Netcracker/qubership-apihub/backend/portal-backend/secctx"
	"github.com/Netcracker/qubership-apihub/backend/portal-backend/utils"
	"github.com/Netcracker/qubership-apihub/backend/portal-backend/view"
	"github.com/buraksezer/olric"
	log "github.com/sirupsen/logrus"
)

const (
	versionEventsMaxLifetime = 30 * time.Minute

	reasonOlricNotStarted       = "Olric has not started"
	reasonListenerNotRegistered = "the topic listener is not registered"
	reasonMembershipUnconfirmed = "cluster membership is not confirmed yet"
)

type VersionEventsService interface {
	// CheckReady returns the 503 error when the instance cannot hold streams.
	CheckReady() error
	// Subscribe returns the revisions of the version for the user of ctx: the latest revision first, then
	// every newer revision the user may still see. The channel is closed when ctx ends, the stream lifetime
	// or the JWT expires, the user loses access, or the instance drops out of the cluster.
	Subscribe(ctx context.Context, packageId string, version string) (<-chan int, error)
}

type versionEventsKey struct {
	packageId string
	version   string
}

type versionEventsServiceImpl struct {
	op                     cache.OlricProvider
	roleService            RoleService
	versionService         VersionService
	tokenRevocationService TokenRevocationService
	mu                     sync.Mutex
	subscribers            map[versionEventsKey]map[chan int]struct{}
	notReadyReason         string
}

func NewVersionEventsService(
	op cache.OlricProvider,
	roleService RoleService,
	versionService VersionService,
	tokenRevocationService TokenRevocationService,
) VersionEventsService {
	svc := &versionEventsServiceImpl{
		op:                     op,
		roleService:            roleService,
		versionService:         versionService,
		tokenRevocationService: tokenRevocationService,
		subscribers:            make(map[versionEventsKey]map[chan int]struct{}),
		notReadyReason:         reasonOlricNotStarted,
	}
	metrics.VersionEventsReady.Set(0)
	utils.SafeAsync(func() {
		svc.start()
	})
	return svc
}

func versionEventsNotReadyError(reason string) error {
	return &exception.CustomError{
		Status:  http.StatusServiceUnavailable,
		Code:    exception.VersionEventsNotReady,
		Message: exception.VersionEventsNotReadyMsg,
		Debug:   reason,
	}
}

func (s *versionEventsServiceImpl) CheckReady() error {
	s.mu.Lock()
	reason := s.notReadyReason
	s.mu.Unlock()
	if reason != "" {
		return versionEventsNotReadyError(reason)
	}
	return nil
}

func (s *versionEventsServiceImpl) Subscribe(ctx context.Context, packageId string, version string) (<-chan int, error) {
	key := versionEventsKey{packageId: packageId, version: version}
	regCh, err := s.register(key)
	if err != nil {
		return nil, err
	}

	deadline := time.Now().Add(versionEventsMaxLifetime)
	tokenExp := secctx.GetTokenExpirationTimestamp(ctx)
	if tokenExp != 0 {
		if expTime := time.Unix(tokenExp, 0); expTime.Before(deadline) {
			deadline = expTime
		}
	}
	streamCtx, cancel := context.WithDeadline(ctx, deadline)

	latestRevision, err := s.versionService.GetLatestRevision(streamCtx, packageId, version)
	if err != nil {
		cancel()
		s.unsubscribe(key, regCh)
		return nil, err
	}

	out := make(chan int, 1)
	out <- latestRevision
	utils.SafeAsync(func() {
		s.streamRevisions(streamCtx, cancel, key, regCh, out, latestRevision)
	})
	return out, nil
}

func (s *versionEventsServiceImpl) streamRevisions(
	ctx context.Context,
	cancel context.CancelFunc,
	key versionEventsKey,
	regCh chan int,
	out chan int,
	lastSent int,
) {
	defer func() {
		s.unsubscribe(key, regCh)
		cancel()
		close(out)
	}()

	for {
		select {
		case <-ctx.Done():
			return
		case rev, ok := <-regCh:
			if !ok {
				return
			}
			if rev <= lastSent {
				continue
			}
			if !s.hasStreamAccess(ctx, key.packageId) {
				return
			}
			select {
			case out <- rev:
				lastSent = rev
			case <-ctx.Done():
				return
			}
		}
	}
}

func (s *versionEventsServiceImpl) hasStreamAccess(ctx context.Context, packageId string) bool {
	sufficientPrivileges, err := s.roleService.HasRequiredPermissions(ctx, packageId, view.ReadPermission)
	if err != nil {
		if customErr, ok := err.(*exception.CustomError); ok && customErr.Status == http.StatusNotFound {
			log.Infof("Version events stream ended for package %s: %v", packageId, err)
		} else {
			log.Errorf("Version events stream: failed to check read permission for package %s: %v", packageId, err)
		}
		return false
	}
	if !sufficientPrivileges {
		return false
	}
	if secctx.GetTokenExpirationTimestamp(ctx) != 0 {
		revoked, err := s.tokenRevocationService.IsTokenRevoked(ctx, secctx.GetUserId(ctx), secctx.GetTokenIssuedAtTimestamp(ctx))
		if err != nil {
			log.Errorf("Version events stream: failed to check token revocation for user %s: %v", secctx.GetUserId(ctx), err)
			return false
		}
		if revoked {
			return false
		}
	}
	return true
}

// TODO: close the streams of a package when it is moved or renamed, together with the streams of its child
// packages when a group or a workspace is moved. Until then such a stream stays open under the old package ID
// and receives no events, while a new request with the old ID returns 301.
// The signal has to reach every backend instance. The version-published topic cannot carry it, because the
// linter creates a lint task from every message. A new topic needs a listener in api-linter-service as well:
// Olric v0.4.7 returns "topic not found" to the publisher for a member that has no listener.
func (s *versionEventsServiceImpl) register(key versionEventsKey) (chan int, error) {
	s.mu.Lock()
	defer s.mu.Unlock()

	if s.notReadyReason != "" {
		return nil, versionEventsNotReadyError(s.notReadyReason)
	}

	ch := make(chan int, 1)
	subs := s.subscribers[key]
	if subs == nil {
		subs = make(map[chan int]struct{})
		s.subscribers[key] = subs
	}
	subs[ch] = struct{}{}
	metrics.VersionEventsOpenStreams.Inc()
	return ch, nil
}

func (s *versionEventsServiceImpl) unsubscribe(key versionEventsKey, ch chan int) {
	s.mu.Lock()
	defer s.mu.Unlock()

	subs := s.subscribers[key]
	if _, ok := subs[ch]; !ok {
		return
	}
	delete(subs, ch)
	if len(subs) == 0 {
		delete(s.subscribers, key)
	}
	metrics.VersionEventsOpenStreams.Dec()
}

func (s *versionEventsServiceImpl) deliver(packageId string, version string, revision int) {
	s.mu.Lock()
	defer s.mu.Unlock()

	subs := s.subscribers[versionEventsKey{packageId: packageId, version: version}]
	for ch := range subs {
		// Capacity is 1 and this method is the only sender under s.mu, so the send never blocks.
		select {
		case prev := <-ch:
			if prev > revision {
				ch <- prev
			} else {
				ch <- revision
			}
		default:
			ch <- revision
		}
	}
}

func (s *versionEventsServiceImpl) listen(message olric.DTopicMessage) {
	str, ok := message.Message.(string)
	if !ok {
		log.Warnf("VersionEventsService: unexpected %s event %+v, skipping", VersionPublishedTopicName, message.Message)
		return
	}

	var notification view.PublishNotification
	if err := json.Unmarshal([]byte(str), &notification); err != nil {
		log.Errorf("VersionEventsService: failed to unmarshal %s event: %v", VersionPublishedTopicName, err)
		return
	}

	s.deliver(notification.PackageId, notification.Version, notification.Revision)
}

func (s *versionEventsServiceImpl) markNotReady(reason string) {
	s.mu.Lock()
	changed := s.notReadyReason != reason
	s.notReadyReason = reason
	for _, subs := range s.subscribers {
		for ch := range subs {
			close(ch)
			metrics.VersionEventsOpenStreams.Dec()
		}
	}
	clear(s.subscribers)
	metrics.VersionEventsReady.Set(0)
	s.mu.Unlock()

	if changed {
		log.Warnf("Version events service is not ready: %s", reason)
	}
}

func (s *versionEventsServiceImpl) markReady() {
	s.mu.Lock()
	changed := s.notReadyReason != ""
	s.notReadyReason = ""
	metrics.VersionEventsReady.Set(1)
	s.mu.Unlock()

	if changed {
		log.Infof("Version events service is ready")
	}
}

func (s *versionEventsServiceImpl) start() {
	olricC := s.op.Get()

	s.mu.Lock()
	s.notReadyReason = reasonListenerNotRegistered
	s.mu.Unlock()

	for attempt := 1; ; attempt++ {
		topic, err := olricC.NewDTopic(VersionPublishedTopicName, versionPublishedTopicConcurrency, olric.UnorderedDelivery)
		if err != nil {
			log.Errorf("VersionEventsService: failed to create DTopic %s (attempt %d): %v", VersionPublishedTopicName, attempt, err)
			time.Sleep(topicInitRetryDelay)
			continue
		}
		if _, err = topic.AddListener(s.listen); err != nil {
			log.Errorf("VersionEventsService: failed to register listener on DTopic %s (attempt %d): %v", VersionPublishedTopicName, attempt, err)
			time.Sleep(topicInitRetryDelay)
			continue
		}
		break
	}

	s.mu.Lock()
	s.notReadyReason = reasonMembershipUnconfirmed
	s.mu.Unlock()

	cluster, err := newOlricClusterStats(olricC)
	if err != nil {
		s.markNotReady("failed to create Olric cluster client: " + err.Error())
		return
	}

	monitor := &olricMembershipMonitor{
		cluster:      cluster,
		markReady:    s.markReady,
		markNotReady: s.markNotReady,
	}
	monitor.run()
}
