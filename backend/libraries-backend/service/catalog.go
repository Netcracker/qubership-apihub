package service

import (
	"context"
	"errors"
	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/entity"
	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/exception"
	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/repository"
	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/secctx"
	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/view"
	"net/http"
	"sort"
)

type CatalogItemService interface {
	CheckDependencies(ctx context.Context, ids []string) error
	Get(ctx context.Context, id string) (*view.CatalogItem, error)
	GetIncludingDeleted(ctx context.Context, id string) (*view.CatalogItem, error)
	List(ctx context.Context, req view.CatalogListReq) (*view.CatalogItems, error)
	Search(ctx context.Context, req view.CatalogSearchReq) (*view.CatalogItems, error)
	Favor(ctx context.Context, id string) error
	Disfavor(ctx context.Context, id string) error
}

type catalogItemServiceImpl struct {
	catalogRepository        repository.CatalogRepository
	memberRepository         repository.MemberRepository
	libraryVersionRepository repository.LibraryVersionRepository
	comparisonRepository     repository.ComparisonRepository
	searchVisibility         SearchVisibilityService
	authorizationService     AuthorizationService
}

func NewCatalogItemService(
	catalogRepository repository.CatalogRepository,
	memberRepository repository.MemberRepository,
	libraryVersionRepository repository.LibraryVersionRepository,
	comparisonRepository repository.ComparisonRepository,
	searchVisibility SearchVisibilityService,
	authorizationService AuthorizationService,
) CatalogItemService {
	return catalogItemServiceImpl{
		catalogRepository:        catalogRepository,
		memberRepository:         memberRepository,
		libraryVersionRepository: libraryVersionRepository,
		comparisonRepository:     comparisonRepository,
		searchVisibility:         searchVisibility,
		authorizationService:     authorizationService,
	}
}

func (l catalogItemServiceImpl) Get(ctx context.Context, id string) (*view.CatalogItem, error) {
	item, err := l.catalogRepository.GetById(ctx, id)
	if err != nil {
		return nil, err
	}
	if item == nil {
		return nil, catalogItemNotFound(id)
	}
	favorite, err := l.catalogRepository.IsFavorite(ctx, secctx.GetUserId(ctx), id)
	if err != nil {
		return nil, err
	}
	result := entity.MakeCatalogItemView(*item, favorite)
	return &result, nil
}

func (l catalogItemServiceImpl) GetIncludingDeleted(ctx context.Context, id string) (*view.CatalogItem, error) {
	item, err := l.catalogRepository.GetIncludingDeleted(ctx, id)
	if err != nil {
		return nil, err
	}
	if item == nil {
		return nil, catalogItemNotFound(id)
	}
	result := entity.MakeCatalogItemView(*item, false)
	return &result, nil
}

func catalogItemNotFound(id string) error {
	return resourceNotFound(id, "")
}

// Missing, unreadable, and wrong-kind resources must have indistinguishable error responses.
func resourceNotFound(id string, kind view.CatalogKind) *exception.CustomError {
	code, message, param := exception.CatalogItemNotFound, exception.CatalogItemNotFoundMsg, "catalogItemId"
	switch kind {
	case view.KindLibrary:
		code, message, param = exception.LibraryNotFound, exception.LibraryNotFoundMsg, "libraryId"
	case view.KindDashboard:
		code, message, param = exception.DashboardNotFound, exception.DashboardNotFoundMsg, "dashboardId"
	}
	return &exception.CustomError{
		Status: http.StatusNotFound, Code: code, Message: message,
		Params: map[string]interface{}{param: id},
	}
}

func requireResourcePermission(ctx context.Context, catalog CatalogItemService, authorization AuthorizationService,
	id string, kind view.CatalogKind, permission view.RolePermission) error {
	item, err := catalog.Get(ctx, id)
	if err != nil {
		var custom *exception.CustomError
		if errors.As(err, &custom) && custom.Code == exception.CatalogItemNotFound {
			return resourceNotFound(id, kind)
		}
		return err
	}
	if item.Kind != kind {
		return resourceNotFound(id, kind)
	}
	allowed, err := authorization.HasPermission(ctx, *item, permission)
	if err != nil {
		return err
	}
	if !allowed {
		return &exception.CustomError{
			Status:  http.StatusForbidden,
			Code:    exception.InsufficientPrivileges,
			Message: exception.InsufficientPrivilegesMsg,
		}
	}
	return nil
}

