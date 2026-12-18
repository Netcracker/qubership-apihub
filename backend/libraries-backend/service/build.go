package service

import (
	"archive/zip"
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"time"

	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/entity"
	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/exception"
	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/repository"
	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/secctx"
	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/view"

	log "github.com/sirupsen/logrus"
)

// taskConfigEntry is the name java-task-consumer looks for at the root of a task ZIP.
const taskConfigEntry = "config.json"

// maxResultEntrySize caps how much of a result entry the service reads into memory. A report for a large
// artifact runs to a few megabytes; this leaves room for that while refusing a ZIP bomb.
const maxResultEntrySize = 256 << 20

type BuildService interface {
	// EnqueueImport queues the build that imports one library version and returns its build id. The version
	// and its content are created, with the given status, only when the build completes.
	EnqueueImport(ctx context.Context, library view.Library, version string, status view.VersionStatus, previousVersion string, labels []string) (string, error)
	// FindActiveImport returns the id of the import build that is queued or running for the version, or empty.
	FindActiveImport(ctx context.Context, libraryId, version string) (string, error)
	// GetStatus returns the status of a build, or a BuildNotFound error.
	GetStatus(ctx context.Context, buildId string) (*view.BuildStatusResponse, error)
	// GetFreeBuild claims a queued build for a worker and renders it as a task ZIP. It returns nil when
	// there is nothing to do.
	GetFreeBuild(ctx context.Context, builderId string, dashboards bool) ([]byte, error)
	// PostStatus records what a worker reports about a build it was handed.
	PostStatus(ctx context.Context, buildId, builderId string, status view.BuildStatus, data []byte, buildErrors string) error
}

func NewBuildService(buildRepository repository.BuildRepository, systemInfoService SystemInfoService, activity ActivityService,
	catalog CatalogItemService, authorization AuthorizationService) BuildService {
	return buildServiceImpl{
		buildRepository:   buildRepository,
		systemInfoService: systemInfoService,
		activity:          activity,
		catalog:           catalog,
		authorization:     authorization,
	}
}

type buildServiceImpl struct {
	buildRepository   repository.BuildRepository
	systemInfoService SystemInfoService
	activity          ActivityService
	catalog           CatalogItemService
	authorization     AuthorizationService
}

func (b buildServiceImpl) EnqueueImport(ctx context.Context, library view.Library, version string, status view.VersionStatus, previousVersion string, labels []string) (string, error) {
	coordinates, err := coordinatesOf(library)
	if err != nil {
		return "", err
	}

	metadata := map[string]interface{}{
		view.BuildMetadataGroupId:       coordinates.GroupId,
		view.BuildMetadataArtifactId:    coordinates.ArtifactId,
		view.BuildMetadataVersion:       version,
		view.BuildMetadataVersionStatus: string(status),
	}
	if previousVersion != "" {
		metadata[view.BuildMetadataPreviousVersion] = previousVersion
	}
	if len(labels) > 0 {
		metadata[view.BuildMetadataLabels] = labels
	}

	now := time.Now()
	build := entity.BuildEntity{
		BuildId:       newBuildId(),
		Status:        string(view.StatusNotStarted),
		CatalogItemId: library.LibraryId,
		Version:       version,
		BuildType:     string(view.BuildTypeImport),
		CreatedAt:     now,
		LastActive:    now,
		CreatedBy:     secctx.GetUserId(ctx),
		Metadata:      metadata,
	}
	if err := b.buildRepository.Create(ctx, build); err != nil {
		return "", fmt.Errorf("failed to queue the import build for %s %s: %w", library.LibraryId, version, err)
	}
	log.Infof("Queued build %s (%s) for library %s version %s (%s), previous version '%s'",
		build.BuildId, build.BuildType, library.LibraryId, version, status, previousVersion)
	return build.BuildId, nil
}

func (b buildServiceImpl) FindActiveImport(ctx context.Context, libraryId, version string) (string, error) {
	build, err := b.buildRepository.FindActiveBuild(ctx, libraryId, version, view.BuildTypeImport)
	if err != nil || build == nil {
		return "", err
	}
	return build.BuildId, nil
}

