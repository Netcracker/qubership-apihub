package service

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"regexp"
	"sort"
	"strings"
	"time"

	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/client"
	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/entity"
	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/exception"
	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/repository"
	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/secctx"
	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/view"
	"github.com/go-pg/pg/v10"
)

type LibraryService interface {
	Create(ctx context.Context, req view.LibraryCreateReq) (*view.Library, error)
	Get(ctx context.Context, libraryId string) (*view.Library, error)
	// GetIncludingDeleted returns a soft-deleted library. Activity history stays readable after a delete.
	GetIncludingDeleted(ctx context.Context, libraryId string) (*view.Library, error)
	Update(ctx context.Context, libraryId string, req view.LibraryUpdateReq) (*view.Library, error)
	Delete(ctx context.Context, libraryId string) error
	List(ctx context.Context, req view.LibraryListReq) (*view.Libraries, error)
	ListFavorites(ctx context.Context, limit, page int) (*view.Libraries, error)
	Favor(ctx context.Context, libraryId string) error
	Disfavor(ctx context.Context, libraryId string) error
	Search(ctx context.Context, req view.SearchLibrariesReq) (*view.SearchLibrariesResult, error)
}

func NewLibraryService(
	libraryRepository repository.LibraryRepository,
	memberRepository repository.MemberRepository,
	libraryVersionRepository repository.LibraryVersionRepository,
	comparisonRepository repository.ComparisonRepository,
	registryService RegistryService,
	registryClient client.RegistryClient,
	searchVisibility SearchVisibilityService,
	authorizationService AuthorizationService,
	memberService MemberService,
	activity ActivityService,
) LibraryService {
	return libraryServiceImpl{
		libraryRepository:        libraryRepository,
		memberRepository:         memberRepository,
		libraryVersionRepository: libraryVersionRepository,
		comparisonRepository:     comparisonRepository,
		registryService:          registryService,
		registryClient:           registryClient,
		searchVisibility:         searchVisibility,
		authorizationService:     authorizationService,
		memberService:            memberService,
		activity:                 activity,
	}
}

type libraryServiceImpl struct {
	libraryRepository        repository.LibraryRepository
	memberRepository         repository.MemberRepository
	libraryVersionRepository repository.LibraryVersionRepository
	comparisonRepository     repository.ComparisonRepository
	registryService          RegistryService
	registryClient           client.RegistryClient
	searchVisibility         SearchVisibilityService
	authorizationService     AuthorizationService
	memberService            MemberService
	activity                 ActivityService
}

const (
	maxAliasLength = 10
	// libraryIdSeparator joins the parent package id and the alias, the same way portal-backend composes
	// a package id.
	libraryIdSeparator = "."
)

var aliasPattern = regexp.MustCompile(`^[a-zA-Z0-9_-]+$`)

// makeLibraryId composes the human-readable library id: the parent package id (the group) followed by the
// alias. A library without a parent package is identified by its alias alone.
func makeLibraryId(parentPackageId, alias string) string {
	if parentPackageId == "" {
		return alias
	}
	return parentPackageId + libraryIdSeparator + alias
}

// checkMavenArtifactExists rejects a library whose artifact the registry does not know. The registry client
// answers 404 for a missing artifact, which on a create request is a bad body, so it becomes a 400.
func (l libraryServiceImpl) checkMavenArtifactExists(ctx context.Context, req view.LibraryCreateReq) error {
	registry, err := l.registryService.RegistryForRepository(ctx, req.Repository)
	if err != nil {
		return err
	}
	if registry == nil {
		return &exception.CustomError{
			Status:  http.StatusBadRequest,
			Code:    exception.RepositoryNotFound,
			Message: exception.RepositoryNotFoundMsg,
			Params:  map[string]interface{}{"repository": req.Repository},
		}
	}
	_, err = l.registryClient.ListMavenVersions(ctx, *registry, req.Repository, req.Coordinates.GroupId, req.Coordinates.ArtifactId)
	var customErr *exception.CustomError
	if errors.As(err, &customErr) && customErr.Code == exception.LibraryArtifactNotFound {
		customErr.Status = http.StatusBadRequest
	}
	return err
}

