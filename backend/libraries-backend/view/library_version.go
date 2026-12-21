package view

import "time"

type VersionStatus string

const (
	VersionStatusDraft   VersionStatus = "draft"
	VersionStatusRelease VersionStatus = "release"
)

func (s VersionStatus) Valid() bool {
	switch s {
	case VersionStatusDraft, VersionStatusRelease:
		return true
	}
	return false
}

// ManagePermission is the permission required to create a version in this status.
func (s VersionStatus) ManagePermission() (RolePermission, bool) {
	switch s {
	case VersionStatusDraft:
		return ManageDraftVersionPermission, true
	case VersionStatusRelease:
		return ManageReleaseVersionPermission, true
	default:
		return "", false
	}
}

type LibraryVersionImportReq struct {
	Version string        `json:"version"`
	Status  VersionStatus `json:"status"`
	Labels  []string      `json:"labels,omitempty"`
	// PreviousVersion is the version the comparison is computed against. Empty imports the version with no
	// comparison.
	PreviousVersion string `json:"previousVersion,omitempty"`
}

// LibraryVersionPatchReq changes the version's status, its labels, or both. A nil field stays unchanged.
// An empty Labels slice replaces the labels with none.
type LibraryVersionPatchReq struct {
	Status *VersionStatus `json:"status"`
	Labels *[]string      `json:"labels"`
}

// RequiredPatchPermissions is every distinct manage permission the patch needs.
// Changing status requires the permission of the new status. Changing labels requires the permission of
// current, the version's status before the patch. ok is false when either status is not draft or release,
// and when the request sets neither field.
func RequiredPatchPermissions(current VersionStatus, req LibraryVersionPatchReq) ([]RolePermission, bool) {
	if req.Status == nil && req.Labels == nil {
		return nil, false
	}
	seen := make(map[RolePermission]struct{}, 2)
	permissions := make([]RolePermission, 0, 2)
	add := func(status VersionStatus) bool {
		permission, ok := status.ManagePermission()
		if !ok {
			return false
		}
		if _, exists := seen[permission]; exists {
			return true
		}
		seen[permission] = struct{}{}
		permissions = append(permissions, permission)
		return true
	}
	if req.Status != nil && !add(*req.Status) {
		return nil, false
	}
	if req.Labels != nil && !add(current) {
		return nil, false
	}
	return permissions, true
}

// LibraryVersionImportResp is the answer to an import request. The version does not exist yet: poll the
// build status until the build completes.
type LibraryVersionImportResp struct {
	BuildId string `json:"buildId"`
}

type LibraryVersion struct {
	LibraryId       string                   `json:"libraryId"`
	Version         string                   `json:"version"`
	PreviousVersion string                   `json:"previousVersion,omitempty"`
	Status          VersionStatus            `json:"status"`
	Labels          []string                 `json:"labels,omitempty"`
	Metadata        map[string]interface{}   `json:"metadata,omitempty"`
	CreatedAt       time.Time                `json:"createdAt"`
	CreatedBy       LibraryVersionPrincipal  `json:"createdBy"`
	Statistics      LibraryVersionStatistics `json:"statistics"`
}

type LibraryVersionPrincipal struct {
	Type      string `json:"type"`
	Id        string `json:"id"`
	Name      string `json:"name"`
	Email     string `json:"email"`
	AvatarUrl string `json:"avatarUrl"`
}

// LibraryVersionStatistics holds the totals of the classes the version declares, nested ones included.
type LibraryVersionStatistics struct {
	ClassCount          int `json:"classCount"`
	InterfaceCount      int `json:"interfaceCount"`
	EnumCount           int `json:"enumCount"`
	AnnotationTypeCount int `json:"annotationTypeCount"`
	RecordCount         int `json:"recordCount"`
}

type LibraryVersions struct {
	Versions []LibraryVersion `json:"versions"`
}

const (
	VersionSortByVersion   = "version"
	VersionSortByCreatedAt = "createdAt"
	VersionSortOrderAsc    = "asc"
	VersionSortOrderDesc   = "desc"
)

type LibraryVersionListReq struct {
	Status     []VersionStatus
	TextFilter string
	SortBy     string
	SortOrder  string
	Limit      int
	Page       int
}

// AvailableVersion is a version the registry has and this service has not imported yet.
type AvailableVersion struct {
	Version string `json:"version"`
}

type AvailableVersions struct {
	Versions []AvailableVersion `json:"versions"`
}

type AvailableVersionListReq struct {
	TextFilter string
	Limit      int
	Page       int
}

// VersionMetadataBuildId is the key of LibraryVersion.Metadata that holds the id of the import build that
// created the version.
const VersionMetadataBuildId = "buildId"
