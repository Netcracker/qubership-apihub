package view

const (
	NiFiStatusIdle     = "idle"
	NiFiStatusRunning  = "running"
	NiFiStatusComplete = "complete"
	NiFiStatusError    = "error"
)

// NiFiCollectView is the last NiFi api-usage collect result plus its run status.
type NiFiCollectView struct {
	Status      string             `json:"status"`
	Error       string             `json:"error,omitempty"`
	CollectedAt string             `json:"collectedAt,omitempty"`
	Source      *NiFiSourceInfo    `json:"source,omitempty"`
	About       *NiFiAbout         `json:"about,omitempty"`
	Groups      []NiFiProcessGroup `json:"groups"`
	Warnings    []string           `json:"warnings"`
}

type NiFiSourceInfo struct {
	BaseURL string `json:"baseUrl"`
	Version string `json:"version"`
}

type NiFiAbout struct {
	Title   string `json:"title,omitempty"`
	Version string `json:"version"`
}

// NiFiProcessGroup matches api-usage.json group objects.
type NiFiProcessGroup struct {
	PgID     string      `json:"pgId"`
	PgName   string      `json:"pgName"`
	Inbound  []NiFiEntry `json:"inbound"`
	Outbound []NiFiEntry `json:"outbound"`
}

type NiFiEntry struct {
	Type           string                 `json:"type"`
	ProcessorID    string                 `json:"processorId"`
	ProcessorName  string                 `json:"processorName"`
	ProcessorPath  []NiFiPathStep         `json:"processorPath"`
	AdditionalInfo map[string]interface{} `json:"additionalInfo"`
}

type NiFiPathStep struct {
	Name string `json:"name"`
	ID   string `json:"id"`
}
