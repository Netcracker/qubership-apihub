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
	denyRead bool
}

func (s mcpBusinessMetricRoleStub) HasRequiredPermissions(context.Context, string, ...view.RolePermission) (bool, error) {
	return !s.denyRead, nil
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
		requiredArg   string
	}{
		{
			name:          ToolNameSearchOperations,
			current:       mcpService.ExecuteSearchTool,
			legacy:        mcpService.ExecuteLegacyRestSearchTool,
			arguments:     map[string]any{"group": packageID, "query": "pets"},
			currentMetric: metrics.MCPSearchToolCalled,
			legacyMetric:  metrics.MCPLegacySearchToolCalled,
			requiredArg:   "query",
		},
		{
			name:          ToolNameGetOperationSpec,
			current:       mcpService.ExecuteGetSpecTool,
			legacy:        mcpService.ExecuteLegacyRestGetSpecTool,
			arguments:     map[string]any{"packageId": packageID, "operationId": "list-pets", "version": "2.0"},
			currentMetric: metrics.MCPGetSpecToolCalled,
			legacyMetric:  metrics.MCPLegacyGetSpecToolCalled,
			requiredArg:   "version",
		},
		{
			name:          ToolNameGetOperationDiff,
			current:       mcpService.ExecuteGetOperationDiffTool,
			legacy:        mcpService.ExecuteLegacyRestGetOperationDiffTool,
			arguments:     map[string]any{"packageId": packageID, "operationId": "list-pets", "version": "2.0", "previousVersion": "1.0"},
			currentMetric: metrics.MCPGetDiffToolCalled,
			legacyMetric:  metrics.MCPLegacyGetDiffToolCalled,
			requiredArg:   "previousVersion",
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
					for _, request := range []struct {
						name     string
						invalid  bool
						denyRead bool
					}{
						{name: "valid"},
						{name: "missing argument", invalid: true},
						{name: "permission denied", denyRead: true},
					} {
						if request.denyRead && tt.name == ToolNameSearchOperations {
							continue
						}
						t.Run(request.name, func(t *testing.T) {
							monitoring := &mcpBusinessMetricMonitoringStub{}
							operations := &mcpBusinessMetricOperationStub{}
							m := mcpService{
								monitoringService: monitoring,
								operationService:  operations,
								roleService:       mcpBusinessMetricRoleStub{denyRead: request.denyRead},
								systemInfoService: mcpSearchSystemInfoStub{},
							}
							arguments := make(map[string]any, len(tt.arguments)+1)
							for key, value := range tt.arguments {
								arguments[key] = value
							}
							if path.name == "current" {
								arguments["apiType"] = string(view.RestApiType)
							}
							if request.invalid {
								delete(arguments, tt.requiredArg)
							}
							result, err := path.execute(m, ctx, mcp.CallToolRequest{
								Params: mcp.CallToolParams{Arguments: arguments},
							})

							require.NoError(t, err)
							require.NotNil(t, result)
							if request.invalid || request.denyRead {
								require.True(t, result.IsError)
								require.Empty(t, operations.calls)
							} else {
								require.False(t, result.IsError)
								require.Equal(t, []string{tt.name}, operations.calls)
							}
							if path.name == "current" && (request.invalid || request.denyRead) {
								require.Empty(t, monitoring.calls)
							} else {
								require.Equal(t, []mcpBusinessMetricCall{{userID: userID, metric: path.metric, key: path.key}}, monitoring.calls)
							}
						})
					}
				})
			}
		})
	}
}
