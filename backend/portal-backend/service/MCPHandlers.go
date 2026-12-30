package service

import (
	"context"
	"encoding/json"
	"fmt"
	"strings"
	"time"

	"github.com/Netcracker/qubership-apihub/backend/portal-backend/entity"
	"github.com/Netcracker/qubership-apihub/backend/portal-backend/exception"
	"github.com/Netcracker/qubership-apihub/backend/portal-backend/metrics"
	"github.com/Netcracker/qubership-apihub/backend/portal-backend/secctx"
	"github.com/Netcracker/qubership-apihub/backend/portal-backend/view"
	"github.com/mark3labs/mcp-go/mcp"
	log "github.com/sirupsen/logrus"
)

// mcpListDefaultLimit is the default page size for MCP navigation and contract-listing tools
// (list_workspace_packages, list_package_versions, list_ddl_entities, list_mcp_contract_entities).
const mcpListDefaultLimit = 100

// MCPToolCallTimeout bounds one tool execution, for both the AI chat tool loop and external MCP
// clients. It is roughly 2x the ~2-min non-selective global search, so a hung query cannot hold a
// DB pool connection indefinitely.
const MCPToolCallTimeout = 4 * time.Minute

const mcpSearchGroupsArg = "groups"

func withInjectedMCPArg(req mcp.CallToolRequest, key string, value any) mcp.CallToolRequest {
	src, _ := req.Params.Arguments.(map[string]any)
	args := make(map[string]any, len(src)+1)
	for k, v := range src {
		args[k] = v
	}
	if _, exists := args[key]; !exists {
		args[key] = value
	}
	req.Params.Arguments = args
	return req
}

func mcpLegacyMetricKey(ctx context.Context, packageOrGroup string) string {
	return MCPClientLabelFromCtx(ctx) + "|" + packageOrGroup
}

func observeMCPToolCall(ctx context.Context, tool string, apiType string) {
	metrics.MCPToolCallsTotal.WithLabelValues(tool, MCPClientLabelFromCtx(ctx), apiType).Inc()
}

func validateMCPGroup(group, workspace string) error {
	if group == "" {
		return nil
	}
	if workspace != "" && group != workspace && !strings.HasPrefix(group, workspace+".") {
		log.Errorf("Group parameter should start with %s. Given: %s", workspace, group)
		return fmt.Errorf("Requested package is not allowed for search, only packages from workspace %s are allowed", workspace)
	}
	return nil
}

func validateMCPGroups(groups []string, workspace string) error {
	for _, group := range groups {
		if err := validateMCPGroup(group, workspace); err != nil {
			return err
		}
	}
	return nil
}

func getMCPSearchGroups(req mcp.CallToolRequest) ([]string, error) {
	if value, ok := req.GetArguments()[mcpSearchGroupsArg]; !ok || value == nil {
		return nil, nil
	}
	groups, err := req.RequireStringSlice(mcpSearchGroupsArg)
	if err != nil {
		return nil, err
	}
	if len(groups) == 0 {
		return nil, fmt.Errorf("argument %q must contain at least one packageId; omit it to search the whole workspace", mcpSearchGroupsArg)
	}
	for i, group := range groups {
		if group == "" {
			return nil, fmt.Errorf("item %d in argument %q is empty; pass a packageId", i, mcpSearchGroupsArg)
		}
	}
	return groups, nil
}

// resolveMCPSearchPackageIds maps optional MCP group filters to SearchQueryReq.PackageIds.
// When no group is given, scope to the whole workspace (same as REST SearchController).
func resolveMCPSearchPackageIds(groups []string, workspace string) []string {
	result := make([]string, 0, len(groups))
	seen := make(map[string]struct{}, len(groups))
	for _, group := range groups {
		if group == "" {
			continue
		}
		if _, ok := seen[group]; ok {
			continue
		}
		seen[group] = struct{}{}
		result = append(result, group)
	}
	if len(result) == 0 {
		return []string{workspace}
	}
	return result
}

// resolveMCPSearchVersions maps an optional MCP release filter to SearchQueryReq.Versions.
// When release is omitted, return an empty slice so SQL does not filter by version.
func resolveMCPSearchVersions(release string) []string {
	if release == "" {
		return []string{}
	}
	return []string{release}
}

func (m mcpService) ExecuteLegacyRestSearchTool(ctx context.Context, req mcp.CallToolRequest) (*mcp.CallToolResult, error) {
	ctx, cancel := context.WithTimeout(ctx, MCPToolCallTimeout)
	defer cancel()
	mcpWorkspace := m.systemInfoService.GetAiMCPConfig().Workspace
	group := req.GetString("group", mcpWorkspace)
	if err := validateMCPGroup(group, mcpWorkspace); err != nil {
		return mcp.NewToolResultError(err.Error()), nil
	}
	userID := secctx.GetUserId(ctx)
	m.monitoringService.IncreaseBusinessMetricCounter(
		userID,
		metrics.MCPLegacySearchToolCalled,
		mcpLegacyMetricKey(ctx, group),
	)
	observeMCPToolCall(ctx, LegacyToolNameSearchRestOperations, string(view.RestApiType))
	log.Debugf("%s: delegating to %s with apiType=rest", LegacyToolNameSearchRestOperations, ToolNameSearchOperations)
	searchReq, err := makeMCPSearchRequest(withInjectedMCPArg(req, "apiType", string(view.RestApiType)), mcpWorkspace, resolveMCPSearchPackageIds([]string{group}, mcpWorkspace))
	if err != nil {
		return mcp.NewToolResultError(err.Error()), nil
	}
	return m.executeSearchCore(ctx, searchReq, ToolNameSearchOperations)
}

