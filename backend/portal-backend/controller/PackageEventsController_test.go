package controller

import (
	"bufio"
	"context"
	"encoding/json"
	"errors"
	"io"
	"net"
	"net/http"
	"net/http/httptest"
	"strconv"
	"strings"
	"testing"
	"testing/synctest"
	"time"

	"github.com/Netcracker/qubership-apihub/backend/portal-backend/cache"
	"github.com/Netcracker/qubership-apihub/backend/portal-backend/config"
	"github.com/Netcracker/qubership-apihub/backend/portal-backend/exception"
	"github.com/Netcracker/qubership-apihub/backend/portal-backend/repository"
	"github.com/Netcracker/qubership-apihub/backend/portal-backend/responder"
	"github.com/Netcracker/qubership-apihub/backend/portal-backend/secctx"
	"github.com/Netcracker/qubership-apihub/backend/portal-backend/service"
	"github.com/Netcracker/qubership-apihub/backend/portal-backend/view"
	"github.com/gorilla/mux"
	"github.com/shaj13/go-guardian/v2/auth"
)

type fakePackageEventsService struct {
	subscribeCh     <-chan service.PackageEvent
	subscribeErr    error
	subscribeCalled bool
}

func (f *fakePackageEventsService) Subscribe(context.Context, string) (<-chan service.PackageEvent, error) {
	f.subscribeCalled = true
	return f.subscribeCh, f.subscribeErr
}

type fakeRoleService struct {
	service.RoleService
	fn func(ctx context.Context, packageId string) (bool, error)
}

func (f *fakeRoleService) HasRequiredPermissions(ctx context.Context, packageId string, _ ...view.RolePermission) (bool, error) {
	if f.fn != nil {
		return f.fn(ctx, packageId)
	}
	return true, nil
}

type fakePackageService struct {
	service.PackageService
	exists bool
}

func (f *fakePackageService) PackageExists(context.Context, string) (bool, error) {
	return f.exists, nil
}

type fakeTokenRevocationService struct {
	service.TokenRevocationService
}

func (f *fakeTokenRevocationService) IsTokenRevoked(context.Context, string, int64) (bool, error) {
	return false, nil
}

type fakeRoleRepository struct {
	repository.RoleRepository
}

func (f *fakeRoleRepository) FilterPrincipalsByPackageReadAccess(_ context.Context, _ string, principalIds []string) ([]string, error) {
	return principalIds, nil
}

type fakePatRepository struct {
	repository.PersonalAccessTokenRepository
}

func (f *fakePatRepository) FilterActivePATs(_ context.Context, tokenHashes []string) ([]string, error) {
	return tokenHashes, nil
}

type fakePackageTransitionHandler struct {
	service.PackageTransitionHandler
	newPackageId string
}

func (f *fakePackageTransitionHandler) HandleMissingPackageId(context.Context, string) (string, error) {
	return f.newPackageId, nil
}

func newTestPackageEventsRequest(packageId string) *http.Request {
	req := httptest.NewRequest(http.MethodGet, "/api/v1/packages/"+packageId+"/events", nil)
	req = mux.SetURLVars(req, map[string]string{"packageId": packageId})
	user := auth.NewUserInfo("user-1", "user-1", nil, make(auth.Extensions))
	return auth.RequestWithUser(user, req)
}

func newTestEventsController(eventsSvc service.PackageEventsService) PackageEventsController {
	return NewPackageEventsController(
		eventsSvc,
		&fakeRoleService{},
		&fakePackageTransitionHandler{},
		responder.NewResponder(false),
	)
}

func TestPackageEventsController_ErrorsBeforeStream(t *testing.T) {
	notFoundErr := &exception.CustomError{
		Status:  http.StatusNotFound,
		Code:    exception.PackageNotFound,
		Message: exception.PackageNotFoundMsg,
	}

	tests := []struct {
		name              string
		packageId         string
		roleFn            func(context.Context, string) (bool, error)
		subscribeErr      error
		movedTo           string
		wantSubscribeCall bool
		wantStatus        int
		wantCode          string
		wantLocation      string
	}{
		{
			name:              "403 insufficient privileges",
			packageId:         "pkg-1",
			roleFn:            func(context.Context, string) (bool, error) { return false, nil },
			wantSubscribeCall: false,
			wantStatus:        http.StatusForbidden,
			wantCode:          exception.InsufficientPrivileges,
		},
		{
			name:              "404 package not found from service",
			packageId:         "missing-pkg",
			subscribeErr:      notFoundErr,
			wantSubscribeCall: true,
			wantStatus:        http.StatusNotFound,
			wantCode:          exception.PackageNotFound,
		},
		{
			name:              "301 moved package from service error",
			packageId:         "old-pkg",
			subscribeErr:      notFoundErr,
			movedTo:           "new-pkg",
			wantSubscribeCall: true,
			wantStatus:        http.StatusMovedPermanently,
			wantLocation:      "/api/v1/packages/new-pkg/events",
		},
	}

	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			eventsSvc := &fakePackageEventsService{subscribeErr: tc.subscribeErr}
			ctrl := NewPackageEventsController(
				eventsSvc,
				&fakeRoleService{fn: tc.roleFn},
				&fakePackageTransitionHandler{newPackageId: tc.movedTo},
				responder.NewResponder(false),
			)

			rec := httptest.NewRecorder()
			ctrl.StreamPackageEvents(rec, newTestPackageEventsRequest(tc.packageId))

			if rec.Code != tc.wantStatus {
				t.Fatalf("status = %d, want %d", rec.Code, tc.wantStatus)
			}
			if eventsSvc.subscribeCalled != tc.wantSubscribeCall {
				t.Fatalf("subscribeCalled = %v, want %v", eventsSvc.subscribeCalled, tc.wantSubscribeCall)
			}
			if tc.wantCode != "" {
				var errResp exception.CustomError
				if err := json.Unmarshal(rec.Body.Bytes(), &errResp); err != nil {
					t.Fatalf("decode error body: %v", err)
				}
				if errResp.Code != tc.wantCode {
					t.Fatalf("error code = %q, want %q", errResp.Code, tc.wantCode)
				}
			}
			if tc.wantLocation != "" {
				if got := rec.Header().Get("Location"); got != tc.wantLocation {
					t.Fatalf("Location = %q, want %q", got, tc.wantLocation)
				}
			}
		})
	}
}

