package service

import (
	"context"
	"testing"

	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/client"
	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/entity"
	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/repository"
	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/view"
)

type listFixtures struct {
	client.ApihubClient
	repository.LibraryRepository

	visibility view.CallerPackageVisibility
	visErr     error
	called     bool
	got        view.LibraryListReq
}

func (f *listFixtures) GetCallerPackageVisibilityRoots(context.Context) (view.CallerPackageVisibility, error) {
	return f.visibility, f.visErr
}

func (f *listFixtures) GetExistingRoles(context.Context) (*view.PackageRoles, error) {
	return &view.PackageRoles{Roles: []view.PackageRole{
		{RoleId: "none"},
		{RoleId: "viewer", Permissions: []view.RolePermission{view.ReadPermission}},
		{RoleId: "editor", Permissions: []view.RolePermission{view.ReadPermission, view.ManageDraftVersionPermission}},
	}}, nil
}

func (f *listFixtures) List(_ context.Context, _ string, req view.LibraryListReq) ([]entity.LibraryWithFavoriteEntity, error) {
	f.called = true
	f.got = req
	return []entity.LibraryWithFavoriteEntity{}, nil
}

func newListService(f *listFixtures) LibraryService {
	return NewLibraryService(f, nil, nil, nil, NewSearchVisibilityService(f), NewAuthorizationService(f, nil), nil, nil)
}

func TestListLibrariesFiltersByRead(t *testing.T) {
	t.Run("system administrator sees every library", func(t *testing.T) {
		fixtures := &listFixtures{visErr: context.Canceled}
		_, err := newListService(fixtures).List(sysadminContext(), view.LibraryListReq{})
		if err != nil || !fixtures.called || !fixtures.got.ReadScope.Unrestricted {
			t.Fatalf("sysadmin: called %v scope %+v err=%v", fixtures.called, fixtures.got.ReadScope, err)
		}
	})

	t.Run("a caller sees readable parents and direct read roles", func(t *testing.T) {
		fixtures := &listFixtures{visibility: view.CallerPackageVisibility{Roots: []string{"ws"}}}
		_, err := newListService(fixtures).List(callerContext("alice"), view.LibraryListReq{})
		scope := fixtures.got.ReadScope
		if err != nil || !fixtures.called || scope.Unrestricted || scope.UserId != "alice" || len(scope.Roots) != 1 || scope.Roots[0] != "ws" {
			t.Fatalf("user: called %v scope %+v err=%v", fixtures.called, scope, err)
		}
		if len(scope.ReadRoleIds) != 2 || scope.ReadRoleIds[0] != "editor" || scope.ReadRoleIds[1] != "viewer" {
			t.Fatalf("read roles: %v", scope.ReadRoleIds)
		}
	})

	t.Run("an unrestricted portal answer skips the filter", func(t *testing.T) {
		fixtures := &listFixtures{visibility: view.CallerPackageVisibility{Unrestricted: true}}
		_, err := newListService(fixtures).List(callerContext("key"), view.LibraryListReq{})
		if err != nil || !fixtures.called || !fixtures.got.ReadScope.Unrestricted {
			t.Fatalf("unrestricted: called %v scope %+v err=%v", fixtures.called, fixtures.got.ReadScope, err)
		}
	})

	t.Run("a caller with no user id receives an empty page", func(t *testing.T) {
		fixtures := &listFixtures{}
		result, err := newListService(fixtures).List(context.Background(), view.LibraryListReq{})
		if err != nil || fixtures.called || result == nil || len(result.Libraries) != 0 {
			t.Fatalf("empty caller: called %v result %+v err=%v", fixtures.called, result, err)
		}
	})

	t.Run("an api key is limited to its package", func(t *testing.T) {
		fixtures := &listFixtures{visErr: context.Canceled}
		_, err := newListService(fixtures).List(apiKeyContext("QS.PKG", "viewer"), view.LibraryListReq{})
		scope := fixtures.got.ReadScope
		if err != nil || !fixtures.called || scope.Unrestricted || scope.UserId != "" || len(scope.Roots) != 1 || scope.Roots[0] != "QS.PKG" {
			t.Fatalf("scoped key: called %v scope %+v err=%v", fixtures.called, scope, err)
		}
		if len(scope.ReadRoleIds) != 0 {
			t.Fatalf("api key must not use direct roles: %v", scope.ReadRoleIds)
		}
	})

	t.Run("an api key that can read every package skips the filter", func(t *testing.T) {
		fixtures := &listFixtures{visErr: context.Canceled}
		_, err := newListService(fixtures).List(apiKeyContext(view.AllPackagesApikeyScope, "viewer"), view.LibraryListReq{})
		if err != nil || !fixtures.called || !fixtures.got.ReadScope.Unrestricted {
			t.Fatalf("unrestricted key: called %v scope %+v err=%v", fixtures.called, fixtures.got.ReadScope, err)
		}
	})

	t.Run("an api key with the system administrator role sees every library", func(t *testing.T) {
		fixtures := &listFixtures{visErr: context.Canceled}
		_, err := newListService(fixtures).List(apiKeyContext("QS.PKG", view.SysadmRole), view.LibraryListReq{})
		if err != nil || !fixtures.called || !fixtures.got.ReadScope.Unrestricted {
			t.Fatalf("sysadmin key: called %v scope %+v err=%v", fixtures.called, fixtures.got.ReadScope, err)
		}
	})

	t.Run("an api key without read receives an empty page", func(t *testing.T) {
		fixtures := &listFixtures{visErr: context.Canceled}
		result, err := newListService(fixtures).List(apiKeyContext(view.AllPackagesApikeyScope, "none"), view.LibraryListReq{})
		if err != nil || fixtures.called || result == nil || len(result.Libraries) != 0 {
			t.Fatalf("key without read: called %v result %+v err=%v", fixtures.called, result, err)
		}
	})

	t.Run("a portal failure is returned", func(t *testing.T) {
		fixtures := &listFixtures{visErr: context.Canceled}
		_, err := newListService(fixtures).List(callerContext("alice"), view.LibraryListReq{})
		if err == nil || fixtures.called {
			t.Fatalf("portal failure: called %v err=%v", fixtures.called, err)
		}
	})
}
