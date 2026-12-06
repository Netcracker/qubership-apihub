package controller

import (
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"strings"
	"time"

	"github.com/Netcracker/qubership-apihub/backend/portal-backend/exception"
	"github.com/Netcracker/qubership-apihub/backend/portal-backend/metrics"
	"github.com/Netcracker/qubership-apihub/backend/portal-backend/responder"
	"github.com/Netcracker/qubership-apihub/backend/portal-backend/secctx"
	"github.com/Netcracker/qubership-apihub/backend/portal-backend/service"
	"github.com/Netcracker/qubership-apihub/backend/portal-backend/view"
)

const (
	versionEventsEventName         = "latest-revision"
	versionEventsKeepAlive         = 25 * time.Second
	versionEventsRetryAfterSeconds = "5"
)

type VersionEventsController interface {
	StreamVersionEvents(w http.ResponseWriter, r *http.Request)
}

func NewVersionEventsController(
	versionEventsService service.VersionEventsService,
	roleService service.RoleService,
	ptHandler service.PackageTransitionHandler,
	responder responder.Responder,
) VersionEventsController {
	return &versionEventsControllerImpl{
		versionEventsService: versionEventsService,
		roleService:          roleService,
		ptHandler:            ptHandler,
		responder:            responder,
	}
}

type versionEventsControllerImpl struct {
	versionEventsService service.VersionEventsService
	roleService          service.RoleService
	ptHandler            service.PackageTransitionHandler
	responder            responder.Responder
}

func (c versionEventsControllerImpl) StreamVersionEvents(w http.ResponseWriter, r *http.Request) {
	ctx := secctx.MakeUserContext(r)
	packageId := getStringParam(r, "packageId")

	if err := c.versionEventsService.CheckReady(); err != nil {
		c.respondWithError(w, r, packageId, "Version events service is not ready", err)
		return
	}

	sufficientPrivileges, err := c.roleService.HasRequiredPermissions(ctx, packageId, view.ReadPermission)
	if err != nil {
		c.respondWithError(w, r, packageId, "Failed to check user privileges", err)
		return
	}
	if !sufficientPrivileges {
		c.responder.RespondWithCustomError(w, &exception.CustomError{
			Status:  http.StatusForbidden,
			Code:    exception.InsufficientPrivileges,
			Message: exception.InsufficientPrivilegesMsg,
		})
		return
	}

	rawVersion, err := getUnescapedStringParam(r, "version")
	if err != nil {
		c.responder.RespondWithCustomError(w, &exception.CustomError{
			Status:  http.StatusBadRequest,
			Code:    exception.InvalidURLEscape,
			Message: exception.InvalidURLEscapeMsg,
			Params:  map[string]interface{}{"param": "version"},
			Debug:   err.Error(),
		})
		return
	}
	version, _, _ := strings.Cut(rawVersion, "@")

	fl, ok := w.(http.Flusher)
	if !ok {
		c.responder.RespondWithError(w, r, "Streaming not supported", errors.New("http.Flusher is not supported"))
		return
	}

	revisions, err := c.versionEventsService.Subscribe(ctx, packageId, version)
	if err != nil {
		c.respondWithError(w, r, packageId, "Failed to subscribe to version events", err)
		return
	}

	w.Header().Set("Content-Type", "text/event-stream; charset=utf-8")
	w.Header().Set("Cache-Control", "no-cache")
	w.Header().Set("Connection", "keep-alive")
	w.Header().Set("X-Accel-Buffering", "no")

	keepAlive := time.NewTimer(versionEventsKeepAlive)
	defer keepAlive.Stop()

	for {
		select {
		case rev, ok := <-revisions:
			if !ok {
				return
			}
			if err := writeLatestRevisionEvent(w, fl, rev); err != nil {
				return
			}
			metrics.VersionEventsSentTotal.Inc()
			keepAlive.Reset(versionEventsKeepAlive)
		case <-keepAlive.C:
			if _, err := io.WriteString(w, ": ping\n\n"); err != nil {
				return
			}
			fl.Flush()
			keepAlive.Reset(versionEventsKeepAlive)
		}
	}
}

func (c versionEventsControllerImpl) respondWithError(w http.ResponseWriter, r *http.Request, packageId, msg string, err error) {
	if customErr, ok := err.(*exception.CustomError); ok && customErr.Code == exception.VersionEventsNotReady {
		w.Header().Set("Retry-After", versionEventsRetryAfterSeconds)
	}
	handlePkgRedirectOrRespondWithError(w, r, c.responder, c.ptHandler, packageId, msg, err)
}

func writeLatestRevisionEvent(w http.ResponseWriter, fl http.Flusher, revision int) error {
	payload, err := json.Marshal(view.VersionLatestRevisionEvent{Revision: revision})
	if err != nil {
		return err
	}
	if _, err = fmt.Fprintf(w, "event: %s\ndata: %s\n\n", versionEventsEventName, payload); err != nil {
		return err
	}
	fl.Flush()
	return nil
}
