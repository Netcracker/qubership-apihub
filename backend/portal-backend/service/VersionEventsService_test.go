package service

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"strconv"
	"testing"
	"testing/synctest"
	"time"

	"github.com/Netcracker/qubership-apihub/backend/portal-backend/exception"
	"github.com/Netcracker/qubership-apihub/backend/portal-backend/secctx"
	"github.com/Netcracker/qubership-apihub/backend/portal-backend/view"
	"github.com/buraksezer/olric"
	"github.com/shaj13/go-guardian/v2/auth"
)

type fakeVersionEventsRoleService struct {
	RoleService
	fn func(ctx context.Context, packageId string) (bool, error)
}

func (f *fakeVersionEventsRoleService) HasRequiredPermissions(ctx context.Context, packageId string, _ ...view.RolePermission) (bool, error) {
	if f.fn != nil {
		return f.fn(ctx, packageId)
	}
	return true, nil
}

type fakeVersionEventsVersionService struct {
	VersionService
	fn func(ctx context.Context, packageId string, versionName string) (int, error)
}

func (f *fakeVersionEventsVersionService) GetLatestRevision(ctx context.Context, packageId string, versionName string) (int, error) {
	if f.fn != nil {
		return f.fn(ctx, packageId, versionName)
	}
	return 1, nil
}

type fakeVersionEventsTokenRevocationService struct {
	TokenRevocationService
	fn func(ctx context.Context, userId string, issuedAt int64) (bool, error)
}

func (f *fakeVersionEventsTokenRevocationService) IsTokenRevoked(ctx context.Context, userId string, issuedAt int64) (bool, error) {
	if f.fn != nil {
		return f.fn(ctx, userId, issuedAt)
	}
	return false, nil
}

