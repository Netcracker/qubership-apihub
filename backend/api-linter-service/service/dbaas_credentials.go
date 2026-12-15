package service

import (
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"strconv"
	"time"

	"github.com/Netcracker/qubership-apihub/backend/api-linter-service/config"
	"github.com/Netcracker/qubership-apihub/backend/api-linter-service/view"

	log "github.com/sirupsen/logrus"
)

const (
	// DBAAS_SECRET_DIR points to the directory where the DatabaseSecretClaim Secret is mounted.
	// When empty, DBaaS integration is disabled and database settings come from config/env as before.
	DBAAS_SECRET_DIR = "DBAAS_SECRET_DIR"

	dbaasConnectionPropertiesFile = "connectionProperties.json"
	dbaasMetadataFile             = "metadata.json"
	dbaasWaitTimeout              = 10 * time.Minute
	dbaasWaitInterval             = 5 * time.Second
)

type dbaasConnectionProperties struct {
	Host     string          `json:"host"`
	Port     json.RawMessage `json:"port"`
	Username string          `json:"username"`
	Password string          `json:"password"`
}

type dbaasMetadata struct {
	Name string `json:"name"`
}

// dbaasSecretDir returns the directory where the DBaaS Secret is mounted.
func dbaasSecretDir(cfg *config.Config) string {
	if cfg.Dbaas.SecretDir != "" {
		return cfg.Dbaas.SecretDir
	}
	return os.Getenv(DBAAS_SECRET_DIR)
}

// dbaasAware is implemented by the system info service to tell whether DBaaS is enabled and where its Secret is.
type dbaasAware interface {
	IsDbaasEnabled() bool
	GetDbaasSecretDir() string
}

// IsDbaasEnabled reports dbaas.enabled from the config.
func (s *systemInfoServiceImpl) IsDbaasEnabled() bool {
	return s.config.Dbaas.Enabled
}

// GetDbaasSecretDir returns the directory where the DBaaS Secret is mounted.
func (s *systemInfoServiceImpl) GetDbaasSecretDir() string {
	return dbaasSecretDir(&s.config)
}

// applyDbaasCredentials overrides database settings with the values written by the DBaaS operator.
// The Secret volume is mounted with optional: true, so the files may appear after the pod starts;
// wait for them instead of failing.
func applyDbaasCredentials(cfg *config.Config) error {
	if !cfg.Dbaas.Enabled {
		log.Infof("DBaaS: dbaas.enabled=false, DBaaS integration is DISABLED; using database settings from config (host=%s name=%s)",
			cfg.Database.Host, cfg.Database.Name)
		return nil
	}
	dir := dbaasSecretDir(cfg)
	if dir == "" {
		return fmt.Errorf("dbaas.enabled is true, but the Secret directory is not set (dbaas.secretDir or env %s)", DBAAS_SECRET_DIR)
	}
	log.Infof("DBaaS: dbaas.enabled=true, Secret dir=%s, DBaaS integration is ENABLED", dir)
	if entries, err := os.ReadDir(dir); err != nil {
		log.Warnf("DBaaS: cannot list %s: %v", dir, err)
	} else {
		names := make([]string, 0, len(entries))
		for _, e := range entries {
			names = append(names, e.Name())
		}
		log.Infof("DBaaS: files in %s: %v", dir, names)
	}

	propsPath := filepath.Join(dir, dbaasConnectionPropertiesFile)
	deadline := time.Now().Add(dbaasWaitTimeout)
	for {
		if _, err := os.Stat(propsPath); err == nil {
			break
		}
		if time.Now().After(deadline) {
			return fmt.Errorf("DBaaS credentials %s did not appear within %s", propsPath, dbaasWaitTimeout)
		}
		log.Infof("DBaaS: waiting for credentials at %s", propsPath)
		time.Sleep(dbaasWaitInterval)
	}
	log.Infof("DBaaS: found %s", propsPath)

	creds, err := readDbaasCredentials(dir, view.DbCredentials{
		Host:     cfg.Database.Host,
		Port:     cfg.Database.Port,
		Database: cfg.Database.Name,
	})
	if err != nil {
		return err
	}
	cfg.Database.Host = creds.Host
	cfg.Database.Port = creds.Port
	cfg.Database.Name = creds.Database
	cfg.Database.Username = creds.Username
	cfg.Database.Password = creds.Password

	log.Infof("Database settings loaded from DBaaS: host=%s port=%d name=%s user=%s",
		cfg.Database.Host, cfg.Database.Port, cfg.Database.Name, cfg.Database.Username)
	return nil
}

// readDbaasCredentials reads the files written by the DBaaS operator. Host, port and database name
// stay as in base when the files do not contain them.
func readDbaasCredentials(dir string, base view.DbCredentials) (view.DbCredentials, error) {
	creds := base
	propsPath := filepath.Join(dir, dbaasConnectionPropertiesFile)
	data, err := os.ReadFile(propsPath)
	if err != nil {
		return creds, fmt.Errorf("failed to read %s: %w", propsPath, err)
	}
	var props dbaasConnectionProperties
	if err := json.Unmarshal(data, &props); err != nil {
		return creds, fmt.Errorf("failed to parse %s: %w", propsPath, err)
	}
	if props.Username == "" || props.Password == "" {
		return creds, fmt.Errorf("%s does not contain username/password", propsPath)
	}

	creds.Username = props.Username
	creds.Password = props.Password
	if props.Host != "" {
		creds.Host = props.Host
	}
	if len(props.Port) > 0 {
		// port may be encoded as a number or as a string
		var portStr string
		if err := json.Unmarshal(props.Port, &portStr); err != nil {
			portStr = string(props.Port)
		}
		if port, err := strconv.Atoi(portStr); err == nil && port > 0 {
			creds.Port = port
		}
	}

	if metaData, err := os.ReadFile(filepath.Join(dir, dbaasMetadataFile)); err == nil {
		var meta dbaasMetadata
		if err := json.Unmarshal(metaData, &meta); err == nil && meta.Name != "" {
			creds.Database = meta.Name
		}
	}
	return creds, nil
}

// NewDbCredentialsReloader returns a function that rereads the database credentials from the mounted
// DBaaS Secret, or nil when dbaas.enabled is false. The operator may rotate the password
// while the service is running; the connection provider calls it after an authentication failure.
func NewDbCredentialsReloader(systemInfo SystemInfoService, current *view.DbCredentials) func() (*view.DbCredentials, error) {
	dbaas, ok := systemInfo.(dbaasAware)
	if !ok || !dbaas.IsDbaasEnabled() {
		// The old way: the connection uses the configured credentials and they are never reread.
		return nil
	}
	dir := dbaas.GetDbaasSecretDir()
	if dir == "" {
		log.Errorf("DBaaS: dbaas.enabled is true, but the Secret directory is not set; credentials will not be reread")
		return nil
	}
	base := *current
	return func() (*view.DbCredentials, error) {
		creds, err := readDbaasCredentials(dir, base)
		if err != nil {
			return nil, err
		}
		return &creds, nil
	}
}
