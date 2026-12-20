package view

const (
	CipStatusIdle     = "idle"
	CipStatusRunning  = "running"
	CipStatusComplete = "complete"
	CipStatusError    = "error"
)

// CipCollectView is the last inbound CIP collect result plus its run status.
type CipCollectView struct {
	Status      string         `json:"status"`
	Error       string         `json:"error,omitempty"`
	CollectedAt string         `json:"collectedAt,omitempty"`
	Source      *CipSourceInfo `json:"source,omitempty"`
	Totals      map[string]int `json:"totals,omitempty"`
	Triggers    []CipTrigger   `json:"triggers"`
	Warnings    []string       `json:"warnings"`
}

type CipSourceInfo struct {
	BaseURL string `json:"baseUrl"`
	Realm   string `json:"realm"`
}

type CipAbac struct {
	ResourceType     string `json:"resourceType,omitempty"`
	ResourceString   string `json:"resourceString,omitempty"`
	Operation        string `json:"operation,omitempty"`
	ResourceDataType string `json:"resourceDataType,omitempty"`
}

type CipTrigger struct {
	ChainID                    string   `json:"chainId"`
	ChainName                  string   `json:"chainName"`
	Path                       string   `json:"path"`
	Methods                    []string `json:"methods"`
	AccessControl              string   `json:"accessControl"`
	AbacResource               *string  `json:"abacResource,omitempty"`
	Abac                       *CipAbac `json:"abac,omitempty"`
	Roles                      []string `json:"roles"`
	Folder                     string   `json:"folder,omitempty"`
	IntegrationOperationPath   *string  `json:"integrationOperationPath,omitempty"`
	IntegrationSpecificationID *string  `json:"integrationSpecificationId,omitempty"`
	ExternalRoute              bool     `json:"externalRoute"`
	PrivateRoute               bool     `json:"privateRoute"`
	GatewayExposure            *CipGatewayExposure `json:"gatewayExposure,omitempty"`
}

// CipGatewayExposure lists Control Plane gateway routes that publish the trigger path.
type CipGatewayExposure struct {
	Matches []CipGatewayExposureMatch `json:"matches"`
}

// CipGatewayExposureMatch identifies one publishing gateway route.
type CipGatewayExposureMatch struct {
	Gateway string `json:"gateway"`
	RouteID string `json:"routeId"`
}
