package controller

import (
	"net/http"

	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/exception"
	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/responder"
	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/secctx"
	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/service"
	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/view"
)

type LibraryVersionController interface {
	GetLibraryVersions(w http.ResponseWriter, r *http.Request)
	ImportLibraryVersion(w http.ResponseWriter, r *http.Request)
	GetLibraryVersion(w http.ResponseWriter, r *http.Request)
	PatchLibraryVersion(w http.ResponseWriter, r *http.Request)
	DeleteLibraryVersion(w http.ResponseWriter, r *http.Request)
	GetAvailableRemoteVersions(w http.ResponseWriter, r *http.Request)
	GetBuildStatus(w http.ResponseWriter, r *http.Request)
}

func NewLibraryVersionController(
	libraryVersionService service.LibraryVersionService,
	buildService service.BuildService,
	libraryService service.LibraryService,
	authorizationService service.AuthorizationService,
	resp responder.Responder,
) LibraryVersionController {
	return libraryVersionControllerImpl{
		libraryVersionService: libraryVersionService,
		buildService:          buildService,
		libraryService:        libraryService,
		authorizationService:  authorizationService,
		responder:             resp,
	}
}

type libraryVersionControllerImpl struct {
	libraryVersionService service.LibraryVersionService
	buildService          service.BuildService
	libraryService        service.LibraryService
	authorizationService  service.AuthorizationService
	responder             responder.Responder
}

