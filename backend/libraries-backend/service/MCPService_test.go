package service

import (
	"context"
	"encoding/json"
	"errors"
	"reflect"
	"slices"
	"testing"

	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/entity"
	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/exception"
	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/repository"
	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/view"
	"github.com/mark3labs/mcp-go/mcp"
)

func TestMCPToolSchemas(t *testing.T) {
	seen := map[string]bool{}
	for _, def := range mcpToolDefinitions() {
		if seen[def.Name] {
			t.Errorf("tool %s is defined twice", def.Name)
		}
		seen[def.Name] = true

		var schema struct {
			Type       string                     `json:"type"`
			Properties map[string]json.RawMessage `json:"properties"`
			Required   []string                   `json:"required"`
		}
		if err := json.Unmarshal(def.Schema, &schema); err != nil {
			t.Errorf("tool %s: schema is not valid JSON: %v", def.Name, err)
			continue
		}
		if schema.Type != "object" {
			t.Errorf("tool %s: schema type is %q, want object", def.Name, schema.Type)
		}
		for _, name := range schema.Required {
			if _, ok := schema.Properties[name]; !ok {
				t.Errorf("tool %s: required property %s is not declared", def.Name, name)
			}
		}
	}
}

func toolRequest(args map[string]any) mcp.CallToolRequest {
	return mcp.CallToolRequest{Params: mcp.CallToolParams{Arguments: args}}
}

func TestMCPPaging(t *testing.T) {
	tests := []struct {
		name      string
		args      map[string]any
		wantLimit int
		wantPage  int
		wantError bool
	}{
		{name: "defaults", args: map[string]any{}, wantLimit: mcpDefaultLimit, wantPage: 0},
		{name: "explicit", args: map[string]any{"limit": 10, "page": 2}, wantLimit: 10, wantPage: 2},
		{name: "limit too large", args: map[string]any{"limit": mcpMaxLimit + 1}, wantError: true},
		{name: "limit zero", args: map[string]any{"limit": 0}, wantError: true},
		{name: "negative page", args: map[string]any{"page": -1}, wantError: true},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			limit, page, errResult := mcpPaging(toolRequest(tt.args))
			if tt.wantError {
				if errResult == nil || !errResult.IsError {
					t.Fatalf("want an error result, got limit %d page %d", limit, page)
				}
				return
			}
			if errResult != nil {
				t.Fatalf("unexpected error result: %+v", errResult)
			}
			if limit != tt.wantLimit || page != tt.wantPage {
				t.Errorf("got limit %d page %d, want %d %d", limit, page, tt.wantLimit, tt.wantPage)
			}
		})
	}
}

// entityOnlyLibraryService answers Get and fails every other call, so a test notices when a handler
// reaches the service past a denied permission check.
type entityOnlyLibraryService struct {
	LibraryService
}

func (entityOnlyLibraryService) Get(_ context.Context, libraryId string) (*view.Library, error) {
	return &view.Library{LibraryId: libraryId}, nil
}

type fixedAuthorizationService struct {
	AuthorizationService
	allowed bool
}

func (a fixedAuthorizationService) HasPermission(context.Context, view.CatalogItem, view.RolePermission) (bool, error) {
	return a.allowed, nil
}

func (a fixedAuthorizationService) Permissions(context.Context, view.CatalogItem) ([]string, error) {
	return []string{string(view.ReadPermission)}, nil
}

func TestMCPDeniedLibraryAccess(t *testing.T) {
	m := &mcpService{
		libraryService:       entityOnlyLibraryService{},
		authorizationService: fixedAuthorizationService{allowed: false},
	}
	for _, name := range []string{
		ToolNameGetLibrary, ToolNameListLibraryVersions, ToolNameGetLibraryVersion, ToolNameListAvailableVersions,
		ToolNameImportLibraryVersion, ToolNameListLibraryClasses, ToolNameGetLibraryClass, ToolNameListChanges, ToolNameSearchClasses,
	} {
		t.Run(name, func(t *testing.T) {
			result := callMCPTool(t, m, name, map[string]any{
				"libraryId":  "lib-1",
				"version":    "1.0.0",
				"status":     "release",
				"classId":    "cls-1",
				"textFilter": "Foo",
				"workspace":  "ws",
			})
			if !result.IsError {
				t.Fatalf("want an error result, got %+v", result)
			}
		})
	}
}

