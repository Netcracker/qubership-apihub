package repository

import (
	"context"
	"errors"
	"fmt"

	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/entity"
	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/view"
	"github.com/go-pg/pg/v10"
)

// ErrBuildNotRunning is returned by PublishImport when the build is not in the running state: it already
// completed, failed, or was never handed to a worker.
var ErrBuildNotRunning = errors.New("build is not running")

// ErrVersionAlreadyExists is returned by PublishImport when a version with the same name exists and is not
// deleted.
var ErrVersionAlreadyExists = errors.New("version already exists")

// ImportResult is everything a completed import build creates. PublishImport writes it in one transaction.
type ImportResult struct {
	Version entity.LibraryVersionEntity
	Content LibraryContent
	// Comparison is nil when the version has no previous version to compare against.
	Comparison *entity.LibraryVersionComparisonEntity
	Changes    []entity.LibraryVersionChangeEntity
	// BuildResult is the result ZIP the worker posted, kept for diagnostics.
	BuildResult []byte
}

// getBuildForUpdate locks the build row against a concurrent status post for the same build.
const getBuildForUpdate = "SELECT status, builder_id, restart_count FROM build WHERE build_id = ? FOR NO KEY UPDATE"

func (b buildRepositoryImpl) PublishImport(ctx context.Context, buildId string, result ImportResult) error {
	return b.cp.GetConnection().RunInTransaction(ctx, func(tx *pg.Tx) error {
		var builds []entity.BuildEntity
		if _, err := tx.QueryContext(ctx, &builds, getBuildForUpdate, buildId); err != nil {
			return fmt.Errorf("failed to lock build %s: %w", buildId, err)
		}
		if len(builds) == 0 {
			return fmt.Errorf("build %s is not found", buildId)
		}
		if builds[0].Status != string(view.StatusRunning) {
			return fmt.Errorf("build %s has status '%s': %w", buildId, builds[0].Status, ErrBuildNotRunning)
		}

		version := result.Version
		exists, err := tx.ModelContext(ctx, (*entity.LibraryVersionEntity)(nil)).
			Where("library_id = ?", version.LibraryId).
			Where("version = ?", version.Version).
			Where("deleted_at is null").
			Exists()
		if err != nil {
			return fmt.Errorf("failed to check whether %s %s exists: %w", version.LibraryId, version.Version, err)
		}
		if exists {
			return fmt.Errorf("version %s of library %s: %w", version.Version, version.LibraryId, ErrVersionAlreadyExists)
		}

		// A soft-deleted row of the same version keeps the primary key, so it is revived rather than
		// inserted a second time.
		_, err = tx.ModelContext(ctx, &version).
			OnConflict("(library_id, version) DO UPDATE").
			Set("previous_version = EXCLUDED.previous_version").
			Set("status = EXCLUDED.status").
			Set("labels = EXCLUDED.labels").
			Set("metadata = EXCLUDED.metadata").
			Set("created_at = EXCLUDED.created_at").
			Set("created_by = EXCLUDED.created_by").
			Set("class_count = EXCLUDED.class_count").
			Set("interface_count = EXCLUDED.interface_count").
			Set("enum_count = EXCLUDED.enum_count").
			Set("annotation_type_count = EXCLUDED.annotation_type_count").
			Set("deleted_at = null").
			Set("deleted_by = null").
			Insert()
		if err != nil {
			return fmt.Errorf("failed to store version %s of library %s: %w", version.Version, version.LibraryId, err)
		}

		if err = writeContent(ctx, tx, version.LibraryId, version.Version, result.Content); err != nil {
			return err
		}

		// A revived version may still carry the comparisons of its earlier life, possibly against another
		// previous version.
		if err = deleteComparisons(ctx, tx, version.LibraryId, version.Version); err != nil {
			return err
		}
		if result.Comparison != nil {
			if err = insertComparison(ctx, tx, *result.Comparison, result.Changes); err != nil {
				return err
			}
		}

		buildResult := entity.BuildResultEntity{BuildId: buildId, Data: result.BuildResult}
		_, err = tx.ModelContext(ctx, &buildResult).
			OnConflict("(build_id) DO UPDATE").
			Set("data = EXCLUDED.data").
			Insert()
		if err != nil {
			return fmt.Errorf("failed to store the result of build %s: %w", buildId, err)
		}

		_, err = tx.ModelContext(ctx, (*entity.BuildEntity)(nil)).
			Set("status = ?", string(view.StatusComplete)).
			Set("details = ''").
			Set("last_active = now()").
			Where("build_id = ?", buildId).
			Update()
		if err != nil {
			return fmt.Errorf("failed to complete build %s: %w", buildId, err)
		}
		return nil
	})
}

func (b buildRepositoryImpl) FindActiveBuild(ctx context.Context, libraryId, version string, buildType view.BuildType) (*entity.BuildEntity, error) {
	result := new(entity.BuildEntity)
	err := b.cp.GetConnection().ModelContext(ctx, result).
		Where("catalog_item_id = ?", libraryId).
		Where("version = ?", version).
		Where("build_type = ?", string(buildType)).
		Where("status in (?)", pg.In([]string{string(view.StatusNotStarted), string(view.StatusRunning)})).
		Order("created_at desc").
		First()
	if err != nil {
		if err == pg.ErrNoRows {
			return nil, nil
		}
		return nil, err
	}
	return result, nil
}
