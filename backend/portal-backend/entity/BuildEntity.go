package entity

import (
	"time"

	"github.com/Netcracker/qubership-apihub/backend/portal-backend/view"
)

type BuildEntity struct {
	tableName struct{} `pg:"build"`

	BuildId     string `pg:"build_id, pk, type:varchar"`
	Status      string `pg:"status, type:varchar"`
	Details     string `pg:"details, type:varchar"`
	ClientBuild bool   `pg:"client_build, type:boolean, use_zero"`

	PackageId string `pg:"package_id, type:varchar"`
	Version   string `pg:"version, type:varchar"`

	CreatedAt  *time.Time `pg:"created_at, type:timestamp without time zone, default:now()"`
	LastActive *time.Time `pg:"last_active, type:timestamp without time zone, default:now()"`
	CreatedBy  string     `pg:"created_by, type:varchar"`

	StartedAt *time.Time `pg:"started_at, type:timestamp without time zone"`

	RestartCount int `pg:"restart_count, type:integer, use_zero"`

	BuilderId string                 `pg:"builder_id, type:varchar"`
	Priority  int                    `pg:"priority, type:integer, use_zero"`
	Metadata  map[string]interface{} `pg:"metadata, type:jsonb"`
}

type BuildSourceEntity struct {
	tableName struct{} `pg:"build_src"`

	BuildId string                 `pg:"build_id, pk, type:varchar"`
	Source  []byte                 `pg:"source, type:bytea"`
	Config  map[string]interface{} `pg:"config, type:jsonb"`
}

type ExtendedBuildEntity struct {
	tableName struct{} `pg:"build, alias:b, discard_unknown_columns"`

	BuildId      string                 `pg:"build_id, type:varchar"`
	Status       string                 `pg:"status, type:varchar"`
	Details      string                 `pg:"details, type:varchar"`
	ClientBuild  bool                   `pg:"client_build, type:boolean, use_zero"`
	PackageId    string                 `pg:"package_id, type:varchar"`
	Version      string                 `pg:"version, type:varchar"`
	CreatedAt    *time.Time             `pg:"created_at, type:timestamp without time zone"`
	LastActive   *time.Time             `pg:"last_active, type:timestamp without time zone"`
	CreatedBy    string                 `pg:"created_by, type:varchar"`
	StartedAt    *time.Time             `pg:"started_at, type:timestamp without time zone"`
	RestartCount int                    `pg:"restart_count, type:integer, use_zero"`
	BuilderId    string                 `pg:"builder_id, type:varchar"`
	Priority     int                    `pg:"priority, type:integer, use_zero"`
	Metadata     map[string]interface{} `pg:"metadata, type:jsonb"`
	Config       map[string]interface{} `pg:"config, type:jsonb"`
}

type BuildDependencyEntity struct {
	tableName struct{} `pg:"build_depends"`

	BuildId  string `pg:"build_id, type:varchar"`
	DependId string `pg:"depend_id, type:varchar"`
}

type ChangelogBuildSearchQueryEntity struct {
	PackageId                string         `pg:"package_id, type:varchar, use_zero"`
	Version                  string         `pg:"version, type:varchar, use_zero"`
	PreviousVersionPackageId string         `pg:"previous_version_package_id, type:varchar, use_zero"`
	PreviousVersion          string         `pg:"previous_version, type:varchar, use_zero"`
	BuildType                view.BuildType `pg:"build_type, type:varchar, use_zero"`
	ComparisonRevision       int            `pg:"comparison_revision, type:integer, use_zero"`
	ComparisonPrevRevision   int            `pg:"comparison_prev_revision, type:integer, use_zero"`
}

type DocumentGroupBuildSearchQueryEntity struct {
	PackageId string                  `pg:"package_id, type:varchar, use_zero"`
	Version   string                  `pg:"version, type:varchar, use_zero"`
	BuildType view.BuildType          `pg:"build_type, type:varchar, use_zero"`
	Format    string                  `pg:"format, type:varchar, use_zero"`
	ApiType   string                  `pg:"api_type, type:varchar, use_zero"`
	GroupName string                  `pg:"group_name, type:varchar, use_zero"`
	GroupType view.OperationGroupType `pg:"group_type, type:varchar, use_zero"`
}

func MakeBuildView(buildEnt *BuildEntity) *view.BuildView {
	return &view.BuildView{
		PackageId:    buildEnt.PackageId,
		Version:      buildEnt.Version,
		BuildId:      buildEnt.BuildId,
		Status:       buildEnt.Status,
		Details:      buildEnt.Details,
		CreatedAt:    *buildEnt.CreatedAt,
		LastActive:   *buildEnt.LastActive,
		CreatedBy:    buildEnt.CreatedBy,
		RestartCount: buildEnt.RestartCount,
	}
}

func MakePublishStatusResponse(buildEnt *BuildEntity) view.PublishStatusResponse {
	metadata := Metadata(buildEnt.Metadata)
	return view.PublishStatusResponse{
		PublishId:          buildEnt.BuildId,
		Status:             buildEnt.Status,
		Message:            buildEnt.Details,
		HasErrors:          metadata.GetHasErrors(),
		ChangelogHasErrors: metadata.GetChangelogHasErrors(),
		HasNotifications:   metadata.GetHasNotifications(),
	}
}

func MakeExtendedBuildView(buildEnt *ExtendedBuildEntity) (*view.ExtendedBuild, error) {
	config, err := view.BuildConfigFromMap(buildEnt.Config, buildEnt.BuildId)
	if err != nil {
		return nil, err
	}
	return &view.ExtendedBuild{
		BuildId:      buildEnt.BuildId,
		Status:       buildEnt.Status,
		Details:      buildEnt.Details,
		ClientBuild:  buildEnt.ClientBuild,
		PackageId:    buildEnt.PackageId,
		Version:      buildEnt.Version,
		CreatedAt:    buildEnt.CreatedAt,
		LastActive:   buildEnt.LastActive,
		CreatedBy:    buildEnt.CreatedBy,
		StartedAt:    buildEnt.StartedAt,
		RestartCount: buildEnt.RestartCount,
		BuilderId:    buildEnt.BuilderId,
		Priority:     buildEnt.Priority,
		Metadata:     buildEnt.Metadata,
		Config:       *config,
	}, nil
}