func TestMCPResult(t *testing.T) {
	result, err := mcpResult("test", nil, &exception.CustomError{
		Message: "Version $version is not found",
		Params:  map[string]interface{}{"version": "1.0.0"},
	})
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if !result.IsError {
		t.Fatalf("want an error result")
	}
	text, ok := result.Content[0].(mcp.TextContent)
	if !ok || text.Text != "Version 1.0.0 is not found" {
		t.Errorf("got %+v, want the formatted message", result.Content)
	}

	result, _ = mcpResult("test", nil, errors.New("connection refused"))
	if !result.IsError {
		t.Errorf("an unexpected error must be reported as an error result")
	}
}

// singleClassRepository holds one class with one method and fails every other call.
type singleClassRepository struct {
	repository.LibraryContentRepository
}

func (singleClassRepository) GetClass(_ context.Context, libraryId, version, classId string) (*entity.LibraryClassEntity, error) {
	if classId != "cls-1" {
		return nil, nil
	}
	return &entity.LibraryClassEntity{LibraryId: libraryId, Version: version, ClassId: classId, Kind: "class", QualifiedName: "a.B"}, nil
}

func (singleClassRepository) ListMethods(_ context.Context, _, _, classId string) ([]entity.LibraryMethodEntity, error) {
	return []entity.LibraryMethodEntity{
		{ClassId: classId, MethodId: "m-1", DataHash: "h-m", Name: "run", Signature: "void run()"},
		{ClassId: classId, MethodId: "c-1", DataHash: "h-c", Name: "B", Signature: "B()"},
	}, nil
}

func (singleClassRepository) ListNestedClasses(_ context.Context, _, _, classId string) ([]entity.LibraryClassEntity, error) {
	return []entity.LibraryClassEntity{{ClassId: classId + "$Inner", Kind: "interface"}}, nil
}

func (singleClassRepository) ListMethodData(_ context.Context, _ []string) (map[string][]byte, error) {
	return map[string][]byte{
		"h-m": []byte(`{"signature":"void run()","elementType":"METHOD"}`),
		"h-c": []byte(`{"signature":"B()","elementType":"CONSTRUCTOR"}`),
	}, nil
}

func (singleClassRepository) GetClassData(_ context.Context, _ string) ([]byte, error) {
	return []byte(`{"interfaces":[],"fields":[{"className":"a.B","elementType":"FIELD","member":"int count","name":"count","type":"int","modifiers":["public"],"deprecated":false,"enumConstant":false}]}`), nil
}

func (singleClassRepository) ListClassKinds(_ context.Context, _, _ string) (map[string]view.ClassKind, error) {
	return map[string]view.ClassKind{}, nil
}

func TestContentServiceGetClass(t *testing.T) {
	service := contentServiceImpl{
		contentRepository: singleClassRepository{},
		libraryVersionRepository: previousVersionRepository{
			versions: map[string]entity.LibraryVersionEntity{"1.0.0": {Version: "1.0.0"}},
		},
	}

	class, err := service.GetClass(context.Background(), "lib-1", "1.0.0", "cls-1")
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if class.QualifiedName != "a.B" || len(class.Methods) != 1 || class.Methods[0].Signature != "void run()" {
		t.Errorf("got %+v", class)
	}
	if len(class.Constructors) != 1 || class.Constructors[0].Signature != "B()" {
		t.Errorf("constructors: got %+v", class.Constructors)
	}
	if len(class.Fields) != 1 || class.Fields[0].Signature != "int count" || class.Fields[0].Name != "count" || class.Fields[0].Type != "int" {
		t.Errorf("fields: got %+v", class.Fields)
	}
	if class.Interfaces == nil {
		t.Errorf("interfaces must be present, got nil")
	}
	if len(class.NestedClasses) != 1 || class.NestedClasses[0].ClassId != "cls-1$Inner" || class.NestedClasses[0].Kind != view.ClassKindInterface {
		t.Errorf("nested classes: got %+v", class.NestedClasses)
	}

	tests := []struct {
		name     string
		version  string
		classId  string
		wantCode string
	}{
		{name: "missing version", version: "9.9.9", classId: "cls-1", wantCode: exception.LibraryVersionNotFound},
		{name: "missing class", version: "1.0.0", classId: "cls-2", wantCode: exception.LibraryClassNotFound},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			_, err := service.GetClass(context.Background(), "lib-1", tt.version, tt.classId)
			var customError *exception.CustomError
			if !errors.As(err, &customError) || customError.Code != tt.wantCode {
				t.Errorf("got %v, want code %s", err, tt.wantCode)
			}
		})
	}
}

