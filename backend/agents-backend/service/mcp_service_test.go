package service

import (
	"context"
	"encoding/json"
	"testing"

	"github.com/Netcracker/qubership-apihub/backend/agents-backend/client"
	"github.com/Netcracker/qubership-apihub/backend/agents-backend/view"
	"github.com/mark3labs/mcp-go/mcp"
)

type mcpToolSchema struct {
	Type       string                     `json:"type"`
	Properties map[string]json.RawMessage `json:"properties"`
	Required   []string                   `json:"required"`
}

func TestAgentToolSchemasAreValid(t *testing.T) {
	for _, meta := range getAgentToolMetadata() {
		if !json.Valid(meta.Schema) {
			t.Errorf("%s: input schema is not valid JSON", meta.Name)
			continue
		}
		var schema mcpToolSchema
		if err := json.Unmarshal(meta.Schema, &schema); err != nil {
			t.Errorf("%s: unmarshal input schema: %v", meta.Name, err)
			continue
		}
		if schema.Type != "object" {
			t.Errorf("%s: schema type = %q, want %q", meta.Name, schema.Type, "object")
		}
		for _, name := range schema.Required {
			if _, ok := schema.Properties[name]; !ok {
				t.Errorf("%s: required property %q is not declared in properties", meta.Name, name)
			}
		}
		if meta.DescriptionMCP == "" {
			t.Errorf("%s: description is empty", meta.Name)
		}
	}
}

func TestEveryAgentToolHasHandler(t *testing.T) {
	handlers := mcpService{}.toolHandlers()
	metadata := getAgentToolMetadata()
	if len(handlers) != len(metadata) {
		t.Errorf("%d handlers for %d tools", len(handlers), len(metadata))
	}
	for _, meta := range metadata {
		if _, ok := handlers[meta.Name]; !ok {
			t.Errorf("%s: no handler", meta.Name)
		}
	}
	server := mcpService{}.MakeMCPServer()
	if got := len(server.ListTools()); got != len(metadata) {
		t.Errorf("server registers %d tools, want %d", got, len(metadata))
	}
}

type recordingDiscoveryService struct {
	DiscoveryService
	failOnError bool
	request     view.DiscoveryRequest
	scope       string
}

func (d *recordingDiscoveryService) StartDiscovery(_ context.Context, _ string, _ string, _ string, failOnError bool, req view.DiscoveryRequest) error {
	d.failOnError = failOnError
	d.request = req
	return nil
}

func (d *recordingDiscoveryService) GetDiscoveredServices(_ context.Context, _ string, _ string, _ string, discoveryServices string) (*view.ServiceListResponse, error) {
	d.scope = discoveryServices
	return &view.ServiceListResponse{Status: view.StatusComplete}, nil
}

type specAgentClient struct {
	client.AgentClient
	scope string
}

func (c *specAgentClient) GetServiceSpecification(_ context.Context, _ string, _ string, _ string, _ string, _ string, discoveryServices string) ([]byte, error) {
	c.scope = discoveryServices
	return []byte("openapi: 3.0.0"), nil
}

func makeToolRequest(arguments map[string]any) mcp.CallToolRequest {
	return mcp.CallToolRequest{Params: mcp.CallToolParams{Arguments: arguments}}
}

func discoveryTargetArguments(extra map[string]any) map[string]any {
	arguments := map[string]any{"agentId": "agent-1", "namespace": "ns", "workspaceId": "ws"}
	for k, v := range extra {
		arguments[k] = v
	}
	return arguments
}

func TestStartDiscoveryToolPassesServicesAndFailOnError(t *testing.T) {
	discovery := &recordingDiscoveryService{}
	m := mcpService{discoveryService: discovery}

	result, err := m.StartDiscoveryTool(context.Background(), makeToolRequest(discoveryTargetArguments(map[string]any{
		"services":    []any{"svc-a", "svc-b"},
		"failOnError": true,
	})))
	if err != nil || result.IsError {
		t.Fatalf("result = %+v, err = %v", result, err)
	}
	if !discovery.failOnError {
		t.Error("failOnError was not passed to StartDiscovery")
	}
	if got := discovery.request.Services; len(got) != 2 || got[0] != "svc-a" || got[1] != "svc-b" {
		t.Errorf("services = %v, want [svc-a svc-b]", got)
	}
}

func TestListDiscoveredServicesToolScope(t *testing.T) {
	tests := []struct {
		name     string
		services any
		want     string
	}{
		{name: "unscoped", services: nil, want: ""},
		{name: "scoped", services: []any{"svc-a", "svc-b"}, want: "svc-a,svc-b"},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			discovery := &recordingDiscoveryService{}
			m := mcpService{discoveryService: discovery}
			extra := map[string]any{}
			if tt.services != nil {
				extra["services"] = tt.services
			}

			result, err := m.ListDiscoveredServicesTool(context.Background(), makeToolRequest(discoveryTargetArguments(extra)))
			if err != nil || result.IsError {
				t.Fatalf("result = %+v, err = %v", result, err)
			}
			if discovery.scope != tt.want {
				t.Errorf("scope = %q, want %q", discovery.scope, tt.want)
			}
		})
	}
}

func TestGetServiceSpecificationToolReturnsText(t *testing.T) {
	agentClient := &specAgentClient{}
	m := mcpService{
		agentService: &stubAgentService{agent: &view.AgentInstance{AgentId: "agent-1", AgentUrl: "http://agent"}},
		agentClient:  agentClient,
	}

	result, err := m.GetServiceSpecificationTool(context.Background(), makeToolRequest(discoveryTargetArguments(map[string]any{
		"serviceId": "svc-a",
		"fileId":    "openapi.yaml",
	})))
	if err != nil || result.IsError {
		t.Fatalf("result = %+v, err = %v", result, err)
	}
	if agentClient.scope != "" {
		t.Errorf("scope = %q, want empty", agentClient.scope)
	}
	if len(result.Content) != 1 {
		t.Fatalf("got %d content items, want 1", len(result.Content))
	}
	text, ok := result.Content[0].(mcp.TextContent)
	if !ok {
		t.Fatalf("content type = %T, want mcp.TextContent", result.Content[0])
	}
	if text.Text != "openapi: 3.0.0" {
		t.Errorf("text = %q, want %q", text.Text, "openapi: 3.0.0")
	}
}

func TestGetServiceSpecificationToolReportsUnknownAgent(t *testing.T) {
	m := mcpService{agentService: &stubAgentService{}}

	result, err := m.GetServiceSpecificationTool(context.Background(), makeToolRequest(discoveryTargetArguments(map[string]any{
		"serviceId": "svc-a",
		"fileId":    "openapi.yaml",
	})))
	if err != nil {
		t.Fatalf("err = %v", err)
	}
	if !result.IsError {
		t.Error("IsError = false, want true for an unknown agent")
	}
}
