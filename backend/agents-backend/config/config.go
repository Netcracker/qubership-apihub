package config

type Config struct {
	Database            DatabaseConfig
	Dbaas               DbaasConfig
	TechnicalParameters TechnicalParameters
	BusinessParameters  BusinessParameters
	Security            SecurityConfig
	Cleanup             CleanupConfig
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

type TechnicalParameters struct {
	BasePath         string
	ListenAddress    string `validate:"required"`
	Apihub           ApihubConfig
	ApiSpecDirectory string
}

type ApihubConfig struct {
	URL         string `validate:"required"`
	AccessToken string `validate:"required" sensitive:"true"`
}
type BusinessParameters struct {
	DefaultWorkspaceId string
}
type SecurityConfig struct {
	InsecureProxy       bool
	AllowedOrigins      []string
	ShowDebugInResponse bool
}

type CleanupConfig struct {
	Snapshots SnapshotsCleanupConfig
}

type SnapshotsCleanupConfig struct {
	Schedule string
	TTLDays  int `validate:"gte=0"`
}
