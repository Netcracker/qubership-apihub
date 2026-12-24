package service

import (
	"context"
	"encoding/json"
	"net/http"
	"strings"
	"sync"
	"time"

	"github.com/Netcracker/qubership-apihub/backend/portal-backend/cache"
	"github.com/Netcracker/qubership-apihub/backend/portal-backend/crypto"
	"github.com/Netcracker/qubership-apihub/backend/portal-backend/exception"
	"github.com/Netcracker/qubership-apihub/backend/portal-backend/metrics"
	"github.com/Netcracker/qubership-apihub/backend/portal-backend/repository"
	"github.com/Netcracker/qubership-apihub/backend/portal-backend/secctx"
	"github.com/Netcracker/qubership-apihub/backend/portal-backend/utils"
	"github.com/Netcracker/qubership-apihub/backend/portal-backend/view"
	"github.com/buraksezer/olric"
	log "github.com/sirupsen/logrus"
)

const (
	topicInitRetryDelay        = 10 * time.Second
	packageEventsChannelBuffer = 10
	// Below StreamingResponseWriteDeadline and the nginx timeout, so that the stream can end cleanly.
	packageEventsMaxLifetime   = 25 * time.Minute
	packageEventsAccessTimeout = 30 * time.Second
	packageEventNewVersion     = "new-version"
	packageEventNewRevision    = "new-revision"
)

type PackageEvent struct {
	EventName string
	Data      view.PackageVersionPublishedEvent
}

type PackageEventsService interface {
	Subscribe(ctx context.Context, packageId string) (<-chan PackageEvent, error)
}

type packageEventsStream struct {
	principalId string
	patHash     string
	eventsChan  chan view.PackageVersionPublishedEvent
	cancel      context.CancelFunc
}

type packageEventsServiceImpl struct {
	op                     cache.OlricProvider
	packageService         PackageService
	roleRepository         repository.RoleRepository
	patRepository          repository.PersonalAccessTokenRepository
	tokenRevocationService TokenRevocationService
	mu                     sync.Mutex
	subscribers            map[string]map[*packageEventsStream]struct{}
}

func NewPackageEventsService(
	op cache.OlricProvider,
	packageService PackageService,
	roleRepository repository.RoleRepository,
	patRepository repository.PersonalAccessTokenRepository,
	tokenRevocationService TokenRevocationService,
) PackageEventsService {
	svc := &packageEventsServiceImpl{
		op:                     op,
		packageService:         packageService,
		roleRepository:         roleRepository,
		patRepository:          patRepository,
		tokenRevocationService: tokenRevocationService,
		subscribers:            make(map[string]map[*packageEventsStream]struct{}),
	}
	utils.SafeAsync(svc.start)
	return svc
}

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

	var patHash string
	if pat := secctx.GetPersonalAccessToken(ctx); pat != "" {
		patHash = crypto.CreateSHA256Hash([]byte(pat))
	}
	stream := &packageEventsStream{
		principalId: secctx.GetUserId(ctx),
		patHash:     patHash,
		eventsChan:  make(chan view.PackageVersionPublishedEvent, packageEventsChannelBuffer),
		cancel:      cancel,
	}
	s.register(packageId, stream)
	out := make(chan PackageEvent)
	utils.SafeAsync(func() {
		s.streamEvents(streamCtx, packageId, stream, out)
	})
	return out, nil
}