func TestContentServiceListClassesRejectsUnknownKind(t *testing.T) {
	service := contentServiceImpl{}
	_, err := service.ListClasses(context.Background(), "lib-1", "1.0.0", view.LibraryClassListReq{
		Kind: []view.ClassKind{"struct"},
	})
	var customError *exception.CustomError
	if !errors.As(err, &customError) || customError.Code != exception.InvalidParameterValue {
		t.Errorf("got %v, want code %s", err, exception.InvalidParameterValue)
	}
}

func (a fixedAuthorizationService) CanCreate(context.Context, string) (bool, error) {
	return a.allowed, nil
}

type mcpTestCatalog struct {
	CatalogItemService
	list   view.CatalogListReq
	search view.CatalogSearchReq
}

func (c *mcpTestCatalog) List(_ context.Context, req view.CatalogListReq) (*view.CatalogItems, error) {
	c.list = req
	return &view.CatalogItems{Items: []view.CatalogItem{{Kind: view.KindDashboard, CatalogItemId: "ws.app"}}}, nil
}

func (c *mcpTestCatalog) Search(_ context.Context, req view.CatalogSearchReq) (*view.CatalogItems, error) {
	c.search = req
	return &view.CatalogItems{Items: []view.CatalogItem{{Kind: view.KindLibrary, CatalogItemId: "ws.api"}}}, nil
}

func (c *mcpTestCatalog) Get(_ context.Context, id string) (*view.CatalogItem, error) {
	return &view.CatalogItem{CatalogItemId: id, Kind: view.KindDashboard}, nil
}

func callMCPTool(t *testing.T, m *mcpService, name string, args map[string]any) *mcp.CallToolResult {
	t.Helper()
	tool := m.MakeMCPServer().GetTool(name)
	if tool == nil {
		t.Fatalf("missing tool %s", name)
	}
	result, err := tool.Handler(t.Context(), toolRequest(args))
	if err != nil || result == nil {
		t.Fatalf("tool %s returned %v, %v", name, result, err)
	}
	return result
}

func TestMCPCatalogDiscovery(t *testing.T) {
	catalog := &mcpTestCatalog{}
	m := &mcpService{catalogService: catalog}
	result := callMCPTool(t, m, ToolNameListCatalogItems, map[string]any{
		"parentPackageId": "ws", "kind": "dashboard", "onlyFavorite": true, "lastReleaseVersionDetails": true, "page": 2, "limit": 5,
	})
	if result.IsError || result.StructuredContent.(*view.CatalogItems).Items[0].CatalogItemId != "ws.app" {
		t.Fatalf("unexpected result %+v", result)
	}
	if catalog.list.Kind != view.KindDashboard || !catalog.list.OnlyFavorite || !catalog.list.LastReleaseVersionDetails ||
		catalog.list.ParentPackageId != "ws" || catalog.list.Page != 2 || catalog.list.Limit != 5 {
		t.Fatalf("unexpected catalog filters %+v", catalog.list)
	}

	result = callMCPTool(t, m, ToolNameSearchCatalog, map[string]any{"workspace": "ws", "textFilter": "api", "kind": "library", "language": "java"})
	if result.IsError || result.StructuredContent.(*view.CatalogItems).Items[0].CatalogItemId != "ws.api" {
		t.Fatalf("unexpected result %+v", result)
	}
	if catalog.search.Kind != view.KindLibrary || catalog.search.Workspace != "ws" || catalog.search.TextFilter != "api" || catalog.search.Language != "java" {
		t.Fatalf("unexpected search filters %+v", catalog.search)
	}
	if m.MakeMCPServer().GetTool("list_libraries") != nil {
		t.Error("old discovery tool is still registered")
	}
}

