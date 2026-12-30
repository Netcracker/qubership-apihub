package view

type RolePermission string

const (
	ReadPermission                   RolePermission = "read"
	CreateAndUpdatePackagePermission RolePermission = "create_and_update_package"
	DeletePackagePermission          RolePermission = "delete_package"
	ManageDraftVersionPermission     RolePermission = "manage_draft_version"
	ManageReleaseVersionPermission   RolePermission = "manage_release_version"
	UserAccessManagementPermission   RolePermission = "user_access_management"
	AccessTokenManagementPermission  RolePermission = "access_token_management"
)

// NoneRoleId is the catalogue role that grants nothing. Available-role lists leave it out.
const NoneRoleId = "none"

// SysadmRole is the role that grants every permission. An API key that holds it is a system administrator,
// and its package scope does not narrow that.
const SysadmRole = "System administrator"

// AllPackagesApikeyScope is the package id of an API key that is not limited to one package subtree.
const AllPackagesApikeyScope = "*"

// AllRolePermissions is every permission this service checks, in a stable order.
func AllRolePermissions() []RolePermission {
	return []RolePermission{
		ReadPermission,
		CreateAndUpdatePackagePermission,
		DeletePackagePermission,
		ManageDraftVersionPermission,
		ManageReleaseVersionPermission,
		UserAccessManagementPermission,
		AccessTokenManagementPermission,
	}
}

type PackageRole struct {
	RoleId      string           `json:"roleId"`
	RoleName    string           `json:"role"`
	ReadOnly    bool             `json:"readOnly,omitempty"`
	Permissions []RolePermission `json:"permissions"`
	Rank        int              `json:"rank"`
}

type PackageRoles struct {
	Roles []PackageRole `json:"roles"`
}
