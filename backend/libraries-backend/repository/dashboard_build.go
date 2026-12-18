package repository

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"

	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/entity"
	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/exception"
	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/view"
	"github.com/go-pg/pg/v10"
)

// PreparePairs fetches the two inventories and both cache levels in batches. The exact service pair
// includes only its direct libraries. A parent can reuse it without inheriting the child's original paths.
func (d *DashboardRepository) PreparePairs(ctx context.Context, pairs []view.ServicePair, parseUsage bool) error {
	input, err := json.Marshal(pairs)
	if err != nil {
		return err
	}
	var inventories []struct {
		LibraryId   string
		Version     string
		Coordinates view.LibraryCoordinates
		Classes     []view.InventoryClass
	}
	_, err = d.cp.GetConnection().QueryContext(ctx, &inventories, `
 WITH requested AS (
  SELECT l->>'libraryId' AS library_id, v.version, bool_or(v.needs_classes) AS needs_classes
  FROM jsonb_array_elements(?::jsonb) WITH ORDINALITY p(value,n),
   jsonb_array_elements(p.value->'libraries') l,
   LATERAL (VALUES
    (l->>'version', (p.n = 1 AND ?) OR (? AND l->>'previousVersion' = '')),
    (l->>'previousVersion', l->>'version' = '')
   ) AS v(version,needs_classes)
  WHERE v.version <> ''
  GROUP BY l->>'libraryId',v.version
 )
 SELECT r.library_id,r.version,c.coordinates,
  CASE WHEN r.needs_classes THEN coalesce((
   SELECT jsonb_agg(jsonb_build_object('classId',class_id,'kind',kind) ORDER BY class_id)
   FROM library_class WHERE library_id=r.library_id AND version=r.version),'[]'::jsonb) END AS classes
 FROM requested r JOIN library_version lv USING (library_id,version)
 JOIN catalog c ON c.id=r.library_id AND c.kind='library'
 WHERE lv.deleted_at IS NULL AND c.deleted_at IS NULL`, string(input), parseUsage, pairs[0].PreviousVersion != "")
	if err != nil {
		return err
	}
	type versionKey struct{ id, version string }
	available := map[versionKey]int{}
	for i, row := range inventories {
		available[versionKey{row.LibraryId, row.Version}] = i
	}
	for i := range pairs {
		for j := range pairs[i].Libraries {
			l := &pairs[i].Libraries[j]
			for _, v := range []string{l.Version, l.PreviousVersion} {
				if v == "" {
					continue
				}
				n, ok := available[versionKey{l.LibraryId, v}]
				if !ok {
					return &exception.CustomError{Status: http.StatusNotFound, Code: exception.LibraryVersionNotFound, Message: exception.LibraryVersionNotFoundMsg, Params: map[string]interface{}{"libraryId": l.LibraryId, "version": v}}
				}
				row := inventories[n]
				l.GroupId, l.ArtifactId = row.Coordinates.GroupId, row.Coordinates.ArtifactId
				if v == l.Version && (i == 0 && parseUsage || l.PreviousVersion == "") {
					l.Classes = row.Classes
				}
				if v == l.PreviousVersion && l.Version == "" {
					l.PreviousClasses = row.Classes
				}
			}
		}
	}
	if pairs[0].PreviousVersion == "" {
		return nil
	}
	var cached []struct {
		Pair    int
		Changes []view.FilteredChange
	}
	_, err = d.cp.GetConnection().QueryContext(ctx, &cached, `
 SELECT n-1 AS pair, coalesce((SELECT jsonb_agg(jsonb_build_object(
   'libraryId',x.library_id,'change',x.change,'usedBy',x.used_by) ORDER BY x.library_id,x.change_id)
  FROM dashboard_version_changes x WHERE x.comparison_id=hit.comparison_id AND x.pair_id=hit.pair_id),'[]'::jsonb) AS changes
 FROM jsonb_array_elements(?::jsonb) WITH ORDINALITY p(value,n)
 CROSS JOIN LATERAL (
  SELECT comparison_id,pair_id FROM dashboard_comparison_reference
  WHERE dashboard_id=p.value->>'dashboardId' AND dashboard_version=p.value->>'version'
    AND previous_dashboard_version=p.value->>'previousVersion' LIMIT 1
 ) hit WHERE n>1`, string(input))
	if err != nil {
		return err
	}
	for _, row := range cached {
		pairs[row.Pair].Changes = row.Changes
	}

	// The library change table stores the jdiff member fields in details and the class and severity separately.
	var full []struct {
		Pair    int
		Library int
		Changes []view.ApiChange
	}
	_, err = d.cp.GetConnection().QueryContext(ctx, &full, `
 SELECT p.n-1 AS pair,l.n-1 AS library,coalesce((
  SELECT jsonb_agg(x.details || jsonb_build_object('className',x.class_id,'classKind',upper(x.kind),
   'breaking',x.severity='breaking','deprecated',x.change_type='deprecated') ORDER BY x.change_id)
  FROM library_version_changes x WHERE x.comparison_id=c.comparison_id),'[]'::jsonb) AS changes
 FROM jsonb_array_elements(?::jsonb) WITH ORDINALITY p(value,n)
 CROSS JOIN LATERAL jsonb_array_elements(p.value->'libraries') WITH ORDINALITY l(value,n)
 JOIN library_version_comparison c ON c.library_id=l.value->>'libraryId' AND c.previous_library_id=c.library_id
  AND c.version=l.value->>'version' AND c.previous_version=l.value->>'previousVersion'`, string(input))
	if err != nil {
		return err
	}
	for _, row := range full {
		if pairs[row.Pair].Changes == nil {
			pairs[row.Pair].Libraries[row.Library].Changes = row.Changes
		}
	}
	return nil
}