func (m mcpService) ExecuteLegacyRestGetSpecTool(ctx context.Context, req mcp.CallToolRequest) (*mcp.CallToolResult, error) {
	ctx, cancel := context.WithTimeout(ctx, MCPToolCallTimeout)
	defer cancel()
	if packageId, err := req.RequireString("packageId"); err == nil {
		userID := secctx.GetUserId(ctx)
		m.monitoringService.IncreaseBusinessMetricCounter(
			userID,
			metrics.MCPLegacyGetSpecToolCalled,
			mcpLegacyMetricKey(ctx, packageId),
		)
		observeMCPToolCall(ctx, LegacyToolNameGetRestOperationSpec, string(view.RestApiType))
	}
	log.Debugf("%s: delegating to %s with apiType=rest", LegacyToolNameGetRestOperationSpec, ToolNameGetOperationSpec)
	searchReq, err := m.makeMCPGetSpecRequest(ctx, withInjectedMCPArg(req, "apiType", string(view.RestApiType)))
	if err != nil {
		return mcp.NewToolResultError(err.Error()), nil
	}
	return m.executeGetSpecTool(ctx, searchReq)
}

func (m mcpService) ExecuteLegacyRestGetOperationDiffTool(ctx context.Context, req mcp.CallToolRequest) (*mcp.CallToolResult, error) {
	ctx, cancel := context.WithTimeout(ctx, MCPToolCallTimeout)
	defer cancel()
	if packageId, err := req.RequireString("packageId"); err == nil {
		userID := secctx.GetUserId(ctx)
		m.monitoringService.IncreaseBusinessMetricCounter(
			userID,
			metrics.MCPLegacyGetDiffToolCalled,
			mcpLegacyMetricKey(ctx, packageId),
		)
		observeMCPToolCall(ctx, LegacyToolNameGetRestOperationDiff, string(view.RestApiType))
	}
	log.Debugf("%s: delegating to %s with apiType=rest", LegacyToolNameGetRestOperationDiff, ToolNameGetOperationDiff)
	diffReq, err := m.makeMCPOperationDiffRequest(ctx, withInjectedMCPArg(req, "apiType", string(view.RestApiType)))
	if err != nil {
		return mcp.NewToolResultError(err.Error()), nil
	}
	return m.executeGetOperationDiffTool(ctx, diffReq)
}

// ExecuteGetSpecTool executes the get_api_operation_specification tool
func (m mcpService) ExecuteGetSpecTool(ctx context.Context, req mcp.CallToolRequest) (*mcp.CallToolResult, error) {
	ctx, cancel := context.WithTimeout(ctx, MCPToolCallTimeout)
	defer cancel()
	searchReq, err := m.makeMCPGetSpecRequest(ctx, req)
	if err != nil {
		return mcp.NewToolResultError(err.Error()), nil
	}
	m.monitoringService.IncreaseBusinessMetricCounter(secctx.GetUserId(ctx), metrics.MCPGetSpecToolCalled, mcpMetricKey(ctx, searchReq.ApiType, searchReq.PackageId))
	return m.executeGetSpecTool(ctx, searchReq)
}

func (m mcpService) makeMCPGetSpecRequest(ctx context.Context, req mcp.CallToolRequest) (view.OperationBasicSearchReq, error) {
	packageId, err := req.RequireString("packageId")
	if err != nil {
		return view.OperationBasicSearchReq{}, err
	}
	sufficientPrivileges, err := m.roleService.HasRequiredPermissions(ctx, packageId, view.ReadPermission)
	if err != nil {
		return view.OperationBasicSearchReq{}, fmt.Errorf("Failed to check user privileges: %s", err.Error())
	}
	if !sufficientPrivileges {
		return view.OperationBasicSearchReq{}, fmt.Errorf(exception.InsufficientPrivilegesMsg)
	}
	apiType, err := requireMCPApiType(req, view.RestApiType, view.AsyncapiApiType)
	if err != nil {
		return view.OperationBasicSearchReq{}, err
	}
	operationId, err := req.RequireString("operationId")
	if err != nil {
		return view.OperationBasicSearchReq{}, err
	}
	version, err := req.RequireString("version")
	if err != nil {
		return view.OperationBasicSearchReq{}, err
	}

	return view.OperationBasicSearchReq{
		PackageId:   packageId,
		Version:     version,
		OperationId: operationId,
		ApiType:     apiType,
		IncludeData: true,
	}, nil
}

func (m mcpService) executeGetSpecTool(ctx context.Context, searchReq view.OperationBasicSearchReq) (*mcp.CallToolResult, error) {
	observeMCPToolCall(ctx, ToolNameGetOperationSpec, searchReq.ApiType)

	log.Debugf("get_api_operation_specification: apiType=%s, operationId=%s, packageId=%s, version=%s", searchReq.ApiType, searchReq.OperationId, searchReq.PackageId, searchReq.Version)

	operationViewInterface, err := m.operationService.GetOperation(ctx, searchReq)
	if err != nil {
		return nil, err
	}

	operationData, err := extractOperationData(operationViewInterface)
	if err != nil {
		return mcp.NewToolResultError(err.Error()), nil
	}

	payload := map[string]any{"operationData": operationData}

	// Log MCP tool response at debug level
	payloadJSON, _ := json.Marshal(payload)
	log.Debugf("MCP tool get_api_operation_specification response: %s", string(payloadJSON))

	return mcp.NewToolResultStructuredOnly(payload), nil
}

