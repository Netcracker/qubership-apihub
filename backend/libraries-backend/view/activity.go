package view

import "time"

type PrincipalType string

const (
	PTUser   PrincipalType = "user"
	PTApiKey PrincipalType = "apiKey"
)

type ATEventType string

const (
	ATETGrantRole          ATEventType = "grant_role"
	ATETUpdateRole         ATEventType = "update_role"
	ATETDeleteRole         ATEventType = "delete_role"
	ATETCreateDashboard    ATEventType = "create_dashboard"
	ATETDeleteDashboard    ATEventType = "delete_dashboard"
	ATETPatchDashboardMeta ATEventType = "patch_dashboard_meta"
	ATETPublishDashboard   ATEventType = "publish_dashboard"
	ATETCreateLibrary      ATEventType = "create_library"
	ATETDeleteLibrary      ATEventType = "delete_library"
	ATETPatchLibraryMeta   ATEventType = "patch_library_meta"
	ATETImportVersion      ATEventType = "import_version"
	ATETPatchVersionMeta   ATEventType = "patch_version_meta"
	ATETDeleteVersion      ATEventType = "delete_version"
)

const (
	ActivityGroupMembers    = "library_members"
	ActivityGroupManagement = "library_management"
	ActivityGroupNewVersion = "new_version"
	ActivityGroupVersion    = "library_version"
)

type ActivityEvent struct {
	Type          ATEventType
	CatalogItemId string
	Date          time.Time
	UserId        string
	Params        map[string]interface{}
}

type EventRoleView struct {
	RoleId string `json:"roleId"`
	Role   string `json:"role"`
}

type ActivityHistoryReq struct {
	OnlyFavorite  bool
	TextFilter    string
	Types         []string
	Limit         int
	Page          int
	CatalogItemId string
}

type ActivityPrincipal struct {
	Type      string `json:"type"`
	Id        string `json:"id"`
	Name      string `json:"name,omitempty"`
	Email     string `json:"email,omitempty"`
	AvatarUrl string `json:"avatarUrl,omitempty"`
}

type ActivityHistoryItem struct {
	Date            time.Time              `json:"date"`
	Principal       ActivityPrincipal      `json:"principal"`
	CatalogItemId   string                 `json:"catalogItemId"`
	Kind            CatalogKind            `json:"kind"`
	CatalogItemName string                 `json:"catalogItemName"`
	EventType       ATEventType            `json:"eventType"`
	Params          map[string]interface{} `json:"params,omitempty"`
}

type ActivityHistory struct {
	Events []ActivityHistoryItem `json:"events"`
}

// EventTypesForGroups expands filter groups into stored event types.
// unknown is the first group that is not one of the published filters.
func EventTypesForGroups(groups []string) (types []string, unknown string) {
	if len(groups) == 0 {
		return nil, ""
	}
	types = make([]string, 0, len(groups))
	for _, group := range groups {
		switch group {
		case ActivityGroupMembers:
			types = append(types, string(ATETGrantRole), string(ATETUpdateRole), string(ATETDeleteRole))
		case ActivityGroupManagement:
			types = append(types, string(ATETCreateLibrary), string(ATETDeleteLibrary), string(ATETPatchLibraryMeta),
				string(ATETCreateDashboard), string(ATETDeleteDashboard), string(ATETPatchDashboardMeta))
		case ActivityGroupNewVersion:
			types = append(types, string(ATETImportVersion), string(ATETPublishDashboard))
		case ActivityGroupVersion:
			types = append(types, string(ATETPatchVersionMeta), string(ATETDeleteVersion))
		default:
			return nil, group
		}
	}
	return types, ""
}
