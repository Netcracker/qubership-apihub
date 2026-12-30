package service

import (
	"fmt"
	"os"
	"strings"
	"time"

	"github.com/Netcracker/qubership-apihub/backend/api-management-agent/cip"
	"github.com/Netcracker/qubership-apihub/backend/api-management-agent/config"
	"github.com/Netcracker/qubership-apihub/backend/api-management-agent/controlplane"
	"github.com/Netcracker/qubership-apihub/backend/api-management-agent/nifi"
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
	GetControlPlaneSettings() controlplane.Settings
	GetNiFiSettings() nifi.Settings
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
	overlayControlPlaneCredentials(&cfg)
	overlayNiFiSettings(&cfg)
	utils.PrintConfig(cfg)
	if err := utils.ValidateConfig(cfg); err != nil {
		return nil, err
	}
	return &systemInfoServiceImpl{config: cfg}, nil
}

func overlayCipCredentials(cfg *config.Config) {
	cipConfig := &cfg.TechnicalParameters.Cip
	cipConfig.BaseUrl = cip.OverlayBaseURL(cipConfig.BaseUrl, os.Getenv)
	cipConfig.RolesBaseUrl = cip.OverlayRolesBaseURL(cipConfig.RolesBaseUrl, os.Getenv)
	cipConfig.RolesViaEngine = cip.RolesViaEngineFromEnv(cipConfig.RolesViaEngine, os.Getenv)
	idp := cip.IdpFromEnv(os.Getenv)
	cipConfig.Idp = idpConfigFrom(idp)
}

func overlayControlPlaneCredentials(cfg *config.Config) {
	cp := &cfg.TechnicalParameters.ControlPlane
	cp.BaseUrl = controlplane.OverlayBaseURL(cp.BaseUrl, os.Getenv)
	idp := controlplane.IdpFromEnv(os.Getenv)
	cp.Idp = idpConfigFromCP(idp)
}

func idpConfigFromCP(idp controlplane.IdpSettings) config.IdpConfig {
	return config.IdpConfig{
		Url:      idp.URL,
		Username: idp.Username,
		Password: idp.Password,
		Realm:    idp.Realm,
		ClientId: idp.ClientID,
	}
}

func overlayAccessControlCredentials(cfg *config.Config) {
	ac := &cfg.TechnicalParameters.AccessControl
	ac.ApiBaseUrl = cip.OverlayAccessControlAPIBaseURL(ac.ApiBaseUrl, os.Getenv)
	ac.ApiViaService = cip.AccessControlAPIViaServiceFromEnv(ac.ApiViaService, os.Getenv)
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
	viper.SetDefault("technicalParameters.cip.rolesViaEngine", false)
	viper.SetDefault("technicalParameters.accessControl.apiViaService", false)
	viper.SetDefault("technicalParameters.cip.collectWorkers", 8)
	viper.SetDefault("technicalParameters.cip.requestTimeoutSeconds", 120)
	viper.SetDefault("technicalParameters.controlPlane.insecure", false)
	viper.SetDefault("technicalParameters.controlPlane.requestTimeoutSeconds", 120)
	viper.SetDefault("technicalParameters.nifi.caCertFile", "/etc/nifi-data/ca.crt")
	viper.SetDefault("technicalParameters.nifi.tlsCertFile", "/etc/nifi-data/tls.crt")
	viper.SetDefault("technicalParameters.nifi.tlsKeyFile", "/etc/nifi-data/tls.key")
	viper.SetDefault("technicalParameters.nifi.insecure", false)
	viper.SetDefault("technicalParameters.nifi.requestTimeoutSeconds", 120)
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
		RolesBaseURL:   cipConfig.RolesBaseUrl,
		RolesViaEngine: cipConfig.RolesViaEngine,
		Idp:            idpSettingsFrom(cipConfig.Idp),
		Insecure:       cipConfig.Insecure,
		Workers:        cipConfig.CollectWorkers,
		RequestTimeout: time.Duration(cipConfig.RequestTimeoutSeconds) * time.Second,
		AccessControl:  accessControlSettings(g.config.TechnicalParameters.AccessControl),
	}
}

func (g systemInfoServiceImpl) GetControlPlaneSettings() controlplane.Settings {
	cpConfig := g.config.TechnicalParameters.ControlPlane
	return controlplane.Settings{
		BaseURL: cpConfig.BaseUrl,
		Idp: controlplane.IdpSettings{
			URL:      cpConfig.Idp.Url,
			Username: cpConfig.Idp.Username,
			Password: cpConfig.Idp.Password,
			Realm:    cpConfig.Idp.Realm,
			ClientID: cpConfig.Idp.ClientId,
		},
		Insecure:       cpConfig.Insecure,
		RequestTimeout: time.Duration(cpConfig.RequestTimeoutSeconds) * time.Second,
	}
}

func overlayNiFiSettings(cfg *config.Config) {
	nifiCfg := &cfg.TechnicalParameters.Nifi
	hosts := nifi.ExcludedHostsFromEnv(os.Getenv)
	if len(hosts) > 0 {
		nifiCfg.ExcludedHosts = strings.Join(hosts, ",")
	}
	if regex := nifi.ExcludedPathRegexFromEnv(os.Getenv); regex != "" {
		nifiCfg.ExcludedPathRegex = regex
	}
}

func (g systemInfoServiceImpl) GetNiFiSettings() nifi.Settings {
	nifiCfg := g.config.TechnicalParameters.Nifi
	excluded := splitCommaList(nifiCfg.ExcludedHosts)
	if extra := nifi.ExcludedHostsFromEnv(os.Getenv); len(extra) > 0 {
		excluded = extra
	}
	regex := strings.TrimSpace(nifiCfg.ExcludedPathRegex)
	if envRegex := nifi.ExcludedPathRegexFromEnv(os.Getenv); envRegex != "" {
		regex = envRegex
	}
	timeout := time.Duration(nifiCfg.RequestTimeoutSeconds) * time.Second
	return nifi.Settings{
		Host:              nifi.OverlayHost("", os.Getenv),
		CaCertFile:        strings.TrimSpace(nifiCfg.CaCertFile),
		TlsCertFile:       strings.TrimSpace(nifiCfg.TlsCertFile),
		TlsKeyFile:        strings.TrimSpace(nifiCfg.TlsKeyFile),
		Insecure:          nifiCfg.Insecure,
		ExcludedHosts:     excluded,
		ExcludedPathRegex: regex,
		RequestTimeout:    timeout,
	}
}

func splitCommaList(raw string) []string {
	parts := strings.Split(raw, ",")
	out := make([]string, 0, len(parts))
	for _, part := range parts {
		if trimmed := strings.TrimSpace(part); trimmed != "" {
			out = append(out, trimmed)
		}
	}
	return out
}

func accessControlSettings(acConfig config.AccessControlConfig) cip.AccessControlSettings {
	return cip.AccessControlSettings{
		Idp:           idpSettingsFrom(acConfig.Idp),
		ApiBaseURL:    acConfig.ApiBaseUrl,
		ApiViaService: acConfig.ApiViaService,
		TenantID:      acConfig.TenantId,
	}
}
