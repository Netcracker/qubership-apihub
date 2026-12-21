package service

import (
	"context"
	"encoding/json"

	"github.com/mark3labs/mcp-go/mcp"
	mcpserver "github.com/mark3labs/mcp-go/server"
)

type MCPService interface {
	MakeMCPServer() *mcpserver.MCPServer
}

func NewMCPService(
	libraryService LibraryService,
	libraryVersionService LibraryVersionService,
	buildService BuildService,
	contentService ContentService,
	searchService SearchService,
	changesService ChangesService,
	authorizationService AuthorizationService,
	catalogService CatalogItemService,
	dashboardService DashboardService,
	versions *DashboardVersionService,
	inventories *DashboardContentService,
	comparisons *DashboardChangesService,
) MCPService {
	return &mcpService{
		libraryService:        libraryService,
		libraryVersionService: libraryVersionService,
		buildService:          buildService,
		contentService:        contentService,
		searchService:         searchService,
		changesService:        changesService,
		authorizationService:  authorizationService,
		catalogService:        catalogService,
		dashboardService:      dashboardService,
		dashboardVersions:     versions,
		dashboardContent:      inventories,
		dashboardChanges:      comparisons,
	}
}

type mcpService struct {
	libraryService        LibraryService
	libraryVersionService LibraryVersionService
	buildService          BuildService
	contentService        ContentService
	searchService         SearchService
	changesService        ChangesService
	authorizationService  AuthorizationService
	catalogService        CatalogItemService
	dashboardService      DashboardService
	dashboardVersions     *DashboardVersionService
	dashboardContent      *DashboardContentService
	dashboardChanges      *DashboardChangesService
}

const (
	mcpServerName    = "apihub-libraries-mcp"
	mcpServerVersion = "0.0.1"
)

const (
	ToolNameListCatalogItems      = "list_catalog_items"
	ToolNameSearchCatalog         = "search_catalog"
	ToolNameGetLibrary            = "get_library"
	ToolNameCreateLibrary         = "create_library"
	ToolNameListLibraryVersions   = "list_library_versions"
	ToolNameGetLibraryVersion     = "get_library_version"
	ToolNameListAvailableVersions = "list_available_versions"
	ToolNameImportLibraryVersion  = "import_library_version"
	ToolNameGetImportStatus       = "get_import_status"
	ToolNameListLibraryClasses    = "list_library_classes"
	ToolNameGetLibraryClass       = "get_library_class"
	ToolNameSearchClasses         = "search_classes"
	ToolNameListChanges           = "list_changes"
)

type mcpToolHandler func(m *mcpService, ctx context.Context, req mcp.CallToolRequest) (*mcp.CallToolResult, error)

type mcpToolDefinition struct {
	Name        string
	Description string
	Schema      json.RawMessage
	ReadOnly    bool
	Handler     mcpToolHandler
}

func (m *mcpService) MakeMCPServer() *mcpserver.MCPServer {
	s := mcpserver.NewMCPServer(
		mcpServerName,
		mcpServerVersion,
		mcpserver.WithToolCapabilities(false),
		mcpserver.WithInstructions(mcpInstructionsLibraries),
	)

	for _, def := range mcpToolDefinitions() {
		handler := def.Handler
		s.AddTool(mcp.Tool{
			Name:           def.Name,
			Description:    def.Description,
			RawInputSchema: def.Schema,
			Annotations: mcp.ToolAnnotation{
				ReadOnlyHint:    mcp.ToBoolPtr(def.ReadOnly),
				DestructiveHint: mcp.ToBoolPtr(false),
			},
		}, func(ctx context.Context, req mcp.CallToolRequest) (*mcp.CallToolResult, error) {
			return handler(m, ctx, req)
		})
	}
	return s
}