// CheckDependencies hides dependency IDs until the caller can read the entire graph.
func (l catalogItemServiceImpl) CheckDependencies(ctx context.Context, ids []string) error {
	if len(ids) == 0 {
		return nil
	}
	scope, empty, err := resolveCatalogReadScope(ctx, l.authorizationService, l.searchVisibility)
	if err != nil {
		return err
	}
	if empty {
		return &exception.CustomError{
			Status:  http.StatusForbidden,
			Code:    exception.InsufficientPrivileges,
			Message: exception.InsufficientPrivilegesMsg,
		}
	}
	readable, err := l.catalogRepository.AllReadable(ctx, uniqueStrings(ids), scope)
	if err != nil {
		return err
	}
	if !readable {
		return &exception.CustomError{
			Status:  http.StatusNotFound,
			Code:    exception.DashboardDependenciesNotVisible,
			Message: exception.DashboardDependenciesNotVisibleMsg,
		}
	}
	return nil
}

func (l catalogItemServiceImpl) Favor(ctx context.Context, id string) error {
	return l.memberRepository.AddFavorite(ctx, secctx.GetUserId(ctx), id)
}

func (l catalogItemServiceImpl) Disfavor(ctx context.Context, id string) error {
	return l.memberRepository.RemoveFavorite(ctx, secctx.GetUserId(ctx), id)
}

func (l catalogItemServiceImpl) Search(ctx context.Context, req view.CatalogSearchReq) (*view.CatalogItems, error) {
	if err := validateWorkspace(req.Workspace); err != nil {
		return nil, err
	}
	if req.TextFilter == "" {
		return nil, &exception.CustomError{Status: http.StatusBadRequest, Code: exception.RequiredParamsMissing, Message: exception.RequiredParamsMissingMsg, Params: map[string]interface{}{"params": "textFilter"}}
	}
	return l.List(ctx, view.CatalogListReq{
		Kind: req.Kind, Workspace: req.Workspace, TextFilter: req.TextFilter, FullText: true,
		Language: req.Language, Repository: req.Repository, Limit: req.Limit, Page: req.Page,
	})
}

func (l catalogItemServiceImpl) List(ctx context.Context, req view.CatalogListReq) (*view.CatalogItems, error) {
	if req.Kind != "" && !req.Kind.Valid() {
		return nil, invalidParameter("kind", req.Kind)
	}
	if req.Language != "" && !req.Language.Valid() {
		return nil, invalidParameter("language", req.Language)
	}
	scope, empty, err := resolveReadScope(ctx, l.authorizationService, l.searchVisibility, req.Workspace)
	if err != nil {
		return nil, err
	}
	if empty {
		return &view.CatalogItems{Items: []view.CatalogItem{}}, nil
	}
	req.ReadScope = scope
	ents, err := l.catalogRepository.List(ctx, secctx.GetUserId(ctx), req)
	if err != nil {
		return nil, err
	}
	details, err := l.lastReleaseVersionDetails(ctx, req, ents)
	if err != nil {
		return nil, err
	}
	result := view.CatalogItems{Items: make([]view.CatalogItem, 0, len(ents))}
	for _, ent := range ents {
		item := entity.MakeCatalogItemView(ent.CatalogItemEntity, ent.IsFavorite)
		item.LastReleaseVersionDetails = details[ent.Id]
		result.Items = append(result.Items, item)
	}
	return &result, nil
}