// ExecuteSearchTool searches the configured AI MCP workspace.
//
// Deprecated: Use ExecuteSearchToolV3.
func (m mcpService) ExecuteSearchTool(ctx context.Context, req mcp.CallToolRequest) (*mcp.CallToolResult, error) {
	ctx, cancel := context.WithTimeout(ctx, MCPToolCallTimeout)
	defer cancel()
	workspace := m.systemInfoService.GetAiMCPConfig().Workspace
	group := req.GetString("group", "")
	if err := validateMCPGroup(group, workspace); err != nil {
		return mcp.NewToolResultError(err.Error()), nil
	}
	searchReq, err := makeMCPSearchRequest(req, workspace, resolveMCPSearchPackageIds([]string{group}, workspace))
	if err != nil {
		return mcp.NewToolResultError(err.Error()), nil
	}
	m.monitoringService.IncreaseBusinessMetricCounter(secctx.GetUserId(ctx), metrics.MCPSearchToolCalled, mcpMetricKey(ctx, searchReq.ApiType, strings.Join(searchReq.PackageIds, ",")))
	return m.executeSearchCore(ctx, searchReq, ToolNameSearchOperations)
}

// ExecuteSearchToolV2 searches a caller-supplied workspace with an optional group.
//
// Deprecated: Use ExecuteSearchToolV3.
func (m mcpService) ExecuteSearchToolV2(ctx context.Context, req mcp.CallToolRequest) (*mcp.CallToolResult, error) {
	ctx, cancel := context.WithTimeout(ctx, MCPToolCallTimeout)
	defer cancel()
	workspace, err := req.RequireString("workspace")
	if err != nil {
		return mcp.NewToolResultError(err.Error()), nil
	}
	group := req.GetString("group", "")
	if err := validateMCPGroup(group, workspace); err != nil {
		return mcp.NewToolResultError(err.Error()), nil
	}
	searchReq, err := makeMCPSearchRequest(req, workspace, resolveMCPSearchPackageIds([]string{group}, workspace))
	if err != nil {
		return mcp.NewToolResultError(err.Error()), nil
	}
	m.monitoringService.IncreaseBusinessMetricCounter(secctx.GetUserId(ctx), metrics.MCPSearchV2ToolCalled, mcpMetricKey(ctx, searchReq.ApiType, strings.Join(searchReq.PackageIds, ",")))
	return m.executeSearchCore(ctx, searchReq, ToolNameSearchOperationsV2)
}

// ExecuteSearchToolV3 searches a caller-supplied workspace with optional group filters.
func (m mcpService) ExecuteSearchToolV3(ctx context.Context, req mcp.CallToolRequest) (*mcp.CallToolResult, error) {
	ctx, cancel := context.WithTimeout(ctx, MCPToolCallTimeout)
	defer cancel()
	workspace, err := req.RequireString("workspace")
	if err != nil {
		return mcp.NewToolResultError(err.Error()), nil
	}
	groups, err := getMCPSearchGroups(req)
	if err != nil {
		return mcp.NewToolResultError(err.Error()), nil
	}
	if err := validateMCPGroups(groups, workspace); err != nil {
		return mcp.NewToolResultError(err.Error()), nil
	}
	searchReq, err := makeMCPSearchRequest(req, workspace, resolveMCPSearchPackageIds(groups, workspace))
	if err != nil {
		return mcp.NewToolResultError(err.Error()), nil
	}
	m.monitoringService.IncreaseBusinessMetricCounter(secctx.GetUserId(ctx), metrics.MCPSearchV3ToolCalled, mcpMetricKey(ctx, searchReq.ApiType, strings.Join(searchReq.PackageIds, ",")))
	return m.executeSearchCore(ctx, searchReq, ToolNameSearchOperationsV3)
}

func makeMCPSearchRequest(req mcp.CallToolRequest, workspace string, packageIds []string) (view.SearchQueryReq, error) {
	apiType, err := requireMCPTypeParam(req, string(view.RestApiType), string(view.GraphqlApiType), string(view.AsyncapiApiType), view.ContractTypeDdl, view.ContractTypeMcp)
	if err != nil {
		return view.SearchQueryReq{}, err
	}
	q, err := req.RequireString("query")
	if err != nil {
		return view.SearchQueryReq{}, err
	}

	limit := req.GetInt("limit", 100)
	page := req.GetInt("page", 0)
	releaseVersion := req.GetString("release", "")
	versions := resolveMCPSearchVersions(releaseVersion)

	log.Debugf("search_api_operations: apiType=%s, query=%s, limit=%d, page=%d, packageIds=%s, releaseVersion=%s, workspace=%s", apiType, q, limit, page, packageIds, releaseVersion, workspace)

	return view.SearchQueryReq{
		SearchString: q,
		ApiType:      apiType,
		PackageIds:   packageIds,
		Workspace:    workspace,
		Versions:     versions,
		Status:       view.Release.String(),
		Limit:        limit,
		Page:         page,
	}, nil
}

