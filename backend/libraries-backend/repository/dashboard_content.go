package repository

import (
	"context"
	"errors"

	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/entity"
	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/view"
	"github.com/go-pg/pg/v10"
)

type DashboardClassRow struct {
	entity.LibraryClassEntity `pg:",inherit"`
	DashboardId               string
	DashboardVersion          string
	Paths                     [][]string
	UsedBy                    []string `pg:",array"`
}

// Collect the paths before joining the inventory so shared descendants contribute their classes once.
// Each service's own usage applies only to its directly linked libraries.
func (d *DashboardRepository) Classes(ctx context.Context, v *entity.DashboardVersionEntity, classId string, usedOnly bool, page view.DashboardPage) ([]DashboardClassRow, error) {
	var rows []DashboardClassRow
	_, err := d.cp.GetConnection().QueryContext(ctx, &rows, `
 WITH RECURSIVE tree(dashboard_id,version,revision,path) AS (
  SELECT ?::varchar,?::varchar,?::int,ARRAY[?::varchar]
  UNION ALL
  SELECT r.catalog_item_id,split_part(r.reference_version,'@',1)::varchar,split_part(r.reference_version,'@',2)::int,
   array_append(tree.path,r.catalog_item_id)
  FROM tree JOIN dashboard_reference r USING (dashboard_id,version,revision)
  JOIN catalog c ON c.id=r.catalog_item_id AND c.kind='dashboard'
 ), services AS (
  SELECT dashboard_id,version,revision,jsonb_agg(path ORDER BY path) AS paths
  FROM tree GROUP BY dashboard_id,version,revision
 )
 SELECT c.*,s.dashboard_id,s.version||'@'||s.revision AS dashboard_version,s.paths,coalesce(u.used_by,'{}') AS used_by
 FROM services s JOIN dashboard_version d USING (dashboard_id,version,revision)
 JOIN dashboard_reference r USING (dashboard_id,version,revision)
 JOIN library_class c ON c.library_id=r.catalog_item_id AND c.version=r.reference_version
 LEFT JOIN dashboard_class_usage u ON (u.dashboard_id,u.version,u.revision,u.class_id)=
  (s.dashboard_id,s.version,s.revision,c.class_id)
 WHERE (NOT ? OR d.jdeps IS NULL OR u.class_id IS NOT NULL) AND (?='' OR c.class_id=?)
 ORDER BY c.class_id,s.dashboard_id,s.version,s.revision,c.library_id LIMIT ? OFFSET ?`,
		v.DashboardId, v.Version, v.Revision, v.DashboardId, usedOnly, classId, classId, page.Limit, page.Page*page.Limit)
	return rows, err
}

func (d *DashboardRepository) Summary(ctx context.Context, v *entity.DashboardVersionEntity) (*view.DashboardComparison, error) {
	result := view.DashboardComparison{DashboardId: v.DashboardId, Version: v.Exact(), PreviousVersion: v.PreviousVersion}
	var counts map[string]int
	_, err := d.cp.GetConnection().QueryOneContext(ctx, pg.Scan(&result.ComparisonId, &counts), `
 SELECT comparison_id,change_counts FROM dashboard_version_comparison
 WHERE dashboard_id=? AND version=? AND revision=?`, v.DashboardId, v.Version, v.Revision)
	if errors.Is(err, pg.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	result.ChangeCounts = view.SeverityCountsOrZero(counts)
	result.ChangeTypeCounts = view.ChangeTypeCountsOrZero(counts)
	return &result, nil
}

func (d *DashboardRepository) Breakdown(ctx context.Context, id string, page view.DashboardPage) ([]entity.DashboardComparisonReferenceEntity, error) {
	var rows []entity.DashboardComparisonReferenceEntity
	err := d.cp.GetConnection().ModelContext(ctx, &rows).Where("comparison_id = ?", id).
		Order("pair_id", "library_id").Limit(page.Limit).Offset(page.Page * page.Limit).Select()
	return rows, err
}

type DashboardChangeRow struct {
	entity.DashboardComparisonReferenceEntity `pg:",inherit"`
	Change                                    view.ApiChange
	UsedBy                                    []string `pg:",array"`
}

// Page by affected class for the overview and by individual change for a class detail request.
func (d *DashboardRepository) Changes(ctx context.Context, id, classId string, page view.DashboardPage) ([]DashboardChangeRow, error) {
	var rows []DashboardChangeRow
	query := `SELECT r.*,x.change,x.used_by FROM dashboard_version_changes x
 JOIN dashboard_comparison_reference r USING (comparison_id,pair_id,library_id)
 WHERE x.comparison_id=? AND x.class_id=? ORDER BY pair_id,library_id,change_id LIMIT ? OFFSET ?`
	args := []any{id, classId, page.Limit, page.Limit * page.Page}
	if classId == "" {
		query = `WITH classes AS (
   SELECT DISTINCT comparison_id,class_id,pair_id,library_id FROM dashboard_version_changes
   WHERE comparison_id=? ORDER BY class_id,pair_id,library_id LIMIT ? OFFSET ?
  )
  SELECT r.*,x.change,x.used_by FROM classes JOIN dashboard_version_changes x USING (comparison_id,class_id,pair_id,library_id)
  JOIN dashboard_comparison_reference r USING (comparison_id,pair_id,library_id)
  ORDER BY class_id,pair_id,library_id,change_id`
		args = []any{id, page.Limit, page.Limit * page.Page}
	}
	_, err := d.cp.GetConnection().QueryContext(ctx, &rows, query, args...)
	return rows, err
}
