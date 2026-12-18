package service

import (
	"context"
	"net/http"
	"slices"
	"strings"
	"testing"

	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/client"
	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/entity"
	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/exception"
	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/repository"
	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/secctx"
	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/view"
)

type availableRoleAuth struct {
	AuthorizationService
	roles map[string]view.PackageRole
}

func (a availableRoleAuth) KnownRoles(context.Context) (map[string]view.PackageRole, error) {
	return a.roles, nil
}

type availableRoleMembers struct {
	repository.MemberRepository
	member *entity.CatalogMemberRoleEntity
	reads  int
}

func (m *availableRoleMembers) Get(context.Context, string, string) (*entity.CatalogMemberRoleEntity, error) {
	m.reads++
	return m.member, nil
}

type availableRoleClient struct {
	client.ApihubClient
	roles          *view.PackageRoles
	packageMembers *view.Members
	packageReads   int
	packageId      string
	systemCall     bool
	reads          int
}

func (c *availableRoleClient) GetAvailableRoles(context.Context, string) (*view.PackageRoles, error) {
	c.reads++
	return c.roles, nil
}

func (c *availableRoleClient) GetPackageMembers(ctx context.Context, packageId string) (*view.Members, error) {
	c.packageReads++
	c.packageId = packageId
	c.systemCall = secctx.IsSystem(ctx)
	return c.packageMembers, nil
}

func roleCatalogue() map[string]view.PackageRole {
	return map[string]view.PackageRole{
		view.NoneRoleId: {RoleId: view.NoneRoleId, RoleName: "None", Rank: 0},
		"viewer":        {RoleId: "viewer", RoleName: "Viewer", Rank: 1, Permissions: []view.RolePermission{view.ReadPermission}},
		"editor":        {RoleId: "editor", RoleName: "Editor", Rank: 2},
		"admin":         {RoleId: "admin", RoleName: "Admin", Rank: 1000},
	}
}

func roleIds(roles []view.PackageRole) []string {
	ids := make([]string, len(roles))
	for i, role := range roles {
		ids[i] = role.RoleId
	}
	return ids
}

func TestAvailableRolesUsesTheParentPackageCeiling(t *testing.T) {
	apihub := &availableRoleClient{roles: &view.PackageRoles{Roles: []view.PackageRole{
		{RoleId: "viewer", Rank: 1},
	}}}
	members := &availableRoleMembers{}
	service := NewMemberService(members, availableRoleAuth{roles: roleCatalogue()}, apihub, nil)
	library := view.CatalogItem{CatalogItemId: "group.lib", ParentPackageId: "group", DefaultRole: view.NoneRoleId}

	got, err := service.AvailableRoles(callerContext("alice"), library)
	if err != nil {
		t.Fatal(err)
	}
	if !slices.Equal(roleIds(got.Roles), []string{"viewer"}) {
		t.Fatalf("roles = %v, want viewer", roleIds(got.Roles))
	}
}

func TestAvailableRolesRaisesTheCeilingForTheDefaultRole(t *testing.T) {
	apihub := &availableRoleClient{roles: &view.PackageRoles{Roles: []view.PackageRole{
		{RoleId: "viewer", Rank: 1},
	}}}
	members := &availableRoleMembers{}
	service := NewMemberService(members, availableRoleAuth{roles: roleCatalogue()}, apihub, nil)
	library := view.CatalogItem{CatalogItemId: "group.lib", ParentPackageId: "group", DefaultRole: "editor"}

	got, err := service.AvailableRoles(callerContext("alice"), library)
	if err != nil {
		t.Fatal(err)
	}
	if !slices.Equal(roleIds(got.Roles), []string{"editor", "viewer"}) {
		t.Fatalf("roles = %v", roleIds(got.Roles))
	}
}