func (m mcpService) executeSearchCore(ctx context.Context, searchReq view.SearchQueryReq, tool string) (*mcp.CallToolResult, error) {
	observeMCPToolCall(ctx, tool, searchReq.ApiType)
	visibleRoots, err := m.roleService.GetWorkspacePackageVisibilityRoots(ctx, searchReq.Workspace)
	if err != nil {
		return mcp.NewToolResultError(fmt.Sprintf("Failed to resolve package visibility: %s", err.Error())), nil
	}
	searchReq.VisiblePackageRoots = visibleRoots

	var payload map[string]any
	switch searchReq.ApiType {
	case view.ContractTypeDdl:
		searchResult, err := m.ddlContractService.GlobalSearchForDDL(ctx, searchReq)
		if err != nil {
			return nil, err
		}
		items := []interface{}{}
		if searchResult != nil && searchResult.DdlContracts != nil {
			for _, item := range *searchResult.DdlContracts {
				items = append(items, item)
			}
		}
		payload = map[string]any{"items": transformContractSearchResults(items)}
	case view.ContractTypeMcp:
		searchResult, err := m.mcpContractService.GlobalSearchForMCP(ctx, searchReq)
		if err != nil {
			return nil, err
		}
		items := []interface{}{}
		if searchResult != nil && searchResult.McpContracts != nil {
			for _, item := range *searchResult.McpContracts {
				items = append(items, item)
			}
		}
		payload = map[string]any{"items": transformContractSearchResults(items)}
	default:
		searchResult, err := m.operationService.GlobalSearchForOperations(ctx, searchReq)
		if err != nil {
			return nil, err
		}
		operations := []interface{}{}
		if searchResult != nil && searchResult.Operations != nil {
			operations = *searchResult.Operations
		}
		payload = map[string]any{"items": transformOperations(operations)}
	}

	// Log MCP tool response at debug level
	payloadJSON, _ := json.Marshal(payload)
	log.Debugf("MCP tool search_api_operations response: %s", string(payloadJSON))

	return mcp.NewToolResultStructuredOnly(payload), nil
}

// ExecuteListWorkspacesTool executes the list_workspaces tool
func (m mcpService) ExecuteListWorkspacesTool(ctx context.Context, req mcp.CallToolRequest) (*mcp.CallToolResult, error) {
	log.Debugf("list_workspaces: listing accessible workspaces")

	m.monitoringService.IncreaseBusinessMetricCounter(secctx.GetUserId(ctx), metrics.MCPListWorkspacesToolCalled, mcpListWorkspacesMetricKey)
	observeMCPToolCall(ctx, ToolNameListWorkspaces, "")

	workspaceListReq := view.PackageListReq{
		Kind:  []string{entity.KIND_WORKSPACE},
		Limit: mcpWorkspacesListLimit,
	}

	workspaces, err := m.packageService.GetPackagesList(ctx, workspaceListReq)
	if err != nil {
		log.Errorf("Failed to get workspaces list: %v", err)
		return nil, fmt.Errorf("failed to get workspaces list: %w", err)
	}

	payload := convertPackagesToWorkspacesMCP(workspaces)

	payloadJSON, _ := json.Marshal(payload)
	log.Debugf("MCP tool list_workspaces response: %s", string(payloadJSON))

	return mcp.NewToolResultStructuredOnly(payload), nil
}

// ExecuteListWorkspacePackagesTool executes the list_workspace_packages tool
func (m mcpService) ExecuteListWorkspacePackagesTool(ctx context.Context, req mcp.CallToolRequest) (*mcp.CallToolResult, error) {
	ctx, cancel := context.WithTimeout(ctx, MCPToolCallTimeout)
	defer cancel()
	workspace, err := req.RequireString("workspace")
	if err != nil {
		return mcp.NewToolResultError(err.Error()), nil
	}
	page := req.GetInt("page", 0)
	limit := req.GetInt("limit", mcpListDefaultLimit)
	textFilter := req.GetString("textFilter", "")

	log.Debugf("list_workspace_packages: workspace=%s, page=%d, limit=%d, textFilter=%s", workspace, page, limit, textFilter)

	m.monitoringService.IncreaseBusinessMetricCounter(secctx.GetUserId(ctx), metrics.MCPListWorkspacePackagesToolCalled, workspace)
	observeMCPToolCall(ctx, ToolNameListWorkspacePackages, "")

	packageListReq := view.PackageListReq{
		Kind:               []string{entity.KIND_PACKAGE},
		ShowAllDescendants: true,
		ParentId:           workspace,
		TextFilter:         textFilter,
		Limit:              limit,
		Offset:             page * limit,
	}

	packages, err := m.packageService.GetPackagesList(ctx, packageListReq)
	if err != nil {
		return nil, err
	}

	payload := map[string]any{"packages": convertPackagesToMCP(packages).Packages}

	payloadJSON, _ := json.Marshal(payload)
	log.Debugf("MCP tool list_workspace_packages response: %s", string(payloadJSON))

	return mcp.NewToolResultStructuredOnly(payload), nil
}