func (l libraryServiceImpl) Create(ctx context.Context, req view.LibraryCreateReq) (*view.Library, error) {
	if !req.Language.Valid() {
		return nil, &exception.CustomError{
			Status:  http.StatusBadRequest,
			Code:    exception.InvalidParameterValue,
			Message: exception.InvalidParameterValueMsg,
			Params:  map[string]interface{}{"value": req.Language, "param": "language"},
		}
	}

	if len(req.Alias) == 0 || len(req.Alias) > maxAliasLength || !aliasPattern.MatchString(req.Alias) {
		return nil, &exception.CustomError{
			Status:  http.StatusBadRequest,
			Code:    exception.InvalidParameterValue,
			Message: exception.InvalidAliasMsg,
			Params:  map[string]interface{}{"value": req.Alias, "param": "alias", "maxLength": maxAliasLength},
		}
	}

	coordinatesKey, err := req.Coordinates.CoordinatesKey(req.Language)
	if err != nil {
		return nil, &exception.CustomError{
			Status:  http.StatusBadRequest,
			Code:    exception.InvalidCoordinates,
			Message: exception.InvalidCoordinatesMsg,
			Params:  map[string]interface{}{"language": req.Language, "details": err.Error()},
		}
	}

	repositoryExists, err := l.registryService.RepositoryExists(ctx, req.Repository)
	if err != nil {
		return nil, err
	}
	if !repositoryExists {
		return nil, &exception.CustomError{
			Status:  http.StatusBadRequest,
			Code:    exception.RepositoryNotFound,
			Message: exception.RepositoryNotFoundMsg,
			Params:  map[string]interface{}{"repository": req.Repository},
		}
	}

	if req.Language == view.LanguageJava {
		if err := l.checkMavenArtifactExists(ctx, req); err != nil {
			return nil, err
		}
	}

	existing, err := l.libraryRepository.GetByCoordinates(ctx, req.Repository, coordinatesKey)
	if err != nil {
		return nil, err
	}
	if existing != nil {
		return nil, &exception.CustomError{
			Status:  http.StatusConflict,
			Code:    exception.LibraryAlreadyExists,
			Message: exception.LibraryAlreadyExistsMsg,
			Params:  map[string]interface{}{"libraryId": existing.Id},
		}
	}

	libraryId := makeLibraryId(req.ParentPackageId, req.Alias)
	// The id must be free even among soft-deleted rows, which keep their primary key.
	idTaken, err := l.libraryRepository.ExistsById(ctx, libraryId)
	if err != nil {
		return nil, err
	}
	if idTaken {
		return nil, &exception.CustomError{
			Status:  http.StatusConflict,
			Code:    exception.LibraryIdAlreadyExists,
			Message: exception.LibraryIdAlreadyExistsMsg,
			Params:  map[string]interface{}{"libraryId": libraryId},
		}
	}

	coordinates, err := entity.CoordinatesMap(req.Coordinates)
	if err != nil {
		return nil, fmt.Errorf("failed to encode the coordinates: %w", err)
	}

	defaultRole := view.NormalizeDefaultRole(req.DefaultRole)
	if err := l.validateDefaultRole(ctx, view.Library{
		ParentPackageId: req.ParentPackageId,
		DefaultRole:     view.NoneRoleId,
	}, defaultRole); err != nil {
		return nil, err
	}

	// The id is derived from the parent package id and the alias, so alias is immutable after creation.
	library := entity.LibraryEntity{
		Id:              libraryId,
		Alias:           req.Alias,
		Name:            req.Name,
		Description:     req.Description,
		Language:        string(req.Language),
		Repository:      req.Repository,
		ParentPackageId: req.ParentPackageId,
		Coordinates:     coordinates,
		CoordinatesKey:  coordinatesKey,
		DefaultRole:     defaultRole,
		CreatedAt:       time.Now(),
		CreatedBy:       secctx.GetUserId(ctx),
	}

	if err := l.libraryRepository.Create(ctx, library); err != nil {
		return nil, err
	}

	l.track(ctx, view.ActivityEvent{
		Type:      view.ATETCreateLibrary,
		LibraryId: library.Id,
		Date:      library.CreatedAt,
		UserId:    library.CreatedBy,
	})

	result := entity.MakeLibraryView(library, false)
	return &result, nil
}

