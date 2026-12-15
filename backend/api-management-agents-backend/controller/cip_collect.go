package controller

import (
	"context"
	"net/http"

	"github.com/Netcracker/qubership-apihub/backend/api-management-agents-backend/responder"
	"github.com/Netcracker/qubership-apihub/backend/api-management-agents-backend/service"
)

type CipCollectController interface {
	StartCollect(w http.ResponseWriter, r *http.Request)
	GetCollect(w http.ResponseWriter, r *http.Request)
}

func NewCipCollectController(cipCollectService service.CipCollectService, resp responder.Responder) CipCollectController {
	return &cipCollectControllerImpl{cipCollectService: cipCollectService, responder: resp}
}

type cipCollectControllerImpl struct {
	cipCollectService service.CipCollectService
	responder         responder.Responder
}

func (c cipCollectControllerImpl) StartCollect(w http.ResponseWriter, r *http.Request) {
	c.forward(w, r, "failed to start CIP collect", c.cipCollectService.StartCollect)
}

func (c cipCollectControllerImpl) GetCollect(w http.ResponseWriter, r *http.Request) {
	c.forward(w, r, "failed to read CIP collect", c.cipCollectService.GetCollect)
}

func (c cipCollectControllerImpl) forward(
	w http.ResponseWriter,
	r *http.Request,
	failure string,
	call func(ctx context.Context, agentId string) (int, []byte, error),
) {
	agentId := getStringParam(r, "agentId")
	status, body, err := call(r.Context(), agentId)
	if err != nil {
		c.responder.RespondWithError(w, failure, err)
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
