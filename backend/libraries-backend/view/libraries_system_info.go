package view

// LibrariesSystemInfo is returned by GET /api/v1/system/info.
type LibrariesSystemInfo struct {
	BackendVersion          string `json:"backendVersion"`
	JavaTaskConsumerVersion string `json:"javaTaskConsumerVersion,omitempty"`
}