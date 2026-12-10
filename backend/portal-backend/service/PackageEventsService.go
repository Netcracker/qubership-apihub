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
	versionPublishedTopicConcurrency = 10000
	topicInitRetryDelay              = 10 * time.Second
	packageEventsChannelBuffer       = 10
	packageEventsMaxLifetime         = 30 * time.Minute
	packageEventNewVersion           = "new-version"
	packageEventNewRevision          = "new-revision"
)

type PackageEvent struct {
	EventName string
	Data      view.PackageVersionPublishedEvent
}

type PackageEventsService interface {
	Subscribe(ctx context.Context, packageId string) (<-chan PackageEvent, error)
}

type packageEventsServiceImpl struct {
	op                         cache.OlricProvider
	packageService             PackageService
	roleService                RoleService
	tokenRevocationService     TokenRevocationService
	apihubApiKeyService        ApihubApiKeyService
	personalAccessTokenService PersonalAccessTokenService
	mu                         sync.Mutex
	subscribers                map[string]map[chan view.PackageVersionPublishedEvent]string
}

func NewPackageEventsService(
	op cache.OlricProvider,
	packageService PackageService,
	roleService RoleService,
	tokenRevocationService TokenRevocationService,
	apihubApiKeyService ApihubApiKeyService,
	personalAccessTokenService PersonalAccessTokenService,
) PackageEventsService {
	svc := &packageEventsServiceImpl{
		op:                         op,
		packageService:             packageService,
		roleService:                roleService,
		tokenRevocationService:     tokenRevocationService,
		apihubApiKeyService:        apihubApiKeyService,
		personalAccessTokenService: personalAccessTokenService,
		subscribers:                make(map[string]map[chan view.PackageVersionPublishedEvent]string),
	}
	utils.SafeAsync(svc.start)
	return svc
}

// TODO: close the streams of a package when it is moved or renamed, together with the streams of its child
// packages when a group or a workspace is moved. Until then such a stream stays open under the old package ID
// and receives no events, while a new request with the old ID returns 301.
// The signal has to reach every backend instance. The version-published topic cannot carry it, because the
// linter creates a lint task from every message. A new topic needs a listener in api-linter-service as well:
// Olric v0.4.7 returns "topic not found" to the publisher for a member that has no listener.
func (s *packageEventsServiceImpl) Subscribe(ctx context.Context, packageId string) (<-chan PackageEvent, error) {
	exists, err := s.packageService.PackageExists(ctx, packageId)
	if err != nil {
		return nil, err
	}
	if !exists {
		return nil, &exception.CustomError{
			Status:  http.StatusNotFound,
			Code:    exception.PackageNotFound,
			Message: exception.PackageNotFoundMsg,
			Params:  map[string]interface{}{"packageId": packageId},
		}
	}

	deadline := time.Now().Add(packageEventsMaxLifetime)
	if tokenExp := secctx.GetTokenExpirationTimestamp(ctx); tokenExp != 0 {
		if expTime := time.Unix(tokenExp, 0); expTime.Before(deadline) {
			deadline = expTime
		}
	}
	streamCtx, cancel := context.WithDeadline(ctx, deadline)

	regCh := s.register(packageId, secctx.GetUserId(ctx))
	out := make(chan PackageEvent)
	utils.SafeAsync(func() {
		s.streamEvents(streamCtx, cancel, packageId, regCh, out)
	})
	return out, nil
}

func (s *packageEventsServiceImpl) streamEvents(
	ctx context.Context,
	cancel context.CancelFunc,
	packageId string,
	regCh chan view.PackageVersionPublishedEvent,
	out chan PackageEvent,
) {
	defer func() {
		s.unsubscribe(packageId, regCh)
		cancel()
		close(out)
	}()

	for {
		select {
		case <-ctx.Done():
			return
		case event := <-regCh:
			if !s.hasStreamAccess(ctx, packageId) || ctx.Err() != nil {
				return
			}
			eventName := packageEventNewVersion
			if event.Revision > 1 {
				eventName = packageEventNewRevision
			}
			select {
			case out <- PackageEvent{EventName: eventName, Data: event}:
			case <-ctx.Done():
				return
			}
		}
	}
}

func (s *packageEventsServiceImpl) register(packageId, userId string) chan view.PackageVersionPublishedEvent {
	ch := make(chan view.PackageVersionPublishedEvent, packageEventsChannelBuffer)

	s.mu.Lock()
	subs := s.subscribers[packageId]
	if subs == nil {
		subs = make(map[chan view.PackageVersionPublishedEvent]string)
		s.subscribers[packageId] = subs
	}
	subs[ch] = userId
	metrics.PackageEventsOpenStreams.Inc()
	s.mu.Unlock()

	return ch
}