// ExecuteListPackageVersionsTool executes the list_package_versions tool
func (m mcpService) ExecuteListPackageVersionsTool(ctx context.Context, req mcp.CallToolRequest) (*mcp.CallToolResult, error) {
	ctx, cancel := context.WithTimeout(ctx, MCPToolCallTimeout)
	defer cancel()
	packageId, err := req.RequireString("packageId")
	if err != nil {
		return mcp.NewToolResultError(err.Error()), nil
	}
	sufficientPrivileges, err := m.roleService.HasRequiredPermissions(ctx, packageId, view.ReadPermission)
	if err != nil {
		return mcp.NewToolResultError(fmt.Sprintf("Failed to check user privileges: %s", err.Error())), nil
	}
	if !sufficientPrivileges {
		return mcp.NewToolResultError(exception.InsufficientPrivilegesMsg), nil
	}

	status := req.GetString("status", view.Release.String())
	page := req.GetInt("page", 0)
	limit := req.GetInt("limit", mcpListDefaultLimit)

	log.Debugf("list_package_versions: packageId=%s, status=%s, page=%d, limit=%d", packageId, status, page, limit)

	m.monitoringService.IncreaseBusinessMetricCounter(secctx.GetUserId(ctx), metrics.MCPListPackageVersionsToolCalled, packageId)
	observeMCPToolCall(ctx, ToolNameListPackageVersions, "")

	versionsReq := view.VersionListReq{
		PackageId: packageId,
		Statuses:  []string{status},
		Limit:     limit,
		Page:      page,
		SortBy:    view.VersionSortByVersion,
		SortOrder: view.VersionSortOrderDesc,
	}
	versionsView, err := m.versionService.GetPackageVersionsView(ctx, versionsReq, false)
	if err != nil {
		return nil, err
	}

	var versions []view.PublishedVersionListView
	if versionsView != nil {
		versions = versionsView.Versions
	}
	payload := map[string]any{"versions": versions}

	payloadJSON, _ := json.Marshal(payload)
	log.Debugf("MCP tool list_package_versions response: %s", string(payloadJSON))

	return mcp.NewToolResultStructuredOnly(payload), nil
}

// ExecuteGetOperationDiffTool executes the get_api_operation_diff tool
func (m mcpService) ExecuteGetOperationDiffTool(ctx context.Context, req mcp.CallToolRequest) (*mcp.CallToolResult, error) {
	ctx, cancel := context.WithTimeout(ctx, MCPToolCallTimeout)
	defer cancel()
	diffReq, err := m.makeMCPOperationDiffRequest(ctx, req)
	if err != nil {
		return mcp.NewToolResultError(err.Error()), nil
	}
	m.monitoringService.IncreaseBusinessMetricCounter(secctx.GetUserId(ctx), metrics.MCPGetDiffToolCalled, mcpMetricKey(ctx, diffReq.apiType, diffReq.packageId))
	return m.executeGetOperationDiffTool(ctx, diffReq)
}

type mcpOperationDiffRequest struct {
	packageId       string
	apiType         string
	operationId     string
	version         string
	previousVersion string
	severities      []string
}

func (m mcpService) makeMCPOperationDiffRequest(ctx context.Context, req mcp.CallToolRequest) (mcpOperationDiffRequest, error) {
	packageId, err := req.RequireString("packageId")
	if err != nil {
		return mcpOperationDiffRequest{}, err
	}
	sufficientPrivileges, err := m.roleService.HasRequiredPermissions(ctx, packageId, view.ReadPermission)
	if err != nil {
		return mcpOperationDiffRequest{}, fmt.Errorf("Failed to check user privileges: %s", err.Error())
	}
	if !sufficientPrivileges {
		return mcpOperationDiffRequest{}, fmt.Errorf(exception.InsufficientPrivilegesMsg)
	}
	apiType, err := requireMCPApiType(req, view.RestApiType, view.AsyncapiApiType)
	if err != nil {
		return mcpOperationDiffRequest{}, err
	}
	operationId, err := req.RequireString("operationId")
	if err != nil {
		return mcpOperationDiffRequest{}, err
	}
	previousVersion, err := req.RequireString("previousVersion")
	if err != nil {
		return mcpOperationDiffRequest{}, err
	}

	version, err := req.RequireString("version")
	if err != nil {
		return mcpOperationDiffRequest{}, err
	}
	severities, err := getMCPSeverities(req)
	if err != nil {
		return mcpOperationDiffRequest{}, err
	}

	return mcpOperationDiffRequest{
		packageId:       packageId,
		apiType:         apiType,
		operationId:     operationId,
		version:         version,
		previousVersion: previousVersion,
		severities:      severities,
	}, nil
}

func (m mcpService) executeGetOperationDiffTool(ctx context.Context, req mcpOperationDiffRequest) (*mcp.CallToolResult, error) {
	observeMCPToolCall(ctx, ToolNameGetOperationDiff, req.apiType)

	log.Debugf("get_api_operation_diff: apiType=%s, operationId=%s, packageId=%s, version=%s, previousVersion=%s, severity=%v", req.apiType, req.operationId, req.packageId, req.version, req.previousVersion, req.severities)

	operationChangesView, err := m.operationService.GetOperationChanges(ctx, req.packageId, req.version, req.operationId, req.packageId, req.previousVersion, "", req.severities)
	if err != nil {
		return nil, err
	}

	payload := map[string]any{"operationChangesList": operationChangesView.Changes}

	// Log MCP tool response at debug level
	payloadJSON, _ := json.Marshal(payload)
	log.Debugf("MCP tool get_api_operation_diff response: %s", string(payloadJSON))

	return mcp.NewToolResultStructuredOnly(payload), nil
}

