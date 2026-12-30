package nifi

import (
	"net/http"
	"os"
	"strings"
	"time"
)

const (
	userAgent             = "qubership-apihub-api-management-agent/1.0"
	defaultRequestTimeout = 2 * time.Minute
	envHost               = "NIFI_HOST"
	envExcludedHosts      = "NIFI_EXCLUDED_HOSTS"
	envExcludedPathRegex  = "NIFI_EXCLUDED_PATH_REGEX"
)

// Settings is the NiFi connection used by one collect run.
type Settings struct {
	Host string
	// CaCertFile, TlsCertFile, and TlsKeyFile are PEM paths on disk (platform NiFi client secret layout).
	CaCertFile        string
	TlsCertFile       string
	TlsKeyFile        string
	Insecure          bool
	ExcludedHosts     []string
	ExcludedPathRegex string
	RequestTimeout    time.Duration
	// HTTPClient is test-only; production collect builds a mutual-TLS client from the certificate paths.
	HTTPClient *http.Client
}

// Configured reports whether a collect run can authenticate to NiFi.
func (s Settings) Configured() bool {
	if strings.TrimSpace(s.Host) == "" {
		return false
	}
	for _, path := range []string{s.CaCertFile, s.TlsCertFile, s.TlsKeyFile} {
		if strings.TrimSpace(path) == "" {
			return false
		}
		if _, err := os.Stat(path); err != nil {
			return false
		}
	}
	return true
}

// OverlayHost returns NIFI_HOST when set, otherwise the config file value.
func OverlayHost(configured string, getenv func(string) string) string {
	if v := strings.TrimSpace(getenv(envHost)); v != "" {
		return v
	}
	return strings.TrimSpace(configured)
}

// ExcludedHostsFromEnv reads NIFI_EXCLUDED_HOSTS as a comma-separated list.
func ExcludedHostsFromEnv(getenv func(string) string) []string {
	raw := strings.TrimSpace(getenv(envExcludedHosts))
	if raw == "" {
		return nil
	}
	parts := strings.Split(raw, ",")
	out := make([]string, 0, len(parts))
	for _, part := range parts {
		if trimmed := strings.TrimSpace(part); trimmed != "" {
			out = append(out, trimmed)
		}
	}
	return out
}

// ExcludedPathRegexFromEnv reads NIFI_EXCLUDED_PATH_REGEX.
func ExcludedPathRegexFromEnv(getenv func(string) string) string {
	return strings.TrimSpace(getenv(envExcludedPathRegex))
}