func TestAvailableRolesRaisesTheCeilingForADirectRole(t *testing.T) {
	apihub := &availableRoleClient{roles: &view.PackageRoles{Roles: []view.PackageRole{
		{RoleId: "viewer", Rank: 1},
	}}}
	members := &availableRoleMembers{member: &entity.CatalogMemberRoleEntity{Roles: []string{"admin"}}}
	service := NewMemberService(members, availableRoleAuth{roles: roleCatalogue()}, apihub, nil)
	library := view.CatalogItem{CatalogItemId: "group.lib", ParentPackageId: "group", DefaultRole: "viewer"}

	got, err := service.AvailableRoles(callerContext("alice"), library)
	if err != nil {
		t.Fatal(err)
	}
	if !slices.Equal(roleIds(got.Roles), []string{"admin", "editor", "viewer"}) {
		t.Fatalf("roles = %v", roleIds(got.Roles))
	}
}

func TestAvailableRolesForASystemAdministrator(t *testing.T) {
	apihub := &availableRoleClient{}
	members := &availableRoleMembers{}
	service := NewMemberService(members, availableRoleAuth{roles: roleCatalogue()}, apihub, nil)
	library := view.CatalogItem{CatalogItemId: "group.lib", ParentPackageId: "group", DefaultRole: "viewer"}

	got, err := service.AvailableRoles(sysadminContext(), library)
	if err != nil {
		t.Fatal(err)
	}
	if !slices.Equal(roleIds(got.Roles), []string{"admin", "editor", "viewer"}) {
		t.Fatalf("roles = %v", roleIds(got.Roles))
	}
	if apihub.reads != 0 || members.reads != 0 {
		t.Fatalf("system administrator looked up roles: parent reads %d, member reads %d", apihub.reads, members.reads)
	}
}

func TestAvailableRolesForAnApiKey(t *testing.T) {
	apihub := &availableRoleClient{roles: &view.PackageRoles{Roles: []view.PackageRole{
		{RoleId: "admin", Rank: 1000},
	}}}
	members := &availableRoleMembers{member: &entity.CatalogMemberRoleEntity{Roles: []string{"admin"}}}
	service := NewMemberService(members, availableRoleAuth{roles: roleCatalogue()}, apihub, nil)
	library := view.CatalogItem{CatalogItemId: "QS.PKG.lib", ParentPackageId: "QS.PKG", DefaultRole: "admin"}

	got, err := service.AvailableRoles(apiKeyContext("QS", "viewer"), library)
	if err != nil {
		t.Fatal(err)
	}
	if !slices.Equal(roleIds(got.Roles), []string{"viewer"}) {
		t.Fatalf("roles = %v", roleIds(got.Roles))
	}
	if apihub.reads != 0 || members.reads != 0 {
		t.Fatalf("api key looked up user roles: parent reads %d, member reads %d", apihub.reads, members.reads)
	}
}

func TestAvailableRolesForAnApiKeyOutsideItsScope(t *testing.T) {
	apihub := &availableRoleClient{}
	members := &availableRoleMembers{}
	service := NewMemberService(members, availableRoleAuth{roles: roleCatalogue()}, apihub, nil)
	library := view.CatalogItem{CatalogItemId: "OTHER.lib", ParentPackageId: "OTHER"}

	got, err := service.AvailableRoles(apiKeyContext("QS", "admin"), library)
	if err != nil {
		t.Fatal(err)
	}
	if len(got.Roles) != 0 {
		t.Fatalf("roles = %v", roleIds(got.Roles))
	}
}

func TestAvailableRolesForAnApiKeySystemAdministrator(t *testing.T) {
	apihub := &availableRoleClient{}
	members := &availableRoleMembers{}
	service := NewMemberService(members, availableRoleAuth{roles: roleCatalogue()}, apihub, nil)
	library := view.CatalogItem{CatalogItemId: "OTHER.lib", ParentPackageId: "OTHER"}

	got, err := service.AvailableRoles(apiKeyContext("QS", view.SysadmRole), library)
	if err != nil {
		t.Fatal(err)
	}
	if !slices.Equal(roleIds(got.Roles), []string{"admin", "editor", "viewer"}) {
		t.Fatalf("roles = %v", roleIds(got.Roles))
	}
	if apihub.reads != 0 || members.reads != 0 {
		t.Fatal("system administrator key looked up roles")
	}
}

