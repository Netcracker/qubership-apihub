package entity

import (
	"time"

	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/view"
)

type DashboardVersionEntity struct {
	tableName       struct{} `pg:"dashboard_version,alias:dv"`
	DashboardId     string   `pg:"dashboard_id,pk"`
	Version         string   `pg:"version,pk"`
	Revision        int      `pg:"revision,pk"`
	PreviousVersion string
	Status          view.VersionStatus
	Labels          []string `pg:",array"`
	Jdeps           *string
	Dependencies    []string `pg:",array"`
	BuildId         string
	CreatedAt       time.Time
	CreatedBy       string
	DeletedAt       *time.Time
	DeletedBy       string
}

func (v DashboardVersionEntity) Exact() string {
	return view.PinnedVersion(v.Version, v.Revision)
}

func MakeDashboardVersionView(v DashboardVersionEntity) view.DashboardVersion {
	return view.DashboardVersion{DashboardId: v.DashboardId, Version: v.Exact(), Revision: v.Revision,
		PreviousVersion: v.PreviousVersion, Status: v.Status, Labels: v.Labels, CreatedAt: v.CreatedAt,
		CreatedBy: v.CreatedBy, BuildId: v.BuildId}
}

type DashboardNode struct {
	DashboardId string
	Version     string
	References  []view.VersionReference
	Usage       view.ClassUsage
}

type DashboardReferenceEntity struct {
	tableName        struct{} `pg:"dashboard_reference"`
	DashboardId      string
	Version          string
	Revision         int
	CatalogItemId    string
	ReferenceVersion string
	Ordinal          int `pg:",use_zero"`
}

type DashboardUsageEntity struct {
	tableName   struct{} `pg:"dashboard_class_usage"`
	DashboardId string
	Version     string
	Revision    int
	ClassId     string
	UsedBy      []string `pg:",array"`
}

type DashboardComparisonReferenceEntity struct {
	tableName                struct{} `pg:"dashboard_comparison_reference"`
	ComparisonId             string
	PairId                   string
	DashboardId              string
	DashboardVersion         string `pg:",use_zero"`
	PreviousDashboardVersion string `pg:",use_zero"`
	LibraryId                string
	Version                  string         `pg:",use_zero"`
	PreviousVersion          string         `pg:",use_zero"`
	Paths                    [][]string     `pg:",type:jsonb"`
	ChangeCounts             map[string]int `pg:",type:jsonb"`
}

func MakeDashboardSourceView(r DashboardComparisonReferenceEntity) view.DashboardSource {
	return view.DashboardSource{DashboardId: r.DashboardId, DashboardVersion: r.DashboardVersion,
		PreviousDashboardVersion: r.PreviousDashboardVersion, LibraryId: r.LibraryId, Version: r.Version,
		PreviousVersion: r.PreviousVersion, Paths: r.Paths}
}

type DashboardChangeEntity struct {
	tableName    struct{} `pg:"dashboard_version_changes"`
	ComparisonId string
	PairId       string
	LibraryId    string
	ChangeId     string
	ClassId      string
	Change       view.ApiChange `pg:",type:jsonb"`
	UsedBy       []string       `pg:",array"`
}
