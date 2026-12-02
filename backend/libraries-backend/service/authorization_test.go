package service

import (
	"context"
	"net/http"
	"net/http/httptest"
	"slices"
	"testing"

	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/client"
	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/entity"
	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/repository"
	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/secctx"
	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/view"
	"github.com/shaj13/go-guardian/v2/auth"
)

func callerContext(userId string) context.Context {
	req := httptest.NewRequest(http.MethodGet, "/", nil)
	req = auth.RequestWithUser(auth.NewUserInfo(userId, userId, []string{}, auth.Extensions{}), req)
	return secctx.MakeUserContext(req)
}

func sysadminContext() context.Context {
	req := httptest.NewRequest(http.MethodGet, "/", nil)
	extensions := auth.Extensions{}
	extensions.Add(secctx.SystemRoleExt, "System administrator")
	req = auth.RequestWithUser(auth.NewUserInfo("root", "root", []string{}, extensions), req)
	return secctx.MakeUserContext(req)
}

// permissionFixtures answers the two reads a permission check makes: the caller's direct library roles,
// and the parent package as seen by the caller.
type permissionFixtures struct {
	client.ApihubClient
	repository.MemberRepository

	member        *entity.LibraryMemberRoleEntity
	callerPackage *view.SimplePackage
	callerReads   int
	memberReads   int
}

func (f *permissionFixtures) Get(context.Context, string, string) (*entity.LibraryMemberRoleEntity, error) {
	f.memberReads++
	return f.member, nil
}

func (f *permissionFixtures) GetPackageById(ctx context.Context, id string) (*view.SimplePackage, error) {
	if secctx.IsSystem(ctx) {
		return &view.SimplePackage{Id: id}, nil
	}
	f.callerReads++
	return f.callerPackage, nil
}

func (f *permissionFixtures) GetExistingRoles(context.Context) (*view.PackageRoles, error) {
	return &view.PackageRoles{Roles: []view.PackageRole{
		{RoleId: "viewer", Permissions: []view.RolePermission{view.ReadPermission}},
		{RoleId: "admin", Permissions: []view.RolePermission{view.ReadPermission, view.UserAccessManagementPermission}},
	}}, nil
}

func TestHasLibraryPermissionInheritsParentPackageRoles(t *testing.T) {
	fixtures := &permissionFixtures{
		callerPackage: &view.SimplePackage{
			Id:              "group",
			UserPermissions: []string{string(view.ReadPermission)},
		},
	}
	authz := NewAuthorizationService(fixtures, fixtures)
	library := view.Library{
		LibraryId:       "group.lib",
		ParentPackageId: "group",
		DefaultRole:     "admin",
	}
	ctx := callerContext("alice")

	allowed, err := authz.HasLibraryPermission(ctx, library, view.ReadPermission)
	if err != nil || !allowed {
		t.Fatalf("read from the parent package: allowed=%v err=%v", allowed, err)
	}
	allowed, err = authz.HasLibraryPermission(ctx, library, view.UserAccessManagementPermission)
	if err != nil || allowed {
		t.Fatalf("library default role must not grant access: allowed=%v err=%v", allowed, err)
	}
	if fixtures.callerReads == 0 {
		t.Fatal("parent package was not read as the caller")
	}
}

func TestHasLibraryPermissionKeepsDirectLibraryRoles(t *testing.T) {
	fixtures := &permissionFixtures{
		member:        &entity.LibraryMemberRoleEntity{Roles: []string{"admin"}},
		callerPackage: &view.SimplePackage{UserPermissions: []string{string(view.ReadPermission)}},
	}
	authz := NewAuthorizationService(fixtures, fixtures)
	library := view.Library{LibraryId: "group.lib", ParentPackageId: "group", DefaultRole: "viewer"}

	allowed, err := authz.HasLibraryPermission(callerContext("alice"), library, view.UserAccessManagementPermission)
	if err != nil || !allowed {
		t.Fatalf("direct library role: allowed=%v err=%v", allowed, err)
	}
}

func TestHasLibraryPermissionWithoutParentGrantsNoDefaultRole(t *testing.T) {
	fixtures := &permissionFixtures{}
	authz := NewAuthorizationService(fixtures, fixtures)
	library := view.Library{LibraryId: "lib", DefaultRole: "viewer"}

	allowed, err := authz.HasLibraryPermission(callerContext("alice"), library, view.ReadPermission)
	if err != nil || allowed {
		t.Fatalf("library without a parent: allowed=%v err=%v", allowed, err)
	}
	if fixtures.callerReads != 0 {
		t.Fatal("looked up a parent package the library does not have")
	}
}

