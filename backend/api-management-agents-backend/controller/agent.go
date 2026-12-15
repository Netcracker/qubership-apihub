package controller

import (
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"strconv"

	"github.com/Netcracker/qubership-apihub/backend/api-management-agents-backend/exception"
	"github.com/Netcracker/qubership-apihub/backend/api-management-agents-backend/responder"
	"github.com/Netcracker/qubership-apihub/backend/api-management-agents-backend/secctx"
	"github.com/Netcracker/qubership-apihub/backend/api-management-agents-backend/service"
	"github.com/Netcracker/qubership-apihub/backend/api-management-agents-backend/utils"
	"github.com/Netcracker/qubership-apihub/backend/api-management-agents-backend/view"
)

type AgentController interface {
	ProcessAgentSignal(w http.ResponseWriter, r *http.Request)
	ListAgents(w http.ResponseWriter, r *http.Request)
	GetAgent(w http.ResponseWriter, r *http.Request)
}

func NewAgentController(agentService service.AgentService, resp responder.Responder) AgentController {
	return &agentControllerImpl{
		agentService: agentService,
		responder:    resp,
	}
}

type agentControllerImpl struct {
	agentService service.AgentService
	responder    responder.Responder
}

func (a agentControllerImpl) ProcessAgentSignal(w http.ResponseWriter, r *http.Request) {
	ctx := secctx.MakeUserContext(r)
	sufficientPrivileges := secctx.IsSysadm(ctx)
	if !sufficientPrivileges {
		a.responder.RespondWithCustomError(w, &exception.CustomError{
			Status:  http.StatusForbidden,
			Code:    exception.InsufficientPrivileges,
			Message: exception.InsufficientPrivilegesMsg,
		})
		return
	}
	defer r.Body.Close()
	body, err := io.ReadAll(r.Body)
	if err != nil {
		a.responder.RespondWithCustomError(w, &exception.CustomError{
			Status:  http.StatusBadRequest,
			Code:    exception.BadRequestBody,
			Message: exception.BadRequestBodyMsg,
			Debug:   err.Error(),
		})
		return
	}
	var message view.AgentKeepaliveMessage
	err = json.Unmarshal(body, &message)
	if err != nil {
		a.responder.RespondWithCustomError(w, &exception.CustomError{
			Status:  http.StatusBadRequest,
			Code:    exception.BadRequestBody,
			Message: exception.BadRequestBodyMsg,
			Debug:   err.Error(),
		})
		return
	}
	validationErr := utils.ValidateObject(message)
	if validationErr != nil {
		if customError, ok := validationErr.(*exception.CustomError); ok {
			a.responder.RespondWithCustomError(w, customError)
			return
		}
	}
	version, err := a.agentService.ProcessAgentSignal(message)
	if err != nil {
		a.responder.RespondWithError(w, fmt.Sprintf("Failed to process agent keepalive message %+v", message), err)
		return
	}
	a.responder.RespondWithJson(w, http.StatusOK, version)
}

func (a agentControllerImpl) ListAgents(w http.ResponseWriter, r *http.Request) {
	onlyActiveStr := r.URL.Query().Get("onlyActive")
	var err error
	onlyActive := true
	if onlyActiveStr != "" {
		onlyActive, err = strconv.ParseBool(onlyActiveStr)
		if err != nil {
			a.responder.RespondWithCustomError(w, &exception.CustomError{
				Status:  http.StatusBadRequest,
				Code:    exception.IncorrectParamType,
				Message: exception.IncorrectParamTypeMsg,
				Params:  map[string]interface{}{"param": "onlyActive", "type": "boolean"},
				Debug:   err.Error(),
			})
			return
		}
	}

	showIncompatibleStr := r.URL.Query().Get("showIncompatible")
	showIncompatible := false
	if showIncompatibleStr != "" {
		showIncompatible, err = strconv.ParseBool(showIncompatibleStr)
		if err != nil {
			a.responder.RespondWithCustomError(w, &exception.CustomError{
				Status:  http.StatusBadRequest,
				Code:    exception.IncorrectParamType,
				Message: exception.IncorrectParamTypeMsg,
				Params:  map[string]interface{}{"param": "showIncompatible", "type": "boolean"},
				Debug:   err.Error(),
			})
			return
		}
	}

	result, err := a.agentService.ListAgents(onlyActive, showIncompatible)
	if err != nil {
		a.responder.RespondWithError(w, "Failed to list agents", err)
		return
	}

	a.responder.RespondWithJson(w, http.StatusOK, result)
}

func (a agentControllerImpl) GetAgent(w http.ResponseWriter, r *http.Request) {
	agentId := getStringParam(r, "id")

	agent, err := a.agentService.GetAgent(agentId)
	if err != nil {
		a.responder.RespondWithError(w, "Failed to get agent", err)
		return
	}
	if agent == nil {
		w.WriteHeader(http.StatusNotFound)
		return
	}

	a.responder.RespondWithJson(w, http.StatusOK, agent)
}
