package service

import (
	"context"
	"testing"

	"github.com/Netcracker/qubership-apihub/backend/portal-backend/metrics"
	"github.com/Netcracker/qubership-apihub/backend/portal-backend/secctx"
	"github.com/Netcracker/qubership-apihub/backend/portal-backend/view"
	"github.com/mark3labs/mcp-go/mcp"
	"github.com/stretchr/testify/require"
)

type mcpBusinessMetricCall struct {
	userID string
	metric string
	key    string
}

type mcpBusinessMetricMonitoringStub struct {
	MonitoringService
	calls []mcpBusinessMetricCall
}

func (s *mcpBusinessMetricMonitoringStub) IncreaseBusinessMetricCounter(userID, metric, key string) {
	s.calls = append(s.calls, mcpBusinessMetricCall{userID: userID, metric: metric, key: key})
}

type mcpBusinessMetricRoleStub struct {
	mcpSearchRoleStub
}

func (mcpBusinessMetricRoleStub) HasRequiredPermissions(context.Context, string, ...view.RolePermission) (bool, error) {
	return true, nil
}

type mcpBusinessMetricOperationStub struct {
	OperationService
	calls []string
}

func (s *mcpBusinessMetricOperationStub) GlobalSearchForOperations(context.Context, view.SearchQueryReq) (*view.SearchResult, error) {
	s.calls = append(s.calls, ToolNameSearchOperations)
	return &view.SearchResult{}, nil
}

func (s *mcpBusinessMetricOperationStub) GetOperation(context.Context, view.OperationBasicSearchReq) (interface{}, error) {
	s.calls = append(s.calls, ToolNameGetOperationSpec)
	var operation interface{} = view.RestOperationSingleView{}
	return &operation, nil
}

func (s *mcpBusinessMetricOperationStub) GetOperationChanges(context.Context, string, string, string, string, string, string, []string) (*view.OperationChangesView, error) {
	s.calls = append(s.calls, ToolNameGetOperationDiff)
	return &view.OperationChangesView{}, nil
}

func TestMCPToolBusinessMetrics(t *testing.T) {
	const (
		userID     = "mcp-user"
		packageID  = "WS.a"
		client     = "test-client/1.0"
		currentKey = "rest|" + client + "|" + packageID
		legacyKey  = client + "|" + packageID
	)
	ctx := SetMCPClientLabel(secctx.CreateFromId(context.Background(), userID), client)
	for _, tt := range []struct {
		name          string
		current       func(mcpService, context.Context, mcp.CallToolRequest) (*mcp.CallToolResult, error)
		legacy        func(mcpService, context.Context, mcp.CallToolRequest) (*mcp.CallToolResult, error)
		arguments     map[string]any
		currentMetric string
		legacyMetric  string
	}{
		{
			name:          ToolNameSearchOperations,
			current:       mcpService.ExecuteSearchTool,
			legacy:        mcpService.ExecuteLegacyRestSearchTool,
			arguments:     map[string]any{"group": packageID, "query": "pets"},
			currentMetric: metrics.MCPSearchToolCalled,
			legacyMetric:  metrics.MCPLegacySearchToolCalled,
		},
		{
			name:          ToolNameGetOperationSpec,
			current:       mcpService.ExecuteGetSpecTool,
			legacy:        mcpService.ExecuteLegacyRestGetSpecTool,
			arguments:     map[string]any{"packageId": packageID, "operationId": "list-pets", "version": "2.0"},
			currentMetric: metrics.MCPGetSpecToolCalled,
			legacyMetric:  metrics.MCPLegacyGetSpecToolCalled,
		},
		{
			name:          ToolNameGetOperationDiff,
			current:       mcpService.ExecuteGetOperationDiffTool,
			legacy:        mcpService.ExecuteLegacyRestGetOperationDiffTool,
			arguments:     map[string]any{"packageId": packageID, "operationId": "list-pets", "version": "2.0", "previousVersion": "1.0"},
			currentMetric: metrics.MCPGetDiffToolCalled,
			legacyMetric:  metrics.MCPLegacyGetDiffToolCalled,
		},
	} {
		t.Run(tt.name, func(t *testing.T) {
			for _, path := range []struct {
				name    string
				execute func(mcpService, context.Context, mcp.CallToolRequest) (*mcp.CallToolResult, error)
				metric  string
				key     string
			}{
				{"current", tt.current, tt.currentMetric, currentKey},
				{"legacy", tt.legacy, tt.legacyMetric, legacyKey},
			} {
				t.Run(path.name, func(t *testing.T) {
					monitoring := &mcpBusinessMetricMonitoringStub{}
					operations := &mcpBusinessMetricOperationStub{}
					m := mcpService{
						monitoringService: monitoring,
						operationService:  operations,
						roleService:       mcpBusinessMetricRoleStub{},
						systemInfoService: mcpSearchSystemInfoStub{},
					}
					arguments := make(map[string]any, len(tt.arguments)+1)
					for key, value := range tt.arguments {
						arguments[key] = value
					}
					if path.name == "current" {
						arguments["apiType"] = string(view.RestApiType)
					}
					result, err := path.execute(m, ctx, mcp.CallToolRequest{
						Params: mcp.CallToolParams{Arguments: arguments},
					})

					require.NoError(t, err)
					require.NotNil(t, result)
					require.False(t, result.IsError)
					require.Equal(t, []string{tt.name}, operations.calls)
					require.Equal(t, []mcpBusinessMetricCall{{userID: userID, metric: path.metric, key: path.key}}, monitoring.calls)
				})
			}
		})
	}
}