type mcpTestDashboard struct{ DashboardService }

func (mcpTestDashboard) Get(_ context.Context, id string) (*view.Dashboard, error) {
	return &view.Dashboard{DashboardId: id}, nil
}

func (mcpTestDashboard) Create(_ context.Context, req view.DashboardCreateReq) (*view.Dashboard, error) {
	return &view.Dashboard{DashboardId: req.ParentPackageId + "." + req.Alias, Name: req.Name}, nil
}

type mcpDashboardBuild struct{ repository.BuildRepository }

func (mcpDashboardBuild) Get(_ context.Context, id string, _ bool) (*entity.BuildEntity, error) {
	return &entity.BuildEntity{
		BuildId: id, CatalogItemId: "ws.app", BuildType: string(view.BuildTypePublishDashboard), Status: string(view.StatusRunning),
	}, nil
}

func TestMCPDashboardPermissions(t *testing.T) {
	catalog := &mcpTestCatalog{}
	auth := &fixedAuthorizationService{}
	m := &mcpService{
		catalogService:       catalog,
		dashboardService:     mcpTestDashboard{},
		buildService:         NewBuildService(mcpDashboardBuild{}, nil, nil, catalog, auth),
		authorizationService: auth,
	}
	args := map[string]any{"dashboardId": "ws.app", "parentPackageId": "ws", "alias": "app", "name": "App", "buildId": "b"}
	for _, name := range []string{ToolNameCreateDashboard, ToolNameGetDashboard, ToolNameGetDashboardPublishStatus} {
		if result := callMCPTool(t, m, name, args); !result.IsError {
			t.Errorf("%s exposed dashboard without permission", name)
		}
	}
	auth.allowed = true
	for _, name := range []string{ToolNameCreateDashboard, ToolNameGetDashboard, ToolNameGetDashboardPublishStatus} {
		if result := callMCPTool(t, m, name, args); result.IsError {
			t.Errorf("%s returned %+v", name, result)
		}
	}
	if result := callMCPTool(t, m, ToolNameGetImportStatus, args); !result.IsError {
		t.Error("import tool exposed dashboard publication")
	}
}

func TestMCPDashboardPublicationChecksAccessBeforeQueueing(t *testing.T) {
	m := &mcpService{dashboardVersions: NewDashboardVersionService(nil, &mcpTestCatalog{}, fixedAuthorizationService{}, nil)}
	result := callMCPTool(t, m, ToolNamePublishDashboard, map[string]any{
		"dashboardId": "ws.app", "version": "2.0", "status": "release", "previousVersion": "1.0",
		"references": []any{map[string]any{"libraryId": "ws.lib", "version": "2.5"}, map[string]any{"dashboardId": "ws.svc", "version": "1.0@3"}},
	})
	if !result.IsError || result.Content[0].(mcp.TextContent).Text != exception.InsufficientPrivilegesMsg {
		t.Fatalf("expected permission error, got %+v", result)
	}
}

func TestMCPDashboardReadToolsRequireDashboardAccess(t *testing.T) {
	versions := NewDashboardVersionService(nil, &mcpTestCatalog{}, fixedAuthorizationService{}, nil)
	m := &mcpService{
		dashboardVersions:    versions,
		dashboardContent:     NewDashboardContentService(versions, nil),
		dashboardChanges:     NewDashboardChangesService(versions),
		dashboardService:     mcpTestDashboard{},
		authorizationService: fixedAuthorizationService{},
	}
	for _, def := range dashboardToolDefinitions() {
		if !def.ReadOnly || def.Name == ToolNameGetDashboardPublishStatus {
			continue
		}
		t.Run(def.Name, func(t *testing.T) {
			args := map[string]any{"libraryId": "ws.lib", "version": "1.0@2", "classId": "A"}
			if result := callMCPTool(t, &mcpService{}, def.Name, args); !result.IsError {
				t.Errorf("tool %s accepted a libraryId", def.Name)
			}
			args["dashboardId"] = "ws.app"
			result := callMCPTool(t, m, def.Name, args)
			if !result.IsError || result.Content[0].(mcp.TextContent).Text != exception.InsufficientPrivilegesMsg {
				t.Fatalf("expected permission error, got %+v", result)
			}
		})
	}
}

