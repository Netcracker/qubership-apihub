package controller

import (
	"net/http"

	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/exception"
	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/responder"
	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/secctx"
	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/service"
	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/view"
)

type ActivityController interface {
	GetActivityHistory(w http.ResponseWriter, r *http.Request)
	GetLibraryActivity(w http.ResponseWriter, r *http.Request)
}

func NewActivityController(
	activityService service.ActivityService,
	libraryService service.LibraryService,
	authorizationService service.AuthorizationService,
	resp responder.Responder,
) ActivityController {
	return activityControllerImpl{
		activityService:      activityService,
		libraryService:       libraryService,
		authorizationService: authorizationService,
		responder:            resp,
	}
}

type activityControllerImpl struct {
	activityService      service.ActivityService
	libraryService       service.LibraryService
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

func (c activityControllerImpl) GetLibraryActivity(w http.ResponseWriter, r *http.Request) {
	ctx := secctx.MakeUserContext(r)
	libraryId := getStringParam(r, "libraryId")

	library, err := c.libraryService.GetIncludingDeleted(ctx, libraryId)
	if err != nil {
		c.responder.RespondWithError(w, "Failed to get the library", err)
		return
	}
	allowed, err := c.authorizationService.HasLibraryPermission(ctx, *library, view.ReadPermission)
	if err != nil {
		c.responder.RespondWithError(w, "Failed to check user privileges", err)
		return
	}
	if !allowed {
		c.responder.RespondWithCustomError(w, &exception.CustomError{
			Status:  http.StatusForbidden,
			Code:    exception.InsufficientPrivileges,
			Message: exception.InsufficientPrivilegesMsg,
		})
		return
	}

	req, ok := readActivityQuery(w, r, c.responder, false)
	if !ok {
		return
	}
	history, err := c.activityService.GetLibraryActivity(ctx, libraryId, req)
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
