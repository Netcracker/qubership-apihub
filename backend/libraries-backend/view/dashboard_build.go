package view

// DashboardTask is the pinned publication snapshot in build.metadata and config.json.
type DashboardTask struct {
	DashboardPublishReq
	Dependencies []string      `json:"dependencies"`
	Pairs        []ServicePair `json:"pairs"`
}

type ClassUsage map[string][]string

type ServicePair struct {
	Id              string        `json:"id"`
	DashboardId     string        `json:"dashboardId"`
	Version         string        `json:"version"`
	PreviousVersion string        `json:"previousVersion"`
	Paths           [][]string    `json:"paths"`
	Libraries       []LibraryPair `json:"libraries"`
	// Empty maps or lists mean known empty results. Null means missing input.
	Usage         ClassUsage       `json:"usage"`
	PreviousUsage ClassUsage       `json:"previousUsage"`
	Changes       []FilteredChange `json:"changes"`
}

type LibraryPair struct {
	LibraryId       string           `json:"libraryId"`
	Version         string           `json:"version"`
	PreviousVersion string           `json:"previousVersion"`
	GroupId         string           `json:"groupId"`
	ArtifactId      string           `json:"artifactId"`
	Classes         []InventoryClass `json:"classes"`
	PreviousClasses []InventoryClass `json:"previousClasses"`
	Changes         []ApiChange      `json:"changes"`
}

type InventoryClass struct {
	ClassId string    `json:"classId"`
	Kind    ClassKind `json:"kind"`
}

type FilteredChange struct {
	LibraryId string    `json:"libraryId"`
	Change    ApiChange `json:"change"`
	UsedBy    []string  `json:"usedBy"`
}

type DashboardBuildReport struct {
	Usage ClassUsage          `json:"usage"`
	Pairs []ServicePairResult `json:"pairs"`
	Diffs []LibraryDiff       `json:"diffs"`
}

type ServicePairResult struct {
	Id      string           `json:"id"`
	Changes []FilteredChange `json:"changes"`
}

type LibraryDiff struct {
	LibraryId       string     `json:"libraryId"`
	Version         string     `json:"version"`
	PreviousVersion string     `json:"previousVersion"`
	Report          DiffReport `json:"report"`
}
