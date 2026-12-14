package service

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"slices"
	"strconv"
	"sync"
	"sync/atomic"
	"testing"
	"testing/synctest"
	"time"

	"github.com/Netcracker/qubership-apihub/backend/portal-backend/crypto"
	"github.com/Netcracker/qubership-apihub/backend/portal-backend/exception"
	"github.com/Netcracker/qubership-apihub/backend/portal-backend/metrics"
	"github.com/Netcracker/qubership-apihub/backend/portal-backend/repository"
	"github.com/Netcracker/qubership-apihub/backend/portal-backend/secctx"
	"github.com/Netcracker/qubership-apihub/backend/portal-backend/view"
	"github.com/buraksezer/olric"
	"github.com/prometheus/client_golang/prometheus/testutil"
	"github.com/shaj13/go-guardian/v2/auth"
)

type fakePackageEventsPackageService struct {
	PackageService
	exists bool
	err    error
}

func (f *fakePackageEventsPackageService) PackageExists(context.Context, string) (bool, error) {
	return f.exists, f.err
}

type fakePackageEventsRoleRepository struct {
	repository.RoleRepository
	fn func(ctx context.Context, packageId string, principalIds []string) ([]string, error)
}

func (f *fakePackageEventsRoleRepository) FilterPrincipalsByPackageReadAccess(
	ctx context.Context,
	packageId string,
	principalIds []string,
) ([]string, error) {
	if f.fn != nil {
		return f.fn(ctx, packageId, principalIds)
	}
	return principalIds, nil
}

type fakePackageEventsPatRepository struct {
	repository.PersonalAccessTokenRepository
	fn func(ctx context.Context, tokenHashes []string) ([]string, error)
}

func (f *fakePackageEventsPatRepository) FilterActivePATs(ctx context.Context, tokenHashes []string) ([]string, error) {
	if f.fn != nil {
		return f.fn(ctx, tokenHashes)
	}
	return tokenHashes, nil
}

type fakePackageEventsTokenRevocationService struct {
	TokenRevocationService
	fn func(ctx context.Context, userId string, issuedAt int64) (bool, error)
}

func (f *fakePackageEventsTokenRevocationService) IsTokenRevoked(ctx context.Context, userId string, issuedAt int64) (bool, error) {
	if f.fn != nil {
		return f.fn(ctx, userId, issuedAt)
	}
	return false, nil
}

func newTestPackageEventsService() *packageEventsServiceImpl {
	return &packageEventsServiceImpl{
		packageService:         &fakePackageEventsPackageService{exists: true},
		roleRepository:         &fakePackageEventsRoleRepository{},
		patRepository:          &fakePackageEventsPatRepository{},
		tokenRevocationService: &fakePackageEventsTokenRevocationService{},
		subscribers:            make(map[string]map[*packageEventsStream]struct{}),
	}
}

func newTestUserContext(ctx context.Context, expUnix, iatUnix int64) context.Context {
	return newTestJwtContext(ctx, "user-1", expUnix, iatUnix)
}

func newTestJwtContext(ctx context.Context, userId string, expUnix, iatUnix int64) context.Context {
	req := httptest.NewRequest(http.MethodGet, "/", nil).WithContext(ctx)
	ext := make(auth.Extensions)
	if expUnix != 0 {
		ext.Set(secctx.TokenExpiresAtExt, strconv.FormatInt(expUnix, 10))
	}
	if iatUnix != 0 {
		ext.Set(secctx.TokenIssuedAtExt, strconv.FormatInt(iatUnix, 10))
	}
	user := auth.NewUserInfo(userId, userId, nil, ext)
	return secctx.MakeUserContext(auth.RequestWithUser(user, req))
}

func newTestApiKeyContext(ctx context.Context, apiKeyId, packageId string) context.Context {
	req := httptest.NewRequest(http.MethodGet, "/", nil).WithContext(ctx)
	ext := make(auth.Extensions)
	ext.Set(secctx.ApikeyPackageIdExt, packageId)
	user := auth.NewUserInfo(apiKeyId, apiKeyId, nil, ext)
	return secctx.MakeUserContext(auth.RequestWithUser(user, req))
}

func newTestPatContext(ctx context.Context, userId, pat string) context.Context {
	req := httptest.NewRequest(http.MethodGet, "/", nil).WithContext(ctx)
	req.Header.Set("X-Personal-Access-Token", pat)
	user := auth.NewUserInfo(userId, userId, nil, make(auth.Extensions))
	return secctx.MakeUserContext(auth.RequestWithUser(user, req))
}

