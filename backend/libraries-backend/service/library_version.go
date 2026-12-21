package service

import (
	"context"
	"fmt"
	"net/http"
	"slices"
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

type LibraryVersionService interface {
	// Import queues the build that imports the version and returns its id. The version, its content, and
	// its comparison are created together when the build completes.
	Import(ctx context.Context, library view.Library, req view.LibraryVersionImportReq) (*view.LibraryVersionImportResp, error)
	Get(ctx context.Context, libraryId, version string) (*view.LibraryVersion, error)
	List(ctx context.Context, libraryId string, req view.LibraryVersionListReq) (*view.LibraryVersions, error)
	// Patch updates the version's status, its labels, or both, and returns the version.
	Patch(ctx context.Context, libraryId, version string, req view.LibraryVersionPatchReq) (*view.LibraryVersion, error)
	Delete(ctx context.Context, libraryId, version string) error
	// ListAvailable returns the versions of the library that its registry has and that are not imported
	// yet, newest first, so a caller can pick one to import.
	ListAvailable(ctx context.Context, library view.Library, req view.AvailableVersionListReq) (*view.AvailableVersions, error)
}

func NewLibraryVersionService(
	libraryVersionRepository repository.LibraryVersionRepository,
	buildService BuildService,
	registryService RegistryService,
	registryClient client.RegistryClient,
	apihubClient client.ApihubClient,
	activity ActivityService,
) LibraryVersionService {
	return libraryVersionServiceImpl{
		libraryVersionRepository: libraryVersionRepository,
		buildService:             buildService,
		registryService:          registryService,
		registryClient:           registryClient,
		apihubClient:             apihubClient,
		activity:                 activity,
	}
}

type libraryVersionServiceImpl struct {
	libraryVersionRepository repository.LibraryVersionRepository
	buildService             BuildService
	registryService          RegistryService
	registryClient           client.RegistryClient
	apihubClient             client.ApihubClient
	activity                 ActivityService
}

func (l libraryVersionServiceImpl) Import(ctx context.Context, library view.Library, req view.LibraryVersionImportReq) (*view.LibraryVersionImportResp, error) {
	if req.Version == "" {
		return nil, &exception.CustomError{
			Status:  http.StatusBadRequest,
			Code:    exception.RequiredParamsMissing,
			Message: exception.RequiredParamsMissingMsg,
			Params:  map[string]interface{}{"params": "version"},
		}
	}
	if err := VersionStatusError(req.Status); err != nil {
		return nil, err
	}
	// Only Java has a build worker. A task no worker can run would stay queued forever.
	if library.Language != view.LanguageJava {
		return nil, &exception.CustomError{
			Status:  http.StatusBadRequest,
			Code:    exception.LanguageNotSupported,
			Message: exception.LanguageNotSupportedMsg,
			Params:  map[string]interface{}{"language": library.Language, "supported": view.LanguageJava},
		}
	}

	exists, err := l.libraryVersionRepository.Exists(ctx, library.LibraryId, req.Version)
	if err != nil {
		return nil, err
	}
	if exists {
		return nil, &exception.CustomError{
			Status:  http.StatusConflict,
			Code:    exception.LibraryVersionAlreadyExists,
			Message: exception.LibraryVersionAlreadyExistsMsg,
			Params:  map[string]interface{}{"libraryId": library.LibraryId, "version": req.Version},
		}
	}

	activeBuildId, err := l.buildService.FindActiveImport(ctx, library.LibraryId, req.Version)
	if err != nil {
		return nil, err
	}
	if activeBuildId != "" {
		return nil, &exception.CustomError{
			Status:  http.StatusConflict,
			Code:    exception.ImportAlreadyRunning,
			Message: exception.ImportAlreadyRunningMsg,
			Params:  map[string]interface{}{"libraryId": library.LibraryId, "version": req.Version, "buildId": activeBuildId},
		}
	}

	previousVersion, err := l.resolvePreviousVersion(ctx, library.LibraryId, req)
	if err != nil {
		return nil, err
	}

	buildId, err := l.buildService.EnqueueImport(ctx, library, req.Version, req.Status, previousVersion, req.Labels)
	if err != nil {
		return nil, err
	}
	return &view.LibraryVersionImportResp{BuildId: buildId}, nil
}

// resolvePreviousVersion returns the version the comparison of the imported version is computed against.
// An empty PreviousVersion imports the version with no comparison. A named version must already be imported
// and must differ from the version being imported.
func (l libraryVersionServiceImpl) resolvePreviousVersion(ctx context.Context, libraryId string, req view.LibraryVersionImportReq) (string, error) {
	if req.PreviousVersion == "" {
		return "", nil
	}
	if req.PreviousVersion == req.Version {
		return "", &exception.CustomError{
			Status:  http.StatusBadRequest,
			Code:    exception.InvalidParameterValue,
			Message: exception.InvalidParameterValueMsg,
			Params:  map[string]interface{}{"value": req.PreviousVersion, "param": "previousVersion"},
		}
	}
	previous, err := l.libraryVersionRepository.Get(ctx, libraryId, req.PreviousVersion)
	if err != nil {
		return "", err
	}
	if previous == nil {
		return "", &exception.CustomError{
			Status:  http.StatusBadRequest,
			Code:    exception.PreviousVersionNotFound,
			Message: exception.PreviousVersionNotFoundMsg,
			Params:  map[string]interface{}{"libraryId": libraryId, "previousVersion": req.PreviousVersion},
		}
	}
	return previous.Version, nil
}

func (l libraryVersionServiceImpl) Get(ctx context.Context, libraryId, version string) (*view.LibraryVersion, error) {
	ent, err := l.libraryVersionRepository.Get(ctx, libraryId, version)
	if err != nil {
		return nil, err
	}
	if ent == nil {
		return nil, libraryVersionNotFound(libraryId, version)
	}
	createdBy, err := l.resolveCreatedBy(ctx, ent.CreatedBy)
	if err != nil {
		return nil, err
	}
	result := entity.MakeLibraryVersionView(*ent, createdBy)
	return &result, nil
}

func (l libraryVersionServiceImpl) List(ctx context.Context, libraryId string, req view.LibraryVersionListReq) (*view.LibraryVersions, error) {
	for _, status := range req.Status {
		if !status.Valid() {
			return nil, &exception.CustomError{
				Status:  http.StatusBadRequest,
				Code:    exception.InvalidParameterValue,
				Message: exception.InvalidParameterValueMsg,
				Params:  map[string]interface{}{"value": status, "param": "status"},
			}
		}
	}

	switch req.SortBy {
	case "":
		req.SortBy = view.VersionSortByCreatedAt
	case view.VersionSortByVersion, view.VersionSortByCreatedAt:
	default:
		return nil, &exception.CustomError{
			Status:  http.StatusBadRequest,
			Code:    exception.InvalidParameterValue,
			Message: exception.InvalidParameterValueMsg,
			Params:  map[string]interface{}{"value": req.SortBy, "param": "sortBy"},
		}
	}
	switch req.SortOrder {
	case "":
		req.SortOrder = view.VersionSortOrderDesc
	case view.VersionSortOrderAsc, view.VersionSortOrderDesc:
	default:
		return nil, &exception.CustomError{
			Status:  http.StatusBadRequest,
			Code:    exception.InvalidParameterValue,
			Message: exception.InvalidParameterValueMsg,
			Params:  map[string]interface{}{"value": req.SortOrder, "param": "sortOrder"},
		}
	}

	ents, err := l.libraryVersionRepository.List(ctx, libraryId, req)
	if err != nil {
		return nil, err
	}
	result := view.LibraryVersions{Versions: make([]view.LibraryVersion, 0, len(ents))}
	principals := make(map[string]view.LibraryVersionPrincipal)
	for _, ent := range ents {
		principal, exists := principals[ent.CreatedBy]
		if !exists {
			principal, err = l.resolveCreatedBy(ctx, ent.CreatedBy)
			if err != nil {
				return nil, err
			}
			principals[ent.CreatedBy] = principal
		}
		result.Versions = append(result.Versions, entity.MakeLibraryVersionView(ent, principal))
	}
	return &result, nil
}

func (l libraryVersionServiceImpl) resolveCreatedBy(ctx context.Context, creatorId string) (view.LibraryVersionPrincipal, error) {
	principal := view.LibraryVersionPrincipal{Type: string(view.PTUser), Id: creatorId}
	if creatorId == "" {
		return principal, nil
	}
	if l.apihubClient == nil {
		return principal, fmt.Errorf("APIHUB client is not configured to resolve version creator %s", creatorId)
	}
	serviceCtx := secctx.MakeSysadminContext(ctx)
	user, err := l.apihubClient.GetUserById(serviceCtx, creatorId)
	if err != nil {
		return principal, fmt.Errorf("failed to resolve version creator %s as a user: %w", creatorId, err)
	}
	if user != nil {
		return view.LibraryVersionPrincipal{
			Type:      string(view.PTUser),
			Id:        user.Id,
			Name:      user.Name,
			Email:     user.Email,
			AvatarUrl: user.AvatarUrl,
		}, nil
	}
	apiKey, err := l.apihubClient.GetApiKeyById(serviceCtx, creatorId)
	if err != nil {
		return principal, fmt.Errorf("failed to resolve version creator %s as an API key: %w", creatorId, err)
	}
	if apiKey != nil {
		return view.LibraryVersionPrincipal{
			Type: string(view.PTApiKey),
			Id:   apiKey.Id,
			Name: apiKey.Name,
		}, nil
	}
	return principal, nil
}

func (l libraryVersionServiceImpl) Patch(ctx context.Context, libraryId, version string, req view.LibraryVersionPatchReq) (*view.LibraryVersion, error) {
	if req.Status == nil && req.Labels == nil {
		return nil, &exception.CustomError{
			Status:  http.StatusBadRequest,
			Code:    exception.BadRequestBody,
			Message: exception.EmptyPatchMsg,
		}
	}
	if req.Status != nil && !req.Status.Valid() {
		return nil, &exception.CustomError{
			Status:  http.StatusBadRequest,
			Code:    exception.InvalidParameterValue,
			Message: exception.InvalidParameterValueMsg,
			Params:  map[string]interface{}{"value": *req.Status, "param": "status"},
		}
	}

	current, err := l.libraryVersionRepository.Get(ctx, libraryId, version)
	if err != nil {
		return nil, err
	}
	if current == nil {
		return nil, libraryVersionNotFound(libraryId, version)
	}

	ent, err := l.libraryVersionRepository.Patch(ctx, libraryId, version, req.Status, req.Labels)
	if err == pg.ErrNoRows {
		return nil, libraryVersionNotFound(libraryId, version)
	}
	if err != nil {
		return nil, err
	}
	l.trackVersionPatch(ctx, libraryId, version, *current, req)
	createdBy, err := l.resolveCreatedBy(ctx, ent.CreatedBy)
	if err != nil {
		return nil, err
	}
	result := entity.MakeLibraryVersionView(*ent, createdBy)
	return &result, nil
}

func (l libraryVersionServiceImpl) trackVersionPatch(ctx context.Context, libraryId, version string, current entity.LibraryVersionEntity, req view.LibraryVersionPatchReq) {
	params := map[string]interface{}{"version": version}
	meta := make([]string, 0)
	if req.Status != nil && string(*req.Status) != current.Status {
		params["oldStatus"] = current.Status
		params["newStatus"] = string(*req.Status)
		meta = append(meta, "status")
	}
	if req.Labels != nil && !slices.Equal(current.Labels, *req.Labels) {
		oldLabels := current.Labels
		if oldLabels == nil {
			oldLabels = []string{}
		}
		params["oldVersionLabels"] = oldLabels
		params["newVersionLabels"] = *req.Labels
		meta = append(meta, "labels")
	}
	if len(meta) == 0 {
		return
	}
	params["versionMeta"] = meta
	l.track(ctx, view.ActivityEvent{
		Type:          view.ATETPatchVersionMeta,
		CatalogItemId: libraryId,
		Date:          time.Now(),
		UserId:        secctx.GetUserId(ctx),
		Params:        params,
	})
}

func (l libraryVersionServiceImpl) Delete(ctx context.Context, libraryId, version string) error {
	current, err := l.libraryVersionRepository.Get(ctx, libraryId, version)
	if err != nil {
		return err
	}
	if current == nil {
		return libraryVersionNotFound(libraryId, version)
	}
	userId := secctx.GetUserId(ctx)
	err = l.libraryVersionRepository.SoftDelete(ctx, libraryId, version, userId)
	if err == pg.ErrNoRows {
		return libraryVersionNotFound(libraryId, version)
	}
	if err != nil {
		return err
	}
	l.track(ctx, view.ActivityEvent{
		Type:          view.ATETDeleteVersion,
		CatalogItemId: libraryId,
		Date:          time.Now(),
		UserId:        userId,
		Params: map[string]interface{}{
			"version": version,
			"status":  current.Status,
		},
	})
	return nil
}

func (l libraryVersionServiceImpl) track(ctx context.Context, event view.ActivityEvent) {
	if l.activity == nil {
		return
	}
	l.activity.TrackEvent(ctx, event)
}

func (l libraryVersionServiceImpl) ListAvailable(ctx context.Context, library view.Library, req view.AvailableVersionListReq) (*view.AvailableVersions, error) {
	// Only Java can be imported, and only Maven metadata is read, so other languages are rejected the same
	// way Import rejects them.
	if library.Language != view.LanguageJava {
		return nil, &exception.CustomError{
			Status:  http.StatusBadRequest,
			Code:    exception.LanguageNotSupported,
			Message: exception.LanguageNotSupportedMsg,
			Params:  map[string]interface{}{"language": library.Language, "supported": view.LanguageJava},
		}
	}

	registry, err := l.registryService.RegistryForRepository(ctx, library.Repository)
	if err != nil {
		return nil, err
	}
	if registry == nil {
		return nil, &exception.CustomError{
			Status:  http.StatusInternalServerError,
			Code:    exception.RepositoryNotFound,
			Message: exception.RepositoryNotFoundMsg,
			Params:  map[string]interface{}{"repository": library.Repository},
		}
	}

	registryVersions, err := l.registryClient.ListMavenVersions(ctx, *registry, library.Repository, library.Coordinates.GroupId, library.Coordinates.ArtifactId)
	if err != nil {
		return nil, err
	}
	importedVersions, err := l.libraryVersionRepository.ListVersionNames(ctx, library.LibraryId)
	if err != nil {
		return nil, err
	}

	available := filterAvailableVersions(registryVersions, importedVersions, req.TextFilter)
	result := view.AvailableVersions{Versions: make([]view.AvailableVersion, 0)}
	for _, version := range paginate(available, req.Limit, req.Page) {
		result.Versions = append(result.Versions, view.AvailableVersion{Version: version})
	}
	return &result, nil
}

// filterAvailableVersions drops the imported versions and the ones that do not contain textFilter
// (case-insensitively), and reverses the rest. maven-metadata.xml lists versions in the order they were
// deployed, so the reversed list starts with the newest one.
func filterAvailableVersions(registryVersions, importedVersions []string, textFilter string) []string {
	imported := make(map[string]struct{}, len(importedVersions))
	for _, version := range importedVersions {
		imported[version] = struct{}{}
	}
	filter := strings.ToLower(textFilter)
	result := make([]string, 0, len(registryVersions))
	seen := make(map[string]struct{}, len(registryVersions))
	for i := len(registryVersions) - 1; i >= 0; i-- {
		version := registryVersions[i]
		if _, ok := imported[version]; ok {
			continue
		}
		if _, ok := seen[version]; ok {
			continue
		}
		if filter != "" && !strings.Contains(strings.ToLower(version), filter) {
			continue
		}
		seen[version] = struct{}{}
		result = append(result, version)
	}
	return result
}

func paginate(items []string, limit, page int) []string {
	start := limit * page
	if start >= len(items) {
		return []string{}
	}
	end := start + limit
	if end > len(items) {
		end = len(items)
	}
	return items[start:end]
}

// VersionStatusError reports a missing or unknown version status. A valid status returns nil.
func VersionStatusError(status view.VersionStatus) *exception.CustomError {
	if status == "" {
		return &exception.CustomError{
			Status:  http.StatusBadRequest,
			Code:    exception.RequiredParamsMissing,
			Message: exception.RequiredParamsMissingMsg,
			Params:  map[string]interface{}{"params": "status"},
		}
	}
	if !status.Valid() {
		return &exception.CustomError{
			Status:  http.StatusBadRequest,
			Code:    exception.InvalidParameterValue,
			Message: exception.InvalidParameterValueMsg,
			Params:  map[string]interface{}{"value": status, "param": "status"},
		}
	}
	return nil
}

func libraryVersionNotFound(libraryId, version string) error {
	return &exception.CustomError{
		Status:  http.StatusNotFound,
		Code:    exception.LibraryVersionNotFound,
		Message: exception.LibraryVersionNotFoundMsg,
		Params:  map[string]interface{}{"libraryId": libraryId, "version": version},
	}
}
