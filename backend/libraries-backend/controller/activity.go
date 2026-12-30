package controller

import (
	"net/http"

	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/responder"
	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/secctx"
	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/service"
	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/view"
)

type ActivityController interface {
	GetActivityHistory(w http.ResponseWriter, r *http.Request)
	GetCatalogItemActivity(w http.ResponseWriter, r *http.Request)
}

func NewActivityController(
	activityService service.ActivityService,
	catalogService service.CatalogItemService,
	authorizationService service.AuthorizationService,
	resp responder.Responder,
) ActivityController {
	return activityControllerImpl{
		activityService:      activityService,
		catalogService:       catalogService,
		authorizationService: authorizationService,
		responder:            resp,
	}
}

type activityControllerImpl struct {
	activityService      service.ActivityService
	catalogService       service.CatalogItemService
	authorizationService service.AuthorizationService
	responder            responder.Responder
}

func (c activityControllerImpl) GetActivityHistory(w http.ResponseWriter, r *http.Request) {
	req, ok := readActivityQuery(w, r, c.responder, true)
	if !ok {
		return
	}

	history, err := c.activityService.GetActivityHistory(secctx.MakeUserContext(r), req)
	if err != nil {
		c.responder.RespondWithError(w, "Failed to get the activity history", err)
		return
	}
	c.responder.RespondWithJson(w, http.StatusOK, history)
}

func (c activityControllerImpl) GetCatalogItemActivity(w http.ResponseWriter, r *http.Request) {
	ctx := secctx.MakeUserContext(r)
	catalogItemId := getStringParam(r, "catalogItemId")

	item, err := c.catalogService.GetIncludingDeleted(ctx, catalogItemId)
	if err != nil {
		c.responder.RespondWithError(w, "Failed to get the catalog item", err)
		return
	}
	if !permitCatalog(ctx, w, c.responder, c.authorizationService, *item, view.ReadPermission) {
		return
	}

	req, ok := readActivityQuery(w, r, c.responder, false)
	if !ok {
		return
	}
	history, err := c.activityService.GetCatalogItemActivity(ctx, catalogItemId, req)
	if err != nil {
		c.responder.RespondWithError(w, "Failed to get the activity history", err)
		return
	}
	c.responder.RespondWithJson(w, http.StatusOK, history)
}

func readActivityQuery(w http.ResponseWriter, r *http.Request, resp responder.Responder, withFavorite bool) (view.ActivityHistoryReq, bool) {
	limit, customError := getLimitQueryParam(r)
	if customError != nil {
		resp.RespondWithCustomError(w, customError)
		return view.ActivityHistoryReq{}, false
	}
	page, customError := getPageQueryParam(r)
	if customError != nil {
		resp.RespondWithCustomError(w, customError)
		return view.ActivityHistoryReq{}, false
	}

	onlyFavorite := false
	if withFavorite {
		onlyFavorite, customError = getBoolQueryParam(r, "onlyFavorite")
		if customError != nil {
			resp.RespondWithCustomError(w, customError)
			return view.ActivityHistoryReq{}, false
		}
	}

	return view.ActivityHistoryReq{
		OnlyFavorite: onlyFavorite,
		TextFilter:   r.URL.Query().Get("textFilter"),
		Types:        getListQueryParam(r, "types"),
		Limit:        limit,
		Page:         page,
	}, true
}