func subscriberCount(svc *packageEventsServiceImpl) int {
	svc.mu.Lock()
	defer svc.mu.Unlock()
	total := 0
	for _, subs := range svc.subscribers {
		total += len(subs)
	}
	return total
}

func TestPackageEventsService_PackageNotFoundReturns404WithoutSubscribing(t *testing.T) {
	svc := newTestPackageEventsService()
	svc.packageService = &fakePackageEventsPackageService{exists: false}

	ch, err := svc.Subscribe(newTestUserContext(context.Background(), 0, 0), "missing-pkg")
	if ch != nil {
		t.Fatal("expected nil channel")
	}
	var customErr *exception.CustomError
	if !errors.As(err, &customErr) || customErr.Status != http.StatusNotFound || customErr.Code != exception.PackageNotFound {
		t.Fatalf("unexpected error: %v", err)
	}
	if got := subscriberCount(svc); got != 0 {
		t.Fatalf("subscriber count = %d, want 0", got)
	}
}

func TestPackageEventsService_DeliversToMatchingPackageWithEventType(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		svc := newTestPackageEventsService()
		ctx, cancel := context.WithCancel(context.Background())
		defer cancel()

		ch1, err := svc.Subscribe(newTestUserContext(ctx, 0, 0), "pkg-1")
		if err != nil {
			t.Fatalf("Subscribe pkg-1 #1: %v", err)
		}
		ch2, err := svc.Subscribe(newTestUserContext(ctx, 0, 0), "pkg-1")
		if err != nil {
			t.Fatalf("Subscribe pkg-1 #2: %v", err)
		}
		otherCh, err := svc.Subscribe(newTestUserContext(ctx, 0, 0), "pkg-2")
		if err != nil {
			t.Fatalf("Subscribe pkg-2: %v", err)
		}

		messages := []struct {
			raw  string
			want PackageEvent
		}{
			{
				raw: `{"EventId":"evt-1","PackageId":"pkg-1","Version":"2026.4","Revision":1,"Status":"draft"}`,
				want: PackageEvent{
					EventName: packageEventNewVersion,
					Data:      view.PackageVersionPublishedEvent{Version: "2026.4", Revision: 1, Status: "draft"},
				},
			},
			{
				raw: `{"EventId":"evt-2","PackageId":"pkg-1","Version":"2026.3","Revision":4,"Status":"release"}`,
				want: PackageEvent{
					EventName: packageEventNewRevision,
					Data:      view.PackageVersionPublishedEvent{Version: "2026.3", Revision: 4, Status: "release"},
				},
			},
		}

		for _, m := range messages {
			svc.onVersionPublishedEvent(olric.DTopicMessage{Message: m.raw})
			for i, ch := range []<-chan PackageEvent{ch1, ch2} {
				if got := <-ch; got != m.want {
					t.Errorf("subscriber %d got %+v, want %+v", i+1, got, m.want)
				}
			}
		}

		synctest.Wait()
		select {
		case got := <-otherCh:
			t.Errorf("unexpected event %+v delivered to different package", got)
		default:
		}

		cancel()
		for range ch1 {
		}
		for range ch2 {
		}
		for range otherCh {
		}
	})
}

