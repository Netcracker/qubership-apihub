package midldleware

import (
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestIsPackageEventsRequest(t *testing.T) {
	tests := []struct {
		name   string
		method string
		target string
		want   bool
	}{
		{
			name:   "events route",
			method: http.MethodGet,
			target: "/api/v1/packages/pkg-1/events",
			want:   true,
		},
		{
			name:   "package ID with encoded character",
			method: http.MethodGet,
			target: "/api/v1/packages/pkg%2F1/events",
			want:   true,
		},
		{
			name:   "non-GET method",
			method: http.MethodPost,
			target: "/api/v1/packages/pkg-1/events",
			want:   false,
		},
		{
			name:   "DDL entity named events",
			method: http.MethodGet,
			target: "/api/v1/packages/pkg-1/versions/1.0/ddl/entities/events",
			want:   false,
		},
		{
			name:   "DDL group named events",
			method: http.MethodGet,
			target: "/api/v1/packages/pkg-1/versions/1.0/ddl/groups/events",
			want:   false,
		},
	}

	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			req := httptest.NewRequest(tc.method, tc.target, nil)
			if got := isPackageEventsRequest(req); got != tc.want {
				t.Errorf("isPackageEventsRequest(%s %s) = %v, want %v", tc.method, tc.target, got, tc.want)
			}
		})
	}
}
