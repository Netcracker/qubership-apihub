package service

import (
	"context"
	"encoding/json"
	"fmt"

	"github.com/mark3labs/mcp-go/mcp"
	mcpserver "github.com/mark3labs/mcp-go/server"
	log "github.com/sirupsen/logrus"
)

type MCPService interface {
	MakeMCPServer() *mcpserver.MCPServer
}

func NewMCPService(agentService AgentService) MCPService {
	return &mcpService{
		agentService: agentService,
	}
}

type mcpService struct {
	agentService AgentService
}

func (m mcpService) MakeMCPServer() *mcpserver.MCPServer {
	s := mcpserver.NewMCPServer(
		"apihub-agent-mcp",
		"0.0.1",
		mcpserver.WithToolCapabilities(false),
		mcpserver.WithInstructions(mcpInstructionsAgent),
	)

	toolHandlers := map[string]func(context.Context, mcp.CallToolRequest) (*mcp.CallToolResult, error){
		ToolNameListAgents: m.ListAgentsTool,
	}

	for _, meta := range getAgentToolMetadata() {
		handler, ok := toolHandlers[meta.Name]
		if !ok {
			log.Warnf("MCP tool %s has metadata but no handler", meta.Name)
			continue
		}
		s.AddTool(mcp.Tool{
			Name:           meta.Name,
			Description:    meta.DescriptionMCP,
			RawInputSchema: meta.Schema,
		}, handler)
	}

	return s
}

const mcpInstructionsAgent = `The apihub-agent-mcp MCP server exposes the APIHub discovery agents registered in agents-backend. Start with list_agents to find an agent and its agentId.`

type agentToolMetadata struct {
	Name           string
	Schema         json.RawMessage
	DescriptionMCP string
}

func getAgentToolMetadata() []agentToolMetadata {
	return []agentToolMetadata{
		{
			Name:           ToolNameListAgents,
			Schema:         listAgentsSchema,
			DescriptionMCP: toolDescriptionListAgents,
		},
	}
}

const (
	ToolNameListAgents = "list_agents"
)

var listAgentsSchema = json.RawMessage(`{
	"type": "object",
	"properties": {
		"onlyActive": {
			"type": "boolean",
			"description": "Return only agents that sent a keepalive recently. Default: true.",
			"default": true
		},
		"showIncompatible": {
			"type": "boolean",
			"description": "Include agents whose version is incompatible with this agents-backend. Default: false.",
			"default": false
		}
	}
}`)

const toolDescriptionListAgents = `Lists the APIHub discovery agents registered in agents-backend.

Each agent runs in one Kubernetes namespace of one cloud. For each agent the tool returns agentId, agentDeploymentCloud, agentDeploymentNamespace, agentUrl, name, status (active or inactive), lastActive, backendVersion, agentVersion, and compatibilityError when the agent version does not match this agents-backend.

When to use:
- The user asks which agents, clouds, or namespaces are connected to APIHub.
- You need an agentId before you call any other agent tool.

By default only active, compatible agents are returned. Set onlyActive to false to include inactive agents, and showIncompatible to true to include incompatible ones.`

func (m mcpService) ListAgentsTool(ctx context.Context, req mcp.CallToolRequest) (*mcp.CallToolResult, error) {
	onlyActive := req.GetBool("onlyActive", true)
	showIncompatible := req.GetBool("showIncompatible", false)

	agents, err := m.agentService.ListAgents(onlyActive, showIncompatible)
	if err != nil {
		return nil, fmt.Errorf("failed to list agents: %w", err)
	}
	return mcp.NewToolResultStructuredOnly(map[string]any{"agents": agents}), nil
}