func TestPackageEventsService_SkipsInitiatorStreams(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		svc := newTestPackageEventsService()
		ctx, cancel := context.WithCancel(context.Background())
		defer cancel()

		user1Ch1, err := svc.Subscribe(secctx.CreateFromId(ctx, "user-1"), "pkg-1")
		if err != nil {
			t.Fatalf("Subscribe user-1 #1: %v", err)
		}
		user1Ch2, err := svc.Subscribe(secctx.CreateFromId(ctx, "user-1"), "pkg-1")
		if err != nil {
			t.Fatalf("Subscribe user-1 #2: %v", err)
		}
		user2Ch, err := svc.Subscribe(secctx.CreateFromId(ctx, "user-2"), "pkg-1")
		if err != nil {
			t.Fatalf("Subscribe user-2: %v", err)
		}

		wantByUser1 := PackageEvent{
			EventName: packageEventNewVersion,
			Data:      view.PackageVersionPublishedEvent{Version: "2026.4", Revision: 1, Status: "draft"},
		}
		svc.onVersionPublishedEvent(olric.DTopicMessage{
			Message: `{"EventId":"evt-1","PackageId":"pkg-1","Version":"2026.4","Revision":1,"Status":"draft","CreatedBy":"user-1"}`,
		})
		if got, ok := <-user2Ch; !ok || got != wantByUser1 {
			t.Fatalf("user-2 got (%+v, ok=%v), want %+v", got, ok, wantByUser1)
		}
		synctest.Wait()
		for i, ch := range []<-chan PackageEvent{user1Ch1, user1Ch2} {
			select {
			case got, ok := <-ch:
				t.Errorf("user-1 stream %d got (%+v, ok=%v), want no event", i+1, got, ok)
			default:
			}
		}

		wantByUser2 := PackageEvent{
			EventName: packageEventNewRevision,
			Data:      view.PackageVersionPublishedEvent{Version: "2026.4", Revision: 2, Status: "release"},
		}
		svc.onVersionPublishedEvent(olric.DTopicMessage{
			Message: `{"EventId":"evt-2","PackageId":"pkg-1","Version":"2026.4","Revision":2,"Status":"release","CreatedBy":"user-2"}`,
		})
		for i, ch := range []<-chan PackageEvent{user1Ch1, user1Ch2} {
			if got, ok := <-ch; !ok || got != wantByUser2 {
				t.Errorf("user-1 stream %d got (%+v, ok=%v), want %+v", i+1, got, ok, wantByUser2)
			}
		}
		synctest.Wait()
		select {
		case got, ok := <-user2Ch:
			t.Errorf("user-2 got (%+v, ok=%v), want no event", got, ok)
		default:
		}

		cancel()
		for range user1Ch1 {
		}
		for range user1Ch2 {
		}
		for range user2Ch {
		}
	})
}

func TestPackageEventsService_FullBufferDropsEventWithoutBlocking(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		svc := newTestPackageEventsService()
		stream := &packageEventsStream{
			principalId: "user-1",
			eventsChan:  make(chan view.PackageVersionPublishedEvent, packageEventsChannelBuffer),
			cancel:      func() {},
		}
		svc.register("pkg-1", stream)
		defer svc.unsubscribe("pkg-1", stream)

		for i := 1; i <= packageEventsChannelBuffer+1; i++ {
			svc.deliver("pkg-1", "user-2", view.PackageVersionPublishedEvent{Version: "2026.4", Revision: i, Status: "draft"})
			synctest.Wait()
		}

		for i := 1; i <= packageEventsChannelBuffer; i++ {
			select {
			case got := <-stream.eventsChan:
				if got.Revision != i {
					t.Fatalf("got revision %d, want %d", got.Revision, i)
				}
			default:
				t.Fatalf("missing buffered event %d", i)
			}
		}
		select {
		case got := <-stream.eventsChan:
			t.Fatalf("expected overflow event to be dropped, got %+v", got)
		default:
		}
	})
}

func TestPackageEventsService_UnsubscribeAndCancelUpdateGauge(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		svc := newTestPackageEventsService()
		before := testutil.ToFloat64(metrics.PackageEventsOpenStreams)

		ctx, cancel := context.WithCancel(context.Background())
		ch, err := svc.Subscribe(newTestUserContext(ctx, 0, 0), "pkg-1")
		if err != nil {
			t.Fatalf("Subscribe: %v", err)
		}
		if got := testutil.ToFloat64(metrics.PackageEventsOpenStreams); got != before+1 {
			t.Errorf("open streams gauge = %v, want %v", got, before+1)
		}

		cancel()
		for range ch {
		}
		if got := testutil.ToFloat64(metrics.PackageEventsOpenStreams); got != before {
			t.Fatalf("open streams gauge after cancel = %v, want %v", got, before)
		}
		if got := subscriberCount(svc); got != 0 {
			t.Fatalf("subscriber count = %d, want 0", got)
		}
	})
}