func (b buildServiceImpl) GetStatus(ctx context.Context, buildId string) (*view.BuildStatusResponse, error) {
	build, err := b.buildRepository.Get(ctx, buildId, false)
	if err != nil {
		return nil, err
	}
	if build == nil {
		return nil, buildNotFound(buildId)
	}
	kind := view.KindLibrary
	if view.BuildType(build.BuildType) == view.BuildTypePublishDashboard {
		kind = view.KindDashboard
	}
	// Check the owner before the dependency graph so an error cannot reveal the owning item.
	if err := requireResourcePermission(ctx, b.catalog, b.authorization, build.CatalogItemId, kind, view.ReadPermission); err != nil {
		var custom *exception.CustomError
		if errors.As(err, &custom) && custom.Status == http.StatusNotFound {
			return nil, buildNotFound(buildId)
		}
		return nil, err
	}
	result := entity.MakeBuildStatusView(*build)
	if result.DashboardId != "" && result.Message != "" {
		if err := b.catalog.CheckDependencies(ctx, metadataStrings(build.Metadata, "dependencies")); err != nil {
			return nil, err
		}
	}
	return &result, nil
}

func buildNotFound(id string) error {
	return &exception.CustomError{
		Status:  http.StatusNotFound,
		Code:    exception.BuildNotFound,
		Message: exception.BuildNotFoundMsg,
		Params:  map[string]interface{}{"buildId": id},
	}
}

func (b buildServiceImpl) GetFreeBuild(ctx context.Context, builderId string, dashboards bool) ([]byte, error) {
	build, err := b.buildRepository.FindAndTakeFreeBuild(ctx, builderId,
		b.systemInfoService.GetBuildKeepaliveTimeout(), b.systemInfoService.GetBuildRestartLimit(), dashboards)
	if err != nil {
		return nil, err
	}
	if build == nil {
		return nil, nil
	}

	taskConfig := view.JavaBuildConfig{
		BuildId:   build.BuildId,
		LibraryId: build.CatalogItemId,
		BuildType: view.BuildType(build.BuildType),
		Metadata:  build.Metadata,
	}
	if taskConfig.BuildType == view.BuildTypePublishDashboard {
		taskConfig.DashboardId, taskConfig.LibraryId = build.CatalogItemId, ""
	}
	taskZip, err := makeTaskZip(taskConfig)
	if err != nil {
		// The worker never sees this build; failing it keeps the queue from re-offering a task it cannot
		// render.
		details := fmt.Sprintf("Failed to render the task archive: %v", err)
		if statusErr := b.buildRepository.UpdateStatus(ctx, build.BuildId, build.BuilderId, view.StatusError, details); statusErr != nil {
			log.Errorf("Failed to mark build %s as failed: %v", build.BuildId, statusErr)
		}
		return nil, err
	}
	log.Debugf("Handed build %s to builder %s", build.BuildId, builderId)
	return taskZip, nil
}

func makeTaskZip(taskConfig view.JavaBuildConfig) ([]byte, error) {
	configBytes, err := json.Marshal(taskConfig)
	if err != nil {
		return nil, fmt.Errorf("failed to encode %s: %w", taskConfigEntry, err)
	}

	result := bytes.Buffer{}
	writer := zip.NewWriter(&result)
	entryWriter, err := writer.Create(taskConfigEntry)
	if err != nil {
		return nil, fmt.Errorf("failed to create %s in the task archive: %w", taskConfigEntry, err)
	}
	if _, err := entryWriter.Write(configBytes); err != nil {
		return nil, fmt.Errorf("failed to write %s to the task archive: %w", taskConfigEntry, err)
	}
	if err := writer.Close(); err != nil {
		return nil, fmt.Errorf("failed to finish the task archive: %w", err)
	}
	return result.Bytes(), nil
}

func (b buildServiceImpl) PostStatus(ctx context.Context, buildId, builderId string, status view.BuildStatus, data []byte, buildErrors string) error {
	build, err := b.buildRepository.Get(ctx, buildId, status == view.StatusComplete)
	if err != nil {
		return err
	}
	if build == nil {
		return &exception.CustomError{
			Status:  http.StatusNotFound,
			Code:    exception.BuildNotFound,
			Message: exception.BuildNotFoundMsg,
			Params:  map[string]interface{}{"buildId": buildId},
		}
	}
	if build.BuilderId != builderId {
		return &exception.CustomError{
			Status:  http.StatusForbidden,
			Code:    exception.BuildNotOwned,
			Message: exception.BuildNotOwnedMsg,
			Params:  map[string]interface{}{"buildId": buildId, "builderId": builderId},
		}
	}

	if build.Status != string(view.StatusRunning) {
		return &exception.CustomError{
			Status: http.StatusConflict, Code: exception.InvalidBuildStatus, Message: exception.InvalidBuildStatusMsg,
			Params: map[string]interface{}{"status": status},
		}
	}
	switch status {
	case view.StatusRunning:
		return b.buildRepository.Heartbeat(ctx, buildId, builderId)
	case view.StatusError:
		return b.completeWithError(ctx, build, buildErrors)
	case view.StatusComplete:
		return b.complete(ctx, build, data)
	}
	return &exception.CustomError{
		Status:  http.StatusBadRequest,
		Code:    exception.InvalidBuildStatus,
		Message: exception.InvalidBuildStatusMsg,
		Params:  map[string]interface{}{"status": status},
	}
}

