package main

import (
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/gorilla/mux"
)

func TestRegisterMCPRoutes(t *testing.T) {
	newRouter := func(onMCP func()) *mux.Router {
		r := mux.NewRouter()
		r.SkipClean(true)
		r.UseEncodedPath()
		registerMCPRoutes(r, http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
			onMCP()
			w.WriteHeader(http.StatusAccepted)
		}))
		r.PathPrefix("/api/").HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
			w.WriteHeader(http.StatusMisdirectedRequest)
		})
		return r
	}

	for _, path := range []string{"/api/v1/mcp", "/api/v1/mcp/"} {
		for _, method := range []string{http.MethodPost, http.MethodGet, http.MethodDelete} {
			t.Run(method+" "+path, func(t *testing.T) {
				called := false
				r := newRouter(func() { called = true })

				rec := httptest.NewRecorder()
				r.ServeHTTP(rec, httptest.NewRequest(method, path, nil))

				if !called || rec.Code != http.StatusAccepted {
					t.Fatalf("%s %s: called=%v status=%d, want called=true status=%d", method, path, called, rec.Code, http.StatusAccepted)
				}
			})
		}
	}

	for _, path := range []string{"/api/v1/mcpx", "/api/v1/mcp/unknown"} {
		t.Run("unknown "+path, func(t *testing.T) {
			called := false
			r := newRouter(func() { called = true })

			rec := httptest.NewRecorder()
			r.ServeHTTP(rec, httptest.NewRequest(http.MethodPost, path, nil))

			if called || rec.Code != http.StatusMisdirectedRequest {
				t.Fatalf("POST %s: called=%v status=%d, want called=false status=%d", path, called, rec.Code, http.StatusMisdirectedRequest)
			}
		})
	}
}
