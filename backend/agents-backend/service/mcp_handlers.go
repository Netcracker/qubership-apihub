package service

import (
	"context"
	"net/http"
	"strings"

	"github.com/Netcracker/qubership-apihub/backend/agents-backend/exception"
	"github.com/Netcracker/qubership-apihub/backend/agents-backend/view"
	"github.com/mark3labs/mcp-go/mcp"
)

func (m mcpService) ListAgentsTool(ctx context.Context, req mcp.CallToolRequest) (*mcp.CallToolResult, error) {
	onlyActive := req.GetBool("onlyActive", true)
	showIncompatible := req.GetBool("showIncompatible", false)

	agents, err := m.agentService.ListAgents(onlyActive, showIncompatible)
	if err != nil {
		return mcp.NewToolResultError(err.Error()), nil
	}

	return mcp.NewToolResultStructuredOnly(map[string]any{"agents": agents}), nil
}

func (m mcpService) ListAgentNamespacesTool(ctx context.Context, req mcp.CallToolRequest) (*mcp.CallToolResult, error) {
	agentId, err := req.RequireString("agentId")
	if err != nil {
		return mcp.NewToolResultError(err.Error()), nil
	}

	agent, err := m.agentService.GetUsableAgent(agentId)
	if err != nil {
		return mcp.NewToolResultError(err.Error()), nil
	}

	agentNamespaces, err := m.agentClient.GetNamespaces(ctx, agent.AgentUrl)
	if err != nil {
		return mcp.NewToolResultError(err.Error()), nil
	}

	return mcp.NewToolResultStructuredOnly(agentNamespaces), nil
}

func (m mcpService) StartDiscoveryTool(ctx context.Context, req mcp.CallToolRequest) (*mcp.CallToolResult, error) {
	agentId, namespace, workspaceId, err := requireDiscoveryTarget(req)
	if err != nil {
		return mcp.NewToolResultError(err.Error()), nil
	}
	failOnError := req.GetBool("failOnError", false)
	services := req.GetStringSlice("services", nil)

	err = m.discoveryService.StartDiscovery(ctx, agentId, namespace, workspaceId, failOnError, view.DiscoveryRequest{Services: services})
	if err != nil {
		return mcp.NewToolResultError(err.Error()), nil
	}

	return mcp.NewToolResultStructuredOnly(map[string]any{
		"started":           true,
		"requestedServices": services,
	}), nil
}

func (m mcpService) ListDiscoveredServicesTool(ctx context.Context, req mcp.CallToolRequest) (*mcp.CallToolResult, error) {
	agentId, namespace, workspaceId, err := requireDiscoveryTarget(req)
	if err != nil {
		return mcp.NewToolResultError(err.Error()), nil
	}

	serviceList, err := m.discoveryService.GetDiscoveredServices(ctx, agentId, namespace, workspaceId, discoveryScope(req))
	if err != nil {
		return mcp.NewToolResultError(err.Error()), nil
	}

	return mcp.NewToolResultStructuredOnly(map[string]any{"serviceList": serviceList}), nil
}

func (m mcpService) GetServiceSpecificationTool(ctx context.Context, req mcp.CallToolRequest) (*mcp.CallToolResult, error) {
	agentId, namespace, workspaceId, err := requireDiscoveryTarget(req)
	if err != nil {
		return mcp.NewToolResultError(err.Error()), nil
	}
	serviceId, err := req.RequireString("serviceId")
	if err != nil {
		return mcp.NewToolResultError(err.Error()), nil
	}
	fileId, err := req.RequireString("fileId")
	if err != nil {
		return mcp.NewToolResultError(err.Error()), nil
	}

	agent, err := m.agentService.GetAgent(agentId)
	if err != nil {
		return mcp.NewToolResultError(err.Error()), nil
	}
	if agent == nil {
		return mcp.NewToolResultError(exception.CustomError{
			Status:  http.StatusNotFound,
			Code:    exception.AgentNotFound,
			Message: exception.AgentNotFoundMsg,
			Params:  map[string]interface{}{"id": agentId},
		}.Error()), nil
	}

	specBytes, err := m.agentClient.GetServiceSpecification(ctx, namespace, workspaceId, serviceId, fileId, agent.AgentUrl, discoveryScope(req))
	if err != nil {
		return mcp.NewToolResultError(err.Error()), nil
	}

	return mcp.NewToolResultText(string(specBytes)), nil
}

func requireDiscoveryTarget(req mcp.CallToolRequest) (agentId string, namespace string, workspaceId string, err error) {
	if agentId, err = req.RequireString("agentId"); err != nil {
		return
	}
	if namespace, err = req.RequireString("namespace"); err != nil {
		return
	}
	workspaceId, err = req.RequireString("workspaceId")
	return
}

// discoveryScope returns the optional services argument in the form of the services query parameter of the
// agent API: a comma-separated list of service names, or an empty string for the unscoped discovery result.
func discoveryScope(req mcp.CallToolRequest) string {
	return strings.Join(req.GetStringSlice("services", nil), ",")
}