func (b buildServiceImpl) completeWithError(ctx context.Context, build *entity.BuildEntity, buildErrors string) error {
	if err := b.buildRepository.UpdateStatus(ctx, build.BuildId, build.BuilderId, view.StatusError, buildErrors); err != nil {
		return err
	}
	log.Errorf("Build %s for catalog item %s version %s failed: %s", build.BuildId, build.CatalogItemId, build.Version, buildErrors)
	return nil
}

func (b buildServiceImpl) complete(ctx context.Context, build *entity.BuildEntity, data []byte) error {
	if len(data) == 0 {
		return &exception.CustomError{
			Status:  http.StatusBadRequest,
			Code:    exception.BuildResultMissing,
			Message: exception.BuildResultMissingMsg,
			Params:  map[string]interface{}{"part": "data", "status": view.StatusComplete},
		}
	}

	switch view.BuildType(build.BuildType) {
	case view.BuildTypePublishDashboard:
		return b.completeDashboard(ctx, build, data)
	case view.BuildTypeImport:
		return b.completeImport(ctx, build, data)
	case view.BuildTypeJavaUpgradeImpact:
		// An upgrade-impact report describes the libraries a subject depends on, not this library's own
		// versions, so nothing indexes it. The raw result stays in build_result until a reader exists.
		if err := b.buildRepository.StoreResult(ctx, build.BuildId, data); err != nil {
			return err
		}
		return b.buildRepository.UpdateStatus(ctx, build.BuildId, build.BuilderId, view.StatusComplete, "")
	}
	return fmt.Errorf("build %s has unknown build type '%s'", build.BuildId, build.BuildType)
}

// completeImport creates the version from the result of its import build. Everything the build produces is
// written in one transaction, so a version either exists with its full content and comparison or does not
// exist at all.
func (b buildServiceImpl) completeImport(ctx context.Context, build *entity.BuildEntity, data []byte) error {
	result, err := readImportResult(*build, data)
	if err != nil {
		// A result the service cannot read is a build failure, not a successful one.
		b.failBuild(ctx, build, fmt.Sprintf("Failed to read the build result: %v", err))
		return &exception.CustomError{
			Status:  http.StatusBadRequest,
			Code:    exception.InvalidBuildResult,
			Message: exception.InvalidBuildResultMsg,
			Params:  map[string]interface{}{"details": err.Error()},
			Debug:   err.Error(),
		}
	}

	if err := b.buildRepository.PublishImport(ctx, build.BuildId, *result); err != nil {
		if errors.Is(err, repository.ErrBuildNotRunning) {
			// An earlier status post already finished the build, and its outcome stands.
			return &exception.CustomError{
				Status:  http.StatusConflict,
				Code:    exception.InvalidBuildStatus,
				Message: exception.InvalidBuildStatusMsg,
				Params:  map[string]interface{}{"status": view.StatusComplete},
				Debug:   err.Error(),
			}
		}
		b.failBuild(ctx, build, fmt.Sprintf("Failed to store the imported version: %v", err))
		return err
	}
	b.trackCompletedImport(build)
	log.Infof("Build %s imported library %s version %s with %d classes, %d methods, and %d changes",
		build.BuildId, build.CatalogItemId, build.Version, len(result.Content.Classes), len(result.Content.Methods), len(result.Changes))
	return nil
}

