package config

type Config struct {
	TechnicalParameters TechnicalParameters
	Security            SecurityConfig
}

type TechnicalParameters struct {
	BasePath      string
	ListenAddress string `validate:"required"`
	Version       string
	Apihub        ApihubConfig
	AgentUrl      string `validate:"required"`
	CloudName     string `validate:"required,slug_only_characters"`
	Namespace     string `validate:"required,slug_only_characters"`
	AgentName     string `validate:"slug_only_characters"`
	Cip           CipConfig
	Nifi          NifiConfig
	AccessControl AccessControlConfig
	ControlPlane  ControlPlaneConfig
}

// NifiConfig describes NiFi used by POST /api/v2/nifi/collect. The host comes from NIFI_HOST only.
type NifiConfig struct {
	// CaCertFile, TlsCertFile, and TlsKeyFile are paths to mounted PEM TLS material.
	CaCertFile            string
	TlsCertFile           string
	TlsKeyFile            string
	Insecure              bool
	ExcludedHosts         string
	ExcludedPathRegex     string
	RequestTimeoutSeconds int
}

type CipConfig struct {
	BaseUrl string
	// RolesBaseUrl is the host for POST /api/v1/cip/catalog/chains/roles when RolesViaEngine is true.
	// Example: https://cloud-integration-platform-engine-v1:8080
	RolesBaseUrl string
	// RolesViaEngine sends the roles catalog call to RolesBaseUrl instead of BaseUrl.
	RolesViaEngine bool
	// Idp is read from the environment only (CIP_IDP_* from the credentials Secret), never from config.yaml.
	Idp                   IdpConfig `mapstructure:"-"`
	Insecure              bool
	CollectWorkers        int
	RequestTimeoutSeconds int
}

// IdpConfig is an identity provider URL and the credentials of its Keycloak password grant.
type IdpConfig struct {
	Url      string
	Username string `sensitive:"true"`
	Password string `sensitive:"true"`
	Realm    string
	ClientId string
}

// ControlPlaneConfig describes the Control Plane gateway used to read route-configs during CIP collect.
type ControlPlaneConfig struct {
	// BaseUrl is the gateway host for GET .../routes/route-configs. Env CONTROL_PLANE_BASE_URL overrides it.
	BaseUrl string
	// Idp is read from the environment only (CONTROL_PLANE_IDP_* from the credentials Secret).
	Idp                   IdpConfig `mapstructure:"-"`
	Insecure              bool
	RequestTimeoutSeconds int
}

// AccessControlConfig describes the Access Control service that holds the ABAC rules of CIP chains.
type AccessControlConfig struct {
	// Idp is read from the environment only (ACCESS_CONTROL_IDP_* from the credentials Secret), never from config.yaml.
	Idp IdpConfig `mapstructure:"-"`
	// ApiBaseUrl is the host for GET /access/v1/config/export and domain policies when ApiViaService is true.
	ApiBaseUrl string
	// ApiViaService sends Access Control REST calls to ApiBaseUrl; the token still uses Idp.
	ApiViaService bool
	// TenantId is optional: ACCESS_CONTROL_TENANT_ID from the credentials Secret overrides this file
	// field; otherwise the tenant-id claim of the token is used.
	TenantId string
}

type ApihubConfig struct {
	URL         string `validate:"required"`
	AccessToken string `validate:"required" sensitive:"true"`
}

type SecurityConfig struct {
	AllowedOrigins      []string
	ShowDebugInResponse bool
}