func TestPackageEventsService_StreamEndsWithoutEvent(t *testing.T) {
	const issuedAt = int64(1700000000)

	tests := []struct {
		name        string
		expOffset   time.Duration
		iat         int64
		deliver     bool
		revokeFn    func(context.Context, string, int64) (bool, error)
		wantElapsed time.Duration
		wantIat     int64
	}{
		{
			name:        "max lifetime without JWT",
			wantElapsed: packageEventsMaxLifetime,
		},
		{
			name:        "JWT deadline",
			expOffset:   10 * time.Second,
			wantElapsed: 10 * time.Second,
		},
		{
			name:      "JWT deadline passes during revocation check",
			expOffset: time.Second,
			deliver:   true,
			revokeFn: func(context.Context, string, int64) (bool, error) {
				time.Sleep(2 * time.Second)
				return false, nil
			},
			wantElapsed: 2 * time.Second,
		},
		{
			name:      "revoked JWT",
			expOffset: time.Hour,
			iat:       issuedAt,
			deliver:   true,
			revokeFn:  func(context.Context, string, int64) (bool, error) { return true, nil },
			wantIat:   issuedAt,
		},
		{
			name:      "revocation check error",
			expOffset: time.Hour,
			iat:       issuedAt,
			deliver:   true,
			revokeFn:  func(context.Context, string, int64) (bool, error) { return false, errors.New("cache error") },
		},
	}

	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			synctest.Test(t, func(t *testing.T) {
				svc := newTestPackageEventsService()
				var gotIat int64
				svc.tokenRevocationService = &fakePackageEventsTokenRevocationService{
					fn: func(ctx context.Context, userId string, iat int64) (bool, error) {
						gotIat = iat
						if tc.revokeFn != nil {
							return tc.revokeFn(ctx, userId, iat)
						}
						return false, nil
					},
				}

				start := time.Now()
				var expUnix int64
				if tc.expOffset != 0 {
					expUnix = start.Add(tc.expOffset).Unix()
				}

				ch, err := svc.Subscribe(newTestUserContext(context.Background(), expUnix, tc.iat), "pkg-1")
				if err != nil {
					t.Fatalf("Subscribe: %v", err)
				}
				if tc.deliver {
					svc.deliver("pkg-1", "user-2", view.PackageVersionPublishedEvent{Version: "2026.4", Revision: 1, Status: "draft"})
				}

				if ev, ok := <-ch; ok {
					t.Fatalf("expected channel to close without event, got %+v", ev)
				}
				if tc.wantElapsed != 0 {
					if elapsed := time.Since(start); elapsed != tc.wantElapsed {
						t.Fatalf("elapsed = %v, want %v", elapsed, tc.wantElapsed)
					}
				}
				if tc.wantIat != 0 && gotIat != tc.wantIat {
					t.Fatalf("IsTokenRevoked issuedAt = %d, want %d", gotIat, tc.wantIat)
				}
				if got := subscriberCount(svc); got != 0 {
					t.Fatalf("subscriber count = %d, want 0", got)
				}
			})
		})
	}
}

func TestPackageEventsService_BulkAccessCheck(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		const patSecret = "pat-secret"
		svc := newTestPackageEventsService()

		var (
			roleCalls   int
			gotPkgId    string
			gotIds      []string
			hasDeadline bool
		)
		svc.roleRepository = &fakePackageEventsRoleRepository{
			fn: func(ctx context.Context, packageId string, principalIds []string) ([]string, error) {
				roleCalls++
				gotPkgId = packageId
				_, hasDeadline = ctx.Deadline()
				gotIds = slices.Sorted(slices.Values(principalIds))
				return principalIds, nil
			},
		}

		var (
			patCalls  int
			gotHashes []string
		)
		svc.patRepository = &fakePackageEventsPatRepository{
			fn: func(_ context.Context, tokenHashes []string) ([]string, error) {
				patCalls++
				gotHashes = append([]string(nil), tokenHashes...)
				return tokenHashes, nil
			},
		}

		var revokeCalls atomic.Int32
		svc.tokenRevocationService = &fakePackageEventsTokenRevocationService{
			fn: func(_ context.Context, userId string, _ int64) (bool, error) {
				if userId != "user-1" {
					t.Errorf("IsTokenRevoked user = %q, want %q", userId, "user-1")
				}
				revokeCalls.Add(1)
				return false, nil
			},
		}

		ctx, cancel := context.WithCancel(context.Background())
		defer cancel()

		expUnix := time.Now().Add(time.Hour).Unix()
		jwtCh, err := svc.Subscribe(newTestJwtContext(ctx, "user-1", expUnix, 0), "pkg-1")
		if err != nil {
			t.Fatalf("Subscribe jwt: %v", err)
		}
		apiKeyCh, err := svc.Subscribe(newTestApiKeyContext(ctx, "api-key_1", "pkg-1"), "pkg-1")
		if err != nil {
			t.Fatalf("Subscribe api-key: %v", err)
		}
		patCtx, patCancel := context.WithCancel(ctx)
		patCh, err := svc.Subscribe(newTestPatContext(patCtx, "user-2", patSecret), "pkg-1")
		if err != nil {
			t.Fatalf("Subscribe pat: %v", err)
		}

		want := view.PackageVersionPublishedEvent{Version: "2026.4", Revision: 1, Status: "draft"}
		svc.deliver("pkg-1", "publisher", want)

		for name, ch := range map[string]<-chan PackageEvent{
			"jwt":     jwtCh,
			"api-key": apiKeyCh,
			"pat":     patCh,
		} {
			if got, ok := <-ch; !ok || got.Data != want {
				t.Fatalf("%s stream got (%+v, ok=%v), want %+v", name, got, ok, want)
			}
		}

		if roleCalls != 1 {
			t.Fatalf("FilterPrincipalsByPackageReadAccess calls = %d, want 1", roleCalls)
		}
		if gotPkgId != "pkg-1" {
			t.Fatalf("packageId = %q, want %q", gotPkgId, "pkg-1")
		}
		if !hasDeadline {
			t.Fatal("expected deadline on FilterPrincipalsByPackageReadAccess context")
		}
		if wantIds := []string{"api-key_1", "user-1", "user-2"}; !slices.Equal(gotIds, wantIds) {
			t.Fatalf("principalIds = %v, want %v", gotIds, wantIds)
		}

		wantHash := crypto.CreateSHA256Hash([]byte(patSecret))
		if patCalls != 1 || len(gotHashes) != 1 || gotHashes[0] != wantHash {
			t.Fatalf("FilterActivePATs calls=%d hashes=%v, want 1 call with [%s]", patCalls, gotHashes, wantHash)
		}
		if got := revokeCalls.Load(); got != 1 {
			t.Fatalf("IsTokenRevoked calls = %d, want 1", got)
		}

		// Without any PAT stream, FilterActivePATs must not be called.
		patCancel()
		for range patCh {
		}

		svc.deliver("pkg-1", "publisher", want)
		synctest.Wait()
		if patCalls != 1 {
			t.Fatalf("FilterActivePATs calls without PAT streams = %d, want 1", patCalls)
		}

		cancel()
		for range jwtCh {
		}
		for range apiKeyCh {
		}
	})
}