func (l catalogItemServiceImpl) lastReleaseVersionDetails(ctx context.Context, req view.CatalogListReq, ents []entity.CatalogItemWithFavoriteEntity) (map[string]*view.LastReleaseVersionDetails, error) {
	if !req.LastReleaseVersionDetails || len(ents) == 0 {
		return nil, nil
	}
	result := make(map[string]*view.LastReleaseVersionDetails, len(ents))
	var libraryIds, dashboardIds []string
	for _, ent := range ents {
		switch ent.Kind {
		case view.KindDashboard:
			dashboardIds = append(dashboardIds, ent.Id)
		case view.KindLibrary:
			libraryIds = append(libraryIds, ent.Id)
		}
	}
	if len(dashboardIds) > 0 {
		releases, err := l.catalogRepository.ListDashboardReleases(ctx, dashboardIds, req.ReadScope)
		if err != nil {
			return nil, err
		}
		for _, release := range releases {
			details := &view.LastReleaseVersionDetails{Version: release.Version}
			if release.ChangeCounts != nil {
				details.Summary = entity.MakeLastReleaseChangeSummary(release.ChangeCounts)
			}
			result[release.DashboardId] = details
		}
	}
	if len(libraryIds) == 0 {
		return result, nil
	}
	releases, err := l.libraryVersionRepository.ListLatestReleases(ctx, libraryIds)
	if err != nil {
		return nil, err
	}
	if len(releases) == 0 {
		return result, nil
	}

	comparisonKeys := make([]view.ComparisonKey, 0, len(releases))
	for _, release := range releases {
		if release.PreviousVersion == "" {
			continue
		}
		comparisonKeys = append(comparisonKeys, view.ComparisonKey{
			LibraryId:         release.LibraryId,
			Version:           release.Version,
			PreviousLibraryId: release.LibraryId,
			PreviousVersion:   release.PreviousVersion,
		})
	}
	comparisons, err := l.comparisonRepository.ListByKeys(ctx, comparisonKeys)
	if err != nil {
		return nil, err
	}
	comparisonByVersion := make(map[string]entity.LibraryVersionComparisonEntity, len(comparisons))
	for _, comparison := range comparisons {
		comparisonByVersion[comparison.LibraryId+"\x00"+comparison.Version] = comparison
	}

	for _, release := range releases {
		details := &view.LastReleaseVersionDetails{Version: release.Version}
		if comparison, ok := comparisonByVersion[release.LibraryId+"\x00"+release.Version]; ok {
			details.Summary = entity.MakeLastReleaseChangeSummary(comparison.ChangeCounts)
		}
		result[release.LibraryId] = details
	}
	return result, nil
}

// resolveCatalogReadScope resolves which items are visible. empty is a caller who holds no read
// permission: an authenticated caller with no user id, or an API key whose roles do not include read.
func resolveCatalogReadScope(ctx context.Context, authorization AuthorizationService, searchVisibility SearchVisibilityService) (view.CatalogReadScope, bool, error) {
	return resolveReadScope(ctx, authorization, searchVisibility, "")
}

func resolveReadScope(ctx context.Context, authorization AuthorizationService, searchVisibility SearchVisibilityService, workspace string) (view.CatalogReadScope, bool, error) {
	if secctx.IsSysadm(ctx) {
		return view.CatalogReadScope{Unrestricted: true}, false, nil
	}
	if scope := secctx.GetApiKeyPackageId(ctx); scope != "" {
		permissions, err := authorization.RolePermissions(ctx, secctx.GetApiKeyRoles(ctx))
		if err != nil {
			return view.CatalogReadScope{}, false, err
		}
		if !roleSetHas(permissions, view.ReadPermission) {
			return view.CatalogReadScope{}, true, nil
		}
		if scope == view.AllPackagesApikeyScope {
			return view.CatalogReadScope{Unrestricted: true}, false, nil
		}
		return view.CatalogReadScope{Roots: []string{scope}}, false, nil
	}
	if secctx.GetUserId(ctx) == "" {
		return view.CatalogReadScope{}, true, nil
	}
	var roots []string
	if workspace != "" {
		visibility, err := searchVisibility.Resolve(ctx, workspace)
		if err != nil {
			return view.CatalogReadScope{}, false, err
		}
		roots = visibility.Roots
	} else {
		callerVisibility, err := searchVisibility.ResolveCaller(ctx)
		if err != nil {
			return view.CatalogReadScope{}, false, err
		}
		if callerVisibility.Unrestricted {
			return view.CatalogReadScope{Unrestricted: true}, false, nil
		}
		roots = callerVisibility.Roots
	}
	roleIds, err := readRoleIds(ctx, authorization)
	if err != nil {
		return view.CatalogReadScope{}, false, err
	}
	return view.CatalogReadScope{
		Roots:       roots,
		UserId:      secctx.GetUserId(ctx),
		ReadRoleIds: roleIds,
	}, false, nil
}

func roleSetHas(byRole map[string][]view.RolePermission, wanted view.RolePermission) bool {
	for _, permissions := range byRole {
		if containsPermission(permissions, wanted) {
			return true
		}
	}
	return false
}

func readRoleIds(ctx context.Context, authorization AuthorizationService) ([]string, error) {
	catalogue, err := authorization.KnownRoles(ctx)
	if err != nil {
		return nil, err
	}
	ids := make([]string, 0)
	for roleId, role := range catalogue {
		if containsPermission(role.Permissions, view.ReadPermission) {
			ids = append(ids, roleId)
		}
	}
	sort.Strings(ids)
	return ids, nil
}
