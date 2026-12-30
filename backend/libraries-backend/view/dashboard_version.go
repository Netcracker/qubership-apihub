package view

import (
	"fmt"
	"strconv"
	"strings"
	"time"
)

// A bare name selects the latest active revision. Persisted dashboard references always include a revision.
func SplitDashboardVersion(value string) (string, int, bool) {
	name, suffix, pinned := strings.Cut(value, "@")
	if name == "" || strings.TrimSpace(name) != name {
		return "", 0, false
	}
	if !pinned {
		return name, 0, true
	}
	n, err := strconv.ParseInt(suffix, 10, 32)
	if err != nil || n <= 0 || strconv.FormatInt(n, 10) != suffix {
		return "", 0, false
	}
	return name, int(n), true
}

func PinnedVersion(name string, revision int) string {
	return fmt.Sprintf("%s@%d", name, revision)
}

type VersionReference struct {
	LibraryId   string `json:"libraryId,omitempty"`
	DashboardId string `json:"dashboardId,omitempty"`
	Version     string `json:"version"`
}

func (r VersionReference) ItemId() string {
	if r.LibraryId != "" {
		return r.LibraryId
	}
	return r.DashboardId
}

type ReferenceTree struct {
	VersionReference
	References []ReferenceTree `json:"references,omitempty"`
}

type DashboardPublishReq struct {
	Version         string             `json:"version"`
	PreviousVersion string             `json:"previousVersion,omitempty"`
	Status          VersionStatus      `json:"status"`
	Labels          []string           `json:"labels,omitempty"`
	Jdeps           *string            `json:"jdeps,omitempty"`
	References      []VersionReference `json:"references"`
}

type DashboardVersion struct {
	DashboardId     string        `json:"dashboardId"`
	Version         string        `json:"version"`
	Revision        int           `json:"revision"`
	PreviousVersion string        `json:"previousVersion,omitempty"`
	Status          VersionStatus `json:"status"`
	Labels          []string      `json:"labels,omitempty"`
	CreatedAt       time.Time     `json:"createdAt"`
	CreatedBy       string        `json:"createdBy"`
	BuildId         string        `json:"buildId"`
}

type DashboardSource struct {
	DashboardId              string     `json:"dashboardId"`
	DashboardVersion         string     `json:"dashboardVersion,omitempty"`
	PreviousDashboardVersion string     `json:"previousDashboardVersion,omitempty"`
	LibraryId                string     `json:"libraryId"`
	Version                  string     `json:"version,omitempty"`
	PreviousVersion          string     `json:"previousVersion,omitempty"`
	Paths                    [][]string `json:"paths"`
}

type DashboardClass struct {
	LibraryClass
	DashboardSource
	UsedBy []string `json:"usedBy"`
}

type DashboardClassDetails struct {
	LibraryClassDetails
	DashboardSource
	UsedBy []string `json:"usedBy"`
}

type DashboardCounts struct {
	ChangeCounts     map[string]int `json:"changeCounts"`
	ChangeTypeCounts map[string]int `json:"changeTypeCounts"`
}

type DashboardComparison struct {
	DashboardId     string `json:"dashboardId"`
	Version         string `json:"version"`
	PreviousVersion string `json:"previousVersion"`
	ComparisonId    string `json:"comparisonId"`
	DashboardCounts
}

type DashboardComparisonReference struct {
	DashboardSource
	DashboardCounts
}

type DashboardChangedClass struct {
	DashboardSource
	ClassId      string         `json:"classId"`
	Kind         ClassKind      `json:"kind"`
	ChangeCounts map[string]int `json:"changeCounts"`
	UsedBy       []string       `json:"usedBy"`
}

type DashboardChange struct {
	DashboardSource
	Change
	UsedBy []string `json:"usedBy"`
}

type DashboardPage struct {
	Limit int
	Page  int
}