func mcpToolDefinitions() []mcpToolDefinition {
	definitions := []mcpToolDefinition{
		{
			Name:        ToolNameSearchCatalog,
			Description: "Search the catalog of a workspace by words in names, aliases, descriptions, or coordinates.",
			Schema:      searchCatalogSchema,
			ReadOnly:    true,
			Handler:     (*mcpService).executeSearchCatalog,
		},
		{
			Name:        ToolNameListCatalogItems,
			Description: toolDescriptionListCatalogItems,
			Schema:      listCatalogItemsSchema,
			ReadOnly:    true,
			Handler:     (*mcpService).executeListCatalogItems,
		},
		{
			Name:        ToolNameGetLibrary,
			Description: toolDescriptionGetLibrary,
			Schema:      libraryIdSchema,
			ReadOnly:    true,
			Handler:     (*mcpService).executeGetLibrary,
		},
		{
			Name:        ToolNameCreateLibrary,
			Description: toolDescriptionCreateLibrary,
			Schema:      createLibrarySchema,
			Handler:     (*mcpService).executeCreateLibrary,
		},
		{
			Name:        ToolNameListLibraryVersions,
			Description: toolDescriptionListLibraryVersions,
			Schema:      listLibraryVersionsSchema,
			ReadOnly:    true,
			Handler:     (*mcpService).executeListLibraryVersions,
		},
		{
			Name:        ToolNameGetLibraryVersion,
			Description: toolDescriptionGetLibraryVersion,
			Schema:      libraryVersionSchema,
			ReadOnly:    true,
			Handler:     (*mcpService).executeGetLibraryVersion,
		},
		{
			Name:        ToolNameListAvailableVersions,
			Description: toolDescriptionListAvailableVersions,
			Schema:      listAvailableVersionsSchema,
			ReadOnly:    true,
			Handler:     (*mcpService).executeListAvailableVersions,
		},
		{
			Name:        ToolNameImportLibraryVersion,
			Description: toolDescriptionImportLibraryVersion,
			Schema:      importLibraryVersionSchema,
			Handler:     (*mcpService).executeImportLibraryVersion,
		},
		{
			Name:        ToolNameGetImportStatus,
			Description: toolDescriptionGetImportStatus,
			Schema:      buildStatusSchema,
			ReadOnly:    true,
			Handler:     (*mcpService).executeGetImportStatus,
		},
		{
			Name:        ToolNameListLibraryClasses,
			Description: toolDescriptionListLibraryClasses,
			Schema:      listLibraryClassesSchema,
			ReadOnly:    true,
			Handler:     (*mcpService).executeListLibraryClasses,
		},
		{
			Name:        ToolNameGetLibraryClass,
			Description: toolDescriptionGetLibraryClass,
			Schema:      getLibraryClassSchema,
			ReadOnly:    true,
			Handler:     (*mcpService).executeGetLibraryClass,
		},
		{
			Name:        ToolNameSearchClasses,
			Description: toolDescriptionSearchClasses,
			Schema:      searchClassesSchema,
			ReadOnly:    true,
			Handler:     (*mcpService).executeSearchClasses,
		},
		{
			Name:        ToolNameListChanges,
			Description: toolDescriptionListChanges,
			Schema:      listChangesSchema,
			ReadOnly:    true,
			Handler:     (*mcpService).executeListChanges,
		},
	}
	return append(definitions, dashboardToolDefinitions()...)
}

const mcpInstructionsLibraries = `The APIHUB catalog contains libraries and dashboards.
Use list_catalog_items or search_catalog to find readable items. Pass catalogItemId as libraryId or dashboardId according to kind.

For a library, use list_available_versions and import_library_version, then poll get_import_status with the returned buildId.
Read imported classes with list_library_classes and get_library_class. Use list_changes for library comparisons.

For a dashboard, use create_dashboard and publish_dashboard, then poll get_dashboard_publish_status.
A version such as 2.0 resolves to its latest revision. Use 2.0@3 for revision 3.
Use list_dashboard_revisions to inspect history and get_dashboard_references to follow pinned dependencies.
Inventory tools default to usedOnly=true. Reading inventory, usage, or comparisons requires access to all dependencies.

A build finishes with status complete or error. A version with no predecessor has no comparison.
Paged tools accept limit (1-100, default 100) and page (0-based).`

const limitPageProperties = `
		"limit": {
			"type": "integer",
			"minimum": 1,
			"maximum": 100,
			"description": "Page size, 1-100. Default 100."
		},
		"page": {
			"type": "integer",
			"minimum": 0,
			"description": "0-based page number. Default 0."
		}`

const libraryIdProperty = `
		"libraryId": {
			"type": "string",
			"description": "The catalogItemId of a library"
		}`

const versionProperty = `
		"version": {
			"type": "string",
			"description": "Imported library version, for example 3.14.0"
		}`

var libraryIdSchema = json.RawMessage(`{
	"type": "object",
	"properties": {` + libraryIdProperty + `
	},
	"required": ["libraryId"]
}`)

var libraryVersionSchema = json.RawMessage(`{
	"type": "object",
	"properties": {` + libraryIdProperty + `,` + versionProperty + `
	},
	"required": ["libraryId", "version"]
}`)

const toolDescriptionListCatalogItems = `List readable libraries and dashboards. Language and repository filters select libraries only. Use kind and catalogItemId to choose the next tool and its resource ID.`