type DashboardResult struct {
	Version      entity.DashboardVersionEntity
	References   []entity.DashboardReferenceEntity
	Usage        []entity.DashboardUsageEntity
	ComparisonId string
	Counts       map[string]int
	Breakdown    []entity.DashboardComparisonReferenceEntity
	Changes      []entity.DashboardChangeEntity
	Diffs        []FullComparison
	Data         []byte
}

type FullComparison struct {
	Comparison entity.LibraryVersionComparisonEntity
	Changes    []entity.LibraryVersionChangeEntity
}

func (b buildRepositoryImpl) PublishDashboard(ctx context.Context, build entity.BuildEntity, r DashboardResult) error {
	return b.cp.GetConnection().RunInTransaction(ctx, func(tx *pg.Tx) error {
		var current entity.BuildEntity
		if _, err := tx.QueryOneContext(ctx, &current, getBuildForUpdate, build.BuildId); err != nil {
			return err
		}
		if current.Status != string(view.StatusRunning) || current.BuilderId != build.BuilderId || current.RestartCount != build.RestartCount {
			return ErrBuildNotRunning
		}
		// Serialize publication with enqueue and deletion. The pending build protects all pinned dependencies.
		if _, err := tx.ExecContext(ctx, "SELECT id FROM catalog WHERE id=? FOR UPDATE", build.CatalogItemId); err != nil {
			return err
		}
		if _, err := tx.ModelContext(ctx, &r.Version).Insert(); err != nil {
			return err
		}
		if len(r.References) > 0 {
			if _, err := tx.ModelContext(ctx, &r.References).Insert(); err != nil {
				return err
			}
		}
		if len(r.Usage) > 0 {
			if _, err := tx.ModelContext(ctx, &r.Usage).Insert(); err != nil {
				return err
			}
		}
		for _, diff := range r.Diffs {
			// A concurrent publication may have populated the cache while the worker was comparing jars.
			res, err := tx.ModelContext(ctx, &diff.Comparison).
				OnConflict("(library_id,version,previous_library_id,previous_version) DO NOTHING").Insert()
			if err != nil {
				return fmt.Errorf("store full comparison: %w", err)
			}
			if res.RowsAffected() > 0 && len(diff.Changes) > 0 {
				if _, err := tx.ModelContext(ctx, &diff.Changes).Insert(); err != nil {
					return err
				}
			}
		}
		if r.ComparisonId != "" {
			if _, err := tx.ExecContext(ctx, `INSERT INTO dashboard_version_comparison
   (dashboard_id,version,revision,comparison_id,change_counts) VALUES (?,?,?,?,?)`,
				r.Version.DashboardId, r.Version.Version, r.Version.Revision, r.ComparisonId, r.Counts); err != nil {
				return err
			}
			if len(r.Breakdown) > 0 {
				if _, err := tx.ModelContext(ctx, &r.Breakdown).Insert(); err != nil {
					return err
				}
			}
			if len(r.Changes) > 0 {
				if _, err := tx.ModelContext(ctx, &r.Changes).Insert(); err != nil {
					return err
				}
			}
		}
		result := entity.BuildResultEntity{BuildId: build.BuildId, Data: r.Data}
		if _, err := tx.ModelContext(ctx, &result).Insert(); err != nil {
			return err
		}
		_, err := tx.ExecContext(ctx, "UPDATE build SET status=?,details='',last_active=now() WHERE build_id=?", view.StatusComplete, build.BuildId)
		return err
	})
}
