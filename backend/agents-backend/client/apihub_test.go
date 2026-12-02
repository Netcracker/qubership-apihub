package client

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/Netcracker/qubership-apihub/backend/agents-backend/view"
	"gopkg.in/resty.v1"
)

func newTestApihubClient(t *testing.T, status int) (apihubClientImpl, func()) {
	t.Helper()
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(status)
		fmt.Fprint(w, "{}")
	}))
	return apihubClientImpl{apihubUrl: srv.URL, client: resty.New()}, srv.Close
}

// Regression for issue #1027: a non-200 answer that is not an explicit
// not-found or unauthorized used to end in `return nil, err` with a nil error,
// silently returning (nil, nil), so APIHUB failures read as invalid credentials.
func TestGetApiKeyByKeyNon200Statuses(t *testing.T) {
	cases := []struct {
		name    string
		status  int
		wantNil bool
		wantErr bool
	}{
		{name: "not found means unknown key", status: http.StatusNotFound, wantNil: true},
		{name: "unauthorized means invalid key", status: http.StatusUnauthorized, wantNil: true},
		{name: "forbidden means invalid key", status: http.StatusForbidden, wantNil: true},
		{name: "internal server error is an error", status: http.StatusInternalServerError, wantErr: true},
		{name: "service unavailable is an error", status: http.StatusServiceUnavailable, wantErr: true},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			c, closeSrv := newTestApihubClient(t, tc.status)
			defer closeSrv()

			apiKey, err := c.GetApiKeyByKey(context.Background(), "key")
			if tc.wantErr && err == nil {
				t.Fatalf("err = nil, want an error carrying status %d", tc.status)
			}
			if !tc.wantErr && err != nil {
				t.Fatalf("err = %v, want nil", err)
			}
			if tc.wantNil && apiKey != nil {
				t.Fatalf("apiKey = %+v, want nil", apiKey)
			}
		})
	}
}

func TestGetApiKeyByKeySuccess(t *testing.T) {
	c, closeSrv := newTestApihubClient(t, http.StatusOK)
	defer closeSrv()

	apiKey, err := c.GetApiKeyByKey(context.Background(), "key")
	if err != nil {
		t.Fatalf("err = %v, want nil", err)
	}
	if apiKey == nil {
		t.Fatal("apiKey = nil, want a parsed view")
	}
}

// Regression for issue #1027: same accidental (nil, nil) pattern as
// GetApiKeyByKey; 404 and 401/403 keep the documented (nil, nil) contract.
func TestGetPatByPATNon200Statuses(t *testing.T) {
	cases := []struct {
		name    string
		status  int
		wantNil bool
		wantErr bool
	}{
		{name: "not found means unknown token", status: http.StatusNotFound, wantNil: true},
		{name: "unauthorized means rejected token", status: http.StatusUnauthorized, wantNil: true},
		{name: "forbidden means rejected token", status: http.StatusForbidden, wantNil: true},
		{name: "internal server error is an error", status: http.StatusInternalServerError, wantErr: true},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			c, closeSrv := newTestApihubClient(t, tc.status)
			defer closeSrv()

			pat, err := c.GetPatByPAT(context.Background(), "token")
			if tc.wantErr && err == nil {
				t.Fatalf("err = nil, want an error carrying status %d", tc.status)
			}
			if !tc.wantErr && err != nil {
				t.Fatalf("err = %v, want nil", err)
			}
			if tc.wantNil && pat != nil {
				t.Fatalf("pat = %+v, want nil", pat)
			}
		})
	}
}

func TestCheckAuthTokenNon200Statuses(t *testing.T) {
	cases := []struct {
		name    string
		status  int
		wantOk  bool
		wantErr bool
	}{
		{name: "unauthorized token is not authenticated", status: http.StatusUnauthorized},
		{name: "forbidden token is not authenticated", status: http.StatusForbidden},
		{name: "internal server error is an error", status: http.StatusInternalServerError, wantErr: true},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			c, closeSrv := newTestApihubClient(t, tc.status)
			defer closeSrv()

			ok, err := c.CheckAuthToken(context.Background(), "token")
			if tc.wantErr && err == nil {
				t.Fatalf("err = nil, want an error carrying status %d", tc.status)
			}
			if !tc.wantErr && err != nil {
				t.Fatalf("err = %v, want nil", err)
			}
			if !tc.wantErr && ok {
				t.Fatalf("ok = true, want false")
			}
		})
	}
}

// A transport failure in GetPackages is returned as an error, not as an empty
// result.
func TestGetPackagesTransportError(t *testing.T) {
	c, closeSrv := newTestApihubClient(t, http.StatusOK)
	closeSrv()

	_, err := c.GetPackages(context.Background(), view.PackagesSearchReq{})
	if err == nil {
		t.Fatal("err = nil, want a transport error")
	}
}