const catalogFilterProperties = `
		"kind": {"type": "string", "enum": ["library", "dashboard"]},
		"textFilter": {"type": "string"},
		"repository": {"type": "string"},
		"language": {"type": "string", "enum": ["java", "go", "js"]}`

var listCatalogItemsSchema = json.RawMessage(`{
	"type": "object",
	"properties": {` + catalogFilterProperties + `,
		"parentPackageId": {"type": "string"},
		"onlyFavorite": {"type": "boolean"},
		"lastReleaseVersionDetails": {"type": "boolean"},` + limitPageProperties + `
	}
}`)

var searchCatalogSchema = json.RawMessage(`{
	"type": "object",
	"properties": {` + catalogFilterProperties + `,
		"workspace": {"type": "string", "description": "Top-level package ID"},` + limitPageProperties + `
	},
	"required": ["workspace", "textFilter"]
}`)

const toolDescriptionGetLibrary = `Returns one library: name, alias, language, repository, Maven coordinates, parent package, default role, and the caller's permissions.`

const toolDescriptionCreateLibrary = `Starts tracking a library from a configured repository. parentPackageId is required: the package must exist, and the caller needs the right to create packages in it (or the system administrator role).

The library has no versions after creation; use list_available_versions and import_library_version next. Only java libraries can import versions.`

var createLibrarySchema = json.RawMessage(`{
	"type": "object",
	"properties": {
		"alias": {
			"type": "string",
			"description": "Short unique alias of the library"
		},
		"name": {
			"type": "string",
			"description": "Display name"
		},
		"description": {
			"type": "string"
		},
		"language": {
			"type": "string",
			"enum": ["java", "go", "js"]
		},
		"repository": {
			"type": "string",
			"description": "Configured repository the library is read from"
		},
		"parentPackageId": {
			"type": "string",
			"description": "APIHUB package the library belongs to; its roles apply to the library"
		},
		"coordinates": {
			"type": "object",
			"description": "For java: groupId and artifactId (classifier is optional)",
			"properties": {
				"groupId": {"type": "string"},
				"artifactId": {"type": "string"},
				"classifier": {"type": "string"},
				"modulePath": {"type": "string"},
				"packageName": {"type": "string"},
				"scope": {"type": "string"}
			}
		},
		"defaultRole": {
			"type": "string",
			"description": "Lowercase portal role id every authenticated user holds on the library (API keys do not). Default viewer."
		}
	},
	"required": ["alias", "name", "language", "repository", "parentPackageId", "coordinates"]
}`)

const toolDescriptionListLibraryVersions = `Lists the imported versions of a library with their status, labels, previous version, and build metadata. Supports sorting by version or creation date (newest first by default).`

var listLibraryVersionsSchema = json.RawMessage(`{
	"type": "object",
	"properties": {` + libraryIdProperty + `,
		"status": {
			"type": "array",
			"items": {"type": "string", "enum": ["draft", "release"]},
			"description": "Only the versions with these statuses"
		},
		"textFilter": {
			"type": "string",
			"description": "Case-insensitive literal substring of the version name or a label"
		},
		"sortBy": {
			"type": "string",
			"enum": ["version", "createdAt"],
			"default": "createdAt",
			"description": "Sort by version string (lexicographically) or creation date"
		},
		"sortOrder": {
			"type": "string",
			"enum": ["asc", "desc"],
			"default": "desc",
			"description": "Sort direction. Creation date ties are ordered by version ascending."
		},` + limitPageProperties + `
	},
	"required": ["libraryId"]
}`)

const toolDescriptionGetLibraryVersion = `Returns one imported version of a library with its labels, previous version, and class statistics.`

const toolDescriptionListAvailableVersions = `Lists the versions that the library's Maven repository has (maven-metadata.xml) and that are not imported yet, newest first. These are the values import_library_version accepts. Requires the right to manage draft versions or release versions of the library.`

var listAvailableVersionsSchema = json.RawMessage(`{
	"type": "object",
	"properties": {` + libraryIdProperty + `,
		"textFilter": {
			"type": "string",
			"description": "Substring of the version, for example 3.1"
		},` + limitPageProperties + `
	},
	"required": ["libraryId"]
}`)

const toolDescriptionImportLibraryVersion = `Imports a version of a java library from its repository. It starts an asynchronous build and returns its buildId. The build extracts the classes and methods and, when the version has a previous version, compares the two. The version appears, with the status from this request and with all its content, only when the build completes.

Poll get_import_status with the buildId to follow the build. status is draft or release. draft requires the right to manage draft versions of the library; release requires the right to manage release versions. An empty previousVersion imports the version with no comparison.`

