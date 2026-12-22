package repository

import (
	"context"
	"fmt"
	"net/http"

	"github.com/Netcracker/qubership-apihub/backend/portal-backend/exception"

	"github.com/Netcracker/qubership-apihub/backend/portal-backend/db"
	"github.com/Netcracker/qubership-apihub/backend/portal-backend/entity"
	"github.com/Netcracker/qubership-apihub/backend/portal-backend/view"
	"github.com/go-pg/pg/v10"
)

type BuildRepository interface {
	StoreBuild(ctx context.Context, buildEntity entity.BuildEntity, sourceEntity entity.BuildSourceEntity, depends []entity.BuildDependencyEntity) error
	UpdateBuildStatus(ctx context.Context, buildId string, status view.BuildStatusEnum, details string) error
	FailBuild(ctx context.Context, buildId string, details string, notifications []entity.ErrorBuildNotificationEntity) error
	GetBuildNotifications(ctx context.Context, buildId string, filter view.NotificationsFilter) ([]entity.ErrorBuildNotificationEntity, error)
	GetBuild(ctx context.Context, buildId string) (*entity.BuildEntity, error)
	GetBuilds(ctx context.Context, buildIds []string) ([]entity.BuildEntity, error)
	GetBuildSrc(ctx context.Context, buildId string) (*entity.BuildSourceEntity, error)
	GetExtendedBuild(ctx context.Context, buildId string) (*entity.ExtendedBuildEntity, error)
	ListExtendedBuilds(ctx context.Context, filter ExtendedBuildFilter) ([]entity.ExtendedBuildEntity, error)
	GetBuildDependencies(ctx context.Context, buildIds []string) ([]entity.BuildDependencyEntity, error)

	FindAndTakeFreeBuild(ctx context.Context, builderId string) (*entity.BuildEntity, error)

	GetBuildByChangelogSearchQuery(ctx context.Context, searchQuery entity.ChangelogBuildSearchQueryEntity) (*entity.BuildEntity, error)
	GetBuildByDocumentGroupSearchQuery(ctx context.Context, searchQuery entity.DocumentGroupBuildSearchQueryEntity) (*entity.BuildEntity, error)

	UpdateBuildSourceConfig(ctx context.Context, buildId string, config map[string]interface{}) error
}

type ExtendedBuildFilter struct {
	PackageId string
	Version   string
	BuildIds  []string
	Offset    int
	Limit     int
}

func NewBuildRepositoryPG(cp db.ConnectionProvider) (BuildRepository, error) {
	return &buildRepositoryImpl{cp: cp}, nil
}

type buildRepositoryImpl struct {
	cp db.ConnectionProvider
}

func (b buildRepositoryImpl) GetBuild(ctx context.Context, buildId string) (*entity.BuildEntity, error) {
	result := new(entity.BuildEntity)
	err := b.cp.GetConnection().WithContext(ctx).Model(result).
		Where("build_id = ?", buildId).
		First()
	if err != nil {
		if err == pg.ErrNoRows {
			return nil, nil
		}
		return nil, err
	}
	return result, nil
}

func (b buildRepositoryImpl) GetBuilds(ctx context.Context, buildIds []string) ([]entity.BuildEntity, error) {
	var result []entity.BuildEntity
	if len(buildIds) == 0 {
		return nil, nil
	}
	err := b.cp.GetConnection().WithContext(ctx).Model(&result).
		Where("build_id in (?)", pg.In(buildIds)).
		Select()
	if err != nil {
		if err == pg.ErrNoRows {
			return nil, nil
		}
		return nil, err
	}
	return result, nil
}

func (b buildRepositoryImpl) GetBuildSrc(ctx context.Context, buildId string) (*entity.BuildSourceEntity, error) {
	result := new(entity.BuildSourceEntity)
	err := b.cp.GetConnection().WithContext(ctx).Model(result).
		Where("build_id = ?", buildId).
		First()
	if err != nil {
		if err == pg.ErrNoRows {
			return nil, nil
		}
		return nil, err
	}
	return result, nil
}

