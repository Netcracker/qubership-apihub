package controller

import (
	"bufio"
	"bytes"
	"context"
	"encoding/json"
	"net"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
	"testing/synctest"
	"time"

	"github.com/Netcracker/qubership-apihub/backend/portal-backend/cache"
	"github.com/Netcracker/qubership-apihub/backend/portal-backend/config"
	"github.com/Netcracker/qubership-apihub/backend/portal-backend/exception"
	"github.com/Netcracker/qubership-apihub/backend/portal-backend/responder"
	"github.com/Netcracker/qubership-apihub/backend/portal-backend/service"
	"github.com/Netcracker/qubership-apihub/backend/portal-backend/view"
	"github.com/gorilla/mux"
	"github.com/shaj13/go-guardian/v2/auth"
)

type fakeVersionEventsService struct {
	checkReadyErr   error
	subscribeCh     <-chan int
	subscribeErr    error
	subscribeCalled bool
}

func (f *fakeVersionEventsService) CheckReady() error {
	return f.checkReadyErr
}

func (f *fakeVersionEventsService) Subscribe(context.Context, string, string) (<-chan int, error) {
	f.subscribeCalled = true
	return f.subscribeCh, f.subscribeErr
}

type fakeRoleService struct {
	service.RoleService
}

func (f *fakeRoleService) HasRequiredPermissions(context.Context, string, ...view.RolePermission) (bool, error) {
	return true, nil
}

type fakeVersionService struct {
	service.VersionService
	latestRevision int
}

func (f *fakeVersionService) GetLatestRevision(context.Context, string, string) (int, error) {
	return f.latestRevision, nil
}

type fakeTokenRevocationService struct {
	service.TokenRevocationService
}

func (f *fakeTokenRevocationService) IsTokenRevoked(context.Context, string, int64) (bool, error) {
	return false, nil
}

type fakePackageTransitionHandler struct {
	service.PackageTransitionHandler
}

func (f *fakePackageTransitionHandler) HandleMissingPackageId(context.Context, string) (string, error) {
	return "", nil
}

type streamRecorder struct {
	mu      sync.Mutex
	headers http.Header
	buf     bytes.Buffer
}

func newStreamRecorder() *streamRecorder {
	return &streamRecorder{headers: make(http.Header)}
}

func (s *streamRecorder) Header() http.Header { return s.headers }
func (s *streamRecorder) WriteHeader(int)     {}
func (s *streamRecorder) Flush()              {}

func (s *streamRecorder) Write(p []byte) (int, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.buf.Write(p)
}

func (s *streamRecorder) body() string {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.buf.String()
}

func newAuthenticatedEventsRequest(packageId, version string) *http.Request {
	req := httptest.NewRequest(http.MethodGet, "/api/v1/packages/"+packageId+"/versions/"+version+"/events", nil)
	req = mux.SetURLVars(req, map[string]string{
		"packageId": packageId,
		"version":   version,
	})
	user := auth.NewUserInfo("user-1", "user-1", nil, make(auth.Extensions))
	return auth.RequestWithUser(user, req)
}

func TestVersionEventsController_CheckReadyErrorReturns503WithoutSubscribing(t *testing.T) {
	notReadyErr := &exception.CustomError{
		Status:  http.StatusServiceUnavailable,
		Code:    exception.VersionEventsNotReady,
		Message: exception.VersionEventsNotReadyMsg,
		Debug:   "Olric has not started",
	}
	eventsSvc := &fakeVersionEventsService{checkReadyErr: notReadyErr}
	ctrl := NewVersionEventsController(
		eventsSvc,
		&fakeRoleService{},
		&fakePackageTransitionHandler{},
		responder.NewResponder(true),
	)

	rec := httptest.NewRecorder()
	ctrl.StreamVersionEvents(rec, newAuthenticatedEventsRequest("pkg-1", "1.0"))

	if rec.Code != http.StatusServiceUnavailable {
		t.Fatalf("expected status %d, got %d", http.StatusServiceUnavailable, rec.Code)
	}
	if got := rec.Header().Get("Retry-After"); got != versionEventsRetryAfterSeconds {
		t.Fatalf("expected Retry-After %q, got %q", versionEventsRetryAfterSeconds, got)
	}
	var errResp exception.CustomError
	if err := json.Unmarshal(rec.Body.Bytes(), &errResp); err != nil {
		t.Fatalf("failed to decode error body: %v", err)
	}
	if errResp.Code != exception.VersionEventsNotReady || errResp.Debug != "Olric has not started" {
		t.Fatalf("unexpected error response: %+v", errResp)
	}
	if eventsSvc.subscribeCalled {
		t.Fatal("expected Subscribe not to be called when CheckReady fails")
	}
}

