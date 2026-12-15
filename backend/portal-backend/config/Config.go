package config

import (
	"encoding/base64"
	"fmt"

	"github.com/Netcracker/qubership-apihub/backend/portal-backend/view"

	"github.com/Netcracker/qubership-apihub/backend/portal-backend/security/idp"
)

type Config struct {
	Database             DatabaseConfig
	Dbaas                DbaasConfig
	Security             SecurityConfig
	ZeroDayConfiguration ZeroDayConfig
	TechnicalParameters  TechnicalParameters
	BusinessParameters   BusinessParameters
	Monitoring           MonitoringConfig
	S3Storage            S3Config
	Olric                OlricConfig
	Cleanup              CleanupConfig
	Extensions           []view.Extension
	Ai                   AIConfig
	FeatureFlags         FeatureFlagsConfig
}

// DbaasConfig controls the integration with the DBaaS operator. When Enabled is true, the database
// connection settings are read from the Secret created for the DatabaseSecretClaim.
type DbaasConfig struct {
	Enabled bool
	// SecretDir is the directory where that Secret is mounted. Falls back to the env DBAAS_SECRET_DIR.
	SecretDir string
}

type DatabaseConfig struct {
	Host     string `validate:"required"`
	Port     int    `validate:"required"`
	Name     string `validate:"required"`
	Username string `validate:"required"`
	Password string `validate:"required" sensitive:"true"`
}

type SecurityConfig struct {
	ProductionMode            bool
	ShowDebugInResponse       bool
	Jwt                       JwtConfig
	ApihubExternalUrl         string `validate:"required"`
	AllowedHostsForProxy      []string
	AllowedOrigins            []string
	AutoLogin                 bool
	LegacySaml                bool
	ExternalIdentityProviders []ExternalIdentityProviderConfig `validate:"dive"`
	Ldap                      LdapConfig
}

type JwtConfig struct {
	PrivateKey              Base64DecodedString `validate:"required,min=1" sensitive:"true"`
	AccessTokenDurationSec  int                 `validate:"gt=600"`
	RefreshTokenDurationSec int                 `validate:"gtfield=AccessTokenDurationSec"`
}

type ExternalIdentityProviderConfig struct {
	Id                string `validate:"required"`
	DisplayName       string
	ImageSvg          string
	Protocol          idp.AuthProtocol `validate:"required,oneof=SAML OIDC"`
	SamlConfiguration *SamlConfig      `validate:"required_if=Protocol SAML"`
	OidcConfiguration *OidcConfig      `validate:"required_if=Protocol OIDC"`
}

type SamlConfig struct {
	MetadataUrl string `validate:"required"`
	Certificate string `validate:"required" sensitive:"true"`
	PrivateKey  string `validate:"required" sensitive:"true"`
}

type OidcConfig struct {
	ProviderUrl  string `validate:"required"`
	ClientId     string `validate:"required"`
	ClientSecret string `validate:"required" sensitive:"true"`
}

type LdapConfig struct {
	Server           string
	User             string
	Password         string `sensitive:"true"`
	BaseDN           string
	OrganizationUnit string
	SearchBase       string
}

type ZeroDayConfig struct {
	AccessToken   string `validate:"required,min=30" sensitive:"true"`
	AdminEmail    string `validate:"required"`
	AdminPassword string `validate:"required" sensitive:"true"`
}

type TechnicalParameters struct {
	InstanceId                   string
	BasePath                     string
	BackendVersion               string
	ListenAddress                string `validate:"required"`
	MetricsGetterSchedule        string
	ApiSpecDirectory             string
	MigrationLockMaxWaitMinutes  int
	EphemeralFileDirectory       string
	RequestTimeoutSec            int `validate:"gte=0,lte=590"` // The upper bound must stay < 600s nginx generic tier so the app's own error response wins. 0 disables the timeout.
	TransitionMoveTimeoutMinutes int `validate:"gt=0"`
}

type BusinessParameters struct {
	ExternalLinks                 []string
	DefaultWorkspaceId            string
	ReleaseVersionPattern         string
	PublishArchiveSizeLimitMb     int    `validate:"gt=0,lte=8796093022207"` //validation was added based on security scan results to avoid integer overflow, 8796093022207 * 1048576 is safely below MaxInt64
	PublishFileSizeLimitMb        int    `validate:"gt=0,lte=8796093022207"` //validation was added based on security scan results to avoid integer overflow, 8796093022207 * 1048576 is safely below MaxInt64
	TemplateSizeLimitMb           int    `validate:"gt=0,lte=8796093022207"` //validation was added based on security scan results to avoid integer overflow, 8796093022207 * 1048576 is safely below MaxInt64
	ShareabilityReportSizeLimitMb int    `validate:"gt=0,lte=8796093022207"` //validation was added based on security scan results to avoid integer overflow, 8796093022207 * 1048576 is safely below MaxInt64
	SystemNotification            string //TODO: replace with db impl
	FailBuildOnBrokenRefs         bool
	EphemeralFileMaxSizeMb        int `validate:"gt=0,lte=8796093022207"` //validation was added based on security scan results to avoid integer overflow, 8796093022207 * 1048576 is safely below MaxInt64
	EphemeralFileTTLMinutes       int `validate:"gt=0"`
}

