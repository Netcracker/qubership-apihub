package service

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"

	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/exception"
	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/view"
	"github.com/mark3labs/mcp-go/mcp"
)

const (
	ToolNameCreateDashboard               = "create_dashboard"
	ToolNameGetDashboard                  = "get_dashboard"
	ToolNamePublishDashboard              = "publish_dashboard"
	ToolNameGetDashboardPublishStatus     = "get_dashboard_publish_status"
	ToolNameListDashboardVersions         = "list_dashboard_versions"
	ToolNameGetDashboardVersion           = "get_dashboard_version"
	ToolNameListDashboardRevisions        = "list_dashboard_revisions"
	ToolNameGetDashboardReferences        = "get_dashboard_references"
	ToolNameGetDashboardJdeps             = "get_dashboard_jdeps"
	ToolNameListDashboardClasses          = "list_dashboard_classes"
	ToolNameGetDashboardClass             = "get_dashboard_class"
	ToolNameGetDashboardChangesSummary    = "get_dashboard_changes_summary"
	ToolNameListDashboardChanges          = "list_dashboard_changes"
	ToolNameGetDashboardClassChanges      = "get_dashboard_class_changes"
	ToolNameListDashboardReferenceChanges = "list_dashboard_reference_changes"
)

const dashboardIdProperty = `
		"dashboardId": {"type":"string", "description":"The catalogItemId of a dashboard"}`

const dashboardVersionProperties = dashboardIdProperty + `,
		"version": {"type":"string", "description":"A version such as 2.0 or a pinned revision such as 2.0@3"}`

const dashboardListProperties = `
		"status": {"type":"array", "items":{"type":"string","enum":["draft","release"]}},
		"textFilter": {"type":"string"},` + limitPageProperties

const dashboardInventoryProperties = `
		"usedOnly": {"type":"boolean", "default":true},` + limitPageProperties

const dashboardClassProperty = `
		"classId": {"type":"string", "description":"Fully qualified class name"}`

var createDashboardSchema = json.RawMessage(`{
	"type":"object",
	"properties":{
		"alias":{"type":"string"},
		"name":{"type":"string"},
		"description":{"type":"string"},
		"parentPackageId":{"type":"string"},
		"defaultRole":{"type":"string"}
	},
	"required":["alias","name","parentPackageId"]
}`)

var publishDashboardSchema = json.RawMessage(`{
	"type":"object",
	"properties":{` + dashboardIdProperty + `,
		"version":{"type":"string","description":"Version name without a revision suffix"},
		"status":{"type":"string","enum":["draft","release"]},
		"previousVersion":{"type":"string","description":"Optional predecessor version or exact revision"},
		"labels":{"type":"array","items":{"type":"string"}},
		"jdeps":{"type":"string","description":"Output of jdeps -verbose:class for direct libraries"},
		"references":{"type":"array","items":{"oneOf":[
			{"type":"object","properties":{"libraryId":{"type":"string"},"version":{"type":"string"}},
				"required":["libraryId","version"],"additionalProperties":false},
			{"type":"object","properties":{"dashboardId":{"type":"string"},"version":{"type":"string"}},
				"required":["dashboardId","version"],"additionalProperties":false}
		]}}
	},
	"required":["dashboardId","version","status","references"]
}`)

func dashboardToolDefinitions() []mcpToolDefinition {
	return []mcpToolDefinition{
		{
			Name:        ToolNameCreateDashboard,
			Description: "Create a dashboard in a Portal package. Use publish_dashboard to add its first revision.",
			Schema:      createDashboardSchema,
			Handler:     (*mcpService).executeCreateDashboard,
		},
		{
			Name:        ToolNamePublishDashboard,
			Description: "Queue a revision with library or dashboard references. Poll get_dashboard_publish_status with the returned buildId.",
			Schema:      publishDashboardSchema,
			Handler:     (*mcpService).executePublishDashboard,
		},
		{
			Name:        ToolNameGetDashboardPublishStatus,
			Description: "Get publication status and any build error for a buildId returned by publish_dashboard.",
			Schema:      buildStatusSchema,
			ReadOnly:    true,
			Handler: func(m *mcpService, ctx context.Context, req mcp.CallToolRequest) (*mcp.CallToolResult, error) {
				return m.buildStatus(ctx, req, ToolNameGetDashboardPublishStatus, view.KindDashboard)
			},
		},
		dashboardReadTool(ToolNameGetDashboard, "Read dashboard metadata and permissions.", ""),
		dashboardReadTool(ToolNameListDashboardVersions, "List the latest revision of each version.", dashboardListProperties),
		dashboardReadTool(ToolNameListDashboardRevisions, "List the revisions of a version.", dashboardListProperties),
		dashboardReadTool(ToolNameGetDashboardVersion, "Read one dashboard revision.", ""),
		dashboardReadTool(ToolNameGetDashboardReferences, "Read the hierarchy of pinned references.", ""),
		dashboardReadTool(ToolNameGetDashboardJdeps, "Get the submitted jdeps report.", ""),
		dashboardReadTool(ToolNameListDashboardClasses, "List linked classes. Set usedOnly to false for the full inventory.", dashboardInventoryProperties),
		dashboardReadTool(ToolNameGetDashboardClass, "Read a linked class and its consumers.", dashboardInventoryProperties),
		dashboardReadTool(ToolNameGetDashboardChangesSummary, "Get aggregate API change counts.", ""),
		dashboardReadTool(ToolNameListDashboardChanges, "List affected classes by service and library.", limitPageProperties),
		dashboardReadTool(ToolNameGetDashboardClassChanges, "Get the API changes for a class and its members.", limitPageProperties),
		dashboardReadTool(ToolNameListDashboardReferenceChanges, "List API change counts by reference.", limitPageProperties),
	}
}