func (s *packageEventsServiceImpl) unsubscribe(packageId string, ch chan view.PackageVersionPublishedEvent) {
	s.mu.Lock()
	defer s.mu.Unlock()

	subs := s.subscribers[packageId]
	if _, ok := subs[ch]; !ok {
		return
	}
	delete(subs, ch)
	if len(subs) == 0 {
		delete(s.subscribers, packageId)
	}
	metrics.PackageEventsOpenStreams.Dec()
}

// TODO: every stream checks access on its own, so one publication in a package with N open streams runs up to N
// permission queries at once. Consider a bulk check: one query per event for all subscribed users. It has to run
// outside the topic listener, because the publisher waits until the listener returns.
func (s *packageEventsServiceImpl) hasStreamAccess(ctx context.Context, packageId string) bool {
	sufficientPrivileges, err := s.roleService.HasRequiredPermissions(ctx, packageId, view.ReadPermission)
	if err != nil {
		if customErr, ok := err.(*exception.CustomError); ok && customErr.Status == http.StatusNotFound {
			log.Infof("Package events stream ended for package %s: %v", packageId, err)
		} else {
			log.Errorf("Package events stream: failed to check read permission for package %s: %v", packageId, err)
		}
		return false
	}
	if !sufficientPrivileges {
		return false
	}
	revoked, err := s.isCredentialRevoked(ctx)
	if err != nil {
		log.Errorf("Package events stream: failed to check credential revocation for user %s: %v", secctx.GetUserId(ctx), err)
		return false
	}
	return !revoked
}

func (s *packageEventsServiceImpl) isCredentialRevoked(ctx context.Context) (bool, error) {
	if secctx.GetTokenExpirationTimestamp(ctx) != 0 {
		return s.tokenRevocationService.IsTokenRevoked(ctx, secctx.GetUserId(ctx), secctx.GetTokenIssuedAtTimestamp(ctx))
	}
	if secctx.GetApiKeyPackageId(ctx) != "" {
		apiKey, err := s.apihubApiKeyService.GetApiKeyById(ctx, secctx.GetUserId(ctx))
		if err != nil {
			return false, err
		}
		return apiKey == nil || apiKey.Revoked, nil
	}
	pat, _, _, err := s.personalAccessTokenService.GetPATByToken(ctx, secctx.GetPersonalAccessToken(ctx))
	if err != nil {
		return false, err
	}
	return pat == nil || pat.Status != view.PersonaAccessTokenActive, nil
}

func (s *packageEventsServiceImpl) deliver(packageId, createdBy string, event view.PackageVersionPublishedEvent) {
	dropped := 0
	s.mu.Lock()
	for ch, userId := range s.subscribers[packageId] {
		if userId == createdBy {
			continue
		}
		select {
		case ch <- event:
		default:
			dropped++
		}
	}
	s.mu.Unlock()

	if dropped > 0 {
		log.Debugf("PackageEventsService: dropped %s@%d event for %d slow stream(s) on package %s", event.Version, event.Revision, dropped, packageId)
	}
}

func (s *packageEventsServiceImpl) listen(message olric.DTopicMessage) {
	str, ok := message.Message.(string)
	if !ok {
		log.Warnf("PackageEventsService: unexpected %s event %+v, skipping", VersionPublishedTopicName, message.Message)
		return
	}

	var notification view.PublishNotification
	if err := json.Unmarshal([]byte(str), &notification); err != nil {
		log.Errorf("PackageEventsService: failed to unmarshal %s event: %v", VersionPublishedTopicName, err)
		return
	}

	s.deliver(notification.PackageId, notification.CreatedBy, view.PackageVersionPublishedEvent{
		Version:  notification.Version,
		Revision: notification.Revision,
		Status:   notification.Status,
	})
}

func (s *packageEventsServiceImpl) start() {
	olricC := s.op.Get()

	for attempt := 1; ; attempt++ {
		topic, err := olricC.NewDTopic(VersionPublishedTopicName, versionPublishedTopicConcurrency, olric.UnorderedDelivery)
		if err != nil {
			log.Errorf("PackageEventsService: failed to create DTopic %s (attempt %d): %v", VersionPublishedTopicName, attempt, err)
			time.Sleep(topicInitRetryDelay)
			continue
		}
		if _, err = topic.AddListener(s.listen); err != nil {
			log.Errorf("PackageEventsService: failed to register listener on DTopic %s (attempt %d): %v", VersionPublishedTopicName, attempt, err)
			time.Sleep(topicInitRetryDelay)
			continue
		}
		return
	}
}
