package controller

import (
	"net/http"

	"github.com/Netcracker/qubership-apihub/backend/api-management-agent/responder"
	"github.com/Netcracker/qubership-apihub/backend/api-management-agent/service"
	"github.com/Netcracker/qubership-apihub/backend/api-management-agent/view"
)

type NiFiController interface {
	StartCollect(w http.ResponseWriter, r *http.Request)
	GetCollect(w http.ResponseWriter, r *http.Request)
}

func NewNiFiController(nifiCollectService service.NiFiCollectService, resp responder.Responder) NiFiController {
	return &nifiControllerImpl{nifiCollectService: nifiCollectService, responder: resp}
}

type nifiControllerImpl struct {
	nifiCollectService service.NiFiCollectService
	responder          responder.Responder
}

func (c nifiControllerImpl) StartCollect(w http.ResponseWriter, r *http.Request) {
	err := c.nifiCollectService.StartCollect()
	if err != nil {
		c.responder.RespondWithError(w, "failed to start NiFi collect", err)
		return
	}
	c.responder.RespondWithJson(w, http.StatusAccepted, view.NiFiCollectView{
		Status:   view.NiFiStatusRunning,
		Groups:   []view.NiFiProcessGroup{},
		Warnings: []string{},
	})
}

func (c nifiControllerImpl) GetCollect(w http.ResponseWriter, r *http.Request) {
	c.responder.RespondWithJson(w, http.StatusOK, c.nifiCollectService.GetCollect())
}
