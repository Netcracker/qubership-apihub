package service

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"strconv"
	"sync"
	"testing"
	"testing/synctest"
	"time"

	"github.com/Netcracker/qubership-apihub/backend/portal-backend/exception"
	"github.com/Netcracker/qubership-apihub/backend/portal-backend/metrics"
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

type fakePackageEventsRoleService struct {
	RoleService
	fn func(ctx context.Context, packageId string) (bool, error)
}

func (f *fakePackageEventsRoleService) HasRequiredPermissions(ctx context.Context, packageId string, _ ...view.RolePermission) (bool, error) {
	if f.fn != nil {
		return f.fn(ctx, packageId)
	}
	return true, nil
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

type fakePackageEventsApiKeyService struct {
	ApihubApiKeyService
	fn func(ctx context.Context, apiKeyId string) (*view.ApihubApiKeyExtAuthView, error)
}

func (f *fakePackageEventsApiKeyService) GetApiKeyById(ctx context.Context, apiKeyId string) (*view.ApihubApiKeyExtAuthView, error) {
	return f.fn(ctx, apiKeyId)
}

type fakePackageEventsPATService struct {
	PersonalAccessTokenService
	fn func(ctx context.Context, pat string) (*view.PersonalAccessTokenItem, *view.User, string, error)
}

func (f *fakePackageEventsPATService) GetPATByToken(ctx context.Context, pat string) (*view.PersonalAccessTokenItem, *view.User, string, error) {
	if f.fn != nil {
		return f.fn(ctx, pat)
	}
	return &view.PersonalAccessTokenItem{Status: view.PersonaAccessTokenActive}, nil, "", nil
}

func newTestPackageEventsService() *packageEventsServiceImpl {
	return &packageEventsServiceImpl{
		packageService:             &fakePackageEventsPackageService{exists: true},
		roleService:                &fakePackageEventsRoleService{},
		tokenRevocationService:     &fakePackageEventsTokenRevocationService{},
		personalAccessTokenService: &fakePackageEventsPATService{},
		subscribers:                make(map[string]map[chan view.PackageVersionPublishedEvent]string),
	}
}

func newTestUserContext(ctx context.Context, expUnix, iatUnix int64) context.Context {
	req := httptest.NewRequest(http.MethodGet, "/", nil).WithContext(ctx)
	ext := make(auth.Extensions)
	if expUnix != 0 {
		ext.Set(secctx.TokenExpiresAtExt, strconv.FormatInt(expUnix, 10))
	}
	if iatUnix != 0 {
		ext.Set(secctx.TokenIssuedAtExt, strconv.FormatInt(iatUnix, 10))
	}
	user := auth.NewUserInfo("user-1", "user-1", nil, ext)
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
			svc.listen(olric.DTopicMessage{Message: m.raw})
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
		svc.listen(olric.DTopicMessage{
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
		svc.listen(olric.DTopicMessage{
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
		ch := svc.register("pkg-1", "user-1")
		defer svc.unsubscribe("pkg-1", ch)

		for i := 1; i <= packageEventsChannelBuffer+1; i++ {
			svc.deliver("pkg-1", "user-2", view.PackageVersionPublishedEvent{Version: "2026.4", Revision: i, Status: "draft"})
		}

		for i := 1; i <= packageEventsChannelBuffer; i++ {
			select {
			case got := <-ch:
				if got.Revision != i {
					t.Fatalf("got revision %d, want %d", got.Revision, i)
				}
			default:
				t.Fatalf("missing buffered event %d", i)
			}
		}
		select {
		case got := <-ch:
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
	notFoundErr := &exception.CustomError{
		Status:  http.StatusNotFound,
		Code:    exception.PackageNotFound,
		Message: exception.PackageNotFoundMsg,
	}

	tests := []struct {
		name        string
		expOffset   time.Duration
		iat         int64
		deliver     bool
		roleFn      func(context.Context, string) (bool, error)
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
			name:      "JWT deadline passes during access check",
			expOffset: time.Second,
			deliver:   true,
			roleFn: func(context.Context, string) (bool, error) {
				time.Sleep(2 * time.Second)
				return true, nil
			},
			wantElapsed: 2 * time.Second,
		},
		{
			name:    "lost permission false",
			deliver: true,
			roleFn:  func(context.Context, string) (bool, error) { return false, nil },
		},
		{
			name:    "lost permission 404",
			deliver: true,
			roleFn:  func(context.Context, string) (bool, error) { return false, notFoundErr },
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
				svc.roleService = &fakePackageEventsRoleService{fn: tc.roleFn}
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

func TestPackageEventsService_HasStreamAccessChecksCredential(t *testing.T) {
	const (
		principalId = "principal-1"
		patHeader   = "pat-secret"
	)
	checkErr := errors.New("db error")

	tests := []struct {
		name         string
		jwt          bool
		apiKeyPkgId  string
		apiKey       *view.ApihubApiKeyExtAuthView
		pat          *view.PersonalAccessTokenItem
		err          error
		want         bool
		wantApiKeyId string
		wantPat      string
	}{
		{name: "API key active", apiKeyPkgId: "pkg-1", apiKey: &view.ApihubApiKeyExtAuthView{}, want: true, wantApiKeyId: principalId},
		{name: "API key revoked", apiKeyPkgId: "pkg-1", apiKey: &view.ApihubApiKeyExtAuthView{Revoked: true}, wantApiKeyId: principalId},
		{name: "API key not found", apiKeyPkgId: "pkg-1", wantApiKeyId: principalId},
		{name: "API key check error", apiKeyPkgId: "pkg-1", err: checkErr, wantApiKeyId: principalId},
		{name: "PAT active", pat: &view.PersonalAccessTokenItem{Status: view.PersonaAccessTokenActive}, want: true, wantPat: patHeader},
		{name: "PAT deleted", wantPat: patHeader},
		{name: "PAT expired", pat: &view.PersonalAccessTokenItem{Status: view.PersonaAccessTokenExpired}, wantPat: patHeader},
		{name: "PAT check error", err: checkErr, wantPat: patHeader},
		{name: "JWT with API key and PAT headers", jwt: true, want: true},
	}

	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			svc := newTestPackageEventsService()
			var gotApiKeyId, gotPat string
			svc.apihubApiKeyService = &fakePackageEventsApiKeyService{
				fn: func(_ context.Context, apiKeyId string) (*view.ApihubApiKeyExtAuthView, error) {
					gotApiKeyId = apiKeyId
					return tc.apiKey, tc.err
				},
			}
			svc.personalAccessTokenService = &fakePackageEventsPATService{
				fn: func(_ context.Context, pat string) (*view.PersonalAccessTokenItem, *view.User, string, error) {
					gotPat = pat
					return tc.pat, nil, "", tc.err
				},
			}

			req := httptest.NewRequest(http.MethodGet, "/", nil)
			req.Header.Set("api-key", "raw-api-key")
			req.Header.Set("X-Personal-Access-Token", patHeader)
			ext := make(auth.Extensions)
			if tc.jwt {
				ext.Set(secctx.TokenExpiresAtExt, strconv.FormatInt(time.Now().Add(time.Hour).Unix(), 10))
			}
			if tc.apiKeyPkgId != "" {
				ext.Set(secctx.ApikeyPackageIdExt, tc.apiKeyPkgId)
			}
			ctx := secctx.MakeUserContext(auth.RequestWithUser(auth.NewUserInfo(principalId, principalId, nil, ext), req))

			if got := svc.hasStreamAccess(ctx, "pkg-1"); got != tc.want {
				t.Errorf("hasStreamAccess = %v, want %v", got, tc.want)
			}
			if gotApiKeyId != tc.wantApiKeyId {
				t.Errorf("GetApiKeyById id = %q, want %q", gotApiKeyId, tc.wantApiKeyId)
			}
			if gotPat != tc.wantPat {
				t.Errorf("GetPATByToken token = %q, want %q", gotPat, tc.wantPat)
			}
		})
	}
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
				ch := svc.register("pkg-1", "user-1")
				select {
				case <-ch:
				default:
				}
				svc.unsubscribe("pkg-1", ch)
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
