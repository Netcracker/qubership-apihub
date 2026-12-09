package service

import (
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"strconv"
	"time"

	"github.com/Netcracker/qubership-apihub/backend/api-linter-service/config"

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

// applyDbaasCredentials overrides database settings with the values written by the DBaaS operator.
// The Secret volume is mounted with optional: true, so the files may appear after the pod starts;
// wait for them instead of failing.
func applyDbaasCredentials(cfg *config.Config) error {
	dir := os.Getenv(DBAAS_SECRET_DIR)
	if dir == "" {
		log.Warnf("DBaaS: env %s is not set, DBaaS integration is DISABLED; using database settings from config/env (host=%s name=%s)",
			DBAAS_SECRET_DIR, cfg.Database.Host, cfg.Database.Name)
		return nil
	}
	log.Infof("DBaaS: env %s=%s, DBaaS integration is ENABLED", DBAAS_SECRET_DIR, dir)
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

	data, err := os.ReadFile(propsPath)
	if err != nil {
		return fmt.Errorf("failed to read %s: %w", propsPath, err)
	}
	var props dbaasConnectionProperties
	if err := json.Unmarshal(data, &props); err != nil {
		return fmt.Errorf("failed to parse %s: %w", propsPath, err)
	}
	if props.Username == "" || props.Password == "" {
		return fmt.Errorf("%s does not contain username/password", propsPath)
	}

	cfg.Database.Username = props.Username
	cfg.Database.Password = props.Password
	if props.Host != "" {
		cfg.Database.Host = props.Host
	}
	if len(props.Port) > 0 {
		// port may be encoded as a number or as a string
		var portStr string
		if err := json.Unmarshal(props.Port, &portStr); err != nil {
			portStr = string(props.Port)
		}
		if port, err := strconv.Atoi(portStr); err == nil && port > 0 {
			cfg.Database.Port = port
		}
	}

	if metaData, err := os.ReadFile(filepath.Join(dir, dbaasMetadataFile)); err == nil {
		var meta dbaasMetadata
		if err := json.Unmarshal(metaData, &meta); err == nil && meta.Name != "" {
			cfg.Database.Name = meta.Name
		}
	}

	log.Infof("Database settings loaded from DBaaS: host=%s port=%d name=%s user=%s",
		cfg.Database.Host, cfg.Database.Port, cfg.Database.Name, cfg.Database.Username)
	return nil
}
