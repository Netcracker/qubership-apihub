package controller

import (
	"context"
	"encoding/json"
	"io"
	"net/http"

	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/exception"
	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/responder"
	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/secctx"
	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/service"
	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/view"
)

type LibraryController interface {
	CreateLibrary(w http.ResponseWriter, r *http.Request)
	GetLibrary(w http.ResponseWriter, r *http.Request)
	PatchLibrary(w http.ResponseWriter, r *http.Request)
	DeleteLibrary(w http.ResponseWriter, r *http.Request)
}

func NewLibraryController(
	libraryService service.LibraryService,
	authorizationService service.AuthorizationService,
	resp responder.Responder,
) LibraryController {
	return libraryControllerImpl{
		libraryService:       libraryService,
		authorizationService: authorizationService,
		responder:            resp,
	}
}

type libraryControllerImpl struct {
	libraryService       service.LibraryService
	authorizationService service.AuthorizationService
	responder            responder.Responder
}

// authorize loads the library and checks one permission on it in a single step, because the check needs the
// library id and its parent package. It writes the response itself when the caller may not proceed, and
// then returns nil.
func authorize(
	ctx context.Context,
	w http.ResponseWriter,
	resp responder.Responder,
	libraryService service.LibraryService,
	authorizationService service.AuthorizationService,
	libraryId string,
	permission view.RolePermission,
) *view.Library {
	library, err := libraryService.Get(ctx, libraryId)
	if err != nil {
		resp.RespondWithError(w, "Failed to get the library", err)
		return nil
	}

	if !permit(ctx, w, resp, authorizationService, library.CatalogItem(), permission) {
		return nil
	}
	return library
}

// authorizeAny loads the library and accepts the caller who holds any one of the permissions.
func authorizeAny(
	ctx context.Context,
	w http.ResponseWriter,
	resp responder.Responder,
	libraryService service.LibraryService,
	authorizationService service.AuthorizationService,
	libraryId string,
	permissions ...view.RolePermission,
) *view.Library {
	library, err := libraryService.Get(ctx, libraryId)
	if err != nil {
		resp.RespondWithError(w, "Failed to get the library", err)
		return nil
	}
	for _, permission := range permissions {
		sufficientPrivileges, err := authorizationService.HasPermission(ctx, library.CatalogItem(), permission)
		if err != nil {
			resp.RespondWithError(w, "Failed to check user privileges", err)
			return nil
		}
		if sufficientPrivileges {
			return library
		}
	}
	resp.RespondWithCustomError(w, &exception.CustomError{
		Status:  http.StatusForbidden,
		Code:    exception.InsufficientPrivileges,
		Message: exception.InsufficientPrivilegesMsg,
	})
	return nil
}

func (c libraryControllerImpl) authorize(ctx context.Context, w http.ResponseWriter, libraryId string, permission view.RolePermission) *view.Library {
	return authorize(ctx, w, c.responder, c.libraryService, c.authorizationService, libraryId, permission)
}

func (c libraryControllerImpl) CreateLibrary(w http.ResponseWriter, r *http.Request) {
	defer r.Body.Close()
	ctx := secctx.MakeUserContext(r)

	var req view.LibraryCreateReq
	if !decodeBody(w, r, c.responder, &req) {
		return
	}

	if !permitCreate(ctx, w, c.responder, c.authorizationService, req.ParentPackageId) {
		return
	}

	library, err := c.libraryService.Create(ctx, req)
	if err != nil {
		c.responder.RespondWithError(w, "Failed to create the library", err)
		return
	}
	c.responder.RespondWithJson(w, http.StatusCreated, library)
}

func (c libraryControllerImpl) GetLibrary(w http.ResponseWriter, r *http.Request) {
	ctx := secctx.MakeUserContext(r)
	libraryId := getStringParam(r, "libraryId")

	library := c.authorize(ctx, w, libraryId, view.ReadPermission)
	if library == nil {
		return
	}
	permissions, err := c.authorizationService.Permissions(ctx, library.CatalogItem())
	if err != nil {
		c.responder.RespondWithError(w, "Failed to get the library", err)
		return
	}
	library.Permissions = permissions
	c.responder.RespondWithJson(w, http.StatusOK, library)
}

func (c libraryControllerImpl) PatchLibrary(w http.ResponseWriter, r *http.Request) {
	defer r.Body.Close()
	ctx := secctx.MakeUserContext(r)
	libraryId := getStringParam(r, "libraryId")

	if c.authorize(ctx, w, libraryId, view.CreateAndUpdatePackagePermission) == nil {
		return
	}

	var req view.LibraryUpdateReq
	if !decodeBody(w, r, c.responder, &req) {
		return
	}

	library, err := c.libraryService.Update(ctx, libraryId, req)
	if err != nil {
		c.responder.RespondWithError(w, "Failed to update the library", err)
		return
	}
	c.responder.RespondWithJson(w, http.StatusOK, library)
}

func (c libraryControllerImpl) DeleteLibrary(w http.ResponseWriter, r *http.Request) {
	ctx := secctx.MakeUserContext(r)
	libraryId := getStringParam(r, "libraryId")

	if c.authorize(ctx, w, libraryId, view.DeletePackagePermission) == nil {
		return
	}

	if err := c.libraryService.Delete(ctx, libraryId); err != nil {
		c.responder.RespondWithError(w, "Failed to delete the library", err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

// decodeBody reads a JSON request body, answering the caller itself when the body cannot be parsed. It
// reports whether the handler may continue.
func decodeBody(w http.ResponseWriter, r *http.Request, resp responder.Responder, target interface{}) bool {
	body, err := io.ReadAll(r.Body)
	if err != nil {
		resp.RespondWithCustomError(w, &exception.CustomError{
			Status:  http.StatusBadRequest,
			Code:    exception.BadRequestBody,
			Message: exception.BadRequestBodyMsg,
			Debug:   err.Error(),
		})
		return false
	}
	if err := json.Unmarshal(body, target); err != nil {
		resp.RespondWithCustomError(w, &exception.CustomError{
			Status:  http.StatusBadRequest,
			Code:    exception.BadRequestBody,
			Message: exception.BadRequestBodyMsg,
			Debug:   err.Error(),
		})
		return false
	}
	return true
}