func (l libraryServiceImpl) getEntity(ctx context.Context, libraryId string) (*entity.LibraryEntity, error) {
	library, err := l.libraryRepository.GetById(ctx, libraryId)
	if err != nil {
		return nil, err
	}
	if library == nil {
		return nil, libraryNotFound(libraryId)
	}
	return library, nil
}

func (l libraryServiceImpl) Get(ctx context.Context, libraryId string) (*view.Library, error) {
	library, err := l.getEntity(ctx, libraryId)
	if err != nil {
		return nil, err
	}
	isFavorite, err := l.libraryRepository.IsFavorite(ctx, secctx.GetUserId(ctx), libraryId)
	if err != nil {
		return nil, err
	}
	result := entity.MakeLibraryView(*library, isFavorite)
	return &result, nil
}

func (l libraryServiceImpl) GetIncludingDeleted(ctx context.Context, libraryId string) (*view.Library, error) {
	library, err := l.libraryRepository.GetIncludingDeleted(ctx, libraryId)
	if err != nil {
		return nil, err
	}
	if library == nil {
		return nil, libraryNotFound(libraryId)
	}
	result := entity.MakeLibraryView(*library, false)
	return &result, nil
}

func (l libraryServiceImpl) Update(ctx context.Context, libraryId string, req view.LibraryUpdateReq) (*view.Library, error) {
	library, err := l.getEntity(ctx, libraryId)
	if err != nil {
		return nil, err
	}

	params := map[string]interface{}{}
	meta := make([]string, 0)
	if req.Name != nil && *req.Name != library.Name {
		params["oldName"] = library.Name
		params["newName"] = *req.Name
		meta = append(meta, "name")
		library.Name = *req.Name
	}
	if req.Description != nil && *req.Description != library.Description {
		params["oldDescription"] = library.Description
		params["newDescription"] = *req.Description
		meta = append(meta, "description")
		library.Description = *req.Description
	}
	if req.DefaultRole != nil {
		defaultRole := strings.ToLower(*req.DefaultRole)
		if defaultRole != library.DefaultRole {
			if err := l.validateDefaultRole(ctx, entity.MakeLibraryView(*library, false), defaultRole); err != nil {
				return nil, err
			}
			params["oldDefaultRole"] = library.DefaultRole
			params["newDefaultRole"] = defaultRole
			meta = append(meta, "defaultRole")
			library.DefaultRole = defaultRole
		}
	}

	if err := l.libraryRepository.Update(ctx, *library); err != nil {
		if err == pg.ErrNoRows {
			return nil, libraryNotFound(libraryId)
		}
		return nil, err
	}
	if len(meta) > 0 {
		params["libraryMeta"] = meta
		l.track(ctx, view.ActivityEvent{
			Type:      view.ATETPatchLibraryMeta,
			LibraryId: libraryId,
			Date:      time.Now(),
			UserId:    secctx.GetUserId(ctx),
			Params:    params,
		})
	}

	isFavorite, err := l.libraryRepository.IsFavorite(ctx, secctx.GetUserId(ctx), libraryId)
	if err != nil {
		return nil, err
	}
	result := entity.MakeLibraryView(*library, isFavorite)
	return &result, nil
}

func (l libraryServiceImpl) Delete(ctx context.Context, libraryId string) error {
	userId := secctx.GetUserId(ctx)
	err := l.libraryRepository.SoftDelete(ctx, libraryId, userId)
	if err == pg.ErrNoRows {
		return libraryNotFound(libraryId)
	}
	if err != nil {
		return err
	}
	l.track(ctx, view.ActivityEvent{
		Type:      view.ATETDeleteLibrary,
		LibraryId: libraryId,
		Date:      time.Now(),
		UserId:    userId,
	})
	return nil
}