type MonitoringConfig struct {
	Enabled bool `validate:"required_if=OTel.Enabled true"` // OTLP export reads the application metrics that are registered only when monitoring is enabled
	OTel    OTelMetricsConfig
}

type OTelMetricsConfig struct {
	Enabled           bool
	ServerUrl         string `validate:"required_if=Enabled true,omitempty,url"`
	MetricsPath       string `validate:"required,startswith=/"`
	Token             string `sensitive:"true"`
	Namespace         string
	ExportIntervalSec int      `validate:"gt=0,lte=86400"` // 86400 = one day; a longer interval would leave gauges stale for over a day
	TimeoutSec        int      `validate:"gt=0,lte=3600"`  // 3600 = one hour; an OTLP request that takes longer is not going to succeed
	MetricPrefixes    []string `validate:"min=1,dive,required"`
}

type S3Config struct {
	Enabled              bool
	Url                  string
	Username             string
	Password             string `sensitive:"true"`
	Crt                  string
	BucketName           string
	StoreOnlyBuildResult bool
	MigrationTimeouts    S3MigrationTimeoutsConfig
}

type S3MigrationTimeoutsConfig struct {
	// Upper bounds keep the seconds-to-Duration conversion from overflowing into a negative deadline.
	S3OperationSec       int `validate:"gt=0,lte=86400"`
	DatabaseOperationSec int `validate:"gt=0,lte=86400"`
	BulkDeleteMinutes    int `validate:"gt=0,lte=1440"`
}

type OlricConfig struct {
	DiscoveryMode string
	ReplicaCount  int
	Namespace     string
	// BindPort and MemberlistPort are the local-mode Olric ports; if busy, a random free port
	// is used instead. Override to run multiple local instances of the service side by side
	// (e.g. for manual testing).
	BindPort       int
	MemberlistPort int
}

type CleanupConfig struct {
	Revisions         RevisionsCleanupConfig
	Comparisons       ComparisonsCleanupConfig
	SoftDeletedData   SoftDeletedDataCleanupConfig
	UnreferencedData  UnreferencedDataCleanupConfig
	MaintenanceVacuum MaintenanceVacuumCleanupConfig
	Builds            BuildsCleanupConfig
	EphemeralFiles    EphemeralFilesCleanupConfig
}

type EphemeralFilesCleanupConfig struct {
	Schedule string
}

type AIConfig struct {
	MCP  MCPConfig
	Chat ChatConfig
}

type MCPConfig struct {
	Workspace string
}

// ChatConfig holds AI chat settings (LLM client config and retention policy).
// Ephemeral file settings (directory, TTL, max size) moved to TechnicalParameters and BusinessParameters.
// Ephemeral file cleanup schedule moved to CleanupConfig.EphemeralFiles.
type ChatConfig struct {
	OpenAI                  OpenAIConfig
	Enabled                 bool
	RetentionDays           int `validate:"gt=0"`
	PinnedForeverCount      int `validate:"gte=0"`
	CompactAtContextPercent int `validate:"gt=0,lt=100"`
	CleanupSchedule         string
}

type OpenAIConfig struct {
	ApiKey          string `sensitive:"true"`
	Model           string
	ProxyURL        string  // Optional base URL for OpenAI API requests (replaces https://api.openai.com/v1); Example: "https://llmproxy.example.com" or "https://llmproxy.example.com/v1"
	Temperature     float64 // Controls randomness of the model's output. Range: 0.0 to 2.0. Lower values = more focused, higher values = more random. Default: 1.0
	ReasoningEffort string  // Controls depth of reasoning for reasoning models (gpt-5, o-series). Values: "minimal", "low", "medium", "high". Default: "medium"
	Verbosity       string  // Controls verbosity and detail level of the model's response. Values: "low", "medium", "high". Default: "medium"
}

type RevisionsCleanupConfig struct {
	Schedule               string
	DeleteLastRevision     bool
	DeleteReleaseRevisions bool
	TTLDays                int
}

type ComparisonsCleanupConfig struct {
	Schedule       string
	TimeoutMinutes int `validate:"gt=0"`
	TTLDays        int
}

type SoftDeletedDataCleanupConfig struct {
	Schedule       string
	TimeoutMinutes int `validate:"gt=0"`
	TTLDays        int
}

type UnreferencedDataCleanupConfig struct {
	Schedule       string
	TimeoutMinutes int `validate:"gt=0"`
}

type BuildsCleanupConfig struct {
	Schedule       string
	TimeoutMinutes int `validate:"gt=0"`
	ExpiredS3Files ExpiredS3FilesCleanupConfig
}

type MaintenanceVacuumCleanupConfig struct {
	Schedule       string
	TimeoutMinutes int `validate:"gt=0"`
}

type ExpiredS3FilesCleanupConfig struct {
	TimeoutMinutes int `validate:"gt=0"`
}

type FeatureFlagsConfig struct {
	UseV3Search                     bool
	PreviousVersionStatusValidation bool
}

type Base64DecodedString []byte

func (d *Base64DecodedString) UnmarshalText(text []byte) error {
	decoded, err := base64.StdEncoding.DecodeString(string(text))
	if err != nil {
		return fmt.Errorf("can't decode base64 string. Error - %w", err)
	}
	*d = decoded
	return nil
}