func TestPackageEventsService_LostAccessClosesOnlyDeniedUserStreams(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		svc := newTestPackageEventsService()
		before := testutil.ToFloat64(metrics.PackageEventsOpenStreams)

		svc.roleRepository = &fakePackageEventsRoleRepository{
			fn: func(_ context.Context, _ string, _ []string) ([]string, error) {
				return []string{"user-2"}, nil
			},
		}

		ctx, cancel := context.WithCancel(context.Background())
		defer cancel()

		expUnix := time.Now().Add(time.Hour).Unix()
		deniedJwtCh, err := svc.Subscribe(newTestJwtContext(ctx, "user-1", expUnix, 0), "pkg-1")
		if err != nil {
			t.Fatalf("Subscribe user-1 jwt: %v", err)
		}
		deniedPatCh, err := svc.Subscribe(newTestPatContext(ctx, "user-1", "active-pat"), "pkg-1")
		if err != nil {
			t.Fatalf("Subscribe user-1 pat: %v", err)
		}
		allowedCh, err := svc.Subscribe(newTestJwtContext(ctx, "user-2", expUnix, 0), "pkg-1")
		if err != nil {
			t.Fatalf("Subscribe user-2: %v", err)
		}

		want := view.PackageVersionPublishedEvent{Version: "2026.4", Revision: 1, Status: "draft"}
		svc.deliver("pkg-1", "publisher", want)

		if ev, ok := <-deniedJwtCh; ok {
			t.Fatalf("denied jwt stream got %+v, want closed", ev)
		}
		if ev, ok := <-deniedPatCh; ok {
			t.Fatalf("denied pat stream got %+v, want closed", ev)
		}
		if got, ok := <-allowedCh; !ok || got.Data != want {
			t.Fatalf("allowed stream got (%+v, ok=%v), want %+v", got, ok, want)
		}

		if got := subscriberCount(svc); got != 1 {
			t.Fatalf("subscriber count = %d, want 1", got)
		}
		if got := testutil.ToFloat64(metrics.PackageEventsOpenStreams); got != before+1 {
			t.Fatalf("open streams gauge = %v, want %v", got, before+1)
		}

		cancel()
		for range allowedCh {
		}
	})
}

