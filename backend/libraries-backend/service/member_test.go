package service

import (
	"context"
	"slices"
	"testing"

	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/client"
	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/entity"
	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/repository"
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
	member *entity.LibraryMemberRoleEntity
	reads  int
}

func (m *availableRoleMembers) Get(context.Context, string, string) (*entity.LibraryMemberRoleEntity, error) {
	m.reads++
	return m.member, nil
}

type availableRoleClient struct {
	client.ApihubClient
	roles *view.PackageRoles
	reads int
}

func (c *availableRoleClient) GetAvailableRoles(context.Context, string) (*view.PackageRoles, error) {
	c.reads++
	return c.roles, nil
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
	library := view.Library{LibraryId: "group.lib", ParentPackageId: "group", DefaultRole: view.NoneRoleId}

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
	library := view.Library{LibraryId: "group.lib", ParentPackageId: "group", DefaultRole: "editor"}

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
	members := &availableRoleMembers{member: &entity.LibraryMemberRoleEntity{Roles: []string{"admin"}}}
	service := NewMemberService(members, availableRoleAuth{roles: roleCatalogue()}, apihub, nil)
	library := view.Library{LibraryId: "group.lib", ParentPackageId: "group", DefaultRole: "viewer"}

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
	library := view.Library{LibraryId: "group.lib", ParentPackageId: "group", DefaultRole: "viewer"}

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
	members := &availableRoleMembers{member: &entity.LibraryMemberRoleEntity{Roles: []string{"admin"}}}
	service := NewMemberService(members, availableRoleAuth{roles: roleCatalogue()}, apihub, nil)
	library := view.Library{LibraryId: "QS.PKG.lib", ParentPackageId: "QS.PKG", DefaultRole: "admin"}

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
	library := view.Library{LibraryId: "OTHER.lib", ParentPackageId: "OTHER"}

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
	library := view.Library{LibraryId: "OTHER.lib", ParentPackageId: "OTHER"}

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
	members := &availableRoleMembers{member: &entity.LibraryMemberRoleEntity{Roles: []string{"editor"}}}
	service := NewMemberService(members, availableRoleAuth{roles: roleCatalogue()}, apihub, nil)
	library := view.Library{LibraryId: "lib", DefaultRole: view.NoneRoleId}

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
	rows    []entity.LibraryMemberRoleEntity
	member  *entity.LibraryMemberRoleEntity
	deleted []string
	stored  []string
}

func (r *memberListRepo) List(context.Context, string) ([]entity.LibraryMemberRoleEntity, error) {
	return r.rows, nil
}

func (r *memberListRepo) Get(context.Context, string, string) (*entity.LibraryMemberRoleEntity, error) {
	return r.member, nil
}

func (r *memberListRepo) SetRoles(_ context.Context, _, _ string, roles []string, _ string) error {
	r.stored = roles
	return nil
}

func (r *memberListRepo) Delete(_ context.Context, _, userId string) error {
	r.deleted = append(r.deleted, userId)
	return nil
}

func (c *availableRoleClient) GetUserById(context.Context, string) (*view.User, error) {
	return &view.User{Id: "ada", Name: "Ada"}, nil
}

func TestListOmitsMembersWithNoRoles(t *testing.T) {
	repo := &memberListRepo{rows: []entity.LibraryMemberRoleEntity{
		{UserId: "ada", Roles: []string{"viewer"}},
		{UserId: "bob", Roles: []string{}},
		{UserId: "cy", Roles: nil},
	}}
	service := NewMemberService(repo, availableRoleAuth{roles: roleCatalogue()}, &availableRoleClient{}, nil)

	got, err := service.List(callerContext("root"), view.Library{LibraryId: "lib"})
	if err != nil {
		t.Fatal(err)
	}
	if len(got.Members) != 1 || got.Members[0].User.UserId != "ada" {
		t.Fatalf("members = %+v", got.Members)
	}
	if len(got.Members[0].Roles) != 1 || got.Members[0].Roles[0].RoleId != "viewer" {
		t.Fatalf("roles = %+v", got.Members[0].Roles)
	}
}

func TestSetRolesDeletesWhenTheRoleListIsEmpty(t *testing.T) {
	repo := &memberListRepo{}
	service := NewMemberService(repo, availableRoleAuth{roles: roleCatalogue()}, &availableRoleClient{}, nil)

	err := service.SetRoles(callerContext("root"), view.Library{LibraryId: "lib"}, "bob", []string{})
	if err != nil {
		t.Fatal(err)
	}
	if len(repo.deleted) != 1 || repo.deleted[0] != "bob" {
		t.Fatalf("deleted = %v", repo.deleted)
	}
	if repo.stored != nil {
		t.Fatalf("stored empty roles: %v", repo.stored)
	}
}

func TestSetRolesRecordsGrantUpdateAndDelete(t *testing.T) {
	repo := &memberListRepo{}
	activity := &recordingActivity{}
	service := NewMemberService(repo, availableRoleAuth{roles: roleCatalogue()}, &availableRoleClient{}, activity)
	library := view.Library{LibraryId: "lib"}

	if err := service.SetRoles(callerContext("root"), library, "ada", []string{"viewer"}); err != nil {
		t.Fatal(err)
	}
	repo.member = &entity.LibraryMemberRoleEntity{UserId: "ada", Roles: []string{"viewer"}}
	if err := service.SetRoles(callerContext("root"), library, "ada", []string{"editor"}); err != nil {
		t.Fatal(err)
	}
	repo.member = &entity.LibraryMemberRoleEntity{UserId: "ada", Roles: []string{"editor"}}
	if err := service.Delete(callerContext("root"), library, "ada"); err != nil {
		t.Fatal(err)
	}

	if len(activity.events) != 3 {
		t.Fatalf("events = %d", len(activity.events))
	}
	if activity.events[0].Type != view.ATETGrantRole || activity.events[1].Type != view.ATETUpdateRole || activity.events[2].Type != view.ATETDeleteRole {
		t.Fatalf("types = %s, %s, %s", activity.events[0].Type, activity.events[1].Type, activity.events[2].Type)
	}
	roles := activity.events[0].Params["roles"].([]view.EventRoleView)
	if activity.events[0].Params["memberName"] != "Ada" || len(roles) != 1 || roles[0].Role != "Viewer" {
		t.Fatalf("grant params = %+v", activity.events[0].Params)
	}
	if len(repo.deleted) != 1 || repo.deleted[0] != "ada" {
		t.Fatalf("deleted = %v", repo.deleted)
	}
}