func newTestVersionEventsService() *versionEventsServiceImpl {
	return &versionEventsServiceImpl{
		roleService:            &fakeVersionEventsRoleService{},
		versionService:         &fakeVersionEventsVersionService{},
		tokenRevocationService: &fakeVersionEventsTokenRevocationService{},
		subscribers:            make(map[versionEventsKey]map[chan int]struct{}),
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

func subscriberCount(svc *versionEventsServiceImpl) int {
	svc.mu.Lock()
	defer svc.mu.Unlock()
	total := 0
	for _, subs := range svc.subscribers {
		total += len(subs)
	}
	return total
}

func TestVersionEventsService_DeliversOnlyToMatchingVersion(t *testing.T) {
	svc := newTestVersionEventsService()

	targetKey := versionEventsKey{packageId: "pkg-1", version: "1.0"}
	targetCh, err := svc.register(targetKey)
	if err != nil {
		t.Fatalf("unexpected register error: %v", err)
	}
	defer svc.unsubscribe(targetKey, targetCh)

	otherVerKey := versionEventsKey{packageId: "pkg-1", version: "2.0"}
	otherVersionCh, _ := svc.register(otherVerKey)
	defer svc.unsubscribe(otherVerKey, otherVersionCh)

	otherPkgKey := versionEventsKey{packageId: "pkg-2", version: "1.0"}
	otherPkgCh, _ := svc.register(otherPkgKey)
	defer svc.unsubscribe(otherPkgKey, otherPkgCh)

	svc.listen(olric.DTopicMessage{
		Message: `{"EventId":"evt-1","PackageId":"pkg-1","Version":"1.0","Revision":4}`,
	})

	select {
	case rev := <-targetCh:
		if rev != 4 {
			t.Fatalf("expected revision 4, got %d", rev)
		}
	default:
		t.Fatal("expected target subscriber to receive revision 4")
	}

	select {
	case rev := <-otherVersionCh:
		t.Fatalf("unexpected revision %d delivered to different version", rev)
	default:
	}

	select {
	case rev := <-otherPkgCh:
		t.Fatalf("unexpected revision %d delivered to different package", rev)
	default:
	}
}

func TestVersionEventsService_KeepsGreatestPendingRevision(t *testing.T) {
	svc := newTestVersionEventsService()

	key := versionEventsKey{packageId: "pkg-1", version: "1.0"}
	ch, err := svc.register(key)
	if err != nil {
		t.Fatalf("unexpected register error: %v", err)
	}
	defer svc.unsubscribe(key, ch)

	svc.deliver("pkg-1", "1.0", 3)
	svc.deliver("pkg-1", "1.0", 5)
	svc.deliver("pkg-1", "1.0", 4)

	select {
	case rev := <-ch:
		if rev != 5 {
			t.Fatalf("expected greatest pending revision 5, got %d", rev)
		}
	default:
		t.Fatal("expected pending revision on channel")
	}
}

func TestVersionEventsService_MarkNotReadyClosesRegistryAndUnsubscribeIsSafe(t *testing.T) {
	svc := newTestVersionEventsService()

	key1 := versionEventsKey{packageId: "pkg-1", version: "1.0"}
	key2 := versionEventsKey{packageId: "pkg-2", version: "2.0"}
	ch1, _ := svc.register(key1)
	ch2, _ := svc.register(key2)

	const reason = "cluster membership lost"
	svc.markNotReady(reason)

	var customErr *exception.CustomError
	if err := svc.CheckReady(); !errors.As(err, &customErr) || customErr.Status != http.StatusServiceUnavailable || customErr.Code != exception.VersionEventsNotReady || customErr.Debug != reason {
		t.Fatalf("unexpected CheckReady error: %v", err)
	}
	if _, ok := <-ch1; ok {
		t.Fatal("expected first channel to be closed")
	}
	if _, ok := <-ch2; ok {
		t.Fatal("expected second channel to be closed")
	}

	// Unsubscribing after markNotReady closed the channel must not panic.
	svc.unsubscribe(key1, ch1)
	svc.unsubscribe(key1, ch1)
	svc.unsubscribe(key2, ch2)
}

func TestVersionEventsService_SubscribeWhileNotReadyReturns503(t *testing.T) {
	svc := newTestVersionEventsService()
	svc.notReadyReason = reasonOlricNotStarted

	ch, err := svc.Subscribe(newTestUserContext(context.Background(), 0, 0), "pkg-1", "1.0")
	if ch != nil {
		t.Fatal("expected nil channel when not ready")
	}
	var customErr *exception.CustomError
	if !errors.As(err, &customErr) {
		t.Fatalf("expected *exception.CustomError, got %T (%v)", err, err)
	}
	if customErr.Status != http.StatusServiceUnavailable || customErr.Code != exception.VersionEventsNotReady || customErr.Debug != reasonOlricNotStarted {
		t.Fatalf("unexpected error: %+v", customErr)
	}
	if got := subscriberCount(svc); got != 0 {
		t.Fatalf("expected no subscriptions, got %d", got)
	}
}

func TestVersionEventsService_RevisionDuringInitialReadReachesStream(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		svc := newTestVersionEventsService()
		svc.versionService = &fakeVersionEventsVersionService{
			fn: func(context.Context, string, string) (int, error) {
				if subscriberCount(svc) != 1 {
					t.Error("GetLatestRevision called before registration")
					return 4, nil
				}
				svc.deliver("pkg-1", "1.0", 5)
				return 4, nil
			},
		}

		ctx, cancel := context.WithCancel(context.Background())
		ch, err := svc.Subscribe(newTestUserContext(ctx, 0, 0), "pkg-1", "1.0")
		if err != nil {
			t.Fatalf("unexpected Subscribe error: %v", err)
		}

		if got := <-ch; got != 4 {
			t.Errorf("expected first revision 4, got %d", got)
		}
		synctest.Wait()
		select {
		case got, ok := <-ch:
			if !ok || got != 5 {
				t.Errorf("expected revision 5 after initial read, got %d (ok=%v)", got, ok)
			}
		default:
			t.Error("expected revision 5 to be buffered on stream")
		}

		cancel()
		for range ch {
		}
	})
}

func TestVersionEventsService_IgnoresRepeatedAndLowerRevisions(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		svc := newTestVersionEventsService()
		svc.versionService = &fakeVersionEventsVersionService{
			fn: func(context.Context, string, string) (int, error) { return 4, nil },
		}

		ctx, cancel := context.WithCancel(context.Background())
		ch, err := svc.Subscribe(newTestUserContext(ctx, 0, 0), "pkg-1", "1.0")
		if err != nil {
			t.Fatalf("unexpected Subscribe error: %v", err)
		}

		if got := <-ch; got != 4 {
			t.Errorf("expected first revision 4, got %d", got)
		}

		svc.deliver("pkg-1", "1.0", 4)
		synctest.Wait()
		svc.deliver("pkg-1", "1.0", 3)
		synctest.Wait()
		svc.deliver("pkg-1", "1.0", 6)
		synctest.Wait()

		if got := <-ch; got != 6 {
			t.Errorf("expected revision 6, got %d", got)
		}

		cancel()
		for range ch {
		}
	})
}

