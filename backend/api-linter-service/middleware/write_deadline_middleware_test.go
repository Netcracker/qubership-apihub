package midldleware

import (
	"net/http"
	"net/http/httptest"
	"testing"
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
		{path: "/api/v1/linters", want: false},
	}

	for _, tc := range tests {
		t.Run(tc.path, func(t *testing.T) {
			if got := IsMCPPath(tc.path); got != tc.want {
				t.Fatalf("IsMCPPath(%q) = %v, want %v", tc.path, got, tc.want)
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
		{path: "/api/v1/linters", wantWrapped: true},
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