func TestAvailableRolesWithoutAParentUsesDirectRoles(t *testing.T) {
	apihub := &availableRoleClient{}
	members := &availableRoleMembers{member: &entity.CatalogMemberRoleEntity{Roles: []string{"editor"}}}
	service := NewMemberService(members, availableRoleAuth{roles: roleCatalogue()}, apihub, nil)
	library := view.CatalogItem{CatalogItemId: "lib", DefaultRole: view.NoneRoleId}

	got, err := service.AvailableRoles(callerContext("alice"), library)
	if err != nil {
		t.Fatal(err)
	}
	if !slices.Equal(roleIds(got.Roles), []string{"editor", "viewer"}) {
		t.Fatalf("roles = %v", roleIds(got.Roles))
	}
	if apihub.reads != 0 {
		t.Fatal("looked up a parent package the library does not have")
	}
}

type memberListRepo struct {
	repository.MemberRepository
	rows    []entity.CatalogMemberRoleEntity
	member  *entity.CatalogMemberRoleEntity
	deleted []string
	stored  []string
}

func (r *memberListRepo) List(context.Context, string) ([]entity.CatalogMemberRoleEntity, error) {
	return r.rows, nil
}

func (r *memberListRepo) Get(_ context.Context, _, userId string) (*entity.CatalogMemberRoleEntity, error) {
	if r.member != nil {
		return r.member, nil
	}
	for i := range r.rows {
		if r.rows[i].UserId == userId {
			return &r.rows[i], nil
		}
	}
	return nil, nil
}

func (r *memberListRepo) AddRoles(_ context.Context, catalogItemId, userId string, roles []string, _ string) error {
	r.stored = append(r.stored, roles...)
	for i := range r.rows {
		if r.rows[i].UserId == userId {
			r.rows[i].Roles = append(r.rows[i].Roles, roles...)
			return nil
		}
	}
	r.rows = append(r.rows, entity.CatalogMemberRoleEntity{CatalogItemId: catalogItemId, UserId: userId, Roles: roles})
	return nil
}

func (r *memberListRepo) RemoveRole(_ context.Context, _, userId, roleId, _ string) (bool, error) {
	for i := range r.rows {
		if r.rows[i].UserId != userId {
			continue
		}
		for roleIndex, existingRole := range r.rows[i].Roles {
			if existingRole == roleId {
				r.rows[i].Roles = append(r.rows[i].Roles[:roleIndex], r.rows[i].Roles[roleIndex+1:]...)
				return true, nil
			}
		}
	}
	return false, nil
}

func (r *memberListRepo) Delete(_ context.Context, _, userId string) error {
	r.deleted = append(r.deleted, userId)
	return nil
}

func (c *availableRoleClient) GetUserById(_ context.Context, userId string) (*view.User, error) {
	name := "Ada"
	if userId == "bob" {
		name = "Bob"
	}
	return &view.User{Id: userId, Email: userId + "@example.com", Name: name}, nil
}

func (c *availableRoleClient) ResolveUsersByEmails(_ context.Context, emails []string) (*view.Users, error) {
	users := &view.Users{Users: make([]view.User, 0, len(emails))}
	for _, email := range emails {
		if email == "missing@example.com" {
			continue
		}
		userId := strings.Split(email, "@")[0]
		users.Users = append(users.Users, view.User{Id: userId, Email: email, Name: strings.ToUpper(userId[:1]) + userId[1:]})
	}
	return users, nil
}

