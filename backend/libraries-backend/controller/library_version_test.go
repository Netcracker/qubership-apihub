package controller

import (
	"context"
	"net/http"
	"net/http/httptest"
	"reflect"
	"testing"

	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/entity"
	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/repository"
	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/responder"
	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/service"
	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/view"
	"github.com/gorilla/mux"
	"github.com/shaj13/go-guardian/v2/auth"
)

type listVersionsLibraryService struct {
	service.LibraryService
}

func (listVersionsLibraryService) Get(_ context.Context, id string) (*view.Library, error) {
	return &view.Library{LibraryId: id}, nil
}

type listVersionsAuthorization struct {
	service.AuthorizationService
}

func (listVersionsAuthorization) HasPermission(context.Context, view.CatalogItem, view.RolePermission) (bool, error) {
	return true, nil
}

type listVersionsRepository struct {
	repository.LibraryVersionRepository
	requests []view.LibraryVersionListReq
}

func (r *listVersionsRepository) List(_ context.Context, _ string, req view.LibraryVersionListReq) ([]entity.LibraryVersionEntity, error) {
	r.requests = append(r.requests, req)
	return nil, nil
}

func TestGetLibraryVersionsQuery(t *testing.T) {
	tests := []struct {
		name, query string
		want        view.LibraryVersionListReq
	}{
		{
			name: "defaults",
			want: view.LibraryVersionListReq{
				Status: []view.VersionStatus{}, SortBy: view.VersionSortByCreatedAt,
				SortOrder: view.VersionSortOrderDesc, Limit: 100,
			},
		},
		{
			name:  "release search",
			query: "?status=release&textFilter=2.0&sortBy=version&sortOrder=desc&limit=10&page=2",
			want: view.LibraryVersionListReq{
				Status: []view.VersionStatus{view.VersionStatusRelease}, TextFilter: "2.0",
				SortBy: view.VersionSortByVersion, SortOrder: view.VersionSortOrderDesc, Limit: 10, Page: 2,
			},
		},
		{
			name:  "multiple statuses and ascending date",
			query: "?status=draft&status=release&sortOrder=asc",
			want: view.LibraryVersionListReq{
				Status: []view.VersionStatus{view.VersionStatusDraft, view.VersionStatusRelease},
				SortBy: view.VersionSortByCreatedAt, SortOrder: view.VersionSortOrderAsc, Limit: 100,
			},
		},
		{name: "unknown status", query: "?status=unknown"},
		{name: "unsupported archived status", query: "?status=archived"},
		{name: "unsupported archived status in list", query: "?status=draft,archived"},
		{name: "unknown column", query: "?sortBy=labels"},
		{name: "unknown direction", query: "?sortOrder=invalid"},
		{name: "invalid page", query: "?page=-1"},
		{name: "invalid limit", query: "?limit=101"},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			repo := &listVersionsRepository{}
			versions := service.NewLibraryVersionService(repo, nil, nil, nil, nil, nil)
			controller := NewLibraryVersionController(versions, nil, listVersionsLibraryService{},
				listVersionsAuthorization{}, responder.NewResponder(false))
			req := httptest.NewRequest(http.MethodGet, "/api/v1/libraries/w.slf4j/versions"+tt.query, nil)
			req = mux.SetURLVars(req, map[string]string{"libraryId": "w.slf4j"})
			req = auth.RequestWithUser(auth.NewUserInfo("tester", "tester", nil, nil), req)
			resp := httptest.NewRecorder()
			controller.GetLibraryVersions(resp, req)

			if tt.want.Limit == 0 {
				if resp.Code != http.StatusBadRequest || len(repo.requests) != 0 {
					t.Fatalf("got HTTP %d and %d repository calls, want HTTP 400 and no calls", resp.Code, len(repo.requests))
				}
				return
			}
			if resp.Code != http.StatusOK || len(repo.requests) != 1 {
				t.Fatalf("got HTTP %d and %d repository calls, want HTTP 200 and one call", resp.Code, len(repo.requests))
			}
			if !reflect.DeepEqual(repo.requests[0], tt.want) {
				t.Fatalf("request = %+v, want %+v", repo.requests[0], tt.want)
			}
		})
	}
}
