package service

import (
	"fmt"
	"os"

	"time"

	"github.com/Netcracker/qubership-apihub/backend/api-management-agent/cip"
	"github.com/Netcracker/qubership-apihub/backend/api-management-agent/config"
	"github.com/Netcracker/qubership-apihub/backend/api-management-agent/utils"
	log "github.com/sirupsen/logrus"
	"github.com/spf13/viper"
)

type SystemInfoService interface {
	GetBackendVersion() string
	GetApihubUrl() string
	GetAgentUrl() string
	GetAccessToken() string
	GetCloudName() string
	GetAgentNamespace() string
	GetAgentName() string
	ShowDebugInResponse() bool
	GetBasePath() string
	GetListenAddress() string
	GetCipSettings() cip.Settings
}

func NewSystemInfoService() (SystemInfoService, error) {
	viper.SetConfigName("config")
	viper.SetConfigType("yaml")
	viper.AddConfigPath(getConfigFolder())
	setDefaults()
	if err := viper.ReadInConfig(); err != nil {
		return nil, fmt.Errorf("failed to read config file: %w", err)
	}
	var cfg config.Config
	if err := viper.Unmarshal(&cfg); err != nil {
		return nil, fmt.Errorf("failed to unmarshal config: %w", err)
	}
	overlayCipCredentials(&cfg)
	overlayAccessControlCredentials(&cfg)
	utils.PrintConfig(cfg)
	if err := utils.ValidateConfig(cfg); err != nil {
		return nil, err
	}
	return &systemInfoServiceImpl{config: cfg}, nil
}

func overlayCipCredentials(cfg *config.Config) {
	cipConfig := &cfg.TechnicalParameters.Cip
	cipConfig.BaseUrl = cip.OverlayBaseURL(cipConfig.BaseUrl, os.Getenv)
	idp := cip.IdpFromEnv(os.Getenv)
	cipConfig.Idp = idpConfigFrom(idp)
}

func overlayAccessControlCredentials(cfg *config.Config) {
	ac := &cfg.TechnicalParameters.AccessControl
	ac.Idp = idpConfigFrom(cip.AccessControlIdpFromEnv(os.Getenv))
	if tenant := cip.AccessControlTenantFromEnv(os.Getenv); tenant != "" {
		ac.TenantId = tenant
	}
}

func idpConfigFrom(idp cip.IdpSettings) config.IdpConfig {
	return config.IdpConfig{
		Url:      idp.URL,
		Username: idp.Username,
		Password: idp.Password,
		Realm:    idp.Realm,
		ClientId: idp.ClientID,
	}
}

func idpSettingsFrom(idp config.IdpConfig) cip.IdpSettings {
	return cip.IdpSettings{
		URL:      idp.Url,
		Username: idp.Username,
		Password: idp.Password,
		Realm:    idp.Realm,
		ClientID: idp.ClientId,
	}
}

func setDefaults() {
	viper.SetDefault("technicalParameters.basePath", ".")
	viper.SetDefault("technicalParameters.listenAddress", ":8080")
	viper.SetDefault("technicalParameters.version", "unknown")
	viper.SetDefault("technicalParameters.apihub.url", "http://localhost:8090")
	viper.SetDefault("technicalParameters.cloudName", "unknown")
	viper.SetDefault("technicalParameters.namespace", "unknown")
	viper.SetDefault("technicalParameters.cip.insecure", false)
	viper.SetDefault("technicalParameters.cip.collectWorkers", 8)
	viper.SetDefault("technicalParameters.cip.requestTimeoutSeconds", 120)
	viper.SetDefault("security.allowedOrigins", []string{})
	viper.SetDefault("security.showDebugInResponse", false)
}

func getConfigFolder() string {
	folder := os.Getenv("API_MANAGEMENT_AGENT_CONFIG_FOLDER")
	if folder == "" {
		log.Warn("API_MANAGEMENT_AGENT_CONFIG_FOLDER is not set, using default value: '.'")
		folder = "."
	}
	return folder
}

type systemInfoServiceImpl struct {
	config config.Config
}

func (g systemInfoServiceImpl) GetBackendVersion() string {
	return g.config.TechnicalParameters.Version
}

func (g systemInfoServiceImpl) GetApihubUrl() string {
	return g.config.TechnicalParameters.Apihub.URL
}

func (g systemInfoServiceImpl) GetAgentUrl() string {
	return g.config.TechnicalParameters.AgentUrl
}

func (g systemInfoServiceImpl) GetAccessToken() string {
	return g.config.TechnicalParameters.Apihub.AccessToken
}

func (g systemInfoServiceImpl) GetCloudName() string {
	return g.config.TechnicalParameters.CloudName
}

func (g systemInfoServiceImpl) GetAgentNamespace() string {
	return g.config.TechnicalParameters.Namespace
}

func (g systemInfoServiceImpl) GetAgentName() string {
	return g.config.TechnicalParameters.AgentName
}

func (g systemInfoServiceImpl) ShowDebugInResponse() bool {
	return g.config.Security.ShowDebugInResponse
}

func (g systemInfoServiceImpl) GetBasePath() string {
	return g.config.TechnicalParameters.BasePath
}

func (g systemInfoServiceImpl) GetListenAddress() string {
	return g.config.TechnicalParameters.ListenAddress
}

func (g systemInfoServiceImpl) GetCipSettings() cip.Settings {
	cipConfig := g.config.TechnicalParameters.Cip
	return cip.Settings{
		BaseURL:        cipConfig.BaseUrl,
		Idp:            idpSettingsFrom(cipConfig.Idp),
		Insecure:       cipConfig.Insecure,
		Workers:        cipConfig.CollectWorkers,
		RequestTimeout: time.Duration(cipConfig.RequestTimeoutSeconds) * time.Second,
		AccessControl:  accessControlSettings(g.config.TechnicalParameters.AccessControl),
	}
}

func accessControlSettings(acConfig config.AccessControlConfig) cip.AccessControlSettings {
	return cip.AccessControlSettings{
		Idp:      idpSettingsFrom(acConfig.Idp),
		TenantID: acConfig.TenantId,
	}
}