func TestCreatePackage(t *testing.T) {
	const packagesPath = "/api/v2/packages"
	const packageID = "target.source.existing-group"
	const packageBody = `{"packageId":"` + packageID + `"}`
	const conflictBody = `{"status":409,"code":"1701","params":{"id":"` + packageID + `"}}`
	const missingConflictID = "creation conflict response has no package id"
	const serverError = "status code 500"
	const authError = "No access to Apihub"
	pkg := view.PackageCreateRequest{
		ParentId: "target.source",
		Alias:    "group",
		Kind:     string(view.KindGroup),
		Name:     "Copied group",
	}
	cases := []struct {
		name         string
		createStatus int
		createBody   string
		lookupStatus int
		lookupBody   string
		wantErr      string
	}{
		{name: "created", createStatus: http.StatusCreated},
		{name: "conflict uses response id for existing package", createStatus: http.StatusConflict, createBody: conflictBody, lookupStatus: http.StatusOK, lookupBody: packageBody},
		{name: "conflict with missing package", createStatus: http.StatusConflict, createBody: conflictBody, lookupStatus: http.StatusNotFound, wantErr: "not found"},
		{name: "conflict with lookup failure", createStatus: http.StatusConflict, createBody: conflictBody, lookupStatus: http.StatusInternalServerError, wantErr: serverError},
		{name: "conflict with unauthorized lookup", createStatus: http.StatusConflict, createBody: conflictBody, lookupStatus: http.StatusUnauthorized, wantErr: authError},
		{name: "conflict with invalid lookup response", createStatus: http.StatusConflict, createBody: conflictBody, lookupStatus: http.StatusOK, lookupBody: `{`, wantErr: "unexpected end of JSON input"},
		{name: "conflict with invalid response", createStatus: http.StatusConflict, createBody: `{`, wantErr: "unexpected end of JSON input"},
		{name: "conflict without params", createStatus: http.StatusConflict, createBody: `{}`, wantErr: missingConflictID},
		{name: "conflict without id", createStatus: http.StatusConflict, createBody: `{"params":{}}`, wantErr: missingConflictID},
		{name: "conflict with empty id", createStatus: http.StatusConflict, createBody: `{"params":{"id":""}}`, wantErr: missingConflictID},
		{name: "conflict with non-string id", createStatus: http.StatusConflict, createBody: `{"params":{"id":true}}`, wantErr: missingConflictID},
		{name: "bad request remains an error", createStatus: http.StatusBadRequest, wantErr: "status code 400"},
		{name: "server failure remains an error", createStatus: http.StatusInternalServerError, wantErr: serverError},
		{name: "unauthorized remains an error", createStatus: http.StatusUnauthorized, wantErr: authError},
		{name: "forbidden remains an error", createStatus: http.StatusForbidden, wantErr: authError},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			var posted, fetched bool
			srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				switch r.Method {
				case http.MethodPost:
					if r.URL.Path != packagesPath || posted || fetched {
						t.Errorf("unexpected creation request: %s %s", r.Method, r.URL.Path)
					}
					posted = true
					var body view.PackageCreateRequest
					if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
						t.Errorf("decode creation request: %v", err)
					} else if body != pkg {
						t.Errorf("creation request = %+v, want %+v", body, pkg)
					}
					w.WriteHeader(tc.createStatus)
					if tc.createBody != "" {
						fmt.Fprint(w, tc.createBody)
					} else {
						fmt.Fprint(w, packageBody)
					}
				case http.MethodGet:
					if r.URL.Path != packagesPath+"/"+packageID || !posted || fetched || tc.lookupStatus == 0 {
						t.Errorf("unexpected lookup request: %s %s", r.Method, r.URL.Path)
						w.WriteHeader(http.StatusInternalServerError)
						return
					}
					fetched = true
					w.WriteHeader(tc.lookupStatus)
					fmt.Fprint(w, tc.lookupBody)
				default:
					t.Errorf("unexpected request: %s %s", r.Method, r.URL.Path)
					w.WriteHeader(http.StatusMethodNotAllowed)
				}
			}))
			defer srv.Close()
			c := apihubClientImpl{apihubUrl: srv.URL, client: resty.New()}

			id, err := c.CreatePackage(context.Background(), pkg)
			if tc.wantErr != "" {
				if err == nil || !strings.Contains(err.Error(), tc.wantErr) {
					t.Fatalf("err = %v, want an error containing %q", err, tc.wantErr)
				}
				if id != "" {
					t.Errorf("id = %q, want empty on failure", id)
				}
			} else {
				if err != nil {
					t.Fatalf("err = %v, want nil", err)
				}
				if id != packageID {
					t.Errorf("id = %q, want %q", id, packageID)
				}
			}
			if !posted {
				t.Error("creation request was not sent")
			}
			if wantLookup := tc.lookupStatus != 0; fetched != wantLookup {
				t.Errorf("lookup sent = %t, want %t", fetched, wantLookup)
			}
		})
	}
}