func (b buildRepositoryImpl) GetExtendedBuild(ctx context.Context, buildId string) (*entity.ExtendedBuildEntity, error) {
	builds, err := b.ListExtendedBuilds(ctx, ExtendedBuildFilter{
		BuildIds: []string{buildId},
		Limit:    1,
	})
	if err != nil {
		return nil, err
	}
	if len(builds) == 0 {
		return nil, nil
	}
	return &builds[0], nil
}

func (b buildRepositoryImpl) ListExtendedBuilds(ctx context.Context, filter ExtendedBuildFilter) ([]entity.ExtendedBuildEntity, error) {
	var result []entity.ExtendedBuildEntity
	query := b.cp.GetConnection().WithContext(ctx).Model(&result).
		ColumnExpr("b.build_id").
		ColumnExpr("b.status").
		ColumnExpr("b.details").
		ColumnExpr("b.client_build").
		ColumnExpr("b.package_id").
		ColumnExpr("b.version").
		ColumnExpr("b.created_at").
		ColumnExpr("b.last_active").
		ColumnExpr("b.created_by").
		ColumnExpr("b.started_at").
		ColumnExpr("b.restart_count").
		ColumnExpr("b.builder_id").
		ColumnExpr("b.priority").
		ColumnExpr("b.metadata").
		ColumnExpr("bs.config").
		Join("JOIN build_src AS bs ON bs.build_id = b.build_id")

	if filter.PackageId != "" {
		query.Where("b.package_id = ?", filter.PackageId)
	}
	if filter.Version != "" {
		query.Where("b.version = ?", filter.Version)
	}
	if len(filter.BuildIds) > 0 {
		query.Where("b.build_id in (?)", pg.In(filter.BuildIds))
	}
	if filter.Limit > 0 {
		query.Limit(filter.Limit)
	}
	if filter.Offset > 0 {
		query.Offset(filter.Offset)
	}

	err := query.OrderExpr("b.created_at DESC").Select()
	if err != nil {
		if err == pg.ErrNoRows {
			return nil, nil
		}
		return nil, err
	}
	return result, nil
}

func (b buildRepositoryImpl) GetBuildDependencies(ctx context.Context, buildIds []string) ([]entity.BuildDependencyEntity, error) {
	var result []entity.BuildDependencyEntity
	if len(buildIds) == 0 {
		return nil, nil
	}
	err := b.cp.GetConnection().WithContext(ctx).Model(&result).
		Where("build_id in (?)", pg.In(buildIds)).
		Select()
	if err != nil {
		if err == pg.ErrNoRows {
			return nil, nil
		}
		return nil, err
	}
	return result, nil
}

func (b buildRepositoryImpl) StoreBuild(ctx context.Context, buildEntity entity.BuildEntity, sourceEntity entity.BuildSourceEntity, depends []entity.BuildDependencyEntity) error {
	return b.cp.GetConnection().RunInTransaction(ctx, func(tx *pg.Tx) error {
		_, err := tx.Model(&buildEntity).Insert()
		if err != nil {
			return fmt.Errorf("failed to insert build entity %+v with error %w", buildEntity, err)
		}

		_, err = tx.Model(&sourceEntity).Insert()
		if err != nil {
			sourceEntity.Source = nil // do not print binary data
			return fmt.Errorf("failed to insert build source entity %+v with error %w", sourceEntity, err)
		}

		for _, dEnt := range depends {
			_, err = tx.Model(&dEnt).Insert()
			if err != nil {
				return fmt.Errorf("failed to insert build depends entity %+v with error %w", dEnt, err)
			}
		}
		return nil
	})
}

const getBuildWithLock = "select * from build where build_id = ? limit 1 for no key update"

func (b buildRepositoryImpl) UpdateBuildStatus(ctx context.Context, buildId string, status view.BuildStatusEnum, details string) error {
	return b.cp.GetConnection().RunInTransaction(ctx, func(tx *pg.Tx) error {
		_, err := updateBuildStatusTx(tx, buildId, status, details)
		return err
	})
}

