package config

type Config struct {
	Database            DatabaseConfig
	TechnicalParameters TechnicalParameters
	Security            SecurityConfig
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

type SecurityConfig struct {
	AllowedOrigins      []string
	ShowDebugInResponse bool
}
