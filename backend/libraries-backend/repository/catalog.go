package repository

import (
	"context"
	"fmt"
	"strings"
	"time"

	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/db"
	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/entity"
	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/utils"
	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/view"
	"github.com/go-pg/pg/v10"
)

type CatalogRepository interface {
	Create(ctx context.Context, item entity.CatalogItemEntity) error
	Update(ctx context.Context, item entity.CatalogItemEntity) error
	GetById(ctx context.Context, id string) (*entity.CatalogItemEntity, error)
	// GetIncludingDeleted returns a soft-deleted item too. Activity history keeps events after a delete.
	GetIncludingDeleted(ctx context.Context, id string) (*entity.CatalogItemEntity, error)
	// ExistsById also counts soft-deleted rows, because they keep their primary key.
	ExistsById(ctx context.Context, id string) (bool, error)
	GetByCoordinates(ctx context.Context, repository, coordinatesKey string) (*entity.CatalogItemEntity, error)
	SoftDelete(ctx context.Context, id, userId string, kind view.CatalogKind) error
	List(ctx context.Context, userId string, req view.CatalogListReq) ([]entity.CatalogItemWithFavoriteEntity, error)
	IsFavorite(ctx context.Context, userId, id string) (bool, error)
	AllReadable(ctx context.Context, ids []string, scope view.CatalogReadScope) (bool, error)
	ListDashboardReleases(ctx context.Context, ids []string, scope view.CatalogReadScope) ([]entity.DashboardReleaseEntity, error)
}

func NewCatalogRepository(cp db.ConnectionProvider) CatalogRepository {
	return catalogRepositoryImpl{cp: cp}
}

type catalogRepositoryImpl struct {
	cp db.ConnectionProvider
}

func (l catalogRepositoryImpl) Create(ctx context.Context, item entity.CatalogItemEntity) error {
	return l.cp.GetConnection().RunInTransaction(ctx, func(tx *pg.Tx) error {
		if _, err := tx.ModelContext(ctx, &item).Insert(); err != nil {
			return err
		}
		return upsertCatalogSearchVector(ctx, tx, item)
	})
}

func (l catalogRepositoryImpl) Update(ctx context.Context, item entity.CatalogItemEntity) error {
	return l.cp.GetConnection().RunInTransaction(ctx, func(tx *pg.Tx) error {
		result, err := tx.ModelContext(ctx, &item).
			Column("name", "description", "default_role").
			WherePK().
			Where("kind = ?", item.Kind).
			Where("deleted_at is null").
			Update()
		if err != nil {
			return err
		}
		if result.RowsAffected() == 0 {
			return pg.ErrNoRows
		}
		return upsertCatalogSearchVector(ctx, tx, item)
	})
}

// upsertCatalogSearchVector rebuilds the item's search row from the fields the search covers: name,
// alias, description, and the normalised coordinates.
func upsertCatalogSearchVector(ctx context.Context, tx *pg.Tx, item entity.CatalogItemEntity) error {
	searchText := strings.Join([]string{item.Name, item.Alias, item.Description, item.CoordinatesKey}, " ")
	_, err := tx.ExecContext(ctx, `
		INSERT INTO catalog_item_search (catalog_item_id, search_vector)
		VALUES (?, `+searchVectorExpr("?")+`)
		ON CONFLICT (catalog_item_id) DO UPDATE SET search_vector = excluded.search_vector`,
		item.Id, searchTextConfig, searchText)
	if err != nil {
		return fmt.Errorf("failed to update the search vector of catalog item %s: %w", item.Id, err)
	}
	return nil
}

