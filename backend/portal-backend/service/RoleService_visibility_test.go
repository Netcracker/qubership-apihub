package service

import (
	"context"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/Netcracker/qubership-apihub/backend/portal-backend/repository"
	"github.com/Netcracker/qubership-apihub/backend/portal-backend/secctx"
	"github.com/Netcracker/qubership-apihub/backend/portal-backend/view"
	"github.com/shaj13/go-guardian/v2/auth"
)

type readablePackageRepo struct {
	repository.RoleRepository

	ids     []string
	perms   map[string][]string
	queried bool
}

func (s *readablePackageRepo) GetReadablePackageIds(context.Context, string) ([]string, error) {
	s.queried = true
	return s.ids, nil
}

func (s *readablePackageRepo) GetPermissionsForRoles(_ context.Context, roles []string) ([]string, error) {
	permissions := make([]string, 0)
	for _, role := range roles {
		permissions = append(permissions, s.perms[role]...)
	}
	return permissions, nil
}

func portalCaller(userId, systemRole, packageId string, apiKeyRoles []string) context.Context {
	extensions := auth.Extensions{}
	if systemRole != "" {
		extensions.Add(secctx.SystemRoleExt, systemRole)
	}
	if packageId != "" {
		extensions.Add(secctx.ApikeyPackageIdExt, packageId)
	}
	for _, role := range apiKeyRoles {
		extensions.Add(secctx.ApikeyRoleExt, role)
	}
	req := httptest.NewRequest(http.MethodGet, "/", nil)
	req = auth.RequestWithUser(auth.NewUserInfo(userId, userId, nil, extensions), req)
	return secctx.MakeUserContext(req)
}

func TestGetCallerPackageVisibilityRoots(t *testing.T) {
	reader := map[string][]string{"viewer": {string(view.ReadPermission)}}

	t.Run("system administrator is unrestricted", func(t *testing.T) {
		repo := &readablePackageRepo{}
		service := roleServiceImpl{roleRepository: repo}
		visibility, err := service.GetCallerPackageVisibilityRoots(portalCaller("root", view.SysadmRole, "", nil))
		if err != nil || !visibility.Unrestricted || repo.queried {
			t.Fatalf("sysadmin: %+v queried %v err=%v", visibility, repo.queried, err)
		}
	})

	t.Run("a user receives compressed roots", func(t *testing.T) {
		repo := &readablePackageRepo{ids: []string{"ws", "ws.a", "ws.b"}}
		service := roleServiceImpl{roleRepository: repo}
		visibility, err := service.GetCallerPackageVisibilityRoots(portalCaller("alice", "", "", nil))
		if err != nil || visibility.Unrestricted || !repo.queried || len(visibility.Roots) != 1 || visibility.Roots[0] != "ws" {
			t.Fatalf("user: %+v queried %v err=%v", visibility, repo.queried, err)
		}
	})

	t.Run("an api key without read matches nothing", func(t *testing.T) {
		repo := &readablePackageRepo{perms: map[string][]string{"none": {}}}
		service := roleServiceImpl{roleRepository: repo}
		visibility, err := service.GetCallerPackageVisibilityRoots(portalCaller("key", "", "QS", []string{"none"}))
		if err != nil || visibility.Unrestricted || len(visibility.Roots) != 0 || repo.queried {
			t.Fatalf("blind key: %+v queried %v err=%v", visibility, repo.queried, err)
		}
	})

	t.Run("an api key for every package is unrestricted", func(t *testing.T) {
		repo := &readablePackageRepo{perms: reader}
		service := roleServiceImpl{roleRepository: repo}
		visibility, err := service.GetCallerPackageVisibilityRoots(portalCaller("key", "", view.AllPackagesApikeyScope, []string{"viewer"}))
		if err != nil || !visibility.Unrestricted || repo.queried {
			t.Fatalf("global key: %+v queried %v err=%v", visibility, repo.queried, err)
		}
	})

	t.Run("an api key for one package is that root", func(t *testing.T) {
		repo := &readablePackageRepo{perms: reader}
		service := roleServiceImpl{roleRepository: repo}
		visibility, err := service.GetCallerPackageVisibilityRoots(portalCaller("key", "", "QS.PKG", []string{"viewer"}))
		if err != nil || visibility.Unrestricted || len(visibility.Roots) != 1 || visibility.Roots[0] != "QS.PKG" {
			t.Fatalf("scoped key: %+v err=%v", visibility, err)
		}
	})

	t.Run("a caller with no user id matches nothing", func(t *testing.T) {
		repo := &readablePackageRepo{}
		service := roleServiceImpl{roleRepository: repo}
		visibility, err := service.GetCallerPackageVisibilityRoots(portalCaller("", "", "", nil))
		if err != nil || visibility.Unrestricted || len(visibility.Roots) != 0 || repo.queried {
			t.Fatalf("empty user: %+v queried %v err=%v", visibility, repo.queried, err)
		}
	})
}