func TestVersionEventsService_RevokedJWTEndsStreamWithoutEvent(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		svc := newTestVersionEventsService()
		svc.versionService = &fakeVersionEventsVersionService{
			fn: func(context.Context, string, string) (int, error) { return 4, nil },
		}
		var gotIssuedAt int64
		svc.tokenRevocationService = &fakeVersionEventsTokenRevocationService{
			fn: func(_ context.Context, _ string, issuedAt int64) (bool, error) {
				gotIssuedAt = issuedAt
				return true, nil
			},
		}

		const issuedAt = int64(1700000000)
		exp := time.Now().Add(time.Hour).Unix()
		ch, err := svc.Subscribe(newTestUserContext(context.Background(), exp, issuedAt), "pkg-1", "1.0")
		if err != nil {
			t.Fatalf("unexpected Subscribe error: %v", err)
		}

		if got := <-ch; got != 4 {
			t.Fatalf("expected first revision 4, got %d", got)
		}

		svc.deliver("pkg-1", "1.0", 5)

		if rev, ok := <-ch; ok {
			t.Fatalf("expected stream to close without revision, got %d", rev)
		}
		if gotIssuedAt != issuedAt {
			t.Fatalf("expected issuedAt %d, got %d", issuedAt, gotIssuedAt)
		}
		if got := subscriberCount(svc); got != 0 {
			t.Fatalf("expected no subscriptions, got %d", got)
		}
	})
}

func TestVersionEventsService_LostPermissionEndsStreamWithoutEvent(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		svc := newTestVersionEventsService()
		svc.versionService = &fakeVersionEventsVersionService{
			fn: func(context.Context, string, string) (int, error) { return 4, nil },
		}
		svc.roleService = &fakeVersionEventsRoleService{
			fn: func(context.Context, string) (bool, error) {
				return false, &exception.CustomError{
					Status:  http.StatusNotFound,
					Code:    exception.PackageNotFound,
					Message: exception.PackageNotFoundMsg,
				}
			},
		}

		ch, err := svc.Subscribe(newTestUserContext(context.Background(), 0, 0), "pkg-1", "1.0")
		if err != nil {
			t.Fatalf("unexpected Subscribe error: %v", err)
		}

		if got := <-ch; got != 4 {
			t.Fatalf("expected first revision 4, got %d", got)
		}

		svc.deliver("pkg-1", "1.0", 5)

		if rev, ok := <-ch; ok {
			t.Fatalf("expected stream to close without revision, got %d", rev)
		}
		if got := subscriberCount(svc); got != 0 {
			t.Fatalf("expected no subscriptions, got %d", got)
		}
	})
}

func TestVersionEventsService_EndsAtJWTExpiry(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		svc := newTestVersionEventsService()
		svc.versionService = &fakeVersionEventsVersionService{
			fn: func(context.Context, string, string) (int, error) { return 4, nil },
		}

		start := time.Now()
		exp := start.Add(10 * time.Second).Unix()
		ch, err := svc.Subscribe(newTestUserContext(context.Background(), exp, start.Unix()), "pkg-1", "1.0")
		if err != nil {
			t.Fatalf("unexpected Subscribe error: %v", err)
		}

		if got := <-ch; got != 4 {
			t.Fatalf("expected first revision 4, got %d", got)
		}
		if rev, ok := <-ch; ok {
			t.Fatalf("expected stream to close at JWT expiry, got %d", rev)
		}
		if elapsed := time.Since(start); elapsed != 10*time.Second {
			t.Fatalf("expected stream to end at exactly 10s, lasted %v", elapsed)
		}
		if got := subscriberCount(svc); got != 0 {
			t.Fatalf("expected no subscriptions, got %d", got)
		}
	})
}

