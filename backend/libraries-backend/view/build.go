package view

// BuildStatus is the lifecycle of a queued build. StatusNotStarted is internal to the queue: the worker
// only ever reports running, complete, or error.
type BuildStatus string

const (
	StatusNotStarted BuildStatus = "none"
	StatusRunning    BuildStatus = "running"
	StatusComplete   BuildStatus = "complete"
	StatusError      BuildStatus = "error"
)

// ValidWorkerStatus reports whether the worker is allowed to post this status.
func (s BuildStatus) ValidWorkerStatus() bool {
	switch s {
	case StatusRunning, StatusComplete, StatusError:
		return true
	}
	return false
}

type BuildType string

const (
	// BuildTypeImport imports one library version: the worker inventories the version and, when the
	// metadata names a previous version, compares the two in the same build.
	BuildTypePublishDashboard  BuildType = "publish-dashboard"
	BuildTypeImport            BuildType = "import"
	BuildTypeJavaUpgradeImpact BuildType = "java-upgrade-impact"
)

// JavaBuildConfig is the config.json the task ZIP carries to java-task-consumer. The field names are the
// worker's contract; see backend/java-task-consumer/docs/backend-api.md.
type JavaBuildConfig struct {
	BuildId     string                 `json:"buildId"`
	LibraryId   string                 `json:"libraryId,omitempty"`
	DashboardId string                 `json:"dashboardId,omitempty"`
	BuildType   BuildType              `json:"buildType"`
	Metadata    map[string]interface{} `json:"metadata,omitempty"`
}

// Metadata keys of an import task. The worker reads the coordinates and previousVersion. Labels and the
// version status stay in this service and are copied onto the version when the build completes.
const (
	BuildMetadataGroupId         = "groupId"
	BuildMetadataArtifactId      = "artifactId"
	BuildMetadataVersion         = "version"
	BuildMetadataVersionStatus   = "status"
	BuildMetadataPreviousVersion = "previousVersion"
	BuildMetadataLabels          = "labels"
)

// Entries of the result ZIP of an import build.
const (
	// ResultReportEntry is the API report of the imported version, which carries its inventory.
	ResultReportEntry = "report.json"
	// ResultDiffEntry is the diff against the previous version. It is present only when the build
	// metadata names a previous version.
	ResultDiffEntry = "diff.json"
)

// BuildStatusResponse is what a caller polls after starting an import.
type BuildStatusResponse struct {
	BuildId     string      `json:"buildId"`
	BuildType   BuildType   `json:"buildType"`
	LibraryId   string      `json:"libraryId,omitempty"`
	DashboardId string      `json:"dashboardId,omitempty"`
	Version     string      `json:"version"`
	Status      BuildStatus `json:"status"`
	// Message is the build error when Status is error, and empty otherwise.
	Message string `json:"message"`
}
