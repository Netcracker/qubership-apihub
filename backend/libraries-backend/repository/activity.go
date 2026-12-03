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
	// List returns events newest first. applyScope limits the rows to libraries the caller may read.
	// A query for one library passes applyScope false: the caller already checked read on that library.
	List(ctx context.Context, userId string, scope view.LibraryReadScope, applyScope bool, req view.ActivityHistoryReq) ([]entity.EnrichedActivityEntity, error)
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

func (a activityRepositoryImpl) List(ctx context.Context, userId string, scope view.LibraryReadScope, applyScope bool, req view.ActivityHistoryReq) ([]entity.EnrichedActivityEntity, error) {
	result := make([]entity.EnrichedActivityEntity, 0)
	query := a.cp.GetConnection().ModelContext(ctx, &result).
		ColumnExpr("at.*").
		ColumnExpr("library.name AS library_name").
		Join("inner join library on library.id = at.library_id")

	if applyScope {
		if clause, args := ReadableLibraryClause(scope); clause != "" {
			query = query.Where(clause, args...)
		}
	}
	if req.LibraryId != "" {
		query = query.Where("at.library_id = ?", req.LibraryId)
	}
	if req.OnlyFavorite {
		query = query.Join("inner join favorite_libraries as fav on fav.library_id = at.library_id and fav.user_id = ?", userId)
	}
	if len(req.Types) > 0 {
		query = query.Where("at.event_type = any(?)", pg.Array(req.Types))
	}
	if req.TextFilter != "" {
		textFilter := "%" + utils.LikeEscaped(strings.ToLower(req.TextFilter)) + "%"
		query = query.WhereGroup(func(q *pg.Query) (*pg.Query, error) {
			return q.WhereOr("lower(library.name) like ?", textFilter).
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