func (b buildRepositoryImpl) FailBuild(ctx context.Context, buildId string, details string, notifications []entity.ErrorBuildNotificationEntity) error {
	return b.cp.GetConnection().RunInTransaction(ctx, func(tx *pg.Tx) error {
		ent, err := updateBuildStatusTx(tx, buildId, view.StatusError, details)
		if err != nil {
			return err
		}
		if len(notifications) == 0 {
			return nil
		}
		_, err = tx.Model(&notifications).Insert()
		if err != nil {
			return fmt.Errorf("failed to insert notifications of build %s: %w", buildId, err)
		}
		metadata := entity.Metadata(ent.Metadata)
		if metadata == nil {
			metadata = entity.Metadata{}
		}
		metadata.SetHasNotifications(true)
		_, err = tx.Model(ent).Where("build_id = ?", buildId).Set("metadata = ?", metadata).Update()
		if err != nil {
			return fmt.Errorf("failed to update metadata of build %s: %w", buildId, err)
		}
		return nil
	})
}

func updateBuildStatusTx(tx *pg.Tx, buildId string, status view.BuildStatusEnum, details string) (*entity.BuildEntity, error) {
	var ents []entity.BuildEntity
	_, err := tx.Query(&ents, getBuildWithLock, buildId)
	if err != nil {
		return nil, fmt.Errorf("failed to get build %s for status update: %w", buildId, err)
	}
	if len(ents) == 0 {
		return nil, fmt.Errorf("build with id = %s is not found for status update", buildId)
	}
	ent := &ents[0]

	buildStatus, err := view.BuildStatusFromString(ent.Status)
	if err != nil {
		return nil, fmt.Errorf("invalid status for buildId %s: %s", ent.BuildId, err)
	}
	if buildStatus == view.StatusComplete ||
		(buildStatus == view.StatusError && status != view.StatusError) {
		return nil, &exception.CustomError{
			Status:  http.StatusBadRequest,
			Code:    exception.BuildAlreadyFinished,
			Message: exception.BuildAlreadyFinishedMsg,
			Params:  map[string]interface{}{"buildId": buildId},
		}
	}
	//Append new error to existing one
	if buildStatus == view.StatusError && status == view.StatusError &&
		ent.RestartCount >= 2 && ent.Details != "" {
		details = fmt.Sprintf("%v: %v", ent.Details, details)
	}

	_, err = tx.Model(ent).
		Where("build_id = ?", buildId).
		Set("status = ?", status).
		Set("details = ?", details).
		Set("last_active = now()").
		Update()
	if err != nil {
		return nil, err
	}
	return ent, nil
}

func (b buildRepositoryImpl) GetBuildNotifications(ctx context.Context, buildId string, filter view.NotificationsFilter) ([]entity.ErrorBuildNotificationEntity, error) {
	ents := make([]entity.ErrorBuildNotificationEntity, 0)
	query := b.cp.GetConnection().WithContext(ctx).Model(&ents).
		Where("build_id = ?", buildId)
	if filter.DocumentId != "" {
		query.Where("document_id = ?", filter.DocumentId)
	} else if filter.EmptyDocumentId {
		query.Where("(document_id IS NULL OR document_id = '')")
	}
	if len(filter.Severities) > 0 {
		query.Where("severity in (?)", pg.In(filter.Severities))
	}
	if len(filter.Categories) > 0 {
		query.Where("category in (?)", pg.In(filter.Categories))
	}
	// severity is text and would sort error, hint, information, warning; the remaining columns make the order
	// total, which offset paging needs
	err := query.OrderExpr(`CASE severity WHEN 'error' THEN 0 WHEN 'warning' THEN 1 WHEN 'information' THEN 2 ELSE 3 END,
		category, message, document_id NULLS FIRST, id`).
		Limit(filter.Limit).Offset(filter.Offset).Select()
	if err != nil {
		if err == pg.ErrNoRows {
			return ents, nil
		}
		return nil, err
	}
	return ents, nil
}

const buildKeepaliveTimeoutSec = 600

var queryItemToBuild = fmt.Sprintf("select * from build b where "+
	"(b.status='none' or (b.status='%s' and b.last_active < (now() - interval '%d seconds'))) and "+
	"(b.build_id not in (select distinct build_id from build_depends where depend_id in (select build.build_id from build where status='%s' or status='%s'))) "+
	"order by b.priority DESC, b.created_at ASC limit 1 for no key update skip locked", view.StatusRunning, buildKeepaliveTimeoutSec, view.StatusNotStarted, view.StatusRunning)