func TestVersionEventsService_EndsAtMaxLifetimeWithoutJWT(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		svc := newTestVersionEventsService()
		svc.versionService = &fakeVersionEventsVersionService{
			fn: func(context.Context, string, string) (int, error) { return 4, nil },
		}

		start := time.Now()
		ch, err := svc.Subscribe(newTestUserContext(context.Background(), 0, 0), "pkg-1", "1.0")
		if err != nil {
			t.Fatalf("unexpected Subscribe error: %v", err)
		}

		if got := <-ch; got != 4 {
			t.Fatalf("expected first revision 4, got %d", got)
		}
		if rev, ok := <-ch; ok {
			t.Fatalf("expected stream to close at max lifetime, got %d", rev)
		}
		if elapsed := time.Since(start); elapsed != versionEventsMaxLifetime {
			t.Fatalf("expected stream to end at exactly %v, lasted %v", versionEventsMaxLifetime, elapsed)
		}
		if got := subscriberCount(svc); got != 0 {
			t.Fatalf("expected no subscriptions, got %d", got)
		}
	})
}

func TestVersionEventsService_GetLatestRevisionErrorRemovesSubscription(t *testing.T) {
	svc := newTestVersionEventsService()
	wantErr := &exception.CustomError{
		Status:  http.StatusNotFound,
		Code:    exception.PublishedPackageVersionNotFound,
		Message: exception.PublishedPackageVersionNotFoundMsg,
	}
	svc.versionService = &fakeVersionEventsVersionService{
		fn: func(context.Context, string, string) (int, error) { return 0, wantErr },
	}

	ch, err := svc.Subscribe(newTestUserContext(context.Background(), 0, 0), "pkg-1", "1.0")
	if ch != nil {
		t.Fatal("expected nil channel on error")
	}
	if !errors.Is(err, wantErr) {
		t.Fatalf("expected error %v, got %v", wantErr, err)
	}
	if got := subscriberCount(svc); got != 0 {
		t.Fatalf("expected no subscriptions after error, got %d", got)
	}
}

func TestVersionEventsService_CancelledContextClosesStreamAndRemovesSubscription(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		svc := newTestVersionEventsService()
		svc.versionService = &fakeVersionEventsVersionService{
			fn: func(context.Context, string, string) (int, error) { return 4, nil },
		}

		ctx, cancel := context.WithCancel(context.Background())
		ch, err := svc.Subscribe(newTestUserContext(ctx, 0, 0), "pkg-1", "1.0")
		if err != nil {
			t.Fatalf("unexpected Subscribe error: %v", err)
		}

		if got := <-ch; got != 4 {
			t.Fatalf("expected first revision 4, got %d", got)
		}

		before := time.Now()
		cancel()
		synctest.Wait()

		select {
		case rev, ok := <-ch:
			if ok {
				t.Fatalf("expected stream to close after cancel, got %d", rev)
			}
		default:
			t.Fatal("expected stream to be closed immediately after cancel")
		}
		if elapsed := time.Since(before); elapsed != 0 {
			t.Fatalf("expected immediate close without advancing time, elapsed %v", elapsed)
		}
		if got := subscriberCount(svc); got != 0 {
			t.Fatalf("expected no subscriptions after cancel, got %d", got)
		}
	})
}

func TestVersionEventsService_MarkNotReadyClosesStream(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		svc := newTestVersionEventsService()
		svc.versionService = &fakeVersionEventsVersionService{
			fn: func(context.Context, string, string) (int, error) { return 4, nil },
		}

		ch, err := svc.Subscribe(newTestUserContext(context.Background(), 0, 0), "pkg-1", "1.0")
		if err != nil {
			t.Fatalf("unexpected Subscribe error: %v", err)
		}

		if got := <-ch; got != 4 {
			t.Fatalf("expected first revision 4, got %d", got)
		}

		before := time.Now()
		svc.markNotReady("cluster membership lost")
		synctest.Wait()

		select {
		case rev, ok := <-ch:
			if ok {
				t.Fatalf("expected stream to close after markNotReady, got %d", rev)
			}
		default:
			t.Fatal("expected stream to be closed immediately after markNotReady")
		}
		if elapsed := time.Since(before); elapsed != 0 {
			t.Fatalf("expected immediate close without advancing time, elapsed %v", elapsed)
		}
		if got := subscriberCount(svc); got != 0 {
			t.Fatalf("expected no subscriptions after markNotReady, got %d", got)
		}
	})
}