func TestListOmitsMembersWithNoRoles(t *testing.T) {
	repo := &memberListRepo{rows: []entity.CatalogMemberRoleEntity{
		{UserId: "ada", Roles: []string{"viewer"}},
		{UserId: "bob", Roles: []string{}},
		{UserId: "cy", Roles: nil},
	}}
	service := NewMemberService(repo, availableRoleAuth{roles: roleCatalogue()}, &availableRoleClient{}, nil)

	got, err := service.List(callerContext("root"), view.CatalogItem{CatalogItemId: "lib"})
	if err != nil {
		t.Fatal(err)
	}
	if len(got.Members) != 1 || got.Members[0].User.Id != "ada" {
		t.Fatalf("members = %+v", got.Members)
	}
	if got.Members[0].User.Name != "Ada" {
		t.Fatalf("user = %+v, want the full user details", got.Members[0].User)
	}
	if len(got.Members[0].Roles) != 1 || got.Members[0].Roles[0].RoleId != "viewer" {
		t.Fatalf("roles = %+v", got.Members[0].Roles)
	}
}

func TestListCombinesInheritedAndDirectMembers(t *testing.T) {
	repo := &memberListRepo{rows: []entity.CatalogMemberRoleEntity{
		{UserId: "ada", Roles: []string{"editor"}},
		{UserId: "bob", Roles: []string{"viewer"}},
	}}
	apihub := &availableRoleClient{packageMembers: &view.Members{Members: []view.Member{
		{
			User: view.MemberUser{Id: "ada", Email: "ada@example.com", Name: "Ada", AvatarUrl: "ada.png"},
			Roles: []view.MemberRole{{
				RoleId:      "viewer",
				Role:        "Viewer",
				Inheritance: &view.Inheritance{PackageId: "workspace", Kind: "workspace", Name: "workspace"},
			}},
		},
	}}}
	service := NewMemberService(repo, availableRoleAuth{roles: roleCatalogue()}, apihub, nil)

	got, err := service.List(callerContext("root"), view.CatalogItem{CatalogItemId: "workspace.lib", ParentPackageId: "workspace"})
	if err != nil {
		t.Fatal(err)
	}
	if len(got.Members) != 2 {
		t.Fatalf("members = %+v, want inherited Ada and direct Bob", got.Members)
	}
	byId := make(map[string]view.Member, len(got.Members))
	for _, member := range got.Members {
		byId[member.User.Id] = member
	}
	ada := byId["ada"]
	if ada.User.Email != "ada@example.com" || ada.User.AvatarUrl != "ada.png" || len(ada.Roles) != 2 {
		t.Fatalf("Ada = %+v, want full details and inherited plus direct roles", ada)
	}
	if ada.Roles[0].Inheritance == nil {
		t.Fatalf("Ada inherited role is missing inheritance metadata: %+v", ada.Roles)
	}
	if byId["bob"].User.Name != "Bob" || byId["bob"].Roles[0].RoleId != "viewer" {
		t.Fatalf("Bob direct member = %+v", byId["bob"])
	}
	if apihub.packageReads != 1 || apihub.packageId != "workspace" || !apihub.systemCall {
		t.Fatalf("package member lookup: reads=%d package=%q system=%v",
			apihub.packageReads, apihub.packageId, apihub.systemCall)
	}
}

func TestDeleteReturnsUserNotFoundWhenUserIsNotAMember(t *testing.T) {
	repo := &memberListRepo{}
	service := NewMemberService(repo, availableRoleAuth{roles: roleCatalogue()}, &availableRoleClient{}, nil)

	err := service.Delete(callerContext("root"), view.CatalogItem{CatalogItemId: "lib"}, "missing-user")
	customErr, ok := err.(*exception.CustomError)
	if !ok || customErr.Status != http.StatusNotFound || customErr.Code != exception.UserNotFound ||
		customErr.Params["userId"] != "missing-user" {
		t.Fatalf("error = %#v, want user-not-found 404", err)
	}
	if len(repo.deleted) != 0 {
		t.Fatalf("deleted = %v, want no delete for a non-member", repo.deleted)
	}
}