// trackCompletedImport records the import for the user who queued it. The status post comes from the
// worker, so the event must not take that caller as its actor. A build that was already finished does
// not reach this method.
func (b buildServiceImpl) trackCompletedImport(build *entity.BuildEntity) {
	if b.activity == nil || build.CreatedBy == "" {
		return
	}
	params := map[string]interface{}{
		"version": build.Version,
		"status":  metadataString(build.Metadata, view.BuildMetadataVersionStatus),
	}
	if previousVersion := metadataString(build.Metadata, view.BuildMetadataPreviousVersion); previousVersion != "" {
		params["previousVersion"] = previousVersion
	}
	b.activity.TrackEvent(secctx.MakeSysadminContext(context.Background()), view.ActivityEvent{
		Type:          view.ATETImportVersion,
		CatalogItemId: build.CatalogItemId,
		Date:          time.Now(),
		UserId:        build.CreatedBy,
		Params:        params,
	})
}

// failBuild marks the build as failed after its result could not be processed. The caller returns the error
// that caused it to the worker, so a failure to record the status is only logged.
func (b buildServiceImpl) failBuild(ctx context.Context, build *entity.BuildEntity, details string) {
	log.Errorf("Build %s for catalog item %s version %s failed: %s", build.BuildId, build.CatalogItemId, build.Version, details)
	if err := b.buildRepository.UpdateStatus(ctx, build.BuildId, build.BuilderId, view.StatusError, details); err != nil {
		log.Errorf("Failed to mark build %s as failed: %v", build.BuildId, err)
	}
}

// readImportResult parses the result ZIP of an import build. report.json is required; diff.json is required
// exactly when the build metadata names a previous version.
func readImportResult(build entity.BuildEntity, resultZip []byte) (*repository.ImportResult, error) {
	entries, err := readResultEntries(resultZip)
	if err != nil {
		return nil, err
	}

	reportBytes, found := entries[view.ResultReportEntry]
	if !found {
		return nil, fmt.Errorf("%s is missing from the result ZIP", view.ResultReportEntry)
	}
	var report view.DiffReport
	if err := json.Unmarshal(reportBytes, &report); err != nil {
		return nil, fmt.Errorf("failed to parse %s: %w", view.ResultReportEntry, err)
	}

	var diff *view.DiffReport
	diffBytes, diffFound := entries[view.ResultDiffEntry]
	previousVersion := metadataString(build.Metadata, view.BuildMetadataPreviousVersion)
	switch {
	case previousVersion != "" && !diffFound:
		return nil, fmt.Errorf("%s is missing from the result ZIP, although the build compares against %s",
			view.ResultDiffEntry, previousVersion)
	case previousVersion == "" && diffFound:
		return nil, fmt.Errorf("the result ZIP has %s, although the build names no previous version", view.ResultDiffEntry)
	case diffFound:
		diff = new(view.DiffReport)
		if err := json.Unmarshal(diffBytes, diff); err != nil {
			return nil, fmt.Errorf("failed to parse %s: %w", view.ResultDiffEntry, err)
		}
	}

	return makeImportResult(build, report, diff, resultZip)
}

// readResultEntries reads the known entries of a result ZIP into memory and skips any other entry.
func readResultEntries(resultZip []byte) (map[string][]byte, error) {
	reader, err := zip.NewReader(bytes.NewReader(resultZip), int64(len(resultZip)))
	if err != nil {
		return nil, fmt.Errorf("the result is not a readable ZIP: %w", err)
	}

	entries := map[string][]byte{}
	for _, file := range reader.File {
		if file.Name != view.ResultReportEntry && file.Name != view.ResultDiffEntry {
			continue
		}
		content, err := readZipEntry(file)
		if err != nil {
			return nil, err
		}
		entries[file.Name] = content
	}
	return entries, nil
}

func readZipEntry(file *zip.File) ([]byte, error) {
	entryReader, err := file.Open()
	if err != nil {
		return nil, fmt.Errorf("failed to open %s: %w", file.Name, err)
	}
	defer entryReader.Close()

	content, err := io.ReadAll(io.LimitReader(entryReader, maxResultEntrySize))
	if err != nil {
		return nil, fmt.Errorf("failed to read %s: %w", file.Name, err)
	}
	return content, nil
}

func coordinatesOf(library view.Library) (view.LibraryCoordinates, error) {
	if _, err := library.Coordinates.CoordinatesKey(library.Language); err != nil {
		return view.LibraryCoordinates{}, fmt.Errorf("library %s has coordinates that are not valid for %s: %w",
			library.LibraryId, library.Language, err)
	}
	return library.Coordinates, nil
}
