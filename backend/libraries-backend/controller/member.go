package controller

import (
	"net/http"

	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/exception"
	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/responder"
	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/secctx"
	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/service"
	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/view"
)

type MemberController interface {
	GetMembers(w http.ResponseWriter, r *http.Request)
	GetAvailableRoles(w http.ResponseWriter, r *http.Request)
	AddMembers(w http.ResponseWriter, r *http.Request)
	PatchMember(w http.ResponseWriter, r *http.Request)
	DeleteMember(w http.ResponseWriter, r *http.Request)
}

func NewMemberController(
	memberService service.MemberService,
	catalogService service.CatalogItemService,
	authorizationService service.AuthorizationService,
	resp responder.Responder,
) MemberController {
	return memberControllerImpl{
		memberService:        memberService,
		catalogService:       catalogService,
		authorizationService: authorizationService,
		responder:            resp,
	}
}

type memberControllerImpl struct {
	memberService        service.MemberService
	catalogService       service.CatalogItemService
	authorizationService service.AuthorizationService
	responder            responder.Responder
}

func (c memberControllerImpl) GetMembers(w http.ResponseWriter, r *http.Request) {
	ctx := secctx.MakeUserContext(r)
	catalogItemId := getStringParam(r, "catalogItemId")

	item := authorizeCatalog(ctx, w, c.responder, c.catalogService, c.authorizationService, catalogItemId, view.UserAccessManagementPermission)
	if item == nil {
		return
	}

	members, err := c.memberService.List(ctx, *item)
	if err != nil {
		c.responder.RespondWithError(w, "Failed to get the catalog members", err)
		return
	}
	c.responder.RespondWithJson(w, http.StatusOK, members)
}

func (c memberControllerImpl) GetAvailableRoles(w http.ResponseWriter, r *http.Request) {
	ctx := secctx.MakeUserContext(r)
	catalogItemId := getStringParam(r, "catalogItemId")

	item := authorizeCatalog(ctx, w, c.responder, c.catalogService, c.authorizationService, catalogItemId, view.ReadPermission)
	if item == nil {
		return
	}

	roles, err := c.memberService.AvailableRoles(ctx, *item)
	if err != nil {
		c.responder.RespondWithError(w, "Failed to get the available roles", err)
		return
	}
	c.responder.RespondWithJson(w, http.StatusOK, roles)
}

func (c memberControllerImpl) AddMembers(w http.ResponseWriter, r *http.Request) {
	defer r.Body.Close()
	ctx := secctx.MakeUserContext(r)
	catalogItemId := getStringParam(r, "catalogItemId")

	item := authorizeCatalog(ctx, w, c.responder, c.catalogService, c.authorizationService, catalogItemId, view.UserAccessManagementPermission)
	if item == nil {
		return
	}

	var req view.AddMembersReq
	if !decodeBody(w, r, c.responder, &req) {
		return
	}
	if len(req.Emails) == 0 || len(req.RoleIds) == 0 {
		c.responder.RespondWithCustomError(w, &exception.CustomError{
			Status:  http.StatusBadRequest,
			Code:    exception.RequiredParamsMissing,
			Message: exception.RequiredParamsMissingMsg,
			Params:  map[string]interface{}{"params": "emails, roleIds"},
		})
		return
	}

	members, err := c.memberService.AddMembers(ctx, *item, req.Emails, req.RoleIds)
	if err != nil {
		c.responder.RespondWithError(w, "Failed to add catalog members", err)
		return
	}
	c.responder.RespondWithJson(w, http.StatusCreated, members)
}

func (c memberControllerImpl) PatchMember(w http.ResponseWriter, r *http.Request) {
	defer r.Body.Close()
	ctx := secctx.MakeUserContext(r)
	catalogItemId := getStringParam(r, "catalogItemId")
	item := authorizeCatalog(ctx, w, c.responder, c.catalogService, c.authorizationService, catalogItemId, view.UserAccessManagementPermission)
	if item == nil {
		return
	}
	userId, err := getUnescapedStringParam(r, "userId")
	if err != nil {
		c.responder.RespondWithCustomError(w, &exception.CustomError{
			Status:  http.StatusBadRequest,
			Code:    exception.InvalidURLEscape,
			Message: exception.InvalidURLEscapeMsg,
			Params:  map[string]interface{}{"param": "userId"},
			Debug:   err.Error(),
		})
		return
	}
	var req view.PatchMemberRoleReq
	if !decodeBody(w, r, c.responder, &req) {
		return
	}
	if req.RoleId == "" || req.Action == "" {
		c.responder.RespondWithCustomError(w, &exception.CustomError{
			Status:  http.StatusBadRequest,
			Code:    exception.RequiredParamsMissing,
			Message: exception.RequiredParamsMissingMsg,
			Params:  map[string]interface{}{"params": "roleId, action"},
		})
		return
	}
	if err := c.memberService.UpdateRole(ctx, *item, userId, req.RoleId, req.Action); err != nil {
		c.responder.RespondWithError(w, "Failed to update the catalog member", err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (c memberControllerImpl) DeleteMember(w http.ResponseWriter, r *http.Request) {
	ctx := secctx.MakeUserContext(r)
	catalogItemId := getStringParam(r, "catalogItemId")

	item := authorizeCatalog(ctx, w, c.responder, c.catalogService, c.authorizationService, catalogItemId, view.UserAccessManagementPermission)
	if item == nil {
		return
	}

	userId, err := getUnescapedStringParam(r, "userId")
	if err != nil {
		c.responder.RespondWithCustomError(w, &exception.CustomError{
			Status:  http.StatusBadRequest,
			Code:    exception.InvalidURLEscape,
			Message: exception.InvalidURLEscapeMsg,
			Params:  map[string]interface{}{"param": "userId"},
			Debug:   err.Error(),
		})
		return
	}

	if err := c.memberService.Delete(ctx, *item, userId); err != nil {
		c.responder.RespondWithError(w, "Failed to remove the member", err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}