func TestPackageEventsService_DeletedPatClosesOnlyThatStream(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		const (
			deletedPat = "pat-deleted"
			activePat  = "pat-active"
		)
		activeHash := crypto.CreateSHA256Hash([]byte(activePat))

		svc := newTestPackageEventsService()
		svc.patRepository = &fakePackageEventsPatRepository{
			fn: func(_ context.Context, _ []string) ([]string, error) {
				return []string{activeHash}, nil
			},
		}

		ctx, cancel := context.WithCancel(context.Background())
		defer cancel()

		deletedCh, err := svc.Subscribe(newTestPatContext(ctx, "user-1", deletedPat), "pkg-1")
		if err != nil {
			t.Fatalf("Subscribe deleted pat: %v", err)
		}
		activeCh, err := svc.Subscribe(newTestPatContext(ctx, "user-1", activePat), "pkg-1")
		if err != nil {
			t.Fatalf("Subscribe active pat: %v", err)
		}

		want := view.PackageVersionPublishedEvent{Version: "2026.4", Revision: 1, Status: "draft"}
		svc.deliver("pkg-1", "publisher", want)

		if ev, ok := <-deletedCh; ok {
			t.Fatalf("deleted pat stream got %+v, want closed", ev)
		}
		if got, ok := <-activeCh; !ok || got.Data != want {
			t.Fatalf("active pat stream got (%+v, ok=%v), want %+v", got, ok, want)
		}

		cancel()
		for range activeCh {
		}
	})
}

func TestPackageEventsService_AccessCheckErrorSkipsEventAndKeepsStreamsOpen(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		svc := newTestPackageEventsService()

		var failRoles, failPATs atomic.Bool
		failRoles.Store(true)
		svc.roleRepository = &fakePackageEventsRoleRepository{
			fn: func(_ context.Context, _ string, principalIds []string) ([]string, error) {
				if failRoles.Load() {
					return nil, errors.New("db error")
				}
				return principalIds, nil
			},
		}
		svc.patRepository = &fakePackageEventsPatRepository{
			fn: func(_ context.Context, tokenHashes []string) ([]string, error) {
				if failPATs.Load() {
					return nil, errors.New("pat db error")
				}
				return tokenHashes, nil
			},
		}

		ctx, cancel := context.WithCancel(context.Background())
		defer cancel()

		expUnix := time.Now().Add(time.Hour).Unix()
		ch1, err := svc.Subscribe(newTestJwtContext(ctx, "user-1", expUnix, 0), "pkg-1")
		if err != nil {
			t.Fatalf("Subscribe user-1: %v", err)
		}
		ch2, err := svc.Subscribe(newTestPatContext(ctx, "user-2", "pat-secret"), "pkg-1")
		if err != nil {
			t.Fatalf("Subscribe user-2: %v", err)
		}

		assertOpenWithoutEvent := func(phase string) {
			for name, ch := range map[string]<-chan PackageEvent{"user-1": ch1, "user-2": ch2} {
				select {
				case ev, ok := <-ch:
					t.Fatalf("%s: %s stream got (%+v, ok=%v), want open with no event", phase, name, ev, ok)
				default:
				}
			}
			if got := subscriberCount(svc); got != 2 {
				t.Fatalf("%s: subscriber count = %d, want 2", phase, got)
			}
		}

		svc.deliver("pkg-1", "publisher", view.PackageVersionPublishedEvent{Version: "2026.4", Revision: 1, Status: "draft"})
		synctest.Wait()
		assertOpenWithoutEvent("role error")

		failRoles.Store(false)
		failPATs.Store(true)
		svc.deliver("pkg-1", "publisher", view.PackageVersionPublishedEvent{Version: "2026.4", Revision: 2, Status: "draft"})
		synctest.Wait()
		assertOpenWithoutEvent("pat error")

		failPATs.Store(false)
		want := view.PackageVersionPublishedEvent{Version: "2026.4", Revision: 3, Status: "release"}
		svc.deliver("pkg-1", "publisher", want)

		for name, ch := range map[string]<-chan PackageEvent{"user-1": ch1, "user-2": ch2} {
			if got, ok := <-ch; !ok || got.Data != want {
				t.Fatalf("%s stream got (%+v, ok=%v), want %+v", name, got, ok, want)
			}
		}

		cancel()
		for range ch1 {
		}
		for range ch2 {
		}
	})
}

func TestPackageEventsService_NoAccessCheckWithoutRecipients(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		svc := newTestPackageEventsService()
		svc.roleRepository = &fakePackageEventsRoleRepository{
			fn: func(context.Context, string, []string) ([]string, error) {
				t.Error("unexpected FilterPrincipalsByPackageReadAccess call")
				return nil, nil
			},
		}
		event := view.PackageVersionPublishedEvent{Version: "2026.4", Revision: 1, Status: "draft"}

		svc.deliver("pkg-1", "user-1", event)

		ctx, cancel := context.WithCancel(context.Background())
		ch, err := svc.Subscribe(newTestUserContext(ctx, 0, 0), "pkg-1")
		if err != nil {
			t.Fatalf("Subscribe: %v", err)
		}
		svc.deliver("pkg-1", "user-1", event)
		synctest.Wait()

		cancel()
		for range ch {
		}
	})
}