func (s *packageEventsServiceImpl) streamEvents(
	ctx context.Context,
	packageId string,
	stream *packageEventsStream,
	out chan PackageEvent,
) {
	defer func() {
		s.unsubscribe(packageId, stream)
		close(out)
	}()

	for {
		select {
		case <-ctx.Done():
			return
		case event := <-stream.eventsChan:
			if s.isTokenRevoked(ctx) || ctx.Err() != nil {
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

func (s *packageEventsServiceImpl) isTokenRevoked(ctx context.Context) bool {
	if secctx.GetTokenExpirationTimestamp(ctx) == 0 {
		return false
	}
	userId := secctx.GetUserId(ctx)
	revoked, err := s.tokenRevocationService.IsTokenRevoked(ctx, userId, secctx.GetTokenIssuedAtTimestamp(ctx))
	if err != nil {
		log.Errorf("Package events stream: failed to check token revocation for user %s: %v", userId, err)
		return true
	}
	return revoked
}

func (s *packageEventsServiceImpl) register(packageId string, stream *packageEventsStream) {
	s.mu.Lock()
	subs := s.subscribers[packageId]
	if subs == nil {
		subs = make(map[*packageEventsStream]struct{})
		s.subscribers[packageId] = subs
	}
	subs[stream] = struct{}{}
	metrics.PackageEventsOpenStreams.Inc()
	s.mu.Unlock()
}

func (s *packageEventsServiceImpl) unsubscribe(packageId string, stream *packageEventsStream) {
	s.mu.Lock()
	s.closeStreamLocked(packageId, stream)
	s.mu.Unlock()
}

func (s *packageEventsServiceImpl) closeStreamLocked(packageId string, stream *packageEventsStream) {
	subs := s.subscribers[packageId]
	if _, ok := subs[stream]; !ok {
		return
	}
	delete(subs, stream)
	if len(subs) == 0 {
		delete(s.subscribers, packageId)
	}
	metrics.PackageEventsOpenStreams.Dec()
	stream.cancel()
}

func (s *packageEventsServiceImpl) deliver(packageId, createdBy string, event view.PackageVersionPublishedEvent) {
	var streams []*packageEventsStream
	s.mu.Lock()
	for stream := range s.subscribers[packageId] {
		if stream.principalId != createdBy {
			streams = append(streams, stream)
		}
	}
	s.mu.Unlock()
	if len(streams) == 0 {
		return
	}

	utils.SafeAsync(func() {
		s.deliverToStreams(packageId, event, streams)
	})
}

func (s *packageEventsServiceImpl) deliverToStreams(packageId string, event view.PackageVersionPublishedEvent, streams []*packageEventsStream) {
	principalIds := make([]string, len(streams))
	var patHashes []string
	for i, stream := range streams {
		principalIds[i] = stream.principalId
		if stream.patHash != "" {
			patHashes = append(patHashes, stream.patHash)
		}
	}

	ctx, cancel := context.WithTimeout(context.Background(), packageEventsAccessTimeout)
	defer cancel()
	allowedPrincipals, err := s.roleRepository.FilterPrincipalsByPackageReadAccess(ctx, packageId, principalIds)
	if err != nil {
		log.Errorf("PackageEventsService: failed to check read access for package %s: %v", packageId, err)
		return
	}
	readers := make(map[string]bool, len(allowedPrincipals))
	for _, id := range allowedPrincipals {
		readers[id] = true
	}

	var activePATs map[string]bool
	if len(patHashes) > 0 {
		activeHashes, err := s.patRepository.FilterActivePATs(ctx, patHashes)
		if err != nil {
			log.Errorf("PackageEventsService: failed to check personal access tokens for package %s: %v", packageId, err)
			return
		}
		activePATs = make(map[string]bool, len(activeHashes))
		for _, hash := range activeHashes {
			activePATs[hash] = true
		}
	}

	dropped := 0
	s.mu.Lock()
	subs := s.subscribers[packageId]
	for _, stream := range streams {
		if _, ok := subs[stream]; !ok {
			continue
		}
		if !readers[stream.principalId] || (stream.patHash != "" && !activePATs[stream.patHash]) {
			s.closeStreamLocked(packageId, stream)
			continue
		}
		select {
		case stream.eventsChan <- event:
		default:
			dropped++
		}
	}
	s.mu.Unlock()

	if dropped > 0 {
		log.Debugf("PackageEventsService: dropped %s@%d event for %d slow stream(s) on package %s", event.Version, event.Revision, dropped, packageId)
	}
}

func (s *packageEventsServiceImpl) onVersionPublishedEvent(message olric.DTopicMessage) {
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

func (s *packageEventsServiceImpl) onPackageLifecycleEvent(message olric.DTopicMessage) {
	str, ok := message.Message.(string)
	if !ok {
		log.Warnf("PackageEventsService: unexpected %s event %+v, skipping", PackageLifecycleTopicName, message.Message)
		return
	}

	var notification view.PackageLifecycleNotification
	if err := json.Unmarshal([]byte(str), &notification); err != nil {
		log.Errorf("PackageEventsService: failed to unmarshal %s event: %v", PackageLifecycleTopicName, err)
		return
	}

	s.mu.Lock()
	defer s.mu.Unlock()

	for packageId, subs := range s.subscribers {
		if packageId != notification.PackageId && !strings.HasPrefix(packageId, notification.PackageId+".") {
			continue
		}
		for stream := range subs {
			s.closeStreamLocked(packageId, stream)
		}
	}
}

func (s *packageEventsServiceImpl) start() {
	s.addTopicListener(PackageLifecycleTopicName, s.onPackageLifecycleEvent)
	s.addTopicListener(VersionPublishedTopicName, s.onVersionPublishedEvent)
}

func (s *packageEventsServiceImpl) addTopicListener(topicName string, listener func(olric.DTopicMessage)) {
	olricC := s.op.Get()

	for attempt := 1; ; attempt++ {
		topic, err := olricC.NewDTopic(topicName, topicConcurrency, olric.UnorderedDelivery)
		if err != nil {
			log.Errorf("PackageEventsService: failed to create DTopic %s (attempt %d): %v", topicName, attempt, err)
			time.Sleep(topicInitRetryDelay)
			continue
		}
		if _, err = topic.AddListener(listener); err != nil {
			log.Errorf("PackageEventsService: failed to register listener on DTopic %s (attempt %d): %v", topicName, attempt, err)
			time.Sleep(topicInitRetryDelay)
			continue
		}
		return
	}
}
