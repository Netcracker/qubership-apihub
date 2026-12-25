package service

import (
	"context"
	"encoding/json"

	"github.com/Netcracker/qubership-apihub/backend/agents-backend/client"

	"github.com/mark3labs/mcp-go/mcp"
	mcpserver "github.com/mark3labs/mcp-go/server"
	log "github.com/sirupsen/logrus"
)

type MCPService interface {
	MakeMCPServer() *mcpserver.MCPServer
}

func NewMCPService(agentService AgentService, agentClient client.AgentClient, discoveryService DiscoveryService) MCPService {
	return &mcpService{
		agentService:     agentService,
		agentClient:      agentClient,
		discoveryService: discoveryService,
	}
}

type mcpService struct {
	agentService     AgentService
	agentClient      client.AgentClient
	discoveryService DiscoveryService
}

type mcpToolHandler = func(context.Context, mcp.CallToolRequest) (*mcp.CallToolResult, error)

func (m mcpService) MakeMCPServer() *mcpserver.MCPServer {
	s := mcpserver.NewMCPServer(
		"apihub-agent-mcp",
		"0.0.1",
		mcpserver.WithToolCapabilities(false),
		mcpserver.WithInstructions(mcpInstructionsAgent),
	)

	toolHandlers := m.toolHandlers()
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

func (m mcpService) toolHandlers() map[string]mcpToolHandler {
	return map[string]mcpToolHandler{
		ToolNameListAgents:              m.ListAgentsTool,
		ToolNameListAgentNamespaces:     m.ListAgentNamespacesTool,
		ToolNameStartDiscovery:          m.StartDiscoveryTool,
		ToolNameListDiscoveredServices:  m.ListDiscoveredServicesTool,
		ToolNameGetServiceSpecification: m.GetServiceSpecificationTool,
	}
}

const mcpInstructionsAgent = `The apihub-agent-mcp MCP server exposes the APIHub discovery agents registered in agents-backend and the services they discover in Kubernetes namespaces. Use it to troubleshoot discovery.

Typical order of calls:
1. list_agents: list the available agents (cloud/cluster), find the agent for the specified cloud.
2. list_agent_namespaces: list the namespaces for the agent (cloud/cluster) that can be used for discovery.
3. list_discovered_services: check the discovery status. If it is none, run discovery. If running, wait and poll it. If ready, use the discovered data or report the error.
4. start_discovery: start the discovery process. The run is asynchronous; poll list_discovered_services while its status is running.
5. get_service_specification: download a specification file of a discovered service.`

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
		{
			Name:           ToolNameListAgentNamespaces,
			Schema:         listAgentNamespacesSchema,
			DescriptionMCP: toolDescriptionListAgentNamespaces,
		},
		{
			Name:           ToolNameStartDiscovery,
			Schema:         startDiscoverySchema,
			DescriptionMCP: toolDescriptionStartDiscovery,
		},
		{
			Name:           ToolNameListDiscoveredServices,
			Schema:         listDiscoveredServicesSchema,
			DescriptionMCP: toolDescriptionListDiscoveredServices,
		},
		{
			Name:           ToolNameGetServiceSpecification,
			Schema:         getServiceSpecificationSchema,
			DescriptionMCP: toolDescriptionGetServiceSpecification,
		},
	}
}