func (b buildRepositoryImpl) FindAndTakeFreeBuild(ctx context.Context, builderId string) (*entity.BuildEntity, error) {
	var result *entity.BuildEntity
	var err error
	for {
		buildFailed := false
		err = b.cp.GetConnection().RunInTransaction(ctx, func(tx *pg.Tx) error {
			var ents []entity.BuildEntity

			_, err := tx.Query(&ents, queryItemToBuild)
			if err != nil {
				if err == pg.ErrNoRows {
					return nil
				}
				return fmt.Errorf("failed to find free build: %w", err)
			}
			if len(ents) > 0 {
				result = &ents[0]

				// we got build candidate
				if result.RestartCount >= 2 {
					query := tx.Model(result).
						Where("build_id = ?", result.BuildId).
						Set("status = ?", view.StatusError).
						Set("details = ?", fmt.Sprintf("Restart count exceeded limit. Details: %v", result.Details)).
						Set("last_active = now()")
					_, err := query.Update()
					if err != nil {
						return err
					}
					buildFailed = true
					return nil
				}

				// take free build
				isFirstRun := result.Status == string(view.StatusNotStarted)

				if !isFirstRun {
					result.RestartCount += 1
				}

				result.Status = string(view.StatusRunning)
				result.BuilderId = builderId
				// TODO: add optimistic lock as well?

				_, err = tx.Model(result).
					Set("status = ?status").
					Set("builder_id = ?builder_id").
					Set("restart_count = ?restart_count").
					Set("last_active = now()").
					Set("started_at = now()").
					Where("build_id = ?", result.BuildId).
					Update()
				if err != nil {
					return fmt.Errorf("unable to update build status during takeBuild: %w", err)
				}

				return nil
			}
			return nil
		})
		if buildFailed {
			continue
		}
		break
	}
	if err != nil {
		return nil, err
	}
	return result, nil
}

func (b buildRepositoryImpl) GetBuildByChangelogSearchQuery(ctx context.Context, searchQuery entity.ChangelogBuildSearchQueryEntity) (*entity.BuildEntity, error) {
	var ent entity.BuildEntity
	query := `
		with bs as (
			select  * from build_src
			where config->>'version' = ?version
				and config->>'packageId' = ?package_id
				and config->>'previousVersionPackageId' = ?previous_version_package_id
				and config->>'previousVersion' = ?previous_version
				and config->>'buildType' = ?build_type
				and (config->>'comparisonRevision')::int = ?comparison_revision
				and (config->>'comparisonPrevRevision')::int = ?comparison_prev_revision
		)
		select b.* from build as b, bs
		where b.build_id = bs.build_id
		order by created_at desc
		limit 1`
	_, err := b.cp.GetConnection().WithContext(ctx).Model(&searchQuery).QueryOne(&ent, query)
	if err != nil {
		if err == pg.ErrNoRows {
			return nil, nil
		}
		return nil, err
	}
	return &ent, nil
}

func (b buildRepositoryImpl) GetBuildByDocumentGroupSearchQuery(ctx context.Context, searchQuery entity.DocumentGroupBuildSearchQueryEntity) (*entity.BuildEntity, error) {
	var ent entity.BuildEntity
	query := `
		with bs as (
			select  * from build_src
			where config->>'version' = ?version
				and config->>'packageId' = ?package_id
				and config->>'buildType' = ?build_type
				and config->>'format' = ?format
				and config->>'apiType' = ?api_type
				and config->>'groupName' = ?group_name
				and config->>'groupType' = ?group_type
		)
		select b.* from build as b, bs
		where b.build_id = bs.build_id
		order by created_at desc
		limit 1`
	_, err := b.cp.GetConnection().WithContext(ctx).Model(&searchQuery).QueryOne(&ent, query)
	if err != nil {
		if err == pg.ErrNoRows {
			return nil, nil
		}
		return nil, err
	}
	return &ent, nil
}

func (b buildRepositoryImpl) UpdateBuildSourceConfig(ctx context.Context, buildId string, config map[string]interface{}) error {
	var ent entity.BuildSourceEntity
	_, err := b.cp.GetConnection().WithContext(ctx).Model(&ent).
		Where("build_id = ?", buildId).
		Set("config = ?", config).
		Update()
	if err != nil {
		return err
	}
	return nil
}
