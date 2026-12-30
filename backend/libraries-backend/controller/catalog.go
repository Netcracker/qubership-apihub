package controller

import (
	"context"
	"net/http"

	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/exception"
	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/responder"
	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/secctx"
	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/service"
	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/view"
)

type CatalogController interface {
	GetCatalog(w http.ResponseWriter, r *http.Request)
	GetFavorites(w http.ResponseWriter, r *http.Request)
	PutFavorite(w http.ResponseWriter, r *http.Request)
	DeleteFavorite(w http.ResponseWriter, r *http.Request)
	SearchCatalog(w http.ResponseWriter, r *http.Request)
}

type catalogControllerImpl struct {
	catalogService       service.CatalogItemService
	authorizationService service.AuthorizationService
	responder            responder.Responder
}

func NewCatalogController(catalogService service.CatalogItemService, authorizationService service.AuthorizationService, resp responder.Responder) CatalogController {
	return catalogControllerImpl{catalogService: catalogService, authorizationService: authorizationService, responder: resp}
}

func authorizeCatalog(ctx context.Context, w http.ResponseWriter, resp responder.Responder, catalog service.CatalogItemService,
	authorization service.AuthorizationService, id string, permission view.RolePermission) *view.CatalogItem {
	item, err := catalog.Get(ctx, id)
	if err != nil {
		resp.RespondWithError(w, "Failed to get the catalog item", err)
		return nil
	}
	if !permitCatalog(ctx, w, resp, authorization, *item, permission) {
		return nil
	}
	return item
}

// Catalog endpoints hide the kind of inaccessible items.
func permitCatalog(ctx context.Context, w http.ResponseWriter, resp responder.Responder,
	authorization service.AuthorizationService, item view.CatalogItem, permission view.RolePermission) bool {
	item.Kind = ""
	return permit(ctx, w, resp, authorization, item, permission)
}

// permit writes the response when the caller lacks the permission, and reports whether the caller may proceed.
func permit(
	ctx context.Context,
	w http.ResponseWriter,
	resp responder.Responder,
	authorizationService service.AuthorizationService,
	item view.CatalogItem,
	permission view.RolePermission,
) bool {
	sufficientPrivileges, err := authorizationService.HasPermission(ctx, item, permission)
	if err != nil {
		resp.RespondWithError(w, "Failed to check user privileges", err)
		return false
	}
	if !sufficientPrivileges {
		resp.RespondWithCustomError(w, &exception.CustomError{
			Status:  http.StatusForbidden,
			Code:    exception.InsufficientPrivileges,
			Message: exception.InsufficientPrivilegesMsg,
		})
		return false
	}
	return true
}

func (c catalogControllerImpl) GetCatalog(w http.ResponseWriter, r *http.Request) {
	c.list(w, r, false)
}

func (c catalogControllerImpl) GetFavorites(w http.ResponseWriter, r *http.Request) {
	c.list(w, r, true)
}

func (c catalogControllerImpl) list(w http.ResponseWriter, r *http.Request, favorites bool) {
	ctx := secctx.MakeUserContext(r)

	limit, customError := getLimitQueryParam(r)
	if customError != nil {
		c.responder.RespondWithCustomError(w, customError)
		return
	}
	page, customError := getPageQueryParam(r)
	if customError != nil {
		c.responder.RespondWithCustomError(w, customError)
		return
	}
	onlyFavorite, customError := getBoolQueryParam(r, "onlyFavorite")
	if customError != nil {
		c.responder.RespondWithCustomError(w, customError)
		return
	}
	lastReleaseVersionDetails, customError := getBoolQueryParam(r, "lastReleaseVersionDetails")
	if customError != nil {
		c.responder.RespondWithCustomError(w, customError)
		return
	}
	showAllDescendants, customError := getBoolQueryParam(r, "showAllDescendants")
	if customError != nil {
		c.responder.RespondWithCustomError(w, customError)
		return
	}

	items, err := c.catalogService.List(ctx, view.CatalogListReq{
		Kind:                      view.CatalogKind(r.URL.Query().Get("kind")),
		Repository:                r.URL.Query().Get("repository"),
		Language:                  view.Language(r.URL.Query().Get("language")),
		ParentPackageId:           r.URL.Query().Get("parentPackageId"),
		ShowAllDescendants:        showAllDescendants,
		TextFilter:                r.URL.Query().Get("textFilter"),
		OnlyFavorite:              favorites || onlyFavorite,
		LastReleaseVersionDetails: lastReleaseVersionDetails,
		Limit:                     limit,
		Page:                      page,
	})
	if err != nil {
		c.responder.RespondWithError(w, "Failed to get the catalog", err)
		return
	}
	c.responder.RespondWithJson(w, http.StatusOK, items)
}

func (c catalogControllerImpl) PutFavorite(w http.ResponseWriter, r *http.Request) {
	c.setFavorite(w, r, c.catalogService.Favor)
}

func (c catalogControllerImpl) DeleteFavorite(w http.ResponseWriter, r *http.Request) {
	c.setFavorite(w, r, c.catalogService.Disfavor)
}

func (c catalogControllerImpl) setFavorite(w http.ResponseWriter, r *http.Request, update func(context.Context, string) error) {
	ctx := secctx.MakeUserContext(r)
	id := getStringParam(r, "catalogItemId")
	if authorizeCatalog(ctx, w, c.responder, c.catalogService, c.authorizationService, id, view.ReadPermission) == nil {
		return
	}
	if err := update(ctx, id); err != nil {
		c.responder.RespondWithError(w, "Failed to update catalog favorites", err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (c catalogControllerImpl) SearchCatalog(w http.ResponseWriter, r *http.Request) {
	ctx := secctx.MakeUserContext(r)

	textFilter := r.URL.Query().Get("textFilter")
	if textFilter == "" {
		c.responder.RespondWithCustomError(w, &exception.CustomError{
			Status:  http.StatusBadRequest,
			Code:    exception.RequiredParamsMissing,
			Message: exception.RequiredParamsMissingMsg,
			Params:  map[string]interface{}{"params": "textFilter"},
		})
		return
	}

	limit, customError := getLimitQueryParam(r)
	if customError != nil {
		c.responder.RespondWithCustomError(w, customError)
		return
	}
	page, customError := getPageQueryParam(r)
	if customError != nil {
		c.responder.RespondWithCustomError(w, customError)
		return
	}

	result, err := c.catalogService.Search(ctx, view.CatalogSearchReq{
		Kind:       view.CatalogKind(r.URL.Query().Get("kind")),
		Workspace:  r.URL.Query().Get("workspace"),
		TextFilter: textFilter,
		Language:   view.Language(r.URL.Query().Get("language")),
		Repository: r.URL.Query().Get("repository"),
		Limit:      limit,
		Page:       page,
	})
	if err != nil {
		c.responder.RespondWithError(w, "Failed to search the catalog", err)
		return
	}
	c.responder.RespondWithJson(w, http.StatusOK, result)
}

func permitCreate(ctx context.Context, w http.ResponseWriter, resp responder.Responder, authorization service.AuthorizationService, parentPackageId string) bool {
	allowed, err := authorization.CanCreate(ctx, parentPackageId)
	if err != nil {
		resp.RespondWithError(w, "Failed to check user privileges", err)
		return false
	}
	if !allowed {
		resp.RespondWithCustomError(w, &exception.CustomError{Status: http.StatusForbidden, Code: exception.InsufficientPrivileges, Message: exception.InsufficientPrivilegesMsg})
		return false
	}
	return true
}
