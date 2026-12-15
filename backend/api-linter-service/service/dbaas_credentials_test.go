package service

import (
	"os"
	"path/filepath"
	"testing"

	"github.com/Netcracker/qubership-apihub/backend/api-linter-service/config"
	"github.com/Netcracker/qubership-apihub/backend/api-linter-service/view"
)

func writeDbaasSecret(t *testing.T, password string) string {
	t.Helper()
	dir := t.TempDir()
	props := `{"host":"dbaas-host","port":5432,"username":"dbaas_user","password":"` + password + `"}`
	if err := os.WriteFile(filepath.Join(dir, dbaasConnectionPropertiesFile), []byte(props), 0o600); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(dir, dbaasMetadataFile), []byte(`{"name":"dbaas_db"}`), 0o600); err != nil {
		t.Fatal(err)
	}
	return dir
}

func TestApplyDbaasCredentialsDisabledKeepsConfig(t *testing.T) {
	t.Setenv(DBAAS_SECRET_DIR, writeDbaasSecret(t, "secret"))
	cfg := config.Config{Database: config.DatabaseConfig{Host: "cfg-host", Username: "cfg-user"}}
	if err := applyDbaasCredentials(&cfg); err != nil {
		t.Fatal(err)
	}
	if cfg.Database.Host != "cfg-host" || cfg.Database.Username != "cfg-user" {
		t.Fatalf("database settings must not change when dbaas.enabled is false: %+v", cfg.Database)
	}
}

func TestApplyDbaasCredentialsEnabledOverridesConfig(t *testing.T) {
	cfg := config.Config{Database: config.DatabaseConfig{Host: "cfg-host", Port: 1, Name: "cfg-db", Username: "cfg-user", Password: "cfg-pass"}}
	cfg.Dbaas = config.DbaasConfig{Enabled: true, SecretDir: writeDbaasSecret(t, "secret")}
	if err := applyDbaasCredentials(&cfg); err != nil {
		t.Fatal(err)
	}
	want := config.DatabaseConfig{Host: "dbaas-host", Port: 5432, Name: "dbaas_db", Username: "dbaas_user", Password: "secret"}
	if cfg.Database != want {
		t.Fatalf("got %+v, want %+v", cfg.Database, want)
	}
}

func TestApplyDbaasCredentialsEnabledUsesEnvDirAsFallback(t *testing.T) {
	t.Setenv(DBAAS_SECRET_DIR, writeDbaasSecret(t, "secret"))
	cfg := config.Config{}
	cfg.Dbaas.Enabled = true
	if err := applyDbaasCredentials(&cfg); err != nil {
		t.Fatal(err)
	}
	if cfg.Database.Username != "dbaas_user" {
		t.Fatalf("got %+v", cfg.Database)
	}
}

func TestApplyDbaasCredentialsEnabledWithoutDirFails(t *testing.T) {
	t.Setenv(DBAAS_SECRET_DIR, "")
	cfg := config.Config{}
	cfg.Dbaas.Enabled = true
	if err := applyDbaasCredentials(&cfg); err == nil {
		t.Fatal("dbaas.enabled without a Secret directory must fail")
	}
}

func TestNewDbCredentialsReloader(t *testing.T) {
	current := &view.DbCredentials{Host: "cfg-host", Port: 5432, Database: "cfg-db", Username: "cfg-user", Password: "cfg-pass"}

	t.Setenv(DBAAS_SECRET_DIR, writeDbaasSecret(t, "secret"))
	if reload := NewDbCredentialsReloader(&systemInfoServiceImpl{}, current); reload != nil {
		t.Fatal("reloader must be nil when dbaas.enabled is false, even if the env var is set")
	}

	dir := writeDbaasSecret(t, "secret1")
	enabled := &systemInfoServiceImpl{}
	enabled.config.Dbaas = config.DbaasConfig{Enabled: true, SecretDir: dir}
	reload := NewDbCredentialsReloader(enabled, current)
	if reload == nil {
		t.Fatal("reloader must exist when dbaas.enabled is true")
	}
	creds, err := reload()
	if err != nil || creds.Password != "secret1" {
		t.Fatalf("got %+v, %v", creds, err)
	}

	// The operator rotates the password: the next reload returns the new one.
	if err := os.WriteFile(filepath.Join(dir, dbaasConnectionPropertiesFile),
		[]byte(`{"host":"dbaas-host","port":5432,"username":"dbaas_user","password":"secret2"}`), 0o600); err != nil {
		t.Fatal(err)
	}
	creds, err = reload()
	if err != nil || creds.Password != "secret2" {
		t.Fatalf("got %+v, %v", creds, err)
	}
}
