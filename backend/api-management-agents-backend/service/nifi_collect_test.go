package service

import (
	"context"
	"net/http"
	"testing"

	"github.com/Netcracker/qubership-apihub/backend/api-management-agents-backend/client"
	"github.com/Netcracker/qubership-apihub/backend/api-management-agents-backend/exception"
	"github.com/Netcracker/qubership-apihub/backend/api-management-agents-backend/view"
)

type fakeNiFiAgentClient struct {
	startStatus int
	startBody   []byte
}

func (f fakeNiFiAgentClient) StartCipCollect(ctx context.Context, agentUrl string) (int, []byte, error) {
	return 0, nil, nil
}

func (f fakeNiFiAgentClient) GetCipCollect(ctx context.Context, agentUrl string) (int, []byte, error) {
	return 0, nil, nil
}

func (f fakeNiFiAgentClient) StartNiFiCollect(ctx context.Context, agentUrl string) (int, []byte, error) {
	return f.startStatus, f.startBody, nil
}

func (f fakeNiFiAgentClient) GetNiFiCollect(ctx context.Context, agentUrl string) (int, []byte, error) {
	return 0, nil, nil
}

type stubAgentService struct {
	agent *view.AgentInstance
}

func (s stubAgentService) ProcessAgentSignal(view.AgentKeepaliveMessage) (*view.AgentVersion, error) {
	return nil, nil
}

func (s stubAgentService) ListAgents(onlyActive bool, showIncompatible bool) ([]view.AgentInstance, error) {
	return nil, nil
}

func (s stubAgentService) GetAgent(id string) (*view.AgentInstance, error) {
	return s.agent, nil
}

func TestNiFiCollectProxiesAgent(t *testing.T) {
	svc := NewNiFiCollectService(stubAgentService{
		agent: &view.AgentInstance{AgentUrl: "https://agent.example"},
	}, fakeNiFiAgentClient{startStatus: http.StatusAccepted, startBody: []byte(`{"status":"running"}`)})

	status, body, err := svc.StartCollect(context.Background(), "agent-1")
	if err != nil || status != http.StatusAccepted || string(body) == "" {
		t.Fatalf("start: status=%d err=%v body=%s", status, err, body)
	}
}

func TestNiFiCollectAgentNotFound(t *testing.T) {
	svc := NewNiFiCollectService(stubAgentService{agent: nil}, fakeNiFiAgentClient{})
	_, _, err := svc.StartCollect(context.Background(), "missing")
	custom, ok := err.(*exception.CustomError)
	if !ok || custom.Status != http.StatusNotFound {
		t.Fatalf("err=%#v", err)
	}
}

var _ client.ManagementAgentClient = fakeNiFiAgentClient{}