func (l libraryServiceImpl) track(ctx context.Context, event view.ActivityEvent) {
	if l.activity == nil {
		return
	}
	l.activity.TrackEvent(ctx, event)
}

func (l libraryServiceImpl) List(ctx context.Context, req view.LibraryListReq) (*view.Libraries, error) {
	if req.Language != "" && !req.Language.Valid() {
		return nil, &exception.CustomError{
			Status:  http.StatusBadRequest,
			Code:    exception.InvalidParameterValue,
			Message: exception.InvalidParameterValueMsg,
			Params:  map[string]interface{}{"value": req.Language, "param": "language"},
		}
	}

	scope, empty, err := l.libraryReadScope(ctx)
	if err != nil {
		return nil, err
	}
	if empty {
		return &view.Libraries{Libraries: make([]view.Library, 0)}, nil
	}
	req.ReadScope = scope

	ents, err := l.libraryRepository.List(ctx, secctx.GetUserId(ctx), req)
	if err != nil {
		return nil, err
	}
	detailsByLibrary, err := l.lastReleaseVersionDetailsByLibrary(ctx, req, ents)
	if err != nil {
		return nil, err
	}
	result := view.Libraries{Libraries: make([]view.Library, 0, len(ents))}
	for _, ent := range ents {
		library := entity.MakeLibraryView(ent.LibraryEntity, ent.IsFavorite)
		library.LastReleaseVersionDetails = detailsByLibrary[ent.Id]
		result.Libraries = append(result.Libraries, library)
	}
	return &result, nil
}

