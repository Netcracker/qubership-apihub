package service

import (
	"context"
	"fmt"
	"net/http"

	"github.com/Netcracker/qubership-apihub/backend/api-management-agents-backend/client"
	"github.com/Netcracker/qubership-apihub/backend/api-management-agents-backend/exception"
)

type CipCollectService interface {
	StartCollect(ctx context.Context, agentId string) (int, []byte, error)
	GetCollect(ctx context.Context, agentId string) (int, []byte, error)
}

func NewCipCollectService(agentService AgentService, agentClient client.ManagementAgentClient) CipCollectService {
	return &cipCollectServiceImpl{agentService: agentService, agentClient: agentClient}
}

type cipCollectServiceImpl struct {
	agentService AgentService
	agentClient  client.ManagementAgentClient
}

func (s cipCollectServiceImpl) StartCollect(ctx context.Context, agentId string) (int, []byte, error) {
	agentUrl, err := s.agentURL(agentId)
	if err != nil {
		return 0, nil, err
	}
	return s.agentClient.StartCipCollect(ctx, agentUrl)
}

func (s cipCollectServiceImpl) GetCollect(ctx context.Context, agentId string) (int, []byte, error) {
	agentUrl, err := s.agentURL(agentId)
	if err != nil {
		return 0, nil, err
	}
	return s.agentClient.GetCipCollect(ctx, agentUrl)
}

func (s cipCollectServiceImpl) agentURL(agentId string) (string, error) {
	agent, err := s.agentService.GetAgent(agentId)
	if err != nil {
		return "", fmt.Errorf("failed to get agent by id %s: %w", agentId, err)
	}
	if agent == nil {
		return "", &exception.CustomError{
			Status:  http.StatusNotFound,
			Code:    exception.AgentNotFound,
			Message: exception.AgentNotFoundMsg,
			Params:  map[string]interface{}{"agentId": agentId},
		}
	}
	if agent.AgentUrl == "" {
		return "", &exception.CustomError{
			Status:  http.StatusFailedDependency,
			Message: "Agent '$agentId' has no callback URL",
			Params:  map[string]interface{}{"agentId": agentId},
		}
	}
	return agent.AgentUrl, nil
}
