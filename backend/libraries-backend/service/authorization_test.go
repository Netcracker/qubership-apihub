package service

import (
	"context"
	"net/http"
	"net/http/httptest"
	"slices"
	"testing"

	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/client"
	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/entity"
	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/exception"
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

	member        *entity.CatalogMemberRoleEntity
	callerPackage *view.SimplePackage
	callerReads   int
	memberReads   int
}

func (f *permissionFixtures) Get(context.Context, string, string) (*entity.CatalogMemberRoleEntity, error) {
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
		{RoleId: "owner", Permissions: []view.RolePermission{view.ReadPermission, view.CreateAndUpdatePackagePermission}},
	}}, nil
}

func isCatalogItemNotFound(err error) bool {
	customErr, ok := err.(*exception.CustomError)
	return ok && customErr.Status == http.StatusNotFound && customErr.Code == exception.CatalogItemNotFound
}

func apiKeyContext(packageId string, roles ...string) context.Context {
	req := httptest.NewRequest(http.MethodGet, "/", nil)
	req.Header.Set("api-key", "secret")
	extensions := auth.Extensions{}
	extensions.Set(secctx.ApikeyPackageIdExt, packageId)
	for _, role := range roles {
		extensions.Add(secctx.ApikeyRoleExt, role)
	}
	req = auth.RequestWithUser(auth.NewUserInfo("ci", "api-key_1", nil, extensions), req)
	return secctx.MakeUserContext(req)
}

func TestHasPermissionInheritsParentPackageRoles(t *testing.T) {
	fixtures := &permissionFixtures{
		callerPackage: &view.SimplePackage{
			Id:              "group",
			UserPermissions: []string{string(view.ReadPermission)},
		},
	}
	authz := NewAuthorizationService(fixtures, fixtures)
	library := view.CatalogItem{
		CatalogItemId:   "group.lib",
		ParentPackageId: "group",
		DefaultRole:     "none",
	}
	ctx := callerContext("alice")

	allowed, err := authz.HasPermission(ctx, library, view.ReadPermission)
	if err != nil || !allowed {
		t.Fatalf("read from the parent package: allowed=%v err=%v", allowed, err)
	}
	allowed, err = authz.HasPermission(ctx, library, view.UserAccessManagementPermission)
	if err != nil || allowed {
		t.Fatalf("read on the parent package must not grant member management: allowed=%v err=%v", allowed, err)
	}
	if fixtures.callerReads == 0 {
		t.Fatal("parent package was not read as the caller")
	}
}

func TestHasPermissionKeepsDirectLibraryRoles(t *testing.T) {
	fixtures := &permissionFixtures{
		member:        &entity.CatalogMemberRoleEntity{Roles: []string{"admin"}},
		callerPackage: &view.SimplePackage{UserPermissions: []string{string(view.ReadPermission)}},
	}
	authz := NewAuthorizationService(fixtures, fixtures)
	library := view.CatalogItem{CatalogItemId: "group.lib", ParentPackageId: "group", DefaultRole: "viewer"}

	allowed, err := authz.HasPermission(callerContext("alice"), library, view.UserAccessManagementPermission)
	if err != nil || !allowed {
		t.Fatalf("direct library role: allowed=%v err=%v", allowed, err)
	}
}

func TestHasPermissionGrantsTheDefaultRoleToEveryUser(t *testing.T) {
	fixtures := &permissionFixtures{}
	authz := NewAuthorizationService(fixtures, fixtures)
	library := view.CatalogItem{CatalogItemId: "PRIVQ4.databind", ParentPackageId: "PRIVQ4", DefaultRole: "viewer"}
	ctx := callerContext("alice")

	allowed, err := authz.HasPermission(ctx, library, view.ReadPermission)
	if err != nil || !allowed {
		t.Fatalf("read through the default role: allowed=%v err=%v", allowed, err)
	}
	if fixtures.callerReads != 0 {
		t.Fatal("read through the default role looked up the parent package")
	}
	allowed, err = authz.HasPermission(ctx, library, view.DeletePackagePermission)
	if err != nil || allowed {
		t.Fatalf("delete with the viewer default role: allowed=%v err=%v", allowed, err)
	}
}