// ExecuteGetDocumentTool executes the get_document tool
func (m mcpService) ExecuteGetDocumentTool(ctx context.Context, req mcp.CallToolRequest) (*mcp.CallToolResult, error) {
	ctx, cancel := context.WithTimeout(ctx, MCPToolCallTimeout)
	defer cancel()
	packageId, err := req.RequireString("packageId")
	if err != nil {
		return mcp.NewToolResultError(err.Error()), nil
	}
	sufficientPrivileges, err := m.roleService.HasRequiredPermissions(ctx, packageId, view.ReadPermission)
	if err != nil {
		return mcp.NewToolResultError(fmt.Sprintf("Failed to check user privileges: %s", err.Error())), nil
	}
	if !sufficientPrivileges {
		return mcp.NewToolResultError(exception.InsufficientPrivilegesMsg), nil
	}
	apiType, err := requireMCPTypeParam(req, string(view.RestApiType), string(view.GraphqlApiType), string(view.AsyncapiApiType), view.ContractTypeDdl, view.ContractTypeMcp)
	if err != nil {
		return mcp.NewToolResultError(err.Error()), nil
	}
	version, err := req.RequireString("version")
	if err != nil {
		return mcp.NewToolResultError(err.Error()), nil
	}
	slug, err := req.RequireString("slug")
	if err != nil {
		return mcp.NewToolResultError(err.Error()), nil
	}

	userID := secctx.GetUserId(ctx)
	m.monitoringService.IncreaseBusinessMetricCounter(userID, metrics.MCPGetDocumentToolCalled, mcpMetricKey(ctx, apiType, packageId))
	observeMCPToolCall(ctx, ToolNameGetDocument, apiType)

	log.Debugf("get_document: apiType=%s, packageId=%s, version=%s, slug=%s", apiType, packageId, version, slug)

	document, documentData, err := m.versionService.GetLatestContentDataBySlug(ctx, packageId, version, slug)
	if err != nil {
		return nil, err
	}
	payload, err := makeMCPDocumentPayload(apiType, document, documentData)
	if err != nil {
		return mcp.NewToolResultError(err.Error()), nil
	}

	log.Debugf("MCP tool get_document response: packageId=%s, version=%s, slug=%s, dataBytes=%d", packageId, version, slug, len(documentData.Data))

	return mcp.NewToolResultStructuredOnly(payload), nil
}

// ExecuteListApiOperationsTool executes the list_api_operations tool
func (m mcpService) ExecuteListApiOperationsTool(ctx context.Context, req mcp.CallToolRequest) (*mcp.CallToolResult, error) {
	ctx, cancel := context.WithTimeout(ctx, MCPToolCallTimeout)
	defer cancel()
	packageId, err := req.RequireString("packageId")
	if err != nil {
		return mcp.NewToolResultError(err.Error()), nil
	}
	sufficientPrivileges, err := m.roleService.HasRequiredPermissions(ctx, packageId, view.ReadPermission)
	if err != nil {
		return mcp.NewToolResultError(fmt.Sprintf("Failed to check user privileges: %s", err.Error())), nil
	}
	if !sufficientPrivileges {
		return mcp.NewToolResultError(exception.InsufficientPrivilegesMsg), nil
	}
	version, err := req.RequireString("version")
	if err != nil {
		return mcp.NewToolResultError(err.Error()), nil
	}
	apiType, err := requireMCPApiType(req, view.RestApiType, view.GraphqlApiType, view.AsyncapiApiType)
	if err != nil {
		return mcp.NewToolResultError(err.Error()), nil
	}
	textFilter := req.GetString("textFilter", "")
	limit := req.GetInt("limit", mcpListDefaultLimit)
	page := req.GetInt("page", 0)

	m.monitoringService.IncreaseBusinessMetricCounter(secctx.GetUserId(ctx), metrics.MCPListApiOperationsToolCalled, mcpMetricKey(ctx, apiType, packageId))
	observeMCPToolCall(ctx, ToolNameListApiOperations, apiType)

	log.Debugf("list_api_operations: packageId=%s, version=%s, apiType=%s, textFilter=%s, limit=%d, page=%d", packageId, version, apiType, textFilter, limit, page)

	result, err := m.operationService.GetOperations(ctx, packageId, version, false, view.OperationListReq{
		ApiType:    apiType,
		TextFilter: textFilter,
		Limit:      limit,
		Page:       page,
	})
	if err != nil {
		return nil, err
	}

	payload := map[string]any{"operations": result.Operations, "packages": result.Packages}

	payloadJSON, _ := json.Marshal(payload)
	log.Debugf("MCP tool list_api_operations response: %s", string(payloadJSON))

	return mcp.NewToolResultStructuredOnly(payload), nil
}

