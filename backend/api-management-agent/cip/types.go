package cip

// Abac is the ABAC resource an ABAC trigger evaluates when the chain defines it.
type Abac struct {
	ResourceType     string `json:"resourceType,omitempty"`
	ResourceString   string `json:"resourceString,omitempty"`
	Operation        string `json:"operation,omitempty"`
	ResourceDataType string `json:"resourceDataType,omitempty"`
}

// GatewayExposure reports whether Control Plane publishes the trigger path on a gateway.
type GatewayExposure struct {
	State               string                  `json:"state"`
	Reason              string                  `json:"reason,omitempty"`
	ControlPlaneBaseURL string                  `json:"controlPlaneBaseUrl,omitempty"`
	Matches             []GatewayExposureMatch  `json:"matches,omitempty"`
}

// GatewayExposureMatch is one gateway route that publishes the trigger for a method.
type GatewayExposureMatch struct {
	Gateway   string   `json:"gateway"`
	RouteID   string   `json:"routeId"`
	MatchKind string   `json:"matchKind"`
	Stage     *string  `json:"stage,omitempty"`
	Methods   []string `json:"methods,omitempty"`
}

// Trigger is one http-trigger element of a chain.
type Trigger struct {
	ChainID                    string   `json:"chainId"`
	ChainName                  string   `json:"chainName"`
	ElementID                  string   `json:"elementId"`
	ElementName                string   `json:"elementName"`
	Path                       string   `json:"path"`
	Methods                    []string `json:"methods"`
	AccessControl              string   `json:"accessControl"`
	AbacResource               *string  `json:"abacResource,omitempty"`
	Abac                       *Abac    `json:"abac,omitempty"`
	Roles                      []string `json:"roles"`
	Folder                     string   `json:"folder,omitempty"`
	IntegrationOperationPath   *string  `json:"integrationOperationPath,omitempty"`
	IntegrationSpecificationID *string  `json:"integrationSpecificationId,omitempty"`
	ExternalRoute              bool     `json:"externalRoute"`
	PrivateRoute               bool     `json:"privateRoute"`
	UnsavedChanges             bool     `json:"unsavedChanges"`
	Deployed                   bool     `json:"deployed"`
	DeploymentStatus           []string `json:"deploymentStatus"`
	ModifiedWhen               int64    `json:"modifiedWhen,omitempty"`
	GatewayExposure            GatewayExposure `json:"gatewayExposure,omitempty"`
}

// SourceInfo records which CIP the artifact was read from.
type SourceInfo struct {
	BaseURL string `json:"baseUrl"`
	Realm   string `json:"realm"`
}

// Artifact is the inbound CIP collect result.
type Artifact struct {
	CollectedAt string         `json:"collectedAt"`
	Source      SourceInfo     `json:"source"`
	Totals      map[string]int `json:"totals"`
	Triggers    []Trigger      `json:"triggers"`
	Warnings    []string       `json:"warnings"`
}
