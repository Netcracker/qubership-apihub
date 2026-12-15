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
	AccessControl AccessControlConfig
}

type CipConfig struct {
	BaseUrl string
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

// AccessControlConfig describes the Access Control service that holds the ABAC rules of CIP chains.
type AccessControlConfig struct {
	// Idp is read from the environment only (ACCESS_CONTROL_IDP_* from the credentials Secret), never from config.yaml.
	Idp IdpConfig `mapstructure:"-"`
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
