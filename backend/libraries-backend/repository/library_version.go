package repository

import (
	"context"
	"sort"
	"time"

	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/db"
	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/entity"
	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/utils"
	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/view"
	"github.com/go-pg/pg/v10"
)

type LibraryVersionRepository interface {
	Get(ctx context.Context, libraryId, version string) (*entity.LibraryVersionEntity, error)
	Exists(ctx context.Context, libraryId, version string) (bool, error)
	// ListVersionNames returns every version of the library that is not soft-deleted, whatever its status.
	ListVersionNames(ctx context.Context, libraryId string) ([]string, error)
	List(ctx context.Context, libraryId string, req view.LibraryVersionListReq) ([]entity.LibraryVersionEntity, error)
	// ListLatestReleases returns the highest release version of each library by Maven version order.
	ListLatestReleases(ctx context.Context, libraryIds []string) ([]entity.LibraryVersionEntity, error)
	// Patch updates status, labels, or both. A nil argument leaves that column unchanged.
	Patch(ctx context.Context, libraryId, version string, status *view.VersionStatus, labels *[]string) (*entity.LibraryVersionEntity, error)
	SoftDelete(ctx context.Context, libraryId, version, userId string) error
}

func NewLibraryVersionRepository(cp db.ConnectionProvider) LibraryVersionRepository {
	return libraryVersionRepositoryImpl{cp: cp}
}

type libraryVersionRepositoryImpl struct {
	cp db.ConnectionProvider
}

func (l libraryVersionRepositoryImpl) Get(ctx context.Context, libraryId, version string) (*entity.LibraryVersionEntity, error) {
	result := new(entity.LibraryVersionEntity)
	err := l.cp.GetConnection().ModelContext(ctx, result).
		Where("library_id = ?", libraryId).
		Where("version = ?", version).
		Where("deleted_at is null").
		First()
	if err != nil {
		if err == pg.ErrNoRows {
			return nil, nil
		}
		return nil, err
	}
	return result, nil
}

func (l libraryVersionRepositoryImpl) Exists(ctx context.Context, libraryId, version string) (bool, error) {
	return l.cp.GetConnection().ModelContext(ctx, (*entity.LibraryVersionEntity)(nil)).
		Where("library_id = ?", libraryId).
		Where("version = ?", version).
		Where("deleted_at is null").
		Exists()
}

func (l libraryVersionRepositoryImpl) ListVersionNames(ctx context.Context, libraryId string) ([]string, error) {
	result := make([]string, 0)
	err := l.cp.GetConnection().ModelContext(ctx, (*entity.LibraryVersionEntity)(nil)).
		Column("version").
		Where("library_id = ?", libraryId).
		Where("deleted_at is null").
		Select(&result)
	if err != nil && err != pg.ErrNoRows {
		return nil, err
	}
	return result, nil
}

func (l libraryVersionRepositoryImpl) List(ctx context.Context, libraryId string, req view.LibraryVersionListReq) ([]entity.LibraryVersionEntity, error) {
	result := make([]entity.LibraryVersionEntity, 0)
	query := l.cp.GetConnection().ModelContext(ctx, &result).
		Where("library_id = ?", libraryId).
		Where("deleted_at is null")

	if len(req.Status) > 0 {
		statuses := make([]string, 0, len(req.Status))
		for _, status := range req.Status {
			statuses = append(statuses, string(status))
		}
		query = query.Where("status in (?)", pg.In(statuses))
	}
	if req.TextFilter != "" {
		textFilter := "%" + utils.LikeEscaped(req.TextFilter) + "%"
		query = query.WhereGroup(func(q *pg.Query) (*pg.Query, error) {
			return q.WhereOr("version ilike ?", textFilter).
				WhereOr("exists (select 1 from unnest(labels) as label where label ilike ?)", textFilter), nil
		})
	}

	switch req.SortBy {
	case view.VersionSortByVersion:
		if req.SortOrder == view.VersionSortOrderAsc {
			query = query.Order("version asc")
		} else {
			query = query.Order("version desc")
		}
	default:
		if req.SortOrder == view.VersionSortOrderAsc {
			query = query.Order("created_at asc", "version asc")
		} else {
			query = query.Order("created_at desc", "version asc")
		}
	}

	err := query.
		Limit(req.Limit).
		Offset(req.Limit * req.Page).
		Select()
	if err != nil && err != pg.ErrNoRows {
		return nil, err
	}
	return result, nil
}

