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

type DashboardVersionController struct {
	versions  *service.DashboardVersionService
	content   *service.DashboardContentService
	changes   *service.DashboardChangesService
	responder responder.Responder
}

func NewDashboardVersionController(versions *service.DashboardVersionService, content *service.DashboardContentService, changes *service.DashboardChangesService, resp responder.Responder) *DashboardVersionController {
	return &DashboardVersionController{versions: versions, content: content, changes: changes, responder: resp}
}

func (c *DashboardVersionController) respond(w http.ResponseWriter, status int, data any, err error) {
	if err != nil {
		c.responder.RespondWithError(w, "Failed to process dashboard version", err)
		return
	}
	if status == http.StatusNoContent {
		w.WriteHeader(status)
		return
	}
	c.responder.RespondWithJson(w, status, data)
}

func (c *DashboardVersionController) Publish(w http.ResponseWriter, r *http.Request) {
	defer r.Body.Close()
	var req view.DashboardPublishReq
	if !decodeBody(w, r, c.responder, &req) {
		return
	}
	result, err := c.versions.Publish(secctx.MakeUserContext(r), getStringParam(r, "dashboardId"), req)
	c.respond(w, http.StatusAccepted, result, err)
}

type revisionRequest struct {
	ctx                  context.Context
	id, version, classId string
	page                 view.DashboardPage
}

func (c *DashboardVersionController) revision(w http.ResponseWriter, r *http.Request) *revisionRequest {
	version, err := unescapeVersion(r)
	if err != nil {
		c.responder.RespondWithCustomError(w, err)
		return nil
	}
	classId, decodeErr := getUnescapedStringParam(r, "classId")
	if decodeErr != nil {
		c.responder.RespondWithCustomError(w, &exception.CustomError{Status: http.StatusBadRequest, Code: exception.InvalidURLEscape,
			Message: exception.InvalidURLEscapeMsg, Params: map[string]interface{}{"param": "classId"}})
		return nil
	}
	req := &revisionRequest{ctx: secctx.MakeUserContext(r), id: getStringParam(r, "dashboardId"), version: version, classId: classId}
	req.page.Limit, err = getLimitQueryParam(r)
	if err != nil {
		c.responder.RespondWithCustomError(w, err)
		return nil
	}
	req.page.Page, err = getPageQueryParam(r)
	if err != nil {
		c.responder.RespondWithCustomError(w, err)
		return nil
	}
	return req
}

func (c *DashboardVersionController) List(w http.ResponseWriter, r *http.Request) {
	v := c.revision(w, r)
	if v == nil {
		return
	}
	req := view.LibraryVersionListReq{Limit: v.page.Limit, Page: v.page.Page, TextFilter: r.URL.Query().Get("textFilter")}
	for _, s := range getListQueryParam(r, "status") {
		req.Status = append(req.Status, view.VersionStatus(s))
	}
	result, err := c.versions.List(v.ctx, v.id, v.version, req)
	c.respond(w, http.StatusOK, result, err)
}

func (c *DashboardVersionController) Patch(w http.ResponseWriter, r *http.Request) {
	defer r.Body.Close()
	v := c.revision(w, r)
	var req view.LibraryVersionPatchReq
	if v == nil || !decodeBody(w, r, c.responder, &req) {
		return
	}
	result, err := c.versions.Patch(v.ctx, v.id, v.version, req)
	c.respond(w, http.StatusOK, result, err)
}

func (c *DashboardVersionController) Delete(w http.ResponseWriter, r *http.Request) {
	v := c.revision(w, r)
	if v == nil {
		return
	}
	c.respond(w, http.StatusNoContent, nil, c.versions.Delete(v.ctx, v.id, v.version))
}

func (c *DashboardVersionController) Classes(w http.ResponseWriter, r *http.Request) {
	v := c.revision(w, r)
	if v == nil {
		return
	}
	usedOnly := true
	if r.URL.Query().Has("usedOnly") {
		var err *exception.CustomError
		usedOnly, err = getBoolQueryParam(r, "usedOnly")
		if err != nil {
			c.responder.RespondWithCustomError(w, err)
			return
		}
	}
	result, err := c.content.Classes(v.ctx, v.id, v.version, v.classId, usedOnly, v.page)
	c.respond(w, http.StatusOK, result, err)
}

func (c *DashboardVersionController) Get(w http.ResponseWriter, r *http.Request) {
	v := c.revision(w, r)
	if v == nil {
		return
	}
	result, err := c.versions.Get(v.ctx, v.id, v.version)
	c.respond(w, http.StatusOK, result, err)
}

func (c *DashboardVersionController) References(w http.ResponseWriter, r *http.Request) {
	v := c.revision(w, r)
	if v == nil {
		return
	}
	result, err := c.versions.References(v.ctx, v.id, v.version)
	c.respond(w, http.StatusOK, result, err)
}

func (c *DashboardVersionController) Jdeps(w http.ResponseWriter, r *http.Request) {
	v := c.revision(w, r)
	if v == nil {
		return
	}
	result, err := c.versions.Jdeps(v.ctx, v.id, v.version)
	c.respond(w, http.StatusOK, result, err)
}

func (c *DashboardVersionController) Summary(w http.ResponseWriter, r *http.Request) {
	v := c.revision(w, r)
	if v == nil {
		return
	}
	result, err := c.changes.Summary(v.ctx, v.id, v.version)
	c.respond(w, http.StatusOK, result, err)
}

func (c *DashboardVersionController) Changes(w http.ResponseWriter, r *http.Request) {
	v := c.revision(w, r)
	if v == nil {
		return
	}
	result, err := c.changes.Changes(v.ctx, v.id, v.version, v.classId, v.page)
	c.respond(w, http.StatusOK, result, err)
}

func (c *DashboardVersionController) ReferenceChanges(w http.ResponseWriter, r *http.Request) {
	v := c.revision(w, r)
	if v == nil {
		return
	}
	result, err := c.changes.References(v.ctx, v.id, v.version, v.page)
	c.respond(w, http.StatusOK, result, err)
}