func TestVersionEventsController_SubscribeNotReadyReturns503WithRetryAfter(t *testing.T) {
	notReadyErr := &exception.CustomError{
		Status:  http.StatusServiceUnavailable,
		Code:    exception.VersionEventsNotReady,
		Message: exception.VersionEventsNotReadyMsg,
		Debug:   "cluster membership lost",
	}
	eventsSvc := &fakeVersionEventsService{subscribeErr: notReadyErr}
	ctrl := NewVersionEventsController(
		eventsSvc,
		&fakeRoleService{},
		&fakePackageTransitionHandler{},
		responder.NewResponder(true),
	)

	rec := httptest.NewRecorder()
	ctrl.StreamVersionEvents(rec, newAuthenticatedEventsRequest("pkg-1", "1.0"))

	if rec.Code != http.StatusServiceUnavailable {
		t.Fatalf("expected status %d, got %d", http.StatusServiceUnavailable, rec.Code)
	}
	if got := rec.Header().Get("Retry-After"); got != versionEventsRetryAfterSeconds {
		t.Fatalf("expected Retry-After %q, got %q", versionEventsRetryAfterSeconds, got)
	}
	var errResp exception.CustomError
	if err := json.Unmarshal(rec.Body.Bytes(), &errResp); err != nil {
		t.Fatalf("failed to decode error body: %v", err)
	}
	if errResp.Code != exception.VersionEventsNotReady {
		t.Fatalf("expected code %q, got %q", exception.VersionEventsNotReady, errResp.Code)
	}
}

func TestVersionEventsController_StreamsRevisionsAndEndsOnClose(t *testing.T) {
	ch := make(chan int, 2)
	ch <- 4
	ch <- 5
	close(ch)

	ctrl := NewVersionEventsController(
		&fakeVersionEventsService{subscribeCh: ch},
		&fakeRoleService{},
		&fakePackageTransitionHandler{},
		responder.NewResponder(false),
	)

	rec := httptest.NewRecorder()
	ctrl.StreamVersionEvents(rec, newAuthenticatedEventsRequest("pkg-1", "1.0@2"))

	want := "event: latest-revision\ndata: {\"revision\":4}\n\nevent: latest-revision\ndata: {\"revision\":5}\n\n"
	if got := rec.Body.String(); got != want {
		t.Fatalf("unexpected stream output:\ngot:\n%s\nwant:\n%s", got, want)
	}
	if ct := rec.Header().Get("Content-Type"); ct != "text/event-stream; charset=utf-8" {
		t.Fatalf("unexpected Content-Type %q", ct)
	}
}

func TestVersionEventsController_SendsPingAfter25SecondsWithoutEvent(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		ch := make(chan int, 1)
		ch <- 4

		ctrl := NewVersionEventsController(
			&fakeVersionEventsService{subscribeCh: ch},
			&fakeRoleService{},
			&fakePackageTransitionHandler{},
			responder.NewResponder(false),
		)

		rec := newStreamRecorder()
		done := make(chan struct{})
		go func() {
			defer close(done)
			ctrl.StreamVersionEvents(rec, newAuthenticatedEventsRequest("pkg-1", "1.0"))
		}()

		synctest.Wait()
		time.Sleep(10 * time.Second)
		ch <- 5
		synctest.Wait()

		time.Sleep(versionEventsKeepAlive - time.Second)
		synctest.Wait()
		if strings.Contains(rec.body(), ": ping") {
			t.Errorf("unexpected early ping before %v of silence:\n%s", versionEventsKeepAlive, rec.body())
		}

		time.Sleep(time.Second)
		synctest.Wait()
		want := "event: latest-revision\ndata: {\"revision\":4}\n\nevent: latest-revision\ndata: {\"revision\":5}\n\n: ping\n\n"
		if got := rec.body(); got != want {
			t.Errorf("unexpected stream output:\ngot:\n%s\nwant:\n%s", got, want)
		}

		close(ch)
		<-done
	})
}