func (l libraryVersionRepositoryImpl) ListLatestReleases(ctx context.Context, libraryIds []string) ([]entity.LibraryVersionEntity, error) {
	if len(libraryIds) == 0 {
		return nil, nil
	}
	result := make([]entity.LibraryVersionEntity, 0)
	_, err := l.cp.GetConnection().WithContext(ctx).Query(&result, `
		SELECT
			library_id, version, previous_version, status, labels, metadata,
			created_at, created_by, class_count, interface_count, enum_count,
			annotation_type_count, deleted_at, deleted_by
		FROM library_version
		WHERE library_id IN (?)
		  AND status = ?
		  AND deleted_at IS NULL
		ORDER BY library_id, created_at DESC, version`,
		pg.In(libraryIds), string(view.VersionStatusRelease))
	if err != nil && err != pg.ErrNoRows {
		return nil, err
	}
	return selectLatestReleasesByMavenVersion(result), nil
}

func selectLatestReleasesByMavenVersion(releases []entity.LibraryVersionEntity) []entity.LibraryVersionEntity {
	latestByLibrary := make(map[string]entity.LibraryVersionEntity, len(releases))
	for _, release := range releases {
		latest, exists := latestByLibrary[release.LibraryId]
		if !exists {
			latestByLibrary[release.LibraryId] = release
			continue
		}
		comparison := utils.CompareMavenVersions(release.Version, latest.Version)
		if comparison > 0 || (comparison == 0 && release.CreatedAt.After(latest.CreatedAt)) {
			latestByLibrary[release.LibraryId] = release
		}
	}
	result := make([]entity.LibraryVersionEntity, 0, len(latestByLibrary))
	for _, release := range latestByLibrary {
		result = append(result, release)
	}
	sort.Slice(result, func(i, j int) bool { return result[i].LibraryId < result[j].LibraryId })
	return result
}

func (l libraryVersionRepositoryImpl) Patch(ctx context.Context, libraryId, version string, status *view.VersionStatus, labels *[]string) (*entity.LibraryVersionEntity, error) {
	ent, err := l.Get(ctx, libraryId, version)
	if err != nil {
		return nil, err
	}
	if ent == nil {
		return nil, pg.ErrNoRows
	}

	columns := make([]string, 0, 2)
	if status != nil {
		ent.Status = string(*status)
		columns = append(columns, "status")
	}
	if labels != nil {
		ent.Labels = *labels
		columns = append(columns, "labels")
	}
	if len(columns) == 0 {
		return ent, nil
	}

	result, err := l.cp.GetConnection().ModelContext(ctx, ent).
		Column(columns...).
		WherePK().
		Where("deleted_at is null").
		Update()
	if err != nil {
		return nil, err
	}
	if result.RowsAffected() == 0 {
		return nil, pg.ErrNoRows
	}
	return ent, nil
}

func (l libraryVersionRepositoryImpl) SoftDelete(ctx context.Context, libraryId, version, userId string) error {
	return l.cp.GetConnection().RunInTransaction(ctx, func(tx *pg.Tx) error {
		var locked string
		if _, err := tx.QueryOneContext(ctx, pg.Scan(&locked),
			`SELECT id FROM catalog WHERE id = ? AND kind = ? AND deleted_at IS NULL FOR UPDATE`, libraryId, view.KindLibrary); err != nil {
			return err
		}
		if err := CheckNotReferenced(ctx, tx, libraryId, version); err != nil {
			return err
		}
		result, err := tx.ModelContext(ctx, (*entity.LibraryVersionEntity)(nil)).
			Set("deleted_at = ?", time.Now()).
			Set("deleted_by = ?", userId).
			Where("library_id = ?", libraryId).
			Where("version = ?", version).
			Where("deleted_at is null").
			Update()
		if err != nil {
			return err
		}
		if result.RowsAffected() == 0 {
			return pg.ErrNoRows
		}
		return nil
	})
}