func (c libraryVersionControllerImpl) GetLibraryVersions(w http.ResponseWriter, r *http.Request) {
	ctx := secctx.MakeUserContext(r)
	libraryId := getStringParam(r, "libraryId")

	if authorize(ctx, w, c.responder, c.libraryService, c.authorizationService, libraryId, view.ReadPermission) == nil {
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

	statuses := make([]view.VersionStatus, 0)
	for _, status := range getListQueryParam(r, "status") {
		statuses = append(statuses, view.VersionStatus(status))
	}

	versions, err := c.libraryVersionService.List(ctx, libraryId, view.LibraryVersionListReq{
		Status:     statuses,
		TextFilter: r.URL.Query().Get("textFilter"),
		Limit:      limit,
		Page:       page,
	})
	if err != nil {
		c.responder.RespondWithError(w, "Failed to get the library versions list", err)
		return
	}
	c.responder.RespondWithJson(w, http.StatusOK, versions)
}

// ImportLibraryVersion responds with 202 and the id of the import build. The request names the status the
// version is created with. The version does not exist until the build completes; poll GetBuildStatus to follow it.
func (c libraryVersionControllerImpl) ImportLibraryVersion(w http.ResponseWriter, r *http.Request) {
	defer r.Body.Close()
	ctx := secctx.MakeUserContext(r)
	libraryId := getStringParam(r, "libraryId")

	library, err := c.libraryService.Get(ctx, libraryId)
	if err != nil {
		c.responder.RespondWithError(w, "Failed to get the library", err)
		return
	}

	var req view.LibraryVersionImportReq
	if !decodeBody(w, r, c.responder, &req) {
		return
	}
	if statusErr := service.VersionStatusError(req.Status); statusErr != nil {
		c.responder.RespondWithCustomError(w, statusErr)
		return
	}
	permission, _ := req.Status.ManagePermission()
	if !permit(ctx, w, c.responder, c.authorizationService, *library, permission) {
		return
	}

	version, err := c.libraryVersionService.Import(ctx, *library, req)
	if err != nil {
		c.responder.RespondWithError(w, "Failed to import the library version", err)
		return
	}
	c.responder.RespondWithJson(w, http.StatusAccepted, version)
}

func (c libraryVersionControllerImpl) GetLibraryVersion(w http.ResponseWriter, r *http.Request) {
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

	version, err := c.libraryVersionService.Get(ctx, libraryId, versionName)
	if err != nil {
		c.responder.RespondWithError(w, "Failed to get the library version", err)
		return
	}
	c.responder.RespondWithJson(w, http.StatusOK, version)
}

// PatchLibraryVersion changes the version's status, its labels, or both. A status change requires the
// manage permission of the new status. A label change requires the manage permission of the current status.
// A request that changes both requires both permissions. An omitted field stays unchanged.
func (c libraryVersionControllerImpl) PatchLibraryVersion(w http.ResponseWriter, r *http.Request) {
	defer r.Body.Close()
	ctx := secctx.MakeUserContext(r)
	libraryId := getStringParam(r, "libraryId")

	versionName, customError := unescapeVersion(r)
	if customError != nil {
		c.responder.RespondWithCustomError(w, customError)
		return
	}

	var req view.LibraryVersionPatchReq
	if !decodeBody(w, r, c.responder, &req) {
		return
	}
	if req.Status == nil && req.Labels == nil {
		c.responder.RespondWithCustomError(w, &exception.CustomError{
			Status:  http.StatusBadRequest,
			Code:    exception.BadRequestBody,
			Message: exception.EmptyPatchMsg,
		})
		return
	}
	if req.Status != nil && !req.Status.Valid() {
		c.responder.RespondWithCustomError(w, &exception.CustomError{
			Status:  http.StatusBadRequest,
			Code:    exception.InvalidParameterValue,
			Message: exception.InvalidParameterValueMsg,
			Params:  map[string]interface{}{"value": *req.Status, "param": "status"},
		})
		return
	}

	library, err := c.libraryService.Get(ctx, libraryId)
	if err != nil {
		c.responder.RespondWithError(w, "Failed to get the library", err)
		return
	}

	current := view.VersionStatus("")
	if req.Labels != nil {
		version, err := c.libraryVersionService.Get(ctx, libraryId, versionName)
		if err != nil {
			c.responder.RespondWithError(w, "Failed to get the library version", err)
			return
		}
		current = version.Status
	}

	permissions, ok := view.RequiredPatchPermissions(current, req)
	if !ok {
		c.responder.RespondWithCustomError(w, &exception.CustomError{
			Status:  http.StatusBadRequest,
			Code:    exception.InvalidParameterValue,
			Message: exception.InvalidParameterValueMsg,
			Params:  map[string]interface{}{"value": current, "param": "status"},
		})
		return
	}
	for _, permission := range permissions {
		if !permit(ctx, w, c.responder, c.authorizationService, *library, permission) {
			return
		}
	}

	version, err := c.libraryVersionService.Patch(ctx, libraryId, versionName, req)
	if err != nil {
		c.responder.RespondWithError(w, "Failed to patch the library version", err)
		return
	}
	c.responder.RespondWithJson(w, http.StatusOK, version)
}

func (c libraryVersionControllerImpl) DeleteLibraryVersion(w http.ResponseWriter, r *http.Request) {
	ctx := secctx.MakeUserContext(r)
	libraryId := getStringParam(r, "libraryId")

	if authorize(ctx, w, c.responder, c.libraryService, c.authorizationService, libraryId, view.ManageDraftVersionPermission) == nil {
		return
	}

	versionName, customError := unescapeVersion(r)
	if customError != nil {
		c.responder.RespondWithCustomError(w, customError)
		return
	}

	if err := c.libraryVersionService.Delete(ctx, libraryId, versionName); err != nil {
		c.responder.RespondWithError(w, "Failed to delete the library version", err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

// GetAvailableRemoteVersions requires manage_draft_version or manage_release_version. Its only purpose is to
// pick a version to import, and it reads the registry with the credentials from the configuration.
func (c libraryVersionControllerImpl) GetAvailableRemoteVersions(w http.ResponseWriter, r *http.Request) {
	ctx := secctx.MakeUserContext(r)
	libraryId := getStringParam(r, "libraryId")

	library := authorizeAny(ctx, w, c.responder, c.libraryService, c.authorizationService, libraryId,
		view.ManageDraftVersionPermission, view.ManageReleaseVersionPermission)
	if library == nil {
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

	versions, err := c.libraryVersionService.ListAvailable(ctx, *library, view.AvailableVersionListReq{
		TextFilter: r.URL.Query().Get("textFilter"),
		Limit:      limit,
		Page:       page,
	})
	if err != nil {
		c.responder.RespondWithError(w, "Failed to get the versions available for import", err)
		return
	}
	c.responder.RespondWithJson(w, http.StatusOK, versions)
}

// GetBuildStatus requires read access to the library the build belongs to.
func (c libraryVersionControllerImpl) GetBuildStatus(w http.ResponseWriter, r *http.Request) {
	ctx := secctx.MakeUserContext(r)
	buildId := getStringParam(r, "buildId")

	status, err := c.buildService.GetStatus(ctx, buildId)
	if err != nil {
		c.responder.RespondWithError(w, "Failed to get the build status", err)
		return
	}
	if authorize(ctx, w, c.responder, c.libraryService, c.authorizationService, status.LibraryId, view.ReadPermission) == nil {
		return
	}
	c.responder.RespondWithJson(w, http.StatusOK, status)
}