func TestHasLibraryPermissionRequiresACaller(t *testing.T) {
	fixtures := &permissionFixtures{
		callerPackage: &view.SimplePackage{UserPermissions: []string{string(view.ReadPermission)}},
	}
	authz := NewAuthorizationService(fixtures, fixtures)
	library := view.Library{LibraryId: "group.lib", ParentPackageId: "group", DefaultRole: "admin"}

	allowed, err := authz.HasLibraryPermission(context.Background(), library, view.ReadPermission)
	if err != nil || allowed {
		t.Fatalf("anonymous caller: allowed=%v err=%v", allowed, err)
	}
}

func TestCanCreateLibraryUsesParentPackagePermissions(t *testing.T) {
	fixtures := &permissionFixtures{
		callerPackage: &view.SimplePackage{
			Id:              "group",
			UserPermissions: []string{string(view.ReadPermission)},
		},
	}
	authz := NewAuthorizationService(fixtures, fixtures)

	allowed, err := authz.CanCreateLibrary(callerContext("alice"), "group")
	if err != nil || allowed {
		t.Fatalf("parent package without create: allowed=%v err=%v", allowed, err)
	}

	fixtures.callerPackage.UserPermissions = append(
		fixtures.callerPackage.UserPermissions,
		string(view.CreateAndUpdatePackagePermission),
	)
	allowed, err = authz.CanCreateLibrary(callerContext("alice"), "group")
	if err != nil || !allowed {
		t.Fatalf("parent package with create: allowed=%v err=%v", allowed, err)
	}
}

func TestLibraryPermissionsUnionsDirectRolesAndParentPackage(t *testing.T) {
	fixtures := &permissionFixtures{
		member: &entity.LibraryMemberRoleEntity{Roles: []string{"admin"}},
		callerPackage: &view.SimplePackage{
			UserPermissions: []string{
				string(view.ReadPermission),
				"document_shareability_management",
			},
		},
	}
	authz := NewAuthorizationService(fixtures, fixtures)
	library := view.Library{
		LibraryId:       "group.lib",
		ParentPackageId: "group",
		DefaultRole:     "viewer",
	}

	permissions, err := authz.LibraryPermissions(callerContext("alice"), library)
	if err != nil {
		t.Fatal(err)
	}
	want := []string{
		string(view.ReadPermission),
		string(view.UserAccessManagementPermission),
		"document_shareability_management",
	}
	if !slices.Equal(permissions, want) {
		t.Fatalf("permissions = %v, want %v", permissions, want)
	}
}

func TestLibraryPermissionsIgnoresTheLibraryDefaultRole(t *testing.T) {
	fixtures := &permissionFixtures{
		callerPackage: &view.SimplePackage{
			UserPermissions: []string{string(view.ReadPermission)},
		},
	}
	authz := NewAuthorizationService(fixtures, fixtures)
	library := view.Library{
		LibraryId:       "group.lib",
		ParentPackageId: "group",
		DefaultRole:     "admin",
	}

	permissions, err := authz.LibraryPermissions(callerContext("alice"), library)
	if err != nil {
		t.Fatal(err)
	}
	want := []string{string(view.ReadPermission)}
	if !slices.Equal(permissions, want) {
		t.Fatalf("permissions = %v, want %v", permissions, want)
	}
}

func TestLibraryPermissionsForASystemAdministrator(t *testing.T) {
	fixtures := &permissionFixtures{}
	authz := NewAuthorizationService(fixtures, fixtures)
	library := view.Library{LibraryId: "group.lib", ParentPackageId: "group", DefaultRole: "viewer"}

	permissions, err := authz.LibraryPermissions(sysadminContext(), library)
	if err != nil {
		t.Fatal(err)
	}
	if !slices.Equal(permissions, permissionIDs(view.AllRolePermissions())) {
		t.Fatalf("permissions = %v", permissions)
	}
	if fixtures.callerReads != 0 || fixtures.memberReads != 0 {
		t.Fatalf("system administrator looked up roles: package reads %d, member reads %d", fixtures.callerReads, fixtures.memberReads)
	}
}

func TestLibraryPermissionsWithoutACaller(t *testing.T) {
	fixtures := &permissionFixtures{
		callerPackage: &view.SimplePackage{UserPermissions: []string{string(view.ReadPermission)}},
		member:        &entity.LibraryMemberRoleEntity{Roles: []string{"admin"}},
	}
	authz := NewAuthorizationService(fixtures, fixtures)
	library := view.Library{LibraryId: "group.lib", ParentPackageId: "group"}

	permissions, err := authz.LibraryPermissions(context.Background(), library)
	if err != nil {
		t.Fatal(err)
	}
	if len(permissions) != 0 {
		t.Fatalf("permissions = %v, want none", permissions)
	}
	if fixtures.callerReads != 0 || fixtures.memberReads != 0 {
		t.Fatal("anonymous caller looked up roles")
	}
}
