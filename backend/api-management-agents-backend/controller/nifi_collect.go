package controller

import (
	"context"
	"net/http"

	"github.com/Netcracker/qubership-apihub/backend/api-management-agents-backend/responder"
	"github.com/Netcracker/qubership-apihub/backend/api-management-agents-backend/service"
)

type NiFiCollectController interface {
	StartCollect(w http.ResponseWriter, r *http.Request)
	GetCollect(w http.ResponseWriter, r *http.Request)
}

func NewNiFiCollectController(nifiCollectService service.NiFiCollectService, resp responder.Responder) NiFiCollectController {
	return &nifiCollectControllerImpl{nifiCollectService: nifiCollectService, resp: resp}
}

type nifiCollectControllerImpl struct {
	nifiCollectService service.NiFiCollectService
	resp               responder.Responder
}

func (c nifiCollectControllerImpl) StartCollect(w http.ResponseWriter, r *http.Request) {
	c.forward(w, r, "failed to start NiFi collect", c.nifiCollectService.StartCollect)
}

func (c nifiCollectControllerImpl) GetCollect(w http.ResponseWriter, r *http.Request) {
	c.forward(w, r, "failed to read NiFi collect", c.nifiCollectService.GetCollect)
}

func (c nifiCollectControllerImpl) forward(
	w http.ResponseWriter,
	r *http.Request,
	failure string,
	call func(ctx context.Context, agentId string) (int, []byte, error),
) {
	agentId := getStringParam(r, "agentId")
	status, body, err := call(r.Context(), agentId)
	if err != nil {
		c.resp.RespondWithError(w, failure, err)
		return
	}
	if len(body) == 0 {
		w.WriteHeader(status)
		return
	}
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_, _ = w.Write(body)
}