func TestHasPermissionWithoutParentReadsNoPackage(t *testing.T) {
	fixtures := &permissionFixtures{}
	authz := NewAuthorizationService(fixtures, fixtures)
	library := view.CatalogItem{CatalogItemId: "lib", DefaultRole: "none"}

	allowed, err := authz.HasPermission(callerContext("alice"), library, view.ReadPermission)
	if allowed || !isCatalogItemNotFound(err) {
		t.Fatalf("library without a parent: allowed=%v err=%v", allowed, err)
	}
	if fixtures.callerReads != 0 {
		t.Fatal("looked up a parent package the library does not have")
	}
}

func TestHasPermissionRequiresACaller(t *testing.T) {
	fixtures := &permissionFixtures{
		callerPackage: &view.SimplePackage{UserPermissions: []string{string(view.ReadPermission)}},
	}
	authz := NewAuthorizationService(fixtures, fixtures)
	library := view.CatalogItem{CatalogItemId: "group.lib", ParentPackageId: "group", DefaultRole: "admin"}

	allowed, err := authz.HasPermission(context.Background(), library, view.ReadPermission)
	if err != nil || allowed {
		t.Fatalf("anonymous caller: allowed=%v err=%v", allowed, err)
	}
}

func TestHasPermissionHidesALibraryTheUserCannotRead(t *testing.T) {
	fixtures := &permissionFixtures{}
	authz := NewAuthorizationService(fixtures, fixtures)
	library := view.CatalogItem{CatalogItemId: "PRIVQ4.databind", ParentPackageId: "PRIVQ4", DefaultRole: view.NoneRoleId}

	for _, permission := range []view.RolePermission{view.ReadPermission, view.DeletePackagePermission} {
		allowed, err := authz.HasPermission(callerContext("alice"), library, permission)
		if allowed || !isCatalogItemNotFound(err) {
			t.Fatalf("%s: allowed=%v err=%v", permission, allowed, err)
		}
	}
}

func TestHasPermissionDirectReadIgnoresAnUnreadableParent(t *testing.T) {
	fixtures := &permissionFixtures{
		member: &entity.CatalogMemberRoleEntity{Roles: []string{"viewer"}},
	}
	authz := NewAuthorizationService(fixtures, fixtures)
	library := view.CatalogItem{CatalogItemId: "PRIVQ4.databind", ParentPackageId: "PRIVQ4"}

	allowed, err := authz.HasPermission(callerContext("alice"), library, view.ReadPermission)
	if err != nil || !allowed {
		t.Fatalf("direct read: allowed=%v err=%v", allowed, err)
	}
	if fixtures.callerReads != 0 {
		t.Fatal("direct read looked up the parent package")
	}
}

func TestCanCreateUsesParentPackagePermissions(t *testing.T) {
	fixtures := &permissionFixtures{
		callerPackage: &view.SimplePackage{
			Id:              "group",
			UserPermissions: []string{string(view.ReadPermission)},
		},
	}
	authz := NewAuthorizationService(fixtures, fixtures)

	allowed, err := authz.CanCreate(callerContext("alice"), "group")
	if err != nil || allowed {
		t.Fatalf("parent package without create: allowed=%v err=%v", allowed, err)
	}

	fixtures.callerPackage.UserPermissions = append(
		fixtures.callerPackage.UserPermissions,
		string(view.CreateAndUpdatePackagePermission),
	)
	allowed, err = authz.CanCreate(callerContext("alice"), "group")
	if err != nil || !allowed {
		t.Fatalf("parent package with create: allowed=%v err=%v", allowed, err)
	}
}

