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

type ChangesController interface {
	GetChangesSummary(w http.ResponseWriter, r *http.Request)
	GetChanges(w http.ResponseWriter, r *http.Request)
	GetClassChanges(w http.ResponseWriter, r *http.Request)
}

func NewChangesController(
	changesService service.ChangesService,
	libraryService service.LibraryService,
	authorizationService service.AuthorizationService,
	resp responder.Responder,
) ChangesController {
	return changesControllerImpl{
		changesService:       changesService,
		libraryService:       libraryService,
		authorizationService: authorizationService,
		responder:            resp,
	}
}

type changesControllerImpl struct {
	changesService       service.ChangesService
	libraryService       service.LibraryService
	authorizationService service.AuthorizationService
	responder            responder.Responder
}

func (c changesControllerImpl) GetChangesSummary(w http.ResponseWriter, r *http.Request) {
	ctx := secctx.MakeUserContext(r)
	libraryId := getStringParam(r, "libraryId")

	if authorize(ctx, w, c.responder, c.libraryService, c.authorizationService, libraryId, view.ReadPermission) == nil {
		return
	}

	versionName, customError := unescapeVersion(r)
	if customError != nil {
		c.responder.RespondWithCustomError(w, customError)
		return
	}

	// A comparison may cross libraries, so reading the summary needs read access on the compared library
	// as well; otherwise its change list would leak through the counts.
	previousLibraryId := r.URL.Query().Get("previousLibraryId")
	if previousLibraryId != "" && previousLibraryId != libraryId {
		if authorize(ctx, w, c.responder, c.libraryService, c.authorizationService, previousLibraryId, view.ReadPermission) == nil {
			return
		}
	}

	summary, err := c.changesService.GetSummary(ctx, libraryId, versionName, previousLibraryId, r.URL.Query().Get("previousVersion"))
	if err != nil {
		c.responder.RespondWithError(w, "Failed to get the version comparison summary", err)
		return
	}
	c.responder.RespondWithJson(w, http.StatusOK, summary)
}

func (c changesControllerImpl) GetChanges(w http.ResponseWriter, r *http.Request) {
	ctx, libraryId, versionName, previousLibraryId, previousVersion, ok := c.authorizeComparisonRequest(w, r)
	if !ok {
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

	severities := make([]view.ChangeSeverity, 0, len(getListQueryParam(r, "severity")))
	for _, severity := range getListQueryParam(r, "severity") {
		severities = append(severities, view.ChangeSeverity(severity))
	}
	kinds := make([]view.ClassKind, 0, len(getListQueryParam(r, "kind")))
	for _, kind := range getListQueryParam(r, "kind") {
		kinds = append(kinds, view.ClassKind(kind))
	}

	classes, err := c.changesService.GetChangedClasses(ctx, libraryId, versionName, previousLibraryId,
		previousVersion, view.ChangedClassListReq{
			TextFilter: r.URL.Query().Get("textFilter"),
			Kind:       kinds,
			Severity:   severities,
			Limit:      limit,
			Page:       page,
		})
	if err != nil {
		c.responder.RespondWithError(w, "Failed to get the changed classes", err)
		return
	}
	c.responder.RespondWithJson(w, http.StatusOK, classes)
}

func (c changesControllerImpl) GetClassChanges(w http.ResponseWriter, r *http.Request) {
	ctx, libraryId, versionName, previousLibraryId, previousVersion, ok := c.authorizeComparisonRequest(w, r)
	if !ok {
		return
	}
	classId, err := getUnescapedStringParam(r, "classId")
	if err != nil {
		c.responder.RespondWithCustomError(w, &exception.CustomError{
			Status:  http.StatusBadRequest,
			Code:    exception.InvalidURLEscape,
			Message: exception.InvalidURLEscapeMsg,
			Params:  map[string]interface{}{"param": "classId"},
			Debug:   err.Error(),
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
	severities := make([]view.ChangeSeverity, 0)
	for _, severity := range getListQueryParam(r, "severity") {
		severities = append(severities, view.ChangeSeverity(severity))
	}
	changeTypes := make([]view.ChangeType, 0)
	for _, changeType := range getListQueryParam(r, "changeType") {
		changeTypes = append(changeTypes, view.ChangeType(changeType))
	}
	changes, err := c.changesService.GetChanges(ctx, libraryId, versionName, previousLibraryId,
		previousVersion, view.ChangeListReq{
			Severity:   severities,
			ChangeType: changeTypes,
			ClassId:    classId,
			Limit:      limit,
			Page:       page,
		})
	if err != nil {
		c.responder.RespondWithError(w, "Failed to get the version changes", err)
		return
	}
	c.responder.RespondWithJson(w, http.StatusOK, changes)
}

func (c changesControllerImpl) authorizeComparisonRequest(w http.ResponseWriter, r *http.Request) (context.Context, string, string, string, string, bool) {
	ctx := secctx.MakeUserContext(r)
	libraryId := getStringParam(r, "libraryId")
	if authorize(ctx, w, c.responder, c.libraryService, c.authorizationService, libraryId, view.ReadPermission) == nil {
		return nil, "", "", "", "", false
	}
	versionName, customError := unescapeVersion(r)
	if customError != nil {
		c.responder.RespondWithCustomError(w, customError)
		return nil, "", "", "", "", false
	}
	previousLibraryId := r.URL.Query().Get("previousLibraryId")
	if previousLibraryId != "" && previousLibraryId != libraryId &&
		authorize(ctx, w, c.responder, c.libraryService, c.authorizationService, previousLibraryId, view.ReadPermission) == nil {
		return nil, "", "", "", "", false
	}
	return ctx, libraryId, versionName, previousLibraryId, r.URL.Query().Get("previousVersion"), true
}