func TestPackageEventsService_StreamClosedDuringAccessCheck(t *testing.T) {
	tests := []struct {
		name      string
		deletePkg bool
	}{
		{name: "stream ends", deletePkg: false},
		{name: "package deleted", deletePkg: true},
	}

	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			synctest.Test(t, func(t *testing.T) {
				svc := newTestPackageEventsService()
				before := testutil.ToFloat64(metrics.PackageEventsOpenStreams)

				entered := make(chan struct{})
				release := make(chan struct{})
				svc.roleRepository = &fakePackageEventsRoleRepository{
					fn: func(_ context.Context, _ string, principalIds []string) ([]string, error) {
						close(entered)
						<-release
						return principalIds, nil
					},
				}

				ctx, cancel := context.WithCancel(context.Background())
				defer cancel()

				ch, err := svc.Subscribe(newTestUserContext(ctx, time.Now().Add(time.Hour).Unix(), 0), "pkg-1")
				if err != nil {
					t.Fatalf("Subscribe: %v", err)
				}

				svc.deliver("pkg-1", "publisher", view.PackageVersionPublishedEvent{Version: "2026.4", Revision: 1, Status: "draft"})
				<-entered

				if tc.deletePkg {
					raw, err := json.Marshal(view.PackageLifecycleNotification{
						PackageId: "pkg-1",
						EventType: view.PackageDeleted,
					})
					if err != nil {
						t.Fatalf("marshal lifecycle event: %v", err)
					}
					svc.onPackageLifecycleEvent(olric.DTopicMessage{Message: string(raw)})
				} else {
					cancel()
				}

				if ev, ok := <-ch; ok {
					t.Fatalf("expected stream to close without event, got %+v", ev)
				}

				close(release)
				synctest.Wait()

				if got := subscriberCount(svc); got != 0 {
					t.Fatalf("subscriber count = %d, want 0", got)
				}
				if got := testutil.ToFloat64(metrics.PackageEventsOpenStreams); got != before {
					t.Fatalf("open streams gauge = %v, want %v", got, before)
				}
			})
		})
	}
}

func TestPackageEventsService_BufferedEventNotSentAfterStreamClose(t *testing.T) {
	t.Run("queued behind unread event", func(t *testing.T) {
		synctest.Test(t, func(t *testing.T) {
			svc := newTestPackageEventsService()
			var deny atomic.Bool
			svc.roleRepository = &fakePackageEventsRoleRepository{
				fn: func(_ context.Context, _ string, principalIds []string) ([]string, error) {
					if deny.Load() {
						return nil, nil
					}
					return principalIds, nil
				},
			}

			ctx, cancel := context.WithCancel(context.Background())
			defer cancel()

			ch, err := svc.Subscribe(newTestApiKeyContext(ctx, "api-key_1", "pkg-1"), "pkg-1")
			if err != nil {
				t.Fatalf("Subscribe: %v", err)
			}

			// First event blocks streamEvents on sending to ch; second event waits in stream.eventsChan.
			svc.deliver("pkg-1", "publisher", view.PackageVersionPublishedEvent{Version: "2026.4", Revision: 1, Status: "draft"})
			synctest.Wait()
			svc.deliver("pkg-1", "publisher", view.PackageVersionPublishedEvent{Version: "2026.4", Revision: 2, Status: "draft"})
			synctest.Wait()

			deny.Store(true)
			svc.deliver("pkg-1", "publisher", view.PackageVersionPublishedEvent{Version: "2026.4", Revision: 3, Status: "draft"})
			synctest.Wait()

			if ev, ok := <-ch; ok {
				t.Fatalf("expected closed stream without buffered events, got %+v", ev)
			}
		})
	})

	t.Run("canceled context with buffered event", func(t *testing.T) {
		const iterations = 50
		svc := newTestPackageEventsService()

		for i := 0; i < iterations; i++ {
			ctx, cancel := context.WithCancel(context.Background())
			stream := &packageEventsStream{
				principalId: "api-key_1",
				eventsChan:  make(chan view.PackageVersionPublishedEvent, packageEventsChannelBuffer),
				cancel:      cancel,
			}
			svc.register("pkg-1", stream)
			stream.eventsChan <- view.PackageVersionPublishedEvent{Version: "2026.4", Revision: 1, Status: "draft"}
			cancel()

			out := make(chan PackageEvent, 1)
			svc.streamEvents(ctx, "pkg-1", stream, out)

			if ev, ok := <-out; ok {
				t.Fatalf("iteration %d: expected no event on canceled stream, got %+v", i, ev)
			}
		}
	})
}

