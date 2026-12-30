package nifi

// Artifact is the api-usage report plus collection metadata.
type Artifact struct {
	CollectedAt string         `json:"collectedAt"`
	Source      SourceInfo     `json:"source"`
	About       About          `json:"about"`
	Groups      []ProcessGroup `json:"groups"`
	Warnings    []string       `json:"warnings"`
}

// SourceInfo names the NiFi instance the report was read from.
type SourceInfo struct {
	BaseURL string `json:"baseUrl"`
	Version string `json:"version"`
}

// About is the /flow/about identity.
type About struct {
	Title   string `json:"title,omitempty"`
	Version string `json:"version"`
}

// ProcessGroup is one top-level process group and its inbound/outbound API entries.
type ProcessGroup struct {
	PgID     string  `json:"pgId"`
	PgName   string  `json:"pgName"`
	Inbound  []Entry `json:"inbound"`
	Outbound []Entry `json:"outbound"`
}

// PathStep is one nested process group on the way to a processor.
type PathStep struct {
	Name string `json:"name"`
	ID   string `json:"id"`
}

// Entry is one classified processor in the report.
type Entry struct {
	Type           string                 `json:"type"`
	ProcessorID    string                 `json:"processorId"`
	ProcessorName  string                 `json:"processorName"`
	ProcessorPath  []PathStep             `json:"processorPath"`
	AdditionalInfo map[string]interface{} `json:"additionalInfo"`
}