func TestMCPListLibraryVersionsSortSchema(t *testing.T) {
	var schema struct {
		Properties map[string]struct {
			Type    string   `json:"type"`
			Enum    []string `json:"enum"`
			Default string   `json:"default"`
		} `json:"properties"`
		Required []string `json:"required"`
	}
	if err := json.Unmarshal(listLibraryVersionsSchema, &schema); err != nil {
		t.Fatal(err)
	}
	for name, expected := range map[string]struct {
		values []string
		value  string
	}{
		"sortBy":    {[]string{view.VersionSortByVersion, view.VersionSortByCreatedAt}, view.VersionSortByCreatedAt},
		"sortOrder": {[]string{view.VersionSortOrderAsc, view.VersionSortOrderDesc}, view.VersionSortOrderDesc},
	} {
		property := schema.Properties[name]
		if property.Type != "string" || !slices.Equal(property.Enum, expected.values) || property.Default != expected.value {
			t.Errorf("%s schema = %+v, want string enum %v with default %q", name, property, expected.values, expected.value)
		}
		if slices.Contains(schema.Required, name) {
			t.Errorf("%s must be optional", name)
		}
	}
}

type mcpListVersionsRepository struct {
	repository.LibraryVersionRepository
	requests []view.LibraryVersionListReq
}

func (r *mcpListVersionsRepository) List(_ context.Context, _ string, req view.LibraryVersionListReq) ([]entity.LibraryVersionEntity, error) {
	r.requests = append(r.requests, req)
	return nil, nil
}

func TestMCPListLibraryVersionsSort(t *testing.T) {
	tests := []struct {
		name      string
		args      map[string]any
		sortBy    string
		sortOrder string
		wantError bool
	}{
		{name: "defaults", sortBy: view.VersionSortByCreatedAt, sortOrder: view.VersionSortOrderDesc},
		{name: "version ascending", args: map[string]any{"sortBy": "version", "sortOrder": "asc"},
			sortBy: view.VersionSortByVersion, sortOrder: view.VersionSortOrderAsc},
		{name: "version default direction", args: map[string]any{"sortBy": "version"},
			sortBy: view.VersionSortByVersion, sortOrder: view.VersionSortOrderDesc},
		{name: "date ascending", args: map[string]any{"sortOrder": "asc"},
			sortBy: view.VersionSortByCreatedAt, sortOrder: view.VersionSortOrderAsc},
		{name: "invalid column", args: map[string]any{"sortBy": "labels"}, wantError: true},
		{name: "invalid direction", args: map[string]any{"sortOrder": "invalid"}, wantError: true},
		{name: "non-string column", args: map[string]any{"sortBy": 1}, wantError: true},
		{name: "non-string direction", args: map[string]any{"sortOrder": true}, wantError: true},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			repo := &mcpListVersionsRepository{}
			m := &mcpService{
				libraryService:        entityOnlyLibraryService{},
				authorizationService:  fixedAuthorizationService{allowed: true},
				libraryVersionService: NewLibraryVersionService(repo, nil, nil, nil, nil, nil),
			}
			args := map[string]any{"libraryId": "lib-1", "status": []string{"release"}, "textFilter": "2.0", "limit": 10, "page": 2}
			for key, value := range tt.args {
				args[key] = value
			}
			result := callMCPTool(t, m, ToolNameListLibraryVersions, args)
			if result.IsError != tt.wantError {
				t.Fatalf("IsError = %v, want %v", result.IsError, tt.wantError)
			}
			if tt.wantError {
				if len(repo.requests) != 0 {
					t.Fatalf("invalid sort reached repository: %+v", repo.requests)
				}
				return
			}
			want := view.LibraryVersionListReq{
				Status: []view.VersionStatus{view.VersionStatusRelease}, TextFilter: "2.0",
				SortBy: tt.sortBy, SortOrder: tt.sortOrder, Limit: 10, Page: 2,
			}
			if len(repo.requests) != 1 || !reflect.DeepEqual(repo.requests[0], want) {
				t.Fatalf("repository requests = %+v, want %+v", repo.requests, want)
			}
		})
	}
}
