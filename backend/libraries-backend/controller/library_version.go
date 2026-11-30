package controller

import (
	"net/http"

	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/responder"
	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/secctx"
	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/service"
	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/view"
)

type LibraryVersionController interface {
	GetLibraryVersions(w http.ResponseWriter, r *http.Request)
	ImportLibraryVersion(w http.ResponseWriter, r *http.Request)
	GetLibraryVersion(w http.ResponseWriter, r *http.Request)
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

// ImportLibraryVersion responds with 202 and the id of the import build. The version does not exist until the
// build completes; poll GetBuildStatus to follow it.
func (c libraryVersionControllerImpl) ImportLibraryVersion(w http.ResponseWriter, r *http.Request) {
	defer r.Body.Close()
	ctx := secctx.MakeUserContext(r)
	libraryId := getStringParam(r, "libraryId")

	library := authorize(ctx, w, c.responder, c.libraryService, c.authorizationService, libraryId, view.ManageDraftVersionPermission)
	if library == nil {
		return
	}

	var req view.LibraryVersionImportReq
	if !decodeBody(w, r, c.responder, &req) {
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

// GetAvailableRemoteVersions requires the import permission, because its only purpose is to pick a version to
// import, and it reads the registry with the credentials from the configuration.
func (c libraryVersionControllerImpl) GetAvailableRemoteVersions(w http.ResponseWriter, r *http.Request) {
	ctx := secctx.MakeUserContext(r)
	libraryId := getStringParam(r, "libraryId")

	library := authorize(ctx, w, c.responder, c.libraryService, c.authorizationService, libraryId, view.ManageDraftVersionPermission)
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
