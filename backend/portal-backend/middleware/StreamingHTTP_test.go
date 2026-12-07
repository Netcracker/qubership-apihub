package midldleware

import (
	"net/http"
	"net/http/httptest"
	"testing"
	"time"
)

func TestIsMCPPath(t *testing.T) {
	tests := []struct {
		path string
		want bool
	}{
		{path: "/api/v1/mcp", want: true},
		{path: "/api/v1/mcp/", want: true},
		{path: "/api/v1/mcp/sse", want: true},
		{path: "/api/v1/mcpx", want: false},
		{path: "/api/v1/packages", want: false},
		{path: "/mcp", want: false},
	}

	for _, tc := range tests {
		t.Run(tc.path, func(t *testing.T) {
			if got := isMCPPath(tc.path); got != tc.want {
				t.Fatalf("isMCPPath(%q) = %v, want %v", tc.path, got, tc.want)
			}
		})
	}
}

func TestNewSelectiveCompressionHandler_MCPPaths(t *testing.T) {
	tests := []struct {
		path         string
		wantBypassed bool
	}{
		{path: "/api/v1/mcp", wantBypassed: true},
		{path: "/api/v1/mcp/", wantBypassed: true},
		{path: "/api/v1/mcpx", wantBypassed: false},
		{path: "/api/v1/packages", wantBypassed: false},
	}

	for _, tc := range tests {
		t.Run(tc.path, func(t *testing.T) {
			var bypassed bool
			corsOnly := http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
				bypassed = true
				w.WriteHeader(http.StatusOK)
			})
			corsWithCompression := http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
				bypassed = false
				w.WriteHeader(http.StatusOK)
			})

			h := NewSelectiveCompressionHandler(corsOnly, corsWithCompression)
			h.ServeHTTP(httptest.NewRecorder(), httptest.NewRequest(http.MethodPost, tc.path, nil))

			if bypassed != tc.wantBypassed {
				t.Fatalf("NewSelectiveCompressionHandler(%q) bypassed compression = %v, want %v", tc.path, bypassed, tc.wantBypassed)
			}
		})
	}
}

func TestRequestTimeoutMiddleware_MCPPaths(t *testing.T) {
	tests := []struct {
		path         string
		wantDeadline bool
	}{
		{path: "/api/v1/mcp", wantDeadline: false},
		{path: "/api/v1/mcp/", wantDeadline: false},
		{path: "/api/v1/mcpx", wantDeadline: true},
		{path: "/api/v1/packages", wantDeadline: true},
	}

	for _, tc := range tests {
		t.Run(tc.path, func(t *testing.T) {
			var hasDeadline bool
			h := RequestTimeoutMiddleware(time.Second)(http.HandlerFunc(func(_ http.ResponseWriter, r *http.Request) {
				_, hasDeadline = r.Context().Deadline()
			}))

			h.ServeHTTP(httptest.NewRecorder(), httptest.NewRequest(http.MethodPost, tc.path, nil))

			if hasDeadline != tc.wantDeadline {
				t.Fatalf("RequestTimeoutMiddleware(%q) hasDeadline = %v, want %v", tc.path, hasDeadline, tc.wantDeadline)
			}
		})
	}
}

func TestWriteDeadlineMiddleware_MCPPaths(t *testing.T) {
	tests := []struct {
		path        string
		wantWrapped bool
	}{
		{path: "/api/v1/mcp", wantWrapped: false},
		{path: "/api/v1/mcp/", wantWrapped: false},
		{path: "/api/v1/mcpx", wantWrapped: true},
		{path: "/api/v1/packages", wantWrapped: true},
	}

	for _, tc := range tests {
		t.Run(tc.path, func(t *testing.T) {
			var wrapped bool
			h := WriteDeadlineMiddleware(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
				_, wrapped = w.(*deadlineResponseWriter)
			}))

			h.ServeHTTP(httptest.NewRecorder(), httptest.NewRequest(http.MethodPost, tc.path, nil))

			if wrapped != tc.wantWrapped {
				t.Fatalf("WriteDeadlineMiddleware(%q) wrapped = %v, want %v", tc.path, wrapped, tc.wantWrapped)
			}
		})
	}
}
