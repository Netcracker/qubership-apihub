package controller

import (
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"time"

	"github.com/Netcracker/qubership-apihub/backend/portal-backend/exception"
	"github.com/Netcracker/qubership-apihub/backend/portal-backend/metrics"
	"github.com/Netcracker/qubership-apihub/backend/portal-backend/responder"
	"github.com/Netcracker/qubership-apihub/backend/portal-backend/secctx"
	"github.com/Netcracker/qubership-apihub/backend/portal-backend/service"
	"github.com/Netcracker/qubership-apihub/backend/portal-backend/view"
)

const packageEventsKeepAlive = 25 * time.Second

type PackageEventsController interface {
	StreamPackageEvents(w http.ResponseWriter, r *http.Request)
}

func NewPackageEventsController(
	packageEventsService service.PackageEventsService,
	roleService service.RoleService,
	ptHandler service.PackageTransitionHandler,
	responder responder.Responder,
) PackageEventsController {
	return &packageEventsControllerImpl{
		packageEventsService: packageEventsService,
		roleService:          roleService,
		ptHandler:            ptHandler,
		responder:            responder,
	}
}

type packageEventsControllerImpl struct {
	packageEventsService service.PackageEventsService
	roleService          service.RoleService
	ptHandler            service.PackageTransitionHandler
	responder            responder.Responder
}

func (c packageEventsControllerImpl) StreamPackageEvents(w http.ResponseWriter, r *http.Request) {
	ctx := secctx.MakeUserContext(r)
	packageId := getStringParam(r, "packageId")

	sufficientPrivileges, err := c.roleService.HasRequiredPermissions(ctx, packageId, view.ReadPermission)
	if err != nil {
		handlePkgRedirectOrRespondWithError(w, r, c.responder, c.ptHandler, packageId, "Failed to check user privileges", err)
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

	fl, ok := w.(http.Flusher)
	if !ok {
		c.responder.RespondWithError(w, r, "Streaming not supported", errors.New("http.Flusher is not supported"))
		return
	}

	events, err := c.packageEventsService.Subscribe(ctx, packageId)
	if err != nil {
		handlePkgRedirectOrRespondWithError(w, r, c.responder, c.ptHandler, packageId, "Failed to subscribe to package events", err)
		return
	}

	w.Header().Set("Content-Type", "text/event-stream; charset=utf-8")
	w.Header().Set("Cache-Control", "no-cache")
	w.Header().Set("Connection", "keep-alive")
	w.Header().Set("X-Accel-Buffering", "no")
	// WriteHeader arms deadlineResponseWriter before the first event or ping.
	w.WriteHeader(http.StatusOK)
	fl.Flush()

	keepAlive := time.NewTimer(packageEventsKeepAlive)
	defer keepAlive.Stop()

	for {
		select {
		case event, ok := <-events:
			if !ok {
				return
			}
			if err := writePackageEvent(w, fl, event); err != nil {
				return
			}
			metrics.PackageEventsSentTotal.Inc()
			keepAlive.Reset(packageEventsKeepAlive)
		case <-keepAlive.C:
			if _, err := io.WriteString(w, ": ping\n\n"); err != nil {
				return
			}
			fl.Flush()
			keepAlive.Reset(packageEventsKeepAlive)
		}
	}
}

func writePackageEvent(w http.ResponseWriter, fl http.Flusher, event service.PackageEvent) error {
	payload, err := json.Marshal(event.Data)
	if err != nil {
		return err
	}
	if _, err = fmt.Fprintf(w, "event: %s\ndata: %s\n\n", event.EventName, payload); err != nil {
		return err
	}
	fl.Flush()
	return nil
}
