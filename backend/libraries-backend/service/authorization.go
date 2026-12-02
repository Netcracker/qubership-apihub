package service

import (
	"context"
	"fmt"
	"net/http"
	"sort"
	"strings"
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
	// LibraryPermissions returns the permissions the caller holds on the library. A user holds the
	// permissions of direct roles on the library together with the permissions of the parent package.
	// An API key holds the permissions of its roles when the library is inside its package scope.
	// A system administrator holds every permission.
	LibraryPermissions(ctx context.Context, library view.Library) ([]string, error)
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
	if scope := secctx.GetApiKeyPackageId(ctx); scope != "" {
		if !apiKeyCoversPackage(scope, library.ParentPackageId) {
			return false, nil
		}
		return a.apiKeyHolds(ctx, permission)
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

func (a *authorizationServiceImpl) LibraryPermissions(ctx context.Context, library view.Library) ([]string, error) {
	if secctx.IsSysadm(ctx) {
		return permissionIDs(view.AllRolePermissions()), nil
	}
	if scope := secctx.GetApiKeyPackageId(ctx); scope != "" {
		if !apiKeyCoversPackage(scope, library.ParentPackageId) {
			return []string{}, nil
		}
		return a.apiKeyPermissionIDs(ctx)
	}
	userId := secctx.GetUserId(ctx)
	if userId == "" {
		return []string{}, nil
	}

	held := map[string]struct{}{}
	member, err := a.memberRepository.Get(ctx, library.LibraryId, userId)
	if err != nil {
		return nil, fmt.Errorf("failed to read the roles of user %s on library %s: %w", userId, library.LibraryId, err)
	}
	if member != nil && len(member.Roles) > 0 {
		byRole, err := a.RolePermissions(ctx, member.Roles)
		if err != nil {
			return nil, err
		}
		for _, rolePermissions := range byRole {
			for _, permission := range rolePermissions {
				held[string(permission)] = struct{}{}
			}
		}
	}
	if library.ParentPackageId != "" {
		parentPermissions, err := a.callerPackagePermissions(ctx, library.ParentPackageId)
		if err != nil {
			return nil, err
		}
		for _, permission := range parentPermissions {
			held[permission] = struct{}{}
		}
	}
	return orderedPermissions(held), nil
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
	if scope := secctx.GetApiKeyPackageId(ctx); scope != "" {
		if !apiKeyCoversPackage(scope, parentPackageId) {
			return false, nil
		}
		return a.apiKeyHolds(ctx, view.CreateAndUpdatePackagePermission)
	}
	return a.hasPackagePermission(ctx, parentPackageId, view.CreateAndUpdatePackagePermission)
}

// apiKeyCoversPackage reports whether scope includes packageId.
// "*" includes every package id, including an empty one. Any other scope includes that package and its descendants.
func apiKeyCoversPackage(scope, packageId string) bool {
	if scope == view.AllPackagesApikeyScope {
		return true
	}
	if packageId == "" || scope == "" {
		return false
	}
	if packageId == scope {
		return true
	}
	return strings.HasPrefix(packageId, scope+".")
}

func (a *authorizationServiceImpl) apiKeyHolds(ctx context.Context, permission view.RolePermission) (bool, error) {
	held, err := a.apiKeyPermissionIDs(ctx)
	if err != nil {
		return false, err
	}
	for _, permissionId := range held {
		if permissionId == string(permission) {
			return true, nil
		}
	}
	return false, nil
}

func (a *authorizationServiceImpl) apiKeyPermissionIDs(ctx context.Context) ([]string, error) {
	byRole, err := a.RolePermissions(ctx, secctx.GetApiKeyRoles(ctx))
	if err != nil {
		return nil, err
	}
	held := map[string]struct{}{}
	for _, rolePermissions := range byRole {
		for _, permission := range rolePermissions {
			held[string(permission)] = struct{}{}
		}
	}
	return orderedPermissions(held), nil
}

func (a *authorizationServiceImpl) hasPackagePermission(ctx context.Context, packageId string, permission view.RolePermission) (bool, error) {
	held, err := a.callerPackagePermissions(ctx, packageId)
	if err != nil {
		return false, err
	}
	for _, permissionId := range held {
		if view.RolePermission(permissionId) == permission {
			return true, nil
		}
	}
	return false, nil
}

// callerPackagePermissions reads the parent package as the caller. portal-backend fills permissions from the
// roles the caller holds on the package and its ancestors, including each package's default role. A caller
// who cannot read the package gets 404, which the client reports as a nil package.
func (a *authorizationServiceImpl) callerPackagePermissions(ctx context.Context, packageId string) ([]string, error) {
	parentPackage, err := a.apihubClient.GetPackageById(ctx, packageId)
	if err != nil {
		return nil, fmt.Errorf("failed to read the permissions of the caller on package %s: %w", packageId, err)
	}
	if parentPackage == nil {
		return nil, nil
	}
	return parentPackage.UserPermissions, nil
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

func permissionIDs(permissions []view.RolePermission) []string {
	ids := make([]string, len(permissions))
	for i, permission := range permissions {
		ids[i] = string(permission)
	}
	return ids
}

// orderedPermissions lists known permissions in declaration order, then any other id alphabetically.
func orderedPermissions(held map[string]struct{}) []string {
	result := make([]string, 0, len(held))
	for _, permission := range view.AllRolePermissions() {
		id := string(permission)
		if _, ok := held[id]; ok {
			result = append(result, id)
			delete(held, id)
		}
	}
	if len(held) == 0 {
		return result
	}
	extras := make([]string, 0, len(held))
	for id := range held {
		extras = append(extras, id)
	}
	sort.Strings(extras)
	return append(result, extras...)
}

func containsPermission(permissions []view.RolePermission, wanted view.RolePermission) bool {
	for _, permission := range permissions {
		if permission == wanted {
			return true
		}
	}
	return false
}