func TestPatchRoleAddsAndRemovesRolesWithoutReplacingTheSet(t *testing.T) {
	repo := &memberListRepo{rows: []entity.CatalogMemberRoleEntity{{UserId: "ada", Roles: []string{"viewer"}}}}
	activity := &recordingActivity{}
	service := NewMemberService(repo, availableRoleAuth{roles: roleCatalogue()}, &availableRoleClient{}, activity)
	library := view.CatalogItem{CatalogItemId: "lib", DefaultRole: "admin"}

	if err := service.UpdateRole(callerContext("root"), library, "ada", "editor", view.ActionAddRole); err != nil {
		t.Fatal(err)
	}
	if !slices.Equal(repo.rows[0].Roles, []string{"viewer", "editor"}) {
		t.Fatalf("roles after add = %v, want viewer and editor", repo.rows[0].Roles)
	}
	if err := service.UpdateRole(callerContext("root"), library, "ada", "viewer", view.ActionRemoveRole); err != nil {
		t.Fatal(err)
	}
	if !slices.Equal(repo.rows[0].Roles, []string{"editor"}) {
		t.Fatalf("roles after remove = %v, want editor", repo.rows[0].Roles)
	}
	if err := service.Delete(callerContext("root"), library, "ada"); err != nil {
		t.Fatal(err)
	}

	if len(activity.events) != 3 {
		t.Fatalf("events = %d", len(activity.events))
	}
	if activity.events[0].Type != view.ATETUpdateRole || activity.events[1].Type != view.ATETUpdateRole || activity.events[2].Type != view.ATETDeleteRole {
		t.Fatalf("types = %s, %s, %s", activity.events[0].Type, activity.events[1].Type, activity.events[2].Type)
	}
	if activity.events[0].Params["memberName"] != "Ada" || activity.events[0].Params["role"] != "Editor" ||
		activity.events[0].Params["action"] != view.ActionAddRole {
		t.Fatalf("grant params = %+v", activity.events[0].Params)
	}
	if len(repo.deleted) != 1 || repo.deleted[0] != "ada" {
		t.Fatalf("deleted = %v", repo.deleted)
	}
}

func TestAddMembersPreservesExistingRolesAndReturnsFullMember(t *testing.T) {
	repo := &memberListRepo{rows: []entity.CatalogMemberRoleEntity{{UserId: "bob", Roles: []string{"viewer"}}}}
	service := NewMemberService(repo, availableRoleAuth{roles: roleCatalogue()}, &availableRoleClient{}, nil)

	got, err := service.AddMembers(callerContext("root"), view.CatalogItem{CatalogItemId: "lib", DefaultRole: "admin"},
		[]string{"bob@example.com"}, []string{"editor"})
	if err != nil {
		t.Fatal(err)
	}
	if !slices.Equal(repo.rows[0].Roles, []string{"viewer", "editor"}) {
		t.Fatalf("roles = %v, want both existing and added roles", repo.rows[0].Roles)
	}
	if len(got.Members) != 1 || got.Members[0].User.Id != "bob" || got.Members[0].User.Email != "bob@example.com" ||
		len(got.Members[0].Roles) != 2 {
		t.Fatalf("members = %+v, want member with full profile and both roles", got.Members)
	}
}

func TestUpdateRoleRejectsRemovingAnUnassignedRole(t *testing.T) {
	service := NewMemberService(&memberListRepo{}, availableRoleAuth{roles: roleCatalogue()}, &availableRoleClient{}, nil)
	err := service.UpdateRole(callerContext("root"), view.CatalogItem{CatalogItemId: "lib", DefaultRole: "admin"}, "ada", "editor", view.ActionRemoveRole)
	customErr, ok := err.(*exception.CustomError)
	if !ok || customErr.Status != http.StatusBadRequest || customErr.Code != exception.MemberRoleNotFound {
		t.Fatalf("error = %#v, want member-role-not-found 400", err)
	}
}