func TestPermissionsUnionsDirectRolesAndParentPackage(t *testing.T) {
	fixtures := &permissionFixtures{
		member: &entity.CatalogMemberRoleEntity{Roles: []string{"admin"}},
		callerPackage: &view.SimplePackage{
			UserPermissions: []string{
				string(view.ReadPermission),
				"document_shareability_management",
			},
		},
	}
	authz := NewAuthorizationService(fixtures, fixtures)
	library := view.CatalogItem{
		CatalogItemId:   "group.lib",
		ParentPackageId: "group",
		DefaultRole:     "viewer",
	}

	permissions, err := authz.Permissions(callerContext("alice"), library)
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

func TestPermissionsIncludeTheLibraryDefaultRole(t *testing.T) {
	fixtures := &permissionFixtures{
		callerPackage: &view.SimplePackage{
			UserPermissions: []string{string(view.ReadPermission)},
		},
	}
	authz := NewAuthorizationService(fixtures, fixtures)
	library := view.CatalogItem{
		CatalogItemId:   "group.lib",
		ParentPackageId: "group",
		DefaultRole:     "admin",
	}

	permissions, err := authz.Permissions(callerContext("alice"), library)
	if err != nil {
		t.Fatal(err)
	}
	want := []string{string(view.ReadPermission), string(view.UserAccessManagementPermission)}
	if !slices.Equal(permissions, want) {
		t.Fatalf("permissions = %v, want %v", permissions, want)
	}
}

func TestPermissionsForASystemAdministrator(t *testing.T) {
	fixtures := &permissionFixtures{}
	authz := NewAuthorizationService(fixtures, fixtures)
	library := view.CatalogItem{CatalogItemId: "group.lib", ParentPackageId: "group", DefaultRole: "viewer"}

	permissions, err := authz.Permissions(sysadminContext(), library)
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

func TestApiKeyPermissionFollowsItsRolesInsideTheScope(t *testing.T) {
	fixtures := &permissionFixtures{
		callerPackage: &view.SimplePackage{UserPermissions: []string{string(view.UserAccessManagementPermission)}},
		member:        &entity.CatalogMemberRoleEntity{Roles: []string{"admin"}},
	}
	authz := NewAuthorizationService(fixtures, fixtures)
	library := view.CatalogItem{CatalogItemId: "QS.PKG.lib", ParentPackageId: "QS.PKG.G", DefaultRole: "admin"}
	ctx := apiKeyContext("QS.PKG", "viewer")

	allowed, err := authz.HasPermission(ctx, library, view.ReadPermission)
	if err != nil || !allowed {
		t.Fatalf("read inside the scope: allowed=%v err=%v", allowed, err)
	}
	allowed, err = authz.HasPermission(ctx, library, view.UserAccessManagementPermission)
	if err != nil || allowed {
		t.Fatalf("viewer key must not manage members: allowed=%v err=%v", allowed, err)
	}
	permissions, err := authz.Permissions(ctx, library)
	if err != nil {
		t.Fatal(err)
	}
	if !slices.Equal(permissions, []string{string(view.ReadPermission)}) {
		t.Fatalf("permissions = %v", permissions)
	}
	if fixtures.callerReads != 0 || fixtures.memberReads != 0 {
		t.Fatalf("api key looked up user roles: package reads %d, member reads %d", fixtures.callerReads, fixtures.memberReads)
	}
}

func TestApiKeyPermissionStopsOutsideTheScope(t *testing.T) {
	fixtures := &permissionFixtures{
		callerPackage: &view.SimplePackage{UserPermissions: []string{string(view.ReadPermission)}},
	}
	authz := NewAuthorizationService(fixtures, fixtures)
	ctx := apiKeyContext("QS.PKG", "admin")

	for _, parent := range []string{"QS", "QS.PKG2", "OTHER", ""} {
		library := view.CatalogItem{CatalogItemId: parent + ".lib", ParentPackageId: parent}
		allowed, err := authz.HasPermission(ctx, library, view.ReadPermission)
		if allowed || !isCatalogItemNotFound(err) {
			t.Fatalf("parent %q: allowed=%v err=%v", parent, allowed, err)
		}
	}
	if fixtures.callerReads != 0 || fixtures.memberReads != 0 {
		t.Fatal("out-of-scope api key looked up user roles")
	}
}

func TestApiKeyWithoutReadInsideTheScopeIsDenied(t *testing.T) {
	fixtures := &permissionFixtures{}
	authz := NewAuthorizationService(fixtures, fixtures)
	library := view.CatalogItem{CatalogItemId: "QS.PKG.lib", ParentPackageId: "QS.PKG", DefaultRole: "viewer"}

	allowed, err := authz.HasPermission(apiKeyContext("QS.PKG", "none"), library, view.ReadPermission)
	if err != nil || allowed {
		t.Fatalf("key inside the scope without read: allowed=%v err=%v", allowed, err)
	}
}

func TestApiKeyWithEveryPackageCoversALibraryWithNoParent(t *testing.T) {
	fixtures := &permissionFixtures{}
	authz := NewAuthorizationService(fixtures, fixtures)
	library := view.CatalogItem{CatalogItemId: "lib"}
	ctx := apiKeyContext(view.AllPackagesApikeyScope, "viewer")

	allowed, err := authz.HasPermission(ctx, library, view.ReadPermission)
	if err != nil || !allowed {
		t.Fatalf("read: allowed=%v err=%v", allowed, err)
	}
	allowed, err = authz.HasPermission(ctx, library, view.DeletePackagePermission)
	if err != nil || allowed {
		t.Fatalf("delete: allowed=%v err=%v", allowed, err)
	}
}

func TestApiKeySystemAdministratorIgnoresScope(t *testing.T) {
	fixtures := &permissionFixtures{}
	authz := NewAuthorizationService(fixtures, fixtures)
	library := view.CatalogItem{CatalogItemId: "other.lib", ParentPackageId: "OTHER"}
	ctx := apiKeyContext("QS.PKG", view.SysadmRole)

	allowed, err := authz.HasPermission(ctx, library, view.DeletePackagePermission)
	if err != nil || !allowed {
		t.Fatalf("system administrator key: allowed=%v err=%v", allowed, err)
	}
	if fixtures.callerReads != 0 || fixtures.memberReads != 0 {
		t.Fatal("system administrator key looked up user roles")
	}
}

func TestCanCreateForAnApiKey(t *testing.T) {
	fixtures := &permissionFixtures{}
	authz := NewAuthorizationService(fixtures, fixtures)

	allowed, err := authz.CanCreate(apiKeyContext("QS", "viewer"), "QS.G")
	if err != nil || allowed {
		t.Fatalf("viewer key: allowed=%v err=%v", allowed, err)
	}
	allowed, err = authz.CanCreate(apiKeyContext("QS", "owner"), "QS.G")
	if err != nil || !allowed {
		t.Fatalf("owner key: allowed=%v err=%v", allowed, err)
	}
	allowed, err = authz.CanCreate(apiKeyContext("QS.G", "owner"), "QS")
	if err != nil || allowed {
		t.Fatalf("key scoped under the parent: allowed=%v err=%v", allowed, err)
	}
	if fixtures.callerReads != 0 {
		t.Fatal("api key read the parent package as itself")
	}
}

func TestPermissionsWithoutACaller(t *testing.T) {
	fixtures := &permissionFixtures{
		callerPackage: &view.SimplePackage{UserPermissions: []string{string(view.ReadPermission)}},
		member:        &entity.CatalogMemberRoleEntity{Roles: []string{"admin"}},
	}
	authz := NewAuthorizationService(fixtures, fixtures)
	library := view.CatalogItem{CatalogItemId: "group.lib", ParentPackageId: "group"}

	permissions, err := authz.Permissions(context.Background(), library)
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

func TestHiddenResourceMatchesMissingResource(t *testing.T) {
	fixtures := &permissionFixtures{}
	authz := NewAuthorizationService(fixtures, fixtures)
	const id = "ws.private"
	for _, tc := range []struct {
		kind view.CatalogKind
		code string
	}{
		{view.KindLibrary, exception.LibraryNotFound},
		{view.KindDashboard, exception.DashboardNotFound},
		{"", exception.CatalogItemNotFound},
	} {
		item := view.CatalogItem{CatalogItemId: id, Kind: tc.kind, ParentPackageId: "ws", DefaultRole: view.NoneRoleId}
		for _, ctx := range []context.Context{callerContext("reader"), apiKeyContext("outside", "viewer")} {
			allowed, err := authz.HasPermission(ctx, item, view.ReadPermission)
			if allowed {
				t.Fatal("hidden item was visible")
			}
			assertCatalogError(t, err, http.StatusNotFound, tc.code)
			if err.Error() != resourceNotFound(id, tc.kind).Error() {
				t.Fatalf("denied %s: %v", tc.kind, err)
			}
		}
	}
}

func TestNoneIsADefaultRoleButNotAMemberRole(t *testing.T) {
	fixtures := &permissionFixtures{}
	authz := NewAuthorizationService(fixtures, fixtures)
	svc := NewMemberService(fixtures, authz, fixtures, nil)
	lifecycle := catalogLifecycle{authorizationService: authz, memberService: svc}
	item := view.CatalogItem{CatalogItemId: "ws.private", Kind: view.KindDashboard, ParentPackageId: "ws", DefaultRole: "viewer"}
	if err := lifecycle.validateDefaultRole(sysadminContext(), item, view.NoneRoleId); err != nil {
		t.Fatalf("none default role: %v", err)
	}
	assertCatalogError(t, lifecycle.validateDefaultRole(sysadminContext(), item, "unknown"), http.StatusBadRequest, exception.RoleDoesntExist)
	err := svc.UpdateRole(sysadminContext(), item, "reader", view.NoneRoleId, view.ActionAddRole)
	assertCatalogError(t, err, http.StatusBadRequest, exception.RoleDoesntExist)
}
