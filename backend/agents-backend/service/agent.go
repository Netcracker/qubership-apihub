package service

import (
	"fmt"
	"net/http"
	"strings"
	"time"

	"github.com/Netcracker/qubership-apihub/backend/agents-backend/entity"
	"github.com/Netcracker/qubership-apihub/backend/agents-backend/exception"
	"github.com/Netcracker/qubership-apihub/backend/agents-backend/repository"
	"github.com/Netcracker/qubership-apihub/backend/agents-backend/view"
)

type AgentService interface {
	ProcessAgentSignal(view.AgentKeepaliveMessage) (*view.AgentVersion, error)
	ListAgents(onlyActive bool, showIncompatible bool) ([]view.AgentInstance, error)
	GetAgent(id string) (*view.AgentInstance, error)
	GetUsableAgent(agentId string) (*view.AgentInstance, error)
}

func NewAgentService(repository repository.AgentRepository) AgentService {
	return &agentServiceImpl{
		repository: repository,
	}
}

type agentServiceImpl struct {
	repository repository.AgentRepository
}

const EXPECTED_AGENT_VERSION = "1.0.0"

func (a agentServiceImpl) ProcessAgentSignal(message view.AgentKeepaliveMessage) (*view.AgentVersion, error) {
	ent := entity.AgentEntity{
		AgentId:        view.MakeAgentId(message.Cloud, message.Namespace),
		Cloud:          message.Cloud,
		Namespace:      message.Namespace,
		Url:            message.Url,
		BackendVersion: message.BackendVersion,
		Name:           message.Name,
		LastActive:     time.Now(),
		AgentVersion:   message.AgentVersion,
	}

	err := a.repository.CreateOrUpdateAgent(ent)
	if err != nil {
		return nil, err
	}
	return &view.AgentVersion{Version: EXPECTED_AGENT_VERSION}, nil
}

func (a agentServiceImpl) ListAgents(onlyActive bool, showIncompatible bool) ([]view.AgentInstance, error) {
	ents, err := a.repository.ListAgents(onlyActive)
	if err != nil {
		return nil, err
	}

	result := make([]view.AgentInstance, 0)
	for _, ent := range ents {
		compErr := CheckAgentCompatibility(ent.AgentVersion)
		if !showIncompatible && compErr != nil {
			continue
		}
		agentView := entity.MakeAgentView(ent)
		agentView.CompatibilityError = compErr
		result = append(result, agentView)
	}

	return result, nil
}

func (a agentServiceImpl) GetAgent(id string) (*view.AgentInstance, error) {
	ent, err := a.repository.GetAgent(id)
	if err != nil {
		return nil, err
	}
	if ent == nil {
		return nil, nil
	}
	res := entity.MakeAgentView(*ent)
	res.CompatibilityError = CheckAgentCompatibility(ent.AgentVersion)
	return &res, nil
}

func (a agentServiceImpl) GetUsableAgent(agentId string) (*view.AgentInstance, error) {
	agent, err := a.GetAgent(agentId)
	if err != nil {
		return nil, err
	}
	if agent == nil {
		return nil, &exception.CustomError{
			Status:  http.StatusNotFound,
			Code:    exception.AgentNotFound,
			Message: exception.AgentNotFoundMsg,
			Params:  map[string]interface{}{"agentId": agentId},
		}
	}
	if agent.Status != view.AgentStatusActive {
		return nil, &exception.CustomError{
			Status:  http.StatusFailedDependency,
			Code:    exception.InactiveAgent,
			Message: exception.InactiveAgentMsg,
			Params:  map[string]interface{}{"agentId": agentId},
		}
	}
	if agent.AgentVersion == "" {
		return nil, &exception.CustomError{
			Status:  http.StatusFailedDependency,
			Code:    exception.IncompatibleAgentVersion,
			Message: exception.IncompatibleAgentVersionMsg,
			Params:  map[string]interface{}{"version": agent.AgentVersion},
		}
	}
	if agent.CompatibilityError != nil && agent.CompatibilityError.Severity == view.SeverityError {
		return nil, &exception.CustomError{
			Status:  http.StatusFailedDependency,
			Message: agent.CompatibilityError.Message,
		}
	}

	return agent, nil
}

func CheckAgentCompatibility(actualAgentVersion string) *view.AgentCompatibilityError {
	if EXPECTED_AGENT_VERSION == actualAgentVersion {
		return nil
	}
	if actualAgentVersion == "" {
		return &view.AgentCompatibilityError{
			Severity: view.SeverityError,
			Message:  fmt.Sprintf("This Agent instance does not support versioning. Please, contact your System Administrator to update this Agent instance to version %s.", EXPECTED_AGENT_VERSION),
		}
	}
	backendVersion := strings.Split(EXPECTED_AGENT_VERSION, ".")
	actualVersion := strings.Split(actualAgentVersion, ".")
	if backendVersion[0] != actualVersion[0] {
		return &view.AgentCompatibilityError{
			Severity: view.SeverityError,
			Message:  fmt.Sprintf("Current version %s of Agent is incompatible with APIHUB. Please, contact your System Administrator to update this Agent instance to version %s.", actualAgentVersion, EXPECTED_AGENT_VERSION),
		}
	}
	if backendVersion[1] != actualVersion[1] || backendVersion[2] != actualVersion[2] {
		return &view.AgentCompatibilityError{
			Severity: view.SeverityWarning,
			Message:  fmt.Sprintf("Difference in minor/patch version of Agent detected. We recommend to contact your System Administrator to update this Agent instance to version %s.", EXPECTED_AGENT_VERSION),
		}
	}
	return nil
}
