package repository

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"time"

	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/db"
	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/entity"
	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/exception"
	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/utils"
	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/view"
	"github.com/go-pg/pg/v10"
)

type DashboardRepository struct{ cp db.ConnectionProvider }

func NewDashboardRepository(cp db.ConnectionProvider) *DashboardRepository {
	return &DashboardRepository{cp: cp}
}

func (d *DashboardRepository) Resolve(ctx context.Context, id, name string, revision int) (*entity.DashboardVersionEntity, error) {
	var result entity.DashboardVersionEntity
	q := d.cp.GetConnection().ModelContext(ctx, &result).Where("dashboard_id = ?", id).
		Where("version = ?", name).Where("deleted_at IS NULL")
	if revision != 0 {
		q = q.Where("revision = ?", revision)
	}
	err := q.Order("revision DESC").Limit(1).Select()
	if errors.Is(err, pg.ErrNoRows) {
		return nil, nil
	}
	return &result, err
}

func (d *DashboardRepository) NextRevision(ctx context.Context, id, name string) (int, error) {
	var n int
	_, err := d.cp.GetConnection().QueryOneContext(ctx, pg.Scan(&n),
		`SELECT coalesce(max(revision),0)+1 FROM dashboard_version WHERE dashboard_id = ? AND version = ?`, id, name)
	return n, err
}

func (d *DashboardRepository) Versions(ctx context.Context, id, name string, req view.LibraryVersionListReq) ([]entity.DashboardVersionEntity, error) {
	var result []entity.DashboardVersionEntity
	q := d.cp.GetConnection().ModelContext(ctx, &result).ExcludeColumn("jdeps", "dependencies").
		Where("dv.dashboard_id = ?", id).Where("dv.deleted_at IS NULL")
	if name != "" {
		q = q.Where("dv.version = ?", name).Order("revision DESC")
	} else {
		q = q.Where(`NOT EXISTS (SELECT 1 FROM dashboard_version newer
    WHERE newer.dashboard_id = dv.dashboard_id AND newer.version = dv.version
    AND newer.deleted_at IS NULL AND newer.revision > dv.revision)`).Order("created_at DESC", "version")
	}
	if len(req.Status) > 0 {
		q = q.Where("status IN (?)", pg.In(req.Status))
	}
	if req.TextFilter != "" {
		filter := "%" + utils.LikeEscaped(req.TextFilter) + "%"
		q = q.Where("(version ILIKE ? OR EXISTS (SELECT FROM unnest(labels) AS label WHERE label ILIKE ?))", filter, filter)
	}
	err := q.Limit(req.Limit).Offset(req.Page * req.Limit).Select()
	return result, err
}

func (d *DashboardRepository) Patch(ctx context.Context, v *entity.DashboardVersionEntity, req view.LibraryVersionPatchReq) error {
	q := d.cp.GetConnection().ModelContext(ctx, v).WherePK().Where("deleted_at IS NULL").Where("status = ?", v.Status)
	if req.Status != nil {
		q = q.Set("status = ?", *req.Status)
	}
	if req.Labels != nil {
		q = q.Set("labels = ?", pg.Array(*req.Labels))
	}
	res, err := q.Returning("*").Update()
	if err != nil {
		return err
	}
	if res.RowsAffected() != 1 {
		return publicationConflict()
	}
	return nil
}

func (d *DashboardRepository) Delete(ctx context.Context, v *entity.DashboardVersionEntity, userId string) error {
	return d.cp.GetConnection().RunInTransaction(ctx, func(tx *pg.Tx) error {
		if _, err := tx.ExecContext(ctx, "SELECT id FROM catalog WHERE id = ? FOR UPDATE", v.DashboardId); err != nil {
			return err
		}
		if err := CheckNotReferenced(ctx, tx, v.DashboardId, v.Exact()); err != nil {
			return err
		}
		result, err := tx.ModelContext(ctx, v).WherePK().Where("deleted_at IS NULL").Where("status = ?", v.Status).
			Set("deleted_at = now()").Set("deleted_by = ?", userId).Update()
		if err != nil {
			return err
		}
		if result.RowsAffected() != 1 {
			return publicationConflict()
		}
		return nil
	})
}

// CheckNotReferenced runs after locking the catalog row. A queued publication reserves its pinned inputs
// until it either fails or writes the corresponding dashboard_reference rows.
func CheckNotReferenced(ctx context.Context, tx *pg.Tx, id, version string) error {
	var referenced bool
	_, err := tx.QueryOneContext(ctx, pg.Scan(&referenced), `
 SELECT EXISTS (
  SELECT FROM dashboard_reference r JOIN dashboard_version d USING (dashboard_id,version,revision)
  JOIN catalog c ON c.id=d.dashboard_id
  WHERE r.catalog_item_id=? AND (?='' OR r.reference_version=?) AND d.deleted_at IS NULL AND c.deleted_at IS NULL
 ) OR EXISTS (
  SELECT FROM dashboard_version WHERE dashboard_id=? AND previous_version=? AND deleted_at IS NULL
 ) OR EXISTS (
  SELECT FROM build b WHERE build_type='publish-dashboard' AND status IN ('none','running') AND
  ((catalog_item_id=? AND (?='' OR metadata->>'previousVersion'=?)) OR
    EXISTS (SELECT FROM jsonb_array_elements(metadata->'references') ref
      WHERE coalesce(ref->>'dashboardId',ref->>'libraryId')=? AND (?='' OR ref->>'version'=?)))
 )`, id, version, version, id, version, id, version, version, id, version, version)
	if err != nil {
		return err
	}
	if referenced {
		return &exception.CustomError{Status: http.StatusConflict, Code: exception.CatalogItemReferenced,
			Message: exception.CatalogItemReferencedMsg, Params: map[string]interface{}{"catalogItemId": id}}
	}
	return nil
}

