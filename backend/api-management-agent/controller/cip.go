package controller

import (
	"net/http"

	"github.com/Netcracker/qubership-apihub/backend/api-management-agent/responder"
	"github.com/Netcracker/qubership-apihub/backend/api-management-agent/service"
	"github.com/Netcracker/qubership-apihub/backend/api-management-agent/view"
)

type CipController interface {
	StartCollect(w http.ResponseWriter, r *http.Request)
	GetCollect(w http.ResponseWriter, r *http.Request)
}

func NewCipController(cipCollectService service.CipCollectService, resp responder.Responder) CipController {
	return &cipControllerImpl{cipCollectService: cipCollectService, responder: resp}
}

type cipControllerImpl struct {
	cipCollectService service.CipCollectService
	responder         responder.Responder
}

func (c cipControllerImpl) StartCollect(w http.ResponseWriter, r *http.Request) {
	err := c.cipCollectService.StartCollect()
	if err != nil {
		c.responder.RespondWithError(w, "failed to start CIP collect", err)
		return
	}
	c.responder.RespondWithJson(w, http.StatusAccepted, view.CipCollectView{
		Status:   view.CipStatusRunning,
		Triggers: []view.CipTrigger{},
		Warnings: []string{},
	})
}

func (c cipControllerImpl) GetCollect(w http.ResponseWriter, r *http.Request) {
	c.responder.RespondWithJson(w, http.StatusOK, c.cipCollectService.GetCollect())
}