// ExecuteListDdlEntitiesTool executes the list_ddl_entities tool
func (m mcpService) ExecuteListDdlEntitiesTool(ctx context.Context, req mcp.CallToolRequest) (*mcp.CallToolResult, error) {
	packageId, err := req.RequireString("packageId")
	if err != nil {
		return mcp.NewToolResultError(err.Error()), nil
	}
	sufficientPrivileges, err := m.roleService.HasRequiredPermissions(ctx, packageId, view.ReadPermission)
	if err != nil {
		return mcp.NewToolResultError(fmt.Sprintf("Failed to check user privileges: %s", err.Error())), nil
	}
	if !sufficientPrivileges {
		return mcp.NewToolResultError(exception.InsufficientPrivilegesMsg), nil
	}
	version, err := req.RequireString("version")
	if err != nil {
		return mcp.NewToolResultError(err.Error()), nil
	}
	textFilter := req.GetString("textFilter", "")
	limit := req.GetInt("limit", mcpListDefaultLimit)
	page := req.GetInt("page", 0)

	m.monitoringService.IncreaseBusinessMetricCounter(secctx.GetUserId(ctx), metrics.MCPListDdlEntitiesToolCalled, mcpMetricKey(ctx, view.ContractTypeDdl, packageId))
	observeMCPToolCall(ctx, ToolNameListDdlEntities, view.ContractTypeDdl)

	log.Debugf("list_ddl_entities: packageId=%s, version=%s, textFilter=%s, limit=%d, page=%d", packageId, version, textFilter, limit, page)

	result, err := m.ddlContractService.ListDdlEntities(ctx, packageId, version, "", textFilter, limit, page*limit)
	if err != nil {
		return nil, err
	}

	payload := map[string]any{"entities": result.Entities, "packages": result.Packages}

	payloadJSON, _ := json.Marshal(payload)
	log.Debugf("MCP tool list_ddl_entities response: %s", string(payloadJSON))

	return mcp.NewToolResultStructuredOnly(payload), nil
}

// ExecuteGetDdlEntityTool executes the get_ddl_entity tool
func (m mcpService) ExecuteGetDdlEntityTool(ctx context.Context, req mcp.CallToolRequest) (*mcp.CallToolResult, error) {
	packageId, err := req.RequireString("packageId")
	if err != nil {
		return mcp.NewToolResultError(err.Error()), nil
	}
	sufficientPrivileges, err := m.roleService.HasRequiredPermissions(ctx, packageId, view.ReadPermission)
	if err != nil {
		return mcp.NewToolResultError(fmt.Sprintf("Failed to check user privileges: %s", err.Error())), nil
	}
	if !sufficientPrivileges {
		return mcp.NewToolResultError(exception.InsufficientPrivilegesMsg), nil
	}
	version, err := req.RequireString("version")
	if err != nil {
		return mcp.NewToolResultError(err.Error()), nil
	}
	ddlEntityId, err := req.RequireString("ddlEntityId")
	if err != nil {
		return mcp.NewToolResultError(err.Error()), nil
	}
	includeData := req.GetBool("includeData", true)

	m.monitoringService.IncreaseBusinessMetricCounter(secctx.GetUserId(ctx), metrics.MCPGetDdlEntityToolCalled, mcpMetricKey(ctx, view.ContractTypeDdl, packageId))
	observeMCPToolCall(ctx, ToolNameGetDdlEntity, view.ContractTypeDdl)

	log.Debugf("get_ddl_entity: packageId=%s, version=%s, ddlEntityId=%s, includeData=%t", packageId, version, ddlEntityId, includeData)

	result, err := m.ddlContractService.GetDdlEntity(ctx, packageId, version, ddlEntityId, includeData)
	if err != nil {
		return nil, err
	}

	payload := map[string]any{"entity": result}

	payloadJSON, _ := json.Marshal(payload)
	log.Debugf("MCP tool get_ddl_entity response: %s", string(payloadJSON))

	return mcp.NewToolResultStructuredOnly(payload), nil
}

// ExecuteGetDdlEntityDiffTool executes the get_ddl_entity_diff tool
func (m mcpService) ExecuteGetDdlEntityDiffTool(ctx context.Context, req mcp.CallToolRequest) (*mcp.CallToolResult, error) {
	packageId, err := req.RequireString("packageId")
	if err != nil {
		return mcp.NewToolResultError(err.Error()), nil
	}
	sufficientPrivileges, err := m.roleService.HasRequiredPermissions(ctx, packageId, view.ReadPermission)
	if err != nil {
		return mcp.NewToolResultError(fmt.Sprintf("Failed to check user privileges: %s", err.Error())), nil
	}
	if !sufficientPrivileges {
		return mcp.NewToolResultError(exception.InsufficientPrivilegesMsg), nil
	}
	version, err := req.RequireString("version")
	if err != nil {
		return mcp.NewToolResultError(err.Error()), nil
	}
	ddlEntityId, err := req.RequireString("ddlEntityId")
	if err != nil {
		return mcp.NewToolResultError(err.Error()), nil
	}
	previousVersion := req.GetString("previousVersion", "")
	previousVersionPackageId := req.GetString("previousVersionPackageId", "")
	severities, err := getMCPSeverities(req)
	if err != nil {
		return mcp.NewToolResultError(err.Error()), nil
	}

	m.monitoringService.IncreaseBusinessMetricCounter(secctx.GetUserId(ctx), metrics.MCPGetDdlEntityDiffToolCalled, mcpMetricKey(ctx, view.ContractTypeDdl, packageId))
	observeMCPToolCall(ctx, ToolNameGetDdlEntityDiff, view.ContractTypeDdl)

	log.Debugf("get_ddl_entity_diff: packageId=%s, version=%s, ddlEntityId=%s, previousVersion=%s, previousVersionPackageId=%s", packageId, version, ddlEntityId, previousVersion, previousVersionPackageId)

	result, err := m.ddlContractService.GetDdlEntityChanges(ctx, packageId, version, ddlEntityId, "", previousVersion, previousVersionPackageId, "", severities)
	if err != nil {
		return nil, err
	}

	payload := map[string]any{"changes": result.Changes}

	payloadJSON, _ := json.Marshal(payload)
	log.Debugf("MCP tool get_ddl_entity_diff response: %s", string(payloadJSON))

	return mcp.NewToolResultStructuredOnly(payload), nil
}