func (l catalogRepositoryImpl) GetById(ctx context.Context, id string) (*entity.CatalogItemEntity, error) {
	result := new(entity.CatalogItemEntity)
	err := l.cp.GetConnection().ModelContext(ctx, result).
		Where("id = ?", id).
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

func (l catalogRepositoryImpl) GetIncludingDeleted(ctx context.Context, id string) (*entity.CatalogItemEntity, error) {
	result := new(entity.CatalogItemEntity)
	err := l.cp.GetConnection().ModelContext(ctx, result).
		Where("id = ?", id).
		First()
	if err != nil {
		if err == pg.ErrNoRows {
			return nil, nil
		}
		return nil, err
	}
	return result, nil
}

func (l catalogRepositoryImpl) ExistsById(ctx context.Context, id string) (bool, error) {
	return l.cp.GetConnection().ModelContext(ctx, (*entity.CatalogItemEntity)(nil)).
		Where("id = ?", id).
		Exists()
}

func (l catalogRepositoryImpl) GetByCoordinates(ctx context.Context, repository, coordinatesKey string) (*entity.CatalogItemEntity, error) {
	result := new(entity.CatalogItemEntity)
	err := l.cp.GetConnection().ModelContext(ctx, result).
		Where("repository = ?", repository).
		Where("coordinates_key = ?", coordinatesKey).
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

// SoftDelete locks the catalog row before checking references. Concurrent publication
// takes a shared lock on each dependency before writing its pinned versions.
func (l catalogRepositoryImpl) SoftDelete(ctx context.Context, id, userId string, kind view.CatalogKind) error {
	return l.cp.GetConnection().RunInTransaction(ctx, func(tx *pg.Tx) error {
		var locked string
		if _, err := tx.QueryOneContext(ctx, pg.Scan(&locked),
			`SELECT id FROM catalog WHERE id = ? AND kind = ? AND deleted_at IS NULL FOR UPDATE`, id, kind); err != nil {
			return err
		}
		if err := CheckNotReferenced(ctx, tx, id, ""); err != nil {
			return err
		}
		now := time.Now()
		if _, err := tx.ExecContext(ctx, `UPDATE catalog SET deleted_at = ?, deleted_by = ? WHERE id = ?`, now, userId, id); err != nil {
			return err
		}
		versions := `UPDATE library_version SET deleted_at = ?, deleted_by = ? WHERE library_id = ? AND deleted_at IS NULL`
		if kind == view.KindDashboard {
			versions = `UPDATE dashboard_version SET deleted_at = ?, deleted_by = ? WHERE dashboard_id = ? AND deleted_at IS NULL`
		}
		if _, err := tx.ExecContext(ctx, versions, now, userId, id); err != nil {
			return fmt.Errorf("failed to delete versions of %s: %w", id, err)
		}
		if _, err := tx.ExecContext(ctx, `DELETE FROM catalog_item_search WHERE catalog_item_id = ?`, id); err != nil {
			return fmt.Errorf("failed to remove %s from the search index: %w", id, err)
		}
		return nil
	})
}

func (l catalogRepositoryImpl) List(ctx context.Context, userId string, req view.CatalogListReq) ([]entity.CatalogItemWithFavoriteEntity, error) {
	result := make([]entity.CatalogItemWithFavoriteEntity, 0)
	query := l.cp.GetConnection().ModelContext(ctx, &result).
		ColumnExpr("catalog.*").
		ColumnExpr("fav.user_id is not null as is_favorite").
		Join("left join catalog_item_favorite as fav on fav.catalog_item_id = catalog.id and fav.user_id = ?", userId).
		Where("catalog.deleted_at is null")

	if req.Kind != "" {
		query = query.Where("catalog.kind = ?", req.Kind)
	}
	if req.Repository != "" {
		query = query.Where("catalog.repository = ?", req.Repository)
	}
	if req.Language != "" {
		query = query.Where("catalog.language = ?", string(req.Language))
	}
	if req.ParentPackageId != "" {
		if req.ShowAllDescendants {
			clause, args := ParentVisibilityClause("catalog.parent_package_id", []string{req.ParentPackageId})
			query = query.Where(clause, args...)
		} else {
			query = query.Where("catalog.parent_package_id = ?", req.ParentPackageId)
		}
	}
	if req.Workspace != "" {
		clause, args := ParentVisibilityClause("catalog.parent_package_id", []string{req.Workspace})
		query = query.Where(clause, args...)
	}
	if req.FullText {
		query = query.Join("inner join catalog_item_search as cs on cs.catalog_item_id = catalog.id").
			Where("cs.search_vector @@ "+searchQueryExpr, searchTextConfig, req.TextFilter).
			OrderExpr("ts_rank(cs.search_vector, "+searchQueryExpr+") desc", searchTextConfig, req.TextFilter)
	} else if req.TextFilter != "" {
		textFilter := "%" + utils.LikeEscaped(strings.ToLower(req.TextFilter)) + "%"
		query = query.WhereGroup(func(q *pg.Query) (*pg.Query, error) {
			return q.WhereOr("lower(catalog.name) like ?", textFilter).
				WhereOr("lower(catalog.alias) like ?", textFilter).
				WhereOr("lower(catalog.description) like ?", textFilter).
				WhereOr("lower(catalog.coordinates_key) like ?", textFilter), nil
		})
	}
	if req.OnlyFavorite {
		query = query.Where("fav.user_id is not null")
	}
	if clause, args := ReadableCatalogClause(req.ReadScope); clause != "" {
		query = query.Where(clause, args...)
	}

	err := query.Order("catalog.name", "catalog.id").
		Limit(req.Limit).
		Offset(req.Limit * req.Page).
		Select()
	if err != nil && err != pg.ErrNoRows {
		return nil, err
	}
	return result, nil
}

func (l catalogRepositoryImpl) IsFavorite(ctx context.Context, userId, id string) (bool, error) {
	return l.cp.GetConnection().ModelContext(ctx, (*entity.CatalogFavoriteEntity)(nil)).
		Where("user_id = ?", userId).
		Where("catalog_item_id = ?", id).
		Exists()
}

// ListDashboardReleases selects the newest revision of each version before testing
// its status. A draft revision supersedes an earlier release of the same version.
func (l catalogRepositoryImpl) ListDashboardReleases(ctx context.Context, ids []string, scope view.CatalogReadScope) ([]entity.DashboardReleaseEntity, error) {
	if len(ids) == 0 {
		return nil, nil
	}
	readable, args := ReadableCatalogClause(scope)
	if readable == "" {
		readable = "TRUE"
	}
	query := `
		WITH latest AS (
			SELECT DISTINCT ON (dashboard_id, version)
				dashboard_id,version,revision,status,created_at,dependencies
			FROM dashboard_version
			WHERE dashboard_id IN (?) AND deleted_at IS NULL
			ORDER BY dashboard_id, version, revision DESC
		), releases AS (
			SELECT DISTINCT ON (dashboard_id) *
			FROM latest
			WHERE status = ?
			ORDER BY dashboard_id, created_at DESC, version DESC
		)
		SELECT r.dashboard_id, r.version || '@' || r.revision AS version,
			CASE WHEN NOT EXISTS (
				SELECT 1 FROM unnest(r.dependencies) AS dep(id)
				LEFT JOIN catalog ON catalog.id = dep.id
				WHERE catalog.id IS NULL OR catalog.deleted_at IS NOT NULL OR NOT (` + readable + `)
			) THEN cmp.change_counts END AS change_counts
		FROM releases AS r
		LEFT JOIN dashboard_version_comparison AS cmp USING (dashboard_id,version,revision)`
	var rows []entity.DashboardReleaseEntity
	args = append([]interface{}{pg.In(ids), view.VersionStatusRelease}, args...)
	_, err := l.cp.GetConnection().QueryContext(ctx, &rows, query, args...)
	return rows, err
}

// AllReadable compares both sets in one snapshot. A missing or deleted ID fails the check.
func (l catalogRepositoryImpl) AllReadable(ctx context.Context, ids []string, scope view.CatalogReadScope) (bool, error) {
	if len(ids) == 0 {
		return true, nil
	}
	q := l.cp.GetConnection().ModelContext(ctx, (*entity.CatalogItemEntity)(nil)).
		Where("catalog.id IN (?)", pg.In(ids)).
		Where("catalog.deleted_at IS NULL")
	if clause, args := ReadableCatalogClause(scope); clause != "" {
		q = q.Where(clause, args...)
	}
	count, err := q.Count()
	if err != nil {
		return false, err
	}
	return count == len(ids), nil
}
