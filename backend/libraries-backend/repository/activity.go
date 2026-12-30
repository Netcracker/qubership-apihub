package repository

import (
	"context"
	"strings"

	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/db"
	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/entity"
	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/utils"
	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/view"
	"github.com/go-pg/pg/v10"
)

type ActivityRepository interface {
	Create(ctx context.Context, ent *entity.ActivityEntity) error
	// List returns events newest first. applyScope limits the rows to items the caller may read.
	// A query for one item passes applyScope false: the caller already checked read on that item.
	List(ctx context.Context, userId string, scope view.CatalogReadScope, applyScope bool, req view.ActivityHistoryReq) ([]entity.EnrichedActivityEntity, error)
}

func NewActivityRepository(cp db.ConnectionProvider) ActivityRepository {
	return activityRepositoryImpl{cp: cp}
}

type activityRepositoryImpl struct {
	cp db.ConnectionProvider
}

func (a activityRepositoryImpl) Create(ctx context.Context, ent *entity.ActivityEntity) error {
	_, err := a.cp.GetConnection().ModelContext(ctx, ent).Insert()
	return err
}

func (a activityRepositoryImpl) List(ctx context.Context, userId string, scope view.CatalogReadScope, applyScope bool, req view.ActivityHistoryReq) ([]entity.EnrichedActivityEntity, error) {
	result := make([]entity.EnrichedActivityEntity, 0)
	query := a.cp.GetConnection().ModelContext(ctx, &result).
		ColumnExpr("at.*").
		ColumnExpr("catalog.name AS catalog_item_name, catalog.kind").
		Join("inner join catalog on catalog.id = at.catalog_item_id")

	if applyScope {
		if clause, args := ReadableCatalogClause(scope); clause != "" {
			query = query.Where(clause, args...)
		}
	}
	if req.CatalogItemId != "" {
		query = query.Where("at.catalog_item_id = ?", req.CatalogItemId)
	}
	if req.OnlyFavorite {
		query = query.Join("inner join catalog_item_favorite as fav on fav.catalog_item_id = at.catalog_item_id and fav.user_id = ?", userId)
	}
	if len(req.Types) > 0 {
		query = query.Where("at.event_type = any(?)", pg.Array(req.Types))
	}
	if req.TextFilter != "" {
		textFilter := "%" + utils.LikeEscaped(strings.ToLower(req.TextFilter)) + "%"
		query = query.WhereGroup(func(q *pg.Query) (*pg.Query, error) {
			return q.WhereOr("lower(catalog.name) like ?", textFilter).
				WhereOr("lower(at.user_name) like ?", textFilter), nil
		})
	}

	query = query.OrderExpr("at.date DESC").OrderExpr("at.id DESC")
	if req.Limit > 0 {
		query = query.Limit(req.Limit).Offset(req.Limit * req.Page)
	}

	err := query.Select()
	if err != nil && err != pg.ErrNoRows {
		return nil, err
	}
	return result, nil
}