func (m *mcpService) executeCreateDashboard(ctx context.Context, req mcp.CallToolRequest) (*mcp.CallToolResult, error) {
	var create view.DashboardCreateReq
	if err := req.BindArguments(&create); err != nil {
		return mcp.NewToolResultError(err.Error()), nil
	}
	allowed, err := m.authorizationService.CanCreate(ctx, create.ParentPackageId)
	if err != nil {
		return mcpResult(ToolNameCreateDashboard, nil, err)
	}
	if !allowed {
		return mcp.NewToolResultError(exception.InsufficientPrivilegesMsg), nil
	}
	result, err := m.dashboardService.Create(ctx, create)
	return mcpResult(ToolNameCreateDashboard, result, err)
}

func (m *mcpService) executePublishDashboard(ctx context.Context, req mcp.CallToolRequest) (*mcp.CallToolResult, error) {
	id, err := req.RequireString("dashboardId")
	if err != nil {
		return mcp.NewToolResultError(err.Error()), nil
	}
	var publish view.DashboardPublishReq
	if err := req.BindArguments(&publish); err != nil {
		return mcp.NewToolResultError(err.Error()), nil
	}
	result, err := m.dashboardVersions.Publish(ctx, id, publish)
	return mcpResult(ToolNamePublishDashboard, result, err)
}

func dashboardReadTool(name, description, filters string) mcpToolDefinition {
	requireVersion := name != ToolNameGetDashboard && name != ToolNameListDashboardVersions
	requireClass := name == ToolNameGetDashboardClass || name == ToolNameGetDashboardClassChanges
	properties, required := dashboardIdProperty, `"dashboardId"`
	if requireVersion {
		properties = dashboardVersionProperties
		required += `,"version"`
	}
	if requireClass {
		properties += "," + dashboardClassProperty
		required += `,"classId"`
	}
	if filters != "" {
		properties += "," + filters
	}
	return mcpToolDefinition{
		Name: name, Description: description, ReadOnly: true,
		Schema: json.RawMessage(`{"type":"object","properties":{` + properties + `},"required":[` + required + `]}`),
		Handler: func(m *mcpService, ctx context.Context, req mcp.CallToolRequest) (*mcp.CallToolResult, error) {
			id := req.GetString("dashboardId", "")
			version := req.GetString("version", "")
			classId := req.GetString("classId", "")
			switch {
			case id == "":
				return mcp.NewToolResultError("dashboardId is required"), nil
			case requireVersion && version == "":
				return mcp.NewToolResultError("version is required"), nil
			case requireClass && classId == "":
				return mcp.NewToolResultError("classId is required"), nil
			}
			limit, page, errResult := mcpPaging(req)
			if errResult != nil {
				return errResult, nil
			}
			result, err := m.readDashboard(ctx, name, id, version, classId, req, view.DashboardPage{Limit: limit, Page: page})
			return mcpResult(name, result, err)
		},
	}
}

func (m *mcpService) readDashboard(ctx context.Context, name, id, version, classId string, req mcp.CallToolRequest, page view.DashboardPage) (any, error) {
	switch name {
	case ToolNameGetDashboard:
		result, err := m.dashboardService.Get(ctx, id)
		if err != nil {
			return nil, err
		}
		item := result.CatalogItem()
		allowed, err := m.authorizationService.HasPermission(ctx, item, view.ReadPermission)
		if err != nil {
			return nil, err
		}
		if !allowed {
			return nil, &exception.CustomError{Status: http.StatusForbidden, Code: exception.InsufficientPrivileges, Message: exception.InsufficientPrivilegesMsg}
		}
		result.Permissions, err = m.authorizationService.Permissions(ctx, item)
		return result, err
	case ToolNameListDashboardVersions, ToolNameListDashboardRevisions:
		statuses := []view.VersionStatus{}
		for _, status := range req.GetStringSlice("status", nil) {
			statuses = append(statuses, view.VersionStatus(status))
		}
		if name == ToolNameListDashboardVersions {
			version = ""
		}
		return m.dashboardVersions.List(ctx, id, version, view.LibraryVersionListReq{
			Status: statuses, TextFilter: req.GetString("textFilter", ""), Limit: page.Limit, Page: page.Page,
		})
	case ToolNameGetDashboardVersion:
		return m.dashboardVersions.Get(ctx, id, version)
	case ToolNameGetDashboardReferences:
		return m.dashboardVersions.References(ctx, id, version)
	case ToolNameGetDashboardJdeps:
		return m.dashboardVersions.Jdeps(ctx, id, version)
	case ToolNameListDashboardClasses, ToolNameGetDashboardClass:
		if name == ToolNameListDashboardClasses {
			classId = ""
		}
		return m.dashboardContent.Classes(ctx, id, version, classId, req.GetBool("usedOnly", true), page)
	case ToolNameGetDashboardChangesSummary:
		return m.dashboardChanges.Summary(ctx, id, version)
	case ToolNameListDashboardChanges, ToolNameGetDashboardClassChanges:
		if name == ToolNameListDashboardChanges {
			classId = ""
		}
		return m.dashboardChanges.Changes(ctx, id, version, classId, page)
	case ToolNameListDashboardReferenceChanges:
		return m.dashboardChanges.References(ctx, id, version, page)
	default:
		return nil, fmt.Errorf("unknown dashboard tool %s", name)
	}
}