const toolDescriptionGetImportStatus = `Returns the status of an import build started by import_library_version: none (queued), running, complete, or error. When the status is error, message holds the build error. Requires read access to the library.`

var buildStatusSchema = json.RawMessage(`{
	"type": "object",
	"properties": {
		"buildId": {
			"type": "string",
			"description": "Build ID returned by import_library_version or publish_dashboard"
		}
	},
	"required": ["buildId"]
}`)

var importLibraryVersionSchema = json.RawMessage(`{
	"type": "object",
	"properties": {` + libraryIdProperty + `,
		"version": {
			"type": "string",
			"description": "Version to import, as returned by list_available_versions"
		},
		"status": {
			"type": "string",
			"enum": ["draft", "release"],
			"description": "Status the version is created with when the build completes. draft requires manage draft versions; release requires manage release versions."
		},
		"labels": {
			"type": "array",
			"items": {"type": "string"}
		},
		"previousVersion": {
			"type": "string",
			"description": "Imported version to compare with. An empty value imports the version with no comparison."
		}
	},
	"required": ["libraryId", "version", "status"]
}`)

const toolDescriptionListLibraryClasses = `Lists the classes (and interfaces, enums, annotations, records) of one imported library version, ordered by qualified name.`

var listLibraryClassesSchema = json.RawMessage(`{
	"type": "object",
	"properties": {` + libraryIdProperty + `,` + versionProperty + `,
		"textFilter": {
			"type": "string",
			"description": "Case-insensitive substring of the qualified class name"
		},
		"kind": {
			"type": "array",
			"items": {"type": "string", "enum": ["class", "interface", "enum", "annotation", "record"]}
		},` + limitPageProperties + `
	},
	"required": ["libraryId", "version"]
}`)

const toolDescriptionGetLibraryClass = `Returns one class of an imported library version with all its methods and constructors (signatures, modifiers, deprecation).`

var getLibraryClassSchema = json.RawMessage(`{
	"type": "object",
	"properties": {` + libraryIdProperty + `,` + versionProperty + `,
		"classId": {
			"type": "string",
			"description": "Class ID, as returned by list_library_classes or search_classes"
		}
	},
	"required": ["libraryId", "version", "classId"]
}`)

const toolDescriptionSearchClasses = `Full-text search over the classes and methods of one workspace. Results include only libraries the caller can read. workspace is the top-level package id and must not contain a dot. A result is either a class or a method of a class (methodId and signature are set).`

var searchClassesSchema = json.RawMessage(`{
	"type": "object",
	"properties": {
		"workspace": {
			"type": "string",
			"description": "Top-level package id to search. It must not contain a dot."
		},
		"textFilter": {
			"type": "string",
			"description": "Words to search for, for example ObjectMapper readValue"
		},
		"libraryId": {
			"type": "string",
			"description": "Only this library"
		},
		"version": {
			"type": "string",
			"description": "Only this version; requires libraryId"
		},
		"kind": {
			"type": "array",
			"items": {"type": "string", "enum": ["class", "interface", "enum", "annotation", "record"]}
		},` + limitPageProperties + `
	},
	"required": ["workspace", "textFilter"]
}`)

const toolDescriptionListChanges = `Lists the class- and method-level API changes of a library version against a previous version, with a summary of counts by severity (breaking, non-breaking, annotation). Each change carries the kind of its class (class, interface, enum, annotation) and, for a member change, the member signature.

By default the version is compared with its own previous version. A comparison exists only after the import build has finished; until then the tool reports that no comparison is computed yet.`

var listChangesSchema = json.RawMessage(`{
	"type": "object",
	"properties": {` + libraryIdProperty + `,` + versionProperty + `,
		"previousLibraryId": {
			"type": "string",
			"description": "Library of the version to compare with. Default: libraryId."
		},
		"previousVersion": {
			"type": "string",
			"description": "Version to compare with. Default: the version's previous version."
		},
		"severity": {
			"type": "array",
			"items": {"type": "string", "enum": ["breaking", "non-breaking", "annotation"]}
		},
		"changeType": {
			"type": "array",
			"items": {"type": "string", "enum": ["added", "removed", "changed", "deprecated"]}
		},
		"classId": {
			"type": "string",
			"description": "Only the changes of this class and its methods"
		},` + limitPageProperties + `
	},
	"required": ["libraryId", "version"]
}`)