// ExecuteListMcpContractEntitiesTool executes the list_mcp_contract_entities tool
func (m mcpService) ExecuteListMcpContractEntitiesTool(ctx context.Context, req mcp.CallToolRequest) (*mcp.CallToolResult, error) {
	packageId, err := req.RequireString("packageId")
	if err != nil {
		return mcp.NewToolResultError(err.Error()), nil
	}
	sufficientPrivileges, err := m.roleService.HasRequiredPermissions(ctx, packageId, view.ReadPermission)
	if err != nil {
		return mcp.NewToolResultError(fmt.Sprintf("Failed to check user privileges: %s", err.Error())), nil
	}
	if !sufficientPrivileges {
		return mcp.NewToolResultError(exception.InsufficientPrivilegesMsg), nil
	}
	version, err := req.RequireString("version")
	if err != nil {
		return mcp.NewToolResultError(err.Error()), nil
	}
	kind := req.GetString("kind", "")
	mcpEndpoint := req.GetString("mcpEndpoint", "")
	textFilter := req.GetString("textFilter", "")
	limit := req.GetInt("limit", mcpListDefaultLimit)
	page := req.GetInt("page", 0)

	m.monitoringService.IncreaseBusinessMetricCounter(secctx.GetUserId(ctx), metrics.MCPListMcpContractEntitiesToolCalled, mcpMetricKey(ctx, view.ContractTypeMcp, packageId))
	observeMCPToolCall(ctx, ToolNameListMcpContractEntities, view.ContractTypeMcp)

	log.Debugf("list_mcp_contract_entities: packageId=%s, version=%s, kind=%s, mcpEndpoint=%s, textFilter=%s, limit=%d, page=%d", packageId, version, kind, mcpEndpoint, textFilter, limit, page)

	result, err := m.mcpContractService.ListMcpEntities(ctx, packageId, version, kind, mcpEndpoint, "", textFilter, limit, page*limit)
	if err != nil {
		return nil, err
	}

	payload := map[string]any{"entities": result.Entities, "packages": result.Packages}

	payloadJSON, _ := json.Marshal(payload)
	log.Debugf("MCP tool list_mcp_contract_entities response: %s", string(payloadJSON))

	return mcp.NewToolResultStructuredOnly(payload), nil
}

// ExecuteGetMcpContractEntityTool executes the get_mcp_contract_entity tool
func (m mcpService) ExecuteGetMcpContractEntityTool(ctx context.Context, req mcp.CallToolRequest) (*mcp.CallToolResult, error) {
	packageId, err := req.RequireString("packageId")
	if err != nil {
		return mcp.NewToolResultError(err.Error()), nil
	}
	sufficientPrivileges, err := m.roleService.HasRequiredPermissions(ctx, packageId, view.ReadPermission)
	if err != nil {
		return mcp.NewToolResultError(fmt.Sprintf("Failed to check user privileges: %s", err.Error())), nil
	}
	if !sufficientPrivileges {
		return mcp.NewToolResultError(exception.InsufficientPrivilegesMsg), nil
	}
	version, err := req.RequireString("version")
	if err != nil {
		return mcp.NewToolResultError(err.Error()), nil
	}
	mcpEntityId, err := req.RequireString("mcpEntityId")
	if err != nil {
		return mcp.NewToolResultError(err.Error()), nil
	}
	includeData := req.GetBool("includeData", true)

	m.monitoringService.IncreaseBusinessMetricCounter(secctx.GetUserId(ctx), metrics.MCPGetMcpContractEntityToolCalled, mcpMetricKey(ctx, view.ContractTypeMcp, packageId))
	observeMCPToolCall(ctx, ToolNameGetMcpContractEntity, view.ContractTypeMcp)

	log.Debugf("get_mcp_contract_entity: packageId=%s, version=%s, mcpEntityId=%s, includeData=%t", packageId, version, mcpEntityId, includeData)

	result, err := m.mcpContractService.GetMcpEntity(ctx, packageId, version, mcpEntityId, includeData)
	if err != nil {
		return nil, err
	}

	payload := map[string]any{"entity": result}

	payloadJSON, _ := json.Marshal(payload)
	log.Debugf("MCP tool get_mcp_contract_entity response: %s", string(payloadJSON))

	return mcp.NewToolResultStructuredOnly(payload), nil
}

func mcpMetricKey(ctx context.Context, apiType string, packageId string) string {
	return apiType + "|" + MCPClientLabelFromCtx(ctx) + "|" + packageId
}
