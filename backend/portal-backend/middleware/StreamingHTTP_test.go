package midldleware

import (
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestIsVersionEventsRequest(t *testing.T) {
	tests := []struct {
		name   string
		method string
		target string
		want   bool
	}{
		{
			name:   "events route",
			method: http.MethodGet,
			target: "/api/v1/packages/pkg-1/versions/1.0/events",
			want:   true,
		},
		{
			name:   "version with encoded slash",
			method: http.MethodGet,
			target: "/api/v1/packages/pkg-1/versions/1.0%2F2/events",
			want:   true,
		},
		{
			name:   "version with revision suffix",
			method: http.MethodGet,
			target: "/api/v1/packages/pkg-1/versions/1.0@3/events",
			want:   true,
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
		{
			name:   "non-GET method",
			method: http.MethodPost,
			target: "/api/v1/packages/pkg-1/versions/1.0/events",
			want:   false,
		},
	}

	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			req := httptest.NewRequest(tc.method, tc.target, nil)
			if got := isVersionEventsRequest(req); got != tc.want {
				t.Errorf("isVersionEventsRequest(%s %s) = %v, want %v", tc.method, tc.target, got, tc.want)
			}
		})
	}
}
