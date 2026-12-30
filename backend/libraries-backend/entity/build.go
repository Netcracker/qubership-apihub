package entity

import (
	"time"

	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/view"
)

type BuildEntity struct {
	tableName struct{} `pg:"build,alias:build"`

	BuildId       string                 `pg:"build_id,pk,type:varchar"`
	Status        string                 `pg:"status,type:varchar,notnull"`
	Details       string                 `pg:"details,type:varchar"`
	CatalogItemId string                 `pg:"catalog_item_id,type:varchar,notnull"`
	Version       string                 `pg:"version,type:varchar,notnull"`
	BuildType     string                 `pg:"build_type,type:varchar,notnull"`
	CreatedAt     time.Time              `pg:"created_at,type:timestamp without time zone,notnull"`
	LastActive    time.Time              `pg:"last_active,type:timestamp without time zone,notnull"`
	CreatedBy     string                 `pg:"created_by,type:varchar,notnull"`
	RestartCount  int                    `pg:"restart_count,type:integer,use_zero"`
	StartedAt     *time.Time             `pg:"started_at,type:timestamp without time zone"`
	BuilderId     string                 `pg:"builder_id,type:varchar"`
	Priority      int                    `pg:"priority,type:integer,use_zero"`
	Metadata      map[string]interface{} `pg:"metadata,type:jsonb"`
}

type BuildResultEntity struct {
	tableName struct{} `pg:"build_result,alias:build_result"`

	BuildId string `pg:"build_id,pk,type:varchar"`
	Data    []byte `pg:"data,type:bytea,notnull"`
}

func MakeBuildStatusView(ent BuildEntity) view.BuildStatusResponse {
	result := view.BuildStatusResponse{
		BuildId:   ent.BuildId,
		BuildType: view.BuildType(ent.BuildType),

		Version: ent.Version,
		Status:  view.BuildStatus(ent.Status),
		Message: ent.Details,
	}
	if result.BuildType == view.BuildTypePublishDashboard {
		result.DashboardId = ent.CatalogItemId
	} else {
		result.LibraryId = ent.CatalogItemId
	}
	return result
}