func (l libraryServiceImpl) lastReleaseVersionDetailsByLibrary(
	ctx context.Context,
	req view.LibraryListReq,
	ents []entity.LibraryWithFavoriteEntity,
) (map[string]*view.LastReleaseVersionDetails, error) {
	result := make(map[string]*view.LastReleaseVersionDetails)
	if !req.LastReleaseVersionDetails || len(ents) == 0 {
		return result, nil
	}

	libraryIds := make([]string, 0, len(ents))
	for _, ent := range ents {
		libraryIds = append(libraryIds, ent.Id)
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

func (l libraryServiceImpl) ListFavorites(ctx context.Context, limit, page int) (*view.Libraries, error) {
	scope, empty, err := l.libraryReadScope(ctx)
	if err != nil {
		return nil, err
	}
	if empty {
		return &view.Libraries{Libraries: make([]view.Library, 0)}, nil
	}
	ents, err := l.libraryRepository.ListFavorites(ctx, secctx.GetUserId(ctx), scope, limit, page)
	if err != nil {
		return nil, err
	}
	result := view.Libraries{Libraries: make([]view.Library, 0, len(ents))}
	for _, ent := range ents {
		result.Libraries = append(result.Libraries, entity.MakeLibraryView(ent, true))
	}
	return &result, nil
}

func (l libraryServiceImpl) Favor(ctx context.Context, libraryId string) error {
	if _, err := l.getEntity(ctx, libraryId); err != nil {
		return err
	}
	return l.memberRepository.AddFavorite(ctx, secctx.GetUserId(ctx), libraryId)
}

func (l libraryServiceImpl) Disfavor(ctx context.Context, libraryId string) error {
	return l.memberRepository.RemoveFavorite(ctx, secctx.GetUserId(ctx), libraryId)
}

func (l libraryServiceImpl) Search(ctx context.Context, req view.SearchLibrariesReq) (*view.SearchLibrariesResult, error) {
	if req.Language != "" && !req.Language.Valid() {
		return nil, &exception.CustomError{
			Status:  http.StatusBadRequest,
			Code:    exception.InvalidParameterValue,
			Message: exception.InvalidParameterValueMsg,
			Params:  map[string]interface{}{"value": req.Language, "param": "language"},
		}
	}
	visibility, err := l.searchVisibility.Resolve(ctx, req.Workspace)
	if err != nil {
		return nil, err
	}
	req.Visibility = visibility

	ents, err := l.libraryRepository.Search(ctx, req)
	if err != nil {
		return nil, err
	}
	result := view.SearchLibrariesResult{Libraries: make([]view.SearchResultLibrary, 0, len(ents))}
	for _, ent := range ents {
		result.Libraries = append(result.Libraries, entity.MakeLibrarySearchResultView(ent))
	}
	return &result, nil
}

func (l libraryServiceImpl) libraryReadScope(ctx context.Context) (view.LibraryReadScope, bool, error) {
	return resolveLibraryReadScope(ctx, l.authorizationService, l.searchVisibility)
}

// resolveLibraryReadScope resolves who a library list may contain. empty is a caller who holds no read
// permission: an authenticated caller with no user id, or an API key whose roles do not include read.
func resolveLibraryReadScope(ctx context.Context, authorization AuthorizationService, searchVisibility SearchVisibilityService) (view.LibraryReadScope, bool, error) {
	if secctx.IsSysadm(ctx) {
		return view.LibraryReadScope{Unrestricted: true}, false, nil
	}
	if scope := secctx.GetApiKeyPackageId(ctx); scope != "" {
		permissions, err := authorization.RolePermissions(ctx, secctx.GetApiKeyRoles(ctx))
		if err != nil {
			return view.LibraryReadScope{}, false, err
		}
		if !roleSetHas(permissions, view.ReadPermission) {
			return view.LibraryReadScope{}, true, nil
		}
		if scope == view.AllPackagesApikeyScope {
			return view.LibraryReadScope{Unrestricted: true}, false, nil
		}
		return view.LibraryReadScope{Roots: []string{scope}}, false, nil
	}
	if secctx.GetUserId(ctx) == "" {
		return view.LibraryReadScope{}, true, nil
	}
	callerVisibility, err := searchVisibility.ResolveCaller(ctx)
	if err != nil {
		return view.LibraryReadScope{}, false, err
	}
	if callerVisibility.Unrestricted {
		return view.LibraryReadScope{Unrestricted: true}, false, nil
	}
	roleIds, err := readRoleIds(ctx, authorization)
	if err != nil {
		return view.LibraryReadScope{}, false, err
	}
	return view.LibraryReadScope{
		Roots:       callerVisibility.Roots,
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

// validateDefaultRole checks that roleId is in the portal catalogue and that the caller may assign it
// on the library. library carries the parent package and the current default role used for the ceiling;
// on create the current default is none so the proposed role does not raise its own ceiling.
func (l libraryServiceImpl) validateDefaultRole(ctx context.Context, library view.Library, roleId string) error {
	catalogue, err := l.authorizationService.KnownRoles(ctx)
	if err != nil {
		return err
	}
	if _, known := catalogue[roleId]; !known {
		return &exception.CustomError{
			Status:  http.StatusBadRequest,
			Code:    exception.RoleDoesntExist,
			Message: exception.RoleDoesntExistMsg,
			Params:  map[string]interface{}{"roleId": roleId},
		}
	}
	if l.memberService == nil {
		return nil
	}
	available, err := l.memberService.AvailableRoles(ctx, library)
	if err != nil {
		return err
	}
	for _, role := range available.Roles {
		if role.RoleId == roleId {
			return nil
		}
	}
	return &exception.CustomError{
		Status:  http.StatusBadRequest,
		Code:    exception.NotEnoughPermissionsForRole,
		Message: exception.NotEnoughPermissionsForRoleMsg,
		Params:  map[string]interface{}{"roleId": roleId},
	}
}

func libraryNotFound(libraryId string) error {
	return &exception.CustomError{
		Status:  http.StatusNotFound,
		Code:    exception.LibraryNotFound,
		Message: exception.LibraryNotFoundMsg,
		Params:  map[string]interface{}{"libraryId": libraryId},
	}
}
