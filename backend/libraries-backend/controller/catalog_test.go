package controller

import (
	"context"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/responder"
	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/service"
	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/view"
	"github.com/shaj13/go-guardian/v2/auth"
)

type listCatalogService struct {
	service.CatalogItemService
	requests []view.CatalogListReq
}

func (s *listCatalogService) List(_ context.Context, req view.CatalogListReq) (*view.CatalogItems, error) {
	s.requests = append(s.requests, req)
	return &view.CatalogItems{Items: []view.CatalogItem{}}, nil
}

func TestGetCatalogShowAllDescendants(t *testing.T) {
	tests := []struct {
		name, query string
		want        bool
		status      int
	}{
		{name: "omitted", status: http.StatusOK},
		{name: "false", query: "&showAllDescendants=false", status: http.StatusOK},
		{name: "true", query: "&showAllDescendants=true", want: true, status: http.StatusOK},
		{name: "invalid", query: "&showAllDescendants=invalid", status: http.StatusBadRequest},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			catalog := &listCatalogService{}
			controller := NewCatalogController(catalog, nil, responder.NewResponder(false))
			req := httptest.NewRequest(http.MethodGet, "/api/v1/catalog?kind=library&parentPackageId=w"+tt.query, nil)
			req = auth.RequestWithUser(auth.NewUserInfo("tester", "tester", nil, nil), req)
			resp := httptest.NewRecorder()
			controller.GetCatalog(resp, req)
			if resp.Code != tt.status {
				t.Fatalf("got HTTP %d, want %d", resp.Code, tt.status)
			}
			if tt.status == http.StatusBadRequest {
				if len(catalog.requests) != 0 {
					t.Fatal("invalid parameter reached the catalog service")
				}
				return
			}
			if len(catalog.requests) != 1 {
				t.Fatalf("got %d requests, want one", len(catalog.requests))
			}
			got := catalog.requests[0]
			if got.ShowAllDescendants != tt.want || got.ParentPackageId != "w" || got.Kind != view.KindLibrary {
				t.Fatalf("unexpected catalog filters: %+v", got)
			}
		})
	}
}