func TestPackageEventsController_StreamsEventsHeadersAndKeepAlive(t *testing.T) {
	t.Run("early 200 and headers without initial event", func(t *testing.T) {
		synctest.Test(t, func(t *testing.T) {
			ch := make(chan service.PackageEvent)
			rec := httptest.NewRecorder()
			done := make(chan struct{})
			go func() {
				defer close(done)
				newTestEventsController(&fakePackageEventsService{subscribeCh: ch}).StreamPackageEvents(
					rec, newTestPackageEventsRequest("pkg-1"),
				)
			}()

			synctest.Wait()
			if rec.Code != http.StatusOK || !rec.Flushed || rec.Body.Len() != 0 {
				t.Errorf("early stream state: status=%d flushed=%v body=%q", rec.Code, rec.Flushed, rec.Body.String())
			}
			for header, want := range map[string]string{
				"Content-Type":      "text/event-stream; charset=utf-8",
				"Cache-Control":     "no-cache",
				"Connection":        "keep-alive",
				"X-Accel-Buffering": "no",
			} {
				if got := rec.Header().Get(header); got != want {
					t.Errorf("header %s = %q, want %q", header, got, want)
				}
			}

			close(ch)
			<-done
		})
	})

	const wantEvents = "event: new-version\ndata: {\"version\":\"2026.4\",\"revision\":1,\"status\":\"draft\"}\n\n" +
		"event: new-revision\ndata: {\"version\":\"2026.3\",\"revision\":4,\"status\":\"release\"}\n\n"

	keepAliveCases := []struct {
		name      string
		idleAfter time.Duration
		wantBody  string
	}{
		{
			name:      "no ping before 25s of silence after event",
			idleAfter: packageEventsKeepAlive - time.Second,
			wantBody:  wantEvents,
		},
		{
			name:      "ping after 25s of silence",
			idleAfter: packageEventsKeepAlive,
			wantBody:  wantEvents + ": ping\n\n",
		},
	}

	for _, tc := range keepAliveCases {
		t.Run(tc.name, func(t *testing.T) {
			synctest.Test(t, func(t *testing.T) {
				ch := make(chan service.PackageEvent)
				rec := httptest.NewRecorder()
				done := make(chan struct{})
				go func() {
					defer close(done)
					newTestEventsController(&fakePackageEventsService{subscribeCh: ch}).StreamPackageEvents(
						rec, newTestPackageEventsRequest("pkg-1"),
					)
				}()

				synctest.Wait()
				ch <- service.PackageEvent{
					EventName: "new-version",
					Data:      view.PackageVersionPublishedEvent{Version: "2026.4", Revision: 1, Status: "draft"},
				}
				time.Sleep(10 * time.Second)
				ch <- service.PackageEvent{
					EventName: "new-revision",
					Data:      view.PackageVersionPublishedEvent{Version: "2026.3", Revision: 4, Status: "release"},
				}
				synctest.Wait()

				time.Sleep(tc.idleAfter)
				synctest.Wait()
				close(ch)
				<-done

				if got := rec.Body.String(); got != tc.wantBody {
					t.Fatalf("stream output:\ngot:\n%s\nwant:\n%s", got, tc.wantBody)
				}
			})
		})
	}
}

func getFreePort(t *testing.T) int {
	t.Helper()
	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatalf("allocate free port: %v", err)
	}
	defer ln.Close()
	return ln.Addr().(*net.TCPAddr).Port
}

func readSSEBlock(reader *bufio.Reader) (string, error) {
	var lines []string
	for {
		line, err := reader.ReadString('\n')
		if err != nil {
			return "", err
		}
		if line == "\n" {
			return strings.Join(lines, ""), nil
		}
		lines = append(lines, line)
	}
}