func getFreePort(t *testing.T) int {
	t.Helper()
	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatalf("failed to allocate free port: %v", err)
	}
	defer ln.Close()
	return ln.Addr().(*net.TCPAddr).Port
}

func readSSEBlock(t *testing.T, reader *bufio.Reader) string {
	t.Helper()
	var lines []string
	for {
		line, err := reader.ReadString('\n')
		if err != nil {
			t.Fatalf("failed to read SSE line: %v", err)
		}
		if line == "\n" {
			return strings.Join(lines, "")
		}
		lines = append(lines, line)
	}
}

func TestVersionEventsController_EndToEndWithEmbeddedOlric(t *testing.T) {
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
		t.Fatalf("failed to start embedded Olric: %v", err)
	}
	defer func() {
		shutdownCtx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		_ = olricProvider.Shutdown(shutdownCtx)
	}()

	publishSvc := service.NewPublishNotificationService(olricProvider)
	eventsSvc := service.NewVersionEventsService(
		olricProvider,
		&fakeRoleService{},
		&fakeVersionService{latestRevision: 1},
		&fakeTokenRevocationService{},
	)

	deadline := time.Now().Add(15 * time.Second)
	for err := eventsSvc.CheckReady(); err != nil; err = eventsSvc.CheckReady() {
		if time.Now().After(deadline) {
			t.Fatalf("version events service did not become ready: %v", err)
		}
		time.Sleep(25 * time.Millisecond)
	}

	ctrl := NewVersionEventsController(
		eventsSvc,
		&fakeRoleService{},
		&fakePackageTransitionHandler{},
		responder.NewResponder(true),
	)

	router := mux.NewRouter().UseEncodedPath()
	router.HandleFunc("/api/v1/packages/{packageId}/versions/{version}/events", func(w http.ResponseWriter, r *http.Request) {
		user := auth.NewUserInfo("user-1", "user-1", nil, make(auth.Extensions))
		ctrl.StreamVersionEvents(w, auth.RequestWithUser(user, r))
	}).Methods(http.MethodGet)

	srv := httptest.NewServer(router)
	defer srv.Close()

	reqCtx, cancel := context.WithTimeout(context.Background(), 15*time.Second)
	defer cancel()

	req, err := http.NewRequestWithContext(reqCtx, http.MethodGet, srv.URL+"/api/v1/packages/pkg-1/versions/1.0/events", nil)
	if err != nil {
		t.Fatalf("failed to build request: %v", err)
	}
	resp, err := srv.Client().Do(req)
	if err != nil {
		t.Fatalf("failed to open events stream: %v", err)
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		t.Fatalf("expected status %d, got %d", http.StatusOK, resp.StatusCode)
	}

	reader := bufio.NewReader(resp.Body)
	first := readSSEBlock(t, reader)
	wantFirst := "event: latest-revision\ndata: {\"revision\":1}\n"
	if first != wantFirst {
		t.Fatalf("unexpected first event:\ngot:\n%s\nwant:\n%s", first, wantFirst)
	}

	publishSvc.SendNotification("pkg-1", "1.0", 2)

	second := readSSEBlock(t, reader)
	wantSecond := "event: latest-revision\ndata: {\"revision\":2}\n"
	if second != wantSecond {
		t.Fatalf("unexpected published event:\ngot:\n%s\nwant:\n%s", second, wantSecond)
	}

	cancel()
}
