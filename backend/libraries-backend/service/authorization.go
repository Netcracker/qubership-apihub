package service

import (
	"context"
	"fmt"
	"net/http"
	"sync"
	"time"

	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/client"
	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/exception"
	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/repository"
	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/secctx"
	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/view"
)

// roleCatalogueTTL is how long the role catalogue read from portal-backend is reused. Roles and their
// permissions change rarely, and every permission check would otherwise cost an extra HTTP round trip.
const roleCatalogueTTL = 5 * time.Minute

// AuthorizationService answers what the caller may do with a library. This service defines no roles of its
// own: the catalogue and the roles a caller inherits from the parent package come from portal-backend, and
// only a direct assignment on the library lives here.
type AuthorizationService interface {
	HasLibraryPermission(ctx context.Context, library view.Library, permission view.RolePermission) (bool, error)
	// CanCreateLibrary is checked against the parent package, because the library does not exist yet.
	// It returns an error with status 400 when parentPackageId is empty or names no package in portal-backend.
	CanCreateLibrary(ctx context.Context, parentPackageId string) (bool, error)
	// RolePermissions resolves role ids against the portal-backend catalogue.
	RolePermissions(ctx context.Context, roleIds []string) (map[string][]view.RolePermission, error)
	// KnownRoles returns the catalogue, so a role id can be validated and named before it is stored.
	KnownRoles(ctx context.Context) (map[string]view.PackageRole, error)
}

func NewAuthorizationService(apihubClient client.ApihubClient, memberRepository repository.MemberRepository) AuthorizationService {
	return &authorizationServiceImpl{
		apihubClient:     apihubClient,
		memberRepository: memberRepository,
	}
}

type authorizationServiceImpl struct {
	apihubClient     client.ApihubClient
	memberRepository repository.MemberRepository

	catalogueMutex   sync.Mutex
	catalogue        map[string]view.PackageRole
	catalogueFetched time.Time
}

func (a *authorizationServiceImpl) HasLibraryPermission(ctx context.Context, library view.Library, permission view.RolePermission) (bool, error) {
	if secctx.IsSysadm(ctx) {
		return true, nil
	}
	userId := secctx.GetUserId(ctx)
	if userId == "" {
		return false, nil
	}

	// Direct assignments on this library. Every authenticated caller also holds the roles of the parent
	// package: assignments on that package and its ancestors, plus each of those packages' default role.
	member, err := a.memberRepository.Get(ctx, library.LibraryId, userId)
	if err != nil {
		return false, fmt.Errorf("failed to read the roles of user %s on library %s: %w", userId, library.LibraryId, err)
	}
	if member != nil && len(member.Roles) > 0 {
		permissions, err := a.RolePermissions(ctx, member.Roles)
		if err != nil {
			return false, err
		}
		for _, rolePermissions := range permissions {
			if containsPermission(rolePermissions, permission) {
				return true, nil
			}
		}
	}

	if library.ParentPackageId != "" {
		return a.hasPackagePermission(ctx, library.ParentPackageId, permission)
	}
	return false, nil
}

func (a *authorizationServiceImpl) CanCreateLibrary(ctx context.Context, parentPackageId string) (bool, error) {
	if parentPackageId == "" {
		return false, &exception.CustomError{
			Status:  http.StatusBadRequest,
			Code:    exception.RequiredParamsMissing,
			Message: exception.RequiredParamsMissingMsg,
			Params:  map[string]interface{}{"params": "parentPackageId"},
		}
	}

	// Existence is read with the service's own token, so the answer does not depend on what the caller may see.
	parentPackage, err := a.apihubClient.GetPackageById(secctx.MakeSysadminContext(ctx), parentPackageId)
	if err != nil {
		return false, fmt.Errorf("failed to read the parent package %s: %w", parentPackageId, err)
	}
	if parentPackage == nil {
		return false, &exception.CustomError{
			Status:  http.StatusBadRequest,
			Code:    exception.ParentPackageNotFound,
			Message: exception.ParentPackageNotFoundMsg,
			Params:  map[string]interface{}{"packageId": parentPackageId},
		}
	}

	if secctx.IsSysadm(ctx) {
		return true, nil
	}
	return a.hasPackagePermission(ctx, parentPackageId, view.CreateAndUpdatePackagePermission)
}

func (a *authorizationServiceImpl) hasPackagePermission(ctx context.Context, packageId string, permission view.RolePermission) (bool, error) {
	// Read as the caller. portal-backend fills permissions from the roles the caller holds on the package
	// and its ancestors, including each package's default role. A caller who cannot read the package gets
	// 404, which the client reports as a nil package.
	parentPackage, err := a.apihubClient.GetPackageById(ctx, packageId)
	if err != nil {
		return false, fmt.Errorf("failed to read the permissions of the caller on package %s: %w", packageId, err)
	}
	if parentPackage == nil {
		return false, nil
	}
	for _, held := range parentPackage.UserPermissions {
		if view.RolePermission(held) == permission {
			return true, nil
		}
	}
	return false, nil
}

func (a *authorizationServiceImpl) RolePermissions(ctx context.Context, roleIds []string) (map[string][]view.RolePermission, error) {
	catalogue, err := a.KnownRoles(ctx)
	if err != nil {
		return nil, err
	}
	result := make(map[string][]view.RolePermission, len(roleIds))
	for _, roleId := range roleIds {
		if roleId == "" {
			continue
		}
		if role, found := catalogue[roleId]; found {
			result[roleId] = role.Permissions
		}
	}
	return result, nil
}

func (a *authorizationServiceImpl) KnownRoles(ctx context.Context) (map[string]view.PackageRole, error) {
	a.catalogueMutex.Lock()
	defer a.catalogueMutex.Unlock()

	if a.catalogue != nil && time.Since(a.catalogueFetched) < roleCatalogueTTL {
		return a.catalogue, nil
	}

	// Read with the service's own token: the catalogue is global, and reading it requires privileges a
	// library member does not need to hold.
	roles, err := a.apihubClient.GetExistingRoles(secctx.MakeSysadminContext(ctx))
	if err != nil {
		return nil, fmt.Errorf("failed to read the APIHUB role catalogue: %w", err)
	}
	if roles == nil {
		return nil, fmt.Errorf("the APIHUB role catalogue is empty")
	}

	catalogue := make(map[string]view.PackageRole, len(roles.Roles))
	for _, role := range roles.Roles {
		catalogue[role.RoleId] = role
	}
	a.catalogue = catalogue
	a.catalogueFetched = time.Now()
	return catalogue, nil
}

func containsPermission(permissions []view.RolePermission, wanted view.RolePermission) bool {
	for _, permission := range permissions {
		if permission == wanted {
			return true
		}
	}
	return false
}