func TestPackageEventsController_EndToEndWithEmbeddedOlric(t *testing.T) {
	bindPort := getFreePort(t)
	memberlistPort := getFreePort(t)
	for memberlistPort == bindPort {
		memberlistPort = getFreePort(t)
	}

	olricProvider, err := cache.NewOlricProvider(config.OlricConfig{
		DiscoveryMode:  "local",
		BindPort:       bindPort,
		MemberlistPort: memberlistPort,
	})
	if err != nil {
		t.Fatalf("start embedded Olric: %v", err)
	}
	defer func() {
		shutdownCtx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		_ = olricProvider.Shutdown(shutdownCtx)
	}()

	notifSvc := service.NewPackageNotificationService(olricProvider)
	eventsSvc := service.NewPackageEventsService(
		olricProvider,
		&fakePackageService{exists: true},
		&fakeRoleRepository{},
		&fakePatRepository{},
		&fakeTokenRevocationService{},
	)
	ctrl := newTestEventsController(eventsSvc)

	router := mux.NewRouter().UseEncodedPath()
	router.HandleFunc("/api/v1/packages/{packageId}/events", func(w http.ResponseWriter, r *http.Request) {
		ext := make(auth.Extensions)
		ext.Set(secctx.TokenExpiresAtExt, strconv.FormatInt(time.Now().Add(time.Hour).Unix(), 10))
		user := auth.NewUserInfo("user-1", "user-1", nil, ext)
		ctrl.StreamPackageEvents(w, auth.RequestWithUser(user, r))
	}).Methods(http.MethodGet)

	srv := httptest.NewServer(router)
	defer srv.Close()

	reqCtx, cancel := context.WithTimeout(context.Background(), 15*time.Second)
	defer cancel()

	req, err := http.NewRequestWithContext(reqCtx, http.MethodGet, srv.URL+"/api/v1/packages/pkg-1/events", nil)
	if err != nil {
		t.Fatalf("build request: %v", err)
	}
	resp, err := srv.Client().Do(req)
	if err != nil {
		t.Fatalf("open stream: %v", err)
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		t.Fatalf("status = %d, want %d", resp.StatusCode, http.StatusOK)
	}
	if ct := resp.Header.Get("Content-Type"); ct != "text/event-stream; charset=utf-8" {
		t.Fatalf("Content-Type = %q", ct)
	}

	reader := bufio.NewReader(resp.Body)
	received := make(chan string, 1)
	readErr := make(chan error, 1)
	go func() {
		block, err := readSSEBlock(reader)
		if err != nil {
			readErr <- err
			return
		}
		received <- block
	}()

	select {
	case block := <-received:
		t.Fatalf("expected no initial event, got:\n%s", block)
	case err := <-readErr:
		t.Fatalf("read error before publish: %v", err)
	case <-time.After(50 * time.Millisecond):
	}

	// Listener registration runs asynchronously after startup, so retry publishing until the first event arrives.
	var first string
	const maxPublishAttempts = 40
	for attempt := 0; attempt < maxPublishAttempts && first == ""; attempt++ {
		if err := notifSvc.SendVersionPublishedNotification(reqCtx, "pkg-1", "2026.4", 1, string(view.Draft), "user-2"); err != nil {
			t.Fatalf("SendVersionPublishedNotification failed: %v", err)
		}
		select {
		case first = <-received:
		case err := <-readErr:
			t.Fatalf("read SSE block: %v", err)
		case <-time.After(100 * time.Millisecond):
		}
	}
	wantFirst := "event: new-version\ndata: {\"version\":\"2026.4\",\"revision\":1,\"status\":\"draft\"}\n"
	if first != wantFirst {
		t.Fatalf("first event:\ngot:\n%s\nwant:\n%s", first, wantFirst)
	}

	if err := notifSvc.SendVersionPublishedNotification(reqCtx, "pkg-1", "2026.4", 2, string(view.Draft), "user-1"); err != nil {
		t.Fatalf("SendVersionPublishedNotification for revision 2 failed: %v", err)
	}
	if err := notifSvc.SendVersionPublishedNotification(reqCtx, "pkg-1", "2026.4", 3, string(view.Release), "user-2"); err != nil {
		t.Fatalf("SendVersionPublishedNotification for revision 3 failed: %v", err)
	}
	var second string
	for {
		block, err := readSSEBlock(reader)
		if err != nil {
			t.Fatalf("read second SSE block: %v", err)
		}
		if block != wantFirst {
			second = block
			break
		}
	}
	wantSecond := "event: new-revision\ndata: {\"version\":\"2026.4\",\"revision\":3,\"status\":\"release\"}\n"
	if second != wantSecond {
		t.Fatalf("second event:\ngot:\n%s\nwant:\n%s", second, wantSecond)
	}

	// PackageEventsService registers the package-lifecycle listener before version-published, so it is ready here.
	notifSvc.SendPackageLifecycleNotification("pkg-1", view.PackageMoved)
	if block, err := readSSEBlock(reader); !errors.Is(err, io.EOF) {
		t.Fatalf("expected EOF after package moved, got block=%q err=%v", block, err)
	}

	cancel()
}
