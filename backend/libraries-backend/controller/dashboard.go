package controller

import (
	"context"
	"net/http"

	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/responder"
	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/secctx"
	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/service"
	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/view"
)

type DashboardController interface {
	CreateDashboard(w http.ResponseWriter, r *http.Request)
	GetDashboard(w http.ResponseWriter, r *http.Request)
	PatchDashboard(w http.ResponseWriter, r *http.Request)
	DeleteDashboard(w http.ResponseWriter, r *http.Request)
}

func NewDashboardController(
	dashboardService service.DashboardService,
	authorizationService service.AuthorizationService,
	resp responder.Responder,
) DashboardController {
	return dashboardControllerImpl{
		dashboardService:     dashboardService,
		authorizationService: authorizationService,
		responder:            resp,
	}
}

type dashboardControllerImpl struct {
	dashboardService     service.DashboardService
	authorizationService service.AuthorizationService
	responder            responder.Responder
}

func (c dashboardControllerImpl) authorize(ctx context.Context, w http.ResponseWriter, id string, permission view.RolePermission) *view.Dashboard {
	dashboard, err := c.dashboardService.Get(ctx, id)
	if err != nil {
		c.responder.RespondWithError(w, "Failed to get the dashboard", err)
		return nil
	}
	if !permit(ctx, w, c.responder, c.authorizationService, dashboard.CatalogItem(), permission) {
		return nil
	}
	return dashboard
}

func (c dashboardControllerImpl) CreateDashboard(w http.ResponseWriter, r *http.Request) {
	defer r.Body.Close()
	ctx := secctx.MakeUserContext(r)

	var req view.DashboardCreateReq
	if !decodeBody(w, r, c.responder, &req) {
		return
	}

	if !permitCreate(ctx, w, c.responder, c.authorizationService, req.ParentPackageId) {
		return
	}

	dashboard, err := c.dashboardService.Create(ctx, req)
	if err != nil {
		c.responder.RespondWithError(w, "Failed to create the dashboard", err)
		return
	}
	c.responder.RespondWithJson(w, http.StatusCreated, dashboard)
}

func (c dashboardControllerImpl) GetDashboard(w http.ResponseWriter, r *http.Request) {
	ctx := secctx.MakeUserContext(r)
	dashboardId := getStringParam(r, "dashboardId")

	dashboard := c.authorize(ctx, w, dashboardId, view.ReadPermission)
	if dashboard == nil {
		return
	}
	permissions, err := c.authorizationService.Permissions(ctx, dashboard.CatalogItem())
	if err != nil {
		c.responder.RespondWithError(w, "Failed to get the dashboard", err)
		return
	}
	dashboard.Permissions = permissions
	c.responder.RespondWithJson(w, http.StatusOK, dashboard)
}

func (c dashboardControllerImpl) PatchDashboard(w http.ResponseWriter, r *http.Request) {
	defer r.Body.Close()
	ctx := secctx.MakeUserContext(r)
	dashboardId := getStringParam(r, "dashboardId")

	if c.authorize(ctx, w, dashboardId, view.CreateAndUpdatePackagePermission) == nil {
		return
	}

	var req view.DashboardUpdateReq
	if !decodeBody(w, r, c.responder, &req) {
		return
	}

	dashboard, err := c.dashboardService.Update(ctx, dashboardId, req)
	if err != nil {
		c.responder.RespondWithError(w, "Failed to update the dashboard", err)
		return
	}
	c.responder.RespondWithJson(w, http.StatusOK, dashboard)
}

func (c dashboardControllerImpl) DeleteDashboard(w http.ResponseWriter, r *http.Request) {
	ctx := secctx.MakeUserContext(r)
	dashboardId := getStringParam(r, "dashboardId")

	if c.authorize(ctx, w, dashboardId, view.DeletePackagePermission) == nil {
		return
	}

	if err := c.dashboardService.Delete(ctx, dashboardId); err != nil {
		c.responder.RespondWithError(w, "Failed to delete the dashboard", err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}