func TestPackageEventsService_ConcurrentUnsubscribeAndDelivery(t *testing.T) {
	svc := newTestPackageEventsService()

	var wg sync.WaitGroup
	const workers = 16
	const iterations = 100

	for i := 0; i < workers; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			for j := 0; j < iterations; j++ {
				stream := &packageEventsStream{
					principalId: "user-1",
					eventsChan:  make(chan view.PackageVersionPublishedEvent, packageEventsChannelBuffer),
					cancel:      func() {},
				}
				svc.register("pkg-1", stream)
				select {
				case <-stream.eventsChan:
				default:
				}
				svc.unsubscribe("pkg-1", stream)
			}
		}()
	}

	wg.Add(1)
	go func() {
		defer wg.Done()
		for j := 0; j < workers*iterations; j++ {
			svc.deliver("pkg-1", "user-2", view.PackageVersionPublishedEvent{Version: "2026.4", Revision: j + 1, Status: "draft"})
		}
	}()

	wg.Wait()
	if got := subscriberCount(svc); got != 0 {
		t.Fatalf("subscriber count = %d, want 0", got)
	}
}

func TestPackageEventsService_LifecycleEventClosesPackageAndDescendants(t *testing.T) {
	for _, eventType := range []view.PackageLifecycleEventType{view.PackageMoved, view.PackageDeleted} {
		t.Run(string(eventType), func(t *testing.T) {
			synctest.Test(t, func(t *testing.T) {
				svc := newTestPackageEventsService()
				before := testutil.ToFloat64(metrics.PackageEventsOpenStreams)

				ctx, cancel := context.WithCancel(context.Background())
				defer cancel()

				targetCh, err := svc.Subscribe(newTestUserContext(ctx, 0, 0), "AB.CD")
				if err != nil {
					t.Fatalf("Subscribe AB.CD: %v", err)
				}
				childCh, err := svc.Subscribe(newTestUserContext(ctx, 0, 0), "AB.CD.EF")
				if err != nil {
					t.Fatalf("Subscribe AB.CD.EF: %v", err)
				}
				siblingCh, err := svc.Subscribe(newTestUserContext(ctx, 0, 0), "AB.CDE")
				if err != nil {
					t.Fatalf("Subscribe AB.CDE: %v", err)
				}

				raw, err := json.Marshal(view.PackageLifecycleNotification{
					PackageId: "AB.CD",
					EventType: eventType,
				})
				if err != nil {
					t.Fatalf("marshal lifecycle event: %v", err)
				}
				svc.onPackageLifecycleEvent(olric.DTopicMessage{Message: string(raw)})

				for name, ch := range map[string]<-chan PackageEvent{"AB.CD": targetCh, "AB.CD.EF": childCh} {
					if ev, ok := <-ch; ok {
						t.Fatalf("expected %s stream to close without event, got %+v", name, ev)
					}
				}

				if got := subscriberCount(svc); got != 1 {
					t.Fatalf("subscriber count = %d, want 1", got)
				}
				if got := testutil.ToFloat64(metrics.PackageEventsOpenStreams); got != before+1 {
					t.Fatalf("open streams gauge = %v, want %v", got, before+1)
				}

				svc.deliver("AB.CD", "user-2", view.PackageVersionPublishedEvent{Version: "1.0", Revision: 1, Status: "draft"})

				want := view.PackageVersionPublishedEvent{Version: "1.0", Revision: 1, Status: "draft"}
				svc.deliver("AB.CDE", "user-2", want)
				if got, ok := <-siblingCh; !ok || got.Data != want {
					t.Fatalf("AB.CDE stream got (%+v, ok=%v), want open with %+v", got, ok, want)
				}

				cancel()
				for range siblingCh {
				}
				if got := subscriberCount(svc); got != 0 {
					t.Fatalf("subscriber count after cancel = %d, want 0", got)
				}
				if got := testutil.ToFloat64(metrics.PackageEventsOpenStreams); got != before {
					t.Fatalf("open streams gauge after cancel = %v, want %v", got, before)
				}
			})
		})
	}
}