const (
	ToolNameListAgents              = "list_agents"
	ToolNameListAgentNamespaces     = "list_agent_namespaces"
	ToolNameStartDiscovery          = "start_discovery"
	ToolNameListDiscoveredServices  = "list_discovered_services"
	ToolNameGetServiceSpecification = "get_service_specification"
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

var listAgentNamespacesSchema = json.RawMessage(`{
	"type": "object",
	"properties": {
		"agentId": {
			"type": "string",
			"description": "Agent ID, as returned by list_agents."
		}
	},
	"required": ["agentId"]
}`)

var startDiscoverySchema = json.RawMessage(`{
	"type": "object",
	"properties": {
		"agentId": {
			"type": "string",
			"description": "Agent ID, as returned by list_agents."
		},
		"namespace": {
			"type": "string",
			"description": "Kubernetes namespace to discover, as returned by list_agent_namespaces."
		},
		"workspaceId": {
			"type": "string",
			"description": "ID of the APIHub workspace that the discovered services are linked to."
		},
		"services": {
			"type": "array",
			"items": {"type": "string"},
			"description": "Names of the services to discover (serviceName). Omit it, or pass an empty list, to discover the whole namespace."
		},
		"labels": {
			"type": "array",
			"items": {"type": "string"},
			"description": "Kubernetes labels in key=value format; a service is discovered if it carries any of them. With services, both filters apply. Omit it to discover services regardless of their labels."
		},
		"failOnError": {
			"type": "boolean",
			"description": "If true, the whole run fails when any service fails to be discovered. If false, failures are reported per service in the error field of list_discovered_services. Default: false.",
			"default": false
		}
	},
	"required": ["agentId", "namespace", "workspaceId"]
}`)

var listDiscoveredServicesSchema = json.RawMessage(`{
	"type": "object",
	"properties": {
		"agentId": {
			"type": "string",
			"description": "Agent ID, as returned by list_agents."
		},
		"namespace": {
			"type": "string",
			"description": "Kubernetes namespace, as returned by list_agent_namespaces."
		},
		"workspaceId": {
			"type": "string",
			"description": "ID of the APIHub workspace that the discovery ran for."
		},
		"services": {
			"type": "array",
			"items": {"type": "string"},
			"description": "The services list passed to start_discovery. A scoped discovery stores its own result, so pass the same list to read it. Omit it to read the result of the discovery of the whole namespace."
		},
		"labels": {
			"type": "array",
			"items": {"type": "string"},
			"description": "The labels list passed to start_discovery. Pass the same list, together with the same services, to read the result of that discovery."
		}
	},
	"required": ["agentId", "namespace", "workspaceId"]
}`)

var getServiceSpecificationSchema = json.RawMessage(`{
	"type": "object",
	"properties": {
		"agentId": {
			"type": "string",
			"description": "Agent ID, as returned by list_agents."
		},
		"namespace": {
			"type": "string",
			"description": "Kubernetes namespace, as returned by list_agent_namespaces."
		},
		"workspaceId": {
			"type": "string",
			"description": "ID of the APIHub workspace that the discovery ran for."
		},
		"serviceId": {
			"type": "string",
			"description": "Service ID, as returned by list_discovered_services."
		},
		"fileId": {
			"type": "string",
			"description": "Specification file ID of the service, as returned by list_discovered_services."
		},
		"services": {
			"type": "array",
			"items": {"type": "string"},
			"description": "The services list of the scoped discovery that found the specification. Omit it for the discovery of the whole namespace."
		},
		"labels": {
			"type": "array",
			"items": {"type": "string"},
			"description": "The labels list of the scoped discovery that found the specification. Omit it if that discovery had no labels."
		}
	},
	"required": ["agentId", "namespace", "workspaceId", "serviceId", "fileId"]
}`)

const toolDescriptionListAgents = `Lists the APIHub discovery agents registered in agents-backend.

Each agent runs in one Kubernetes namespace of one cloud. For each agent the tool returns agentId, agentDeploymentCloud, agentDeploymentNamespace, agentUrl, name, status (active or inactive), lastActive, backendVersion, agentVersion, and compatibilityError when the agent version does not match this agents-backend.

When to use:
- The user asks which agents, clouds, or namespaces are connected to APIHub.
- You need an agentId before you call any other agent tool.

By default only active, compatible agents are returned. Set onlyActive to false to include inactive agents, and showIncompatible to true to include incompatible ones.`

const toolDescriptionListAgentNamespaces = `Lists the Kubernetes namespaces that an agent can discover.

Returns namespaces, the list of namespace names, and cloudName, the cloud the agent runs in.

When to use:
- You need a namespace before you call start_discovery, list_discovered_services, or get_service_specification.
- The user asks why a namespace is missing from discovery.

The agent must be active and compatible with this agents-backend; otherwise the tool returns an error that names the reason.`

const toolDescriptionStartDiscovery = `Starts an asynchronous discovery run of a namespace. This is the only tool of this server that changes state: the agent scans the namespace again.

The tool returns as soon as the agent accepts the run. It does not return discovered services. To check whether the run has finished, call list_discovered_services with the same agentId, namespace, workspaceId, and services, and repeat while status is running.

Important: do not run multiple discoveries concurrently for the same agent (cloud/cluster).

When to use:
- list_discovered_services returns status none, or a result that is outdated or failed.
- The user asks to rediscover a namespace or particular services.

Pass services to discover only the named services, or labels to discover only the services with specific labels; omit both to discover the whole namespace.`

const toolDescriptionListDiscoveredServices = `Lists the services found by the last discovery run of a namespace, with the status of that run.

Returns serviceList with:
- status: none (no discovery was run for this scope), running, complete, or error;
- debug: details of a failed run;
- services: each service with its id, serviceName, documents (discovered specifications, each with a fileId), and an error field when the service failed to be discovered.

When to use:
- The user asks which services and APIs were discovered in a namespace, or why a service or specification is missing.
- After start_discovery, to check whether the run has finished.

Pass the same services and labels lists that were passed to start_discovery: a scoped discovery has its own result.`

const toolDescriptionGetServiceSpecification = `Returns the content of one specification file of a discovered service, as text (for example, an OpenAPI document in JSON or YAML).

Take serviceId and fileId from the output of list_discovered_services. If that discovery was scoped, pass the same services and labels lists.

When to use:
- The user asks to show or check a discovered specification.
- You need to verify that a discovered specification is complete or valid.`