func publicationConflict() error {
	return &exception.CustomError{Status: http.StatusConflict, Code: exception.DashboardPublicationConflict,
		Message: exception.DashboardPublicationConflictMsg}
}

// Enqueue locks the same catalog rows as deletion, then rechecks the exact versions selected during validation.
// The partial unique index serializes requests even when two publishers read the same next revision.
func (d *DashboardRepository) Enqueue(ctx context.Context, build entity.BuildEntity, task view.DashboardTask) error {
	return d.cp.GetConnection().RunInTransaction(ctx, func(tx *pg.Tx) error {
		ids := append([]string{build.CatalogItemId}, task.Dependencies...)
		var locked []string
		if _, err := tx.QueryContext(ctx, pg.Scan(pg.Array(&locked)), `SELECT array_agg(id) FROM
   (SELECT id FROM catalog WHERE id IN (?) AND deleted_at IS NULL ORDER BY id FOR SHARE) active`, pg.In(ids)); err != nil {
			return err
		}
		if len(locked) != len(ids) {
			return publicationConflict()
		}
		var next int
		if _, err := tx.QueryOneContext(ctx, pg.Scan(&next), `SELECT coalesce(max(revision),0)+1 FROM dashboard_version
   WHERE dashboard_id=? AND version=?`, build.CatalogItemId, build.Version); err != nil {
			return err
		}
		if view.PinnedVersion(build.Version, next) != task.Version {
			return publicationConflict()
		}
		refs := task.References
		if task.PreviousVersion != "" {
			refs = append(refs, view.VersionReference{DashboardId: build.CatalogItemId, Version: task.PreviousVersion})
		}
		data, err := json.Marshal(refs)
		if err != nil {
			return err
		}
		var missing bool
		_, err = tx.QueryOneContext(ctx, pg.Scan(&missing), `SELECT EXISTS (
   SELECT FROM jsonb_array_elements(?::jsonb) r WHERE
   CASE WHEN r->>'libraryId' IS NOT NULL THEN NOT EXISTS (
    SELECT FROM library_version WHERE library_id=r->>'libraryId' AND version=r->>'version'
    AND deleted_at IS NULL AND created_at <= ?)
   ELSE NOT EXISTS (
    SELECT FROM dashboard_version WHERE dashboard_id=r->>'dashboardId' AND version=split_part(r->>'version','@',1)
    AND revision=split_part(r->>'version','@',2)::integer AND deleted_at IS NULL) END)`, string(data), build.CreatedAt)
		if err != nil {
			return err
		}
		if missing {
			return publicationConflict()
		}
		res, err := tx.ModelContext(ctx, &build).OnConflict("DO NOTHING").Insert()
		if err != nil {
			return err
		}
		if res.RowsAffected() != 1 {
			return publicationConflict()
		}
		return nil
	})
}

// Graph loads each reachable revision once. The service expands paths separately so a diamond keeps both paths.
func (d *DashboardRepository) Graph(ctx context.Context, roots []view.VersionReference) ([]entity.DashboardNode, error) {
	if len(roots) == 0 {
		return nil, nil
	}
	data, err := json.Marshal(roots)
	if err != nil {
		return nil, err
	}
	var nodes []entity.DashboardNode
	_, err = d.cp.GetConnection().QueryContext(ctx, &nodes, `
 WITH RECURSIVE tree(dashboard_id,version,revision) AS (
  SELECT r->>'dashboardId',split_part(r->>'version','@',1),split_part(r->>'version','@',2)::int
  FROM jsonb_array_elements(?::jsonb) r
  UNION
  SELECT r.catalog_item_id::text,split_part(r.reference_version,'@',1),split_part(r.reference_version,'@',2)::int
  FROM tree JOIN dashboard_reference r USING (dashboard_id,version,revision)
  JOIN catalog c ON c.id=r.catalog_item_id AND c.kind='dashboard'
 )
 SELECT d.dashboard_id,d.version||'@'||d.revision AS version,
  (SELECT jsonb_agg(jsonb_build_object(
    CASE c.kind WHEN 'library' THEN 'libraryId' ELSE 'dashboardId' END,r.catalog_item_id,
    'version',r.reference_version) ORDER BY r.ordinal)
   FROM dashboard_reference r JOIN catalog c ON c.id=r.catalog_item_id
   WHERE (r.dashboard_id,r.version,r.revision)=(d.dashboard_id,d.version,d.revision)) AS references,
  CASE WHEN d.jdeps IS NOT NULL THEN coalesce((SELECT jsonb_object_agg(class_id,used_by)
   FROM dashboard_class_usage u WHERE (u.dashboard_id,u.version,u.revision)=(d.dashboard_id,d.version,d.revision)),
   '{}'::jsonb) END AS usage
 FROM tree JOIN dashboard_version d USING (dashboard_id,version,revision) WHERE d.deleted_at IS NULL`, string(data))
	return nodes, err
}

func (d *DashboardRepository) PublicationTime(ctx context.Context) (time.Time, error) {
	var now time.Time
	_, err := d.cp.GetConnection().QueryOneContext(ctx, pg.Scan(&now), "SELECT now()::timestamp")
	return now, err
}
