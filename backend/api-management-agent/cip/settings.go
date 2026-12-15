package cip

import (
	"strings"
	"time"
)

const (
	defaultWorkers        = 8
	defaultRequestTimeout = 2 * time.Minute
	pageLimit             = 200
	maxPages              = 100

	rolesAPI = "/api/v1/cip/catalog/chains/roles"
	chainAPI = "/api/v1/cip/catalog/chains/"

	userAgent = "qubership-apihub-api-management-agent/1.0"

	cipEngineBaseURL            = "https://cloud-integration-platform-engine-v1:8080"
	accessControlServiceBaseURL = "https://access-control-v1:8080"
)

// Settings is the CIP connection used by one collect run.
type Settings struct {
	// BaseURL is the CIP gateway the catalog calls go to.
	BaseURL string
	// Idp is the identity provider the access token is requested from.
	Idp            IdpSettings
	Insecure       bool
	Workers        int
	RequestTimeout time.Duration
	// AccessControl resolves the roles of ABAC chains. It is optional: without it
	// ABAC triggers keep no roles and the collect reports a warning.
	AccessControl AccessControlSettings
}

// AccessControlSettings is the Access Control used for ABAC roles. REST export and policy GETs use the
// in-cluster Access Control service; Idp.URL is only the token endpoint.
type AccessControlSettings struct {
	Idp IdpSettings
	// TenantID is optional: without it the tenant claim of the token is used.
	TenantID string
}

// Configured reports whether Access Control can be asked for a token: every identity provider
// parameter must be set.
func (s AccessControlSettings) Configured() bool {
	return s.Idp.complete()
}

// accessControlFor returns the Access Control settings with a trimmed URL.
func (s Settings) accessControlFor() AccessControlSettings {
	ac := s.AccessControl
	ac.Idp.URL = strings.TrimSuffix(strings.TrimSpace(ac.Idp.URL), "/")
	return ac
}

// apiBaseURL returns the host for Access Control REST calls (export and domain policies).
func (s AccessControlSettings) apiBaseURL() string {
	return accessControlServiceBaseURL
}

// Configured reports whether a collect run can authenticate: the CIP gateway and every
// identity provider parameter must be set.
func (s Settings) Configured() bool {
	return strings.TrimSpace(s.BaseURL) != "" && s.Idp.complete()
}

func (i IdpSettings) complete() bool {
	for _, value := range []string{i.URL, i.Username, i.Password, i.Realm, i.ClientID} {
		if strings.TrimSpace(value) == "" {
			return false
		}
	}
	return true
}

func (s Settings) baseURL() string {
	return strings.TrimSuffix(strings.TrimSpace(s.BaseURL), "/")
}

// rolesPostBaseURL returns the host for POST /api/v1/cip/catalog/chains/roles.
func (s Settings) rolesPostBaseURL() string {
	return cipEngineBaseURL
}

func (s Settings) idpURL() string {
	return strings.TrimSuffix(strings.TrimSpace(s.Idp.URL), "/")
}

func (s Settings) workers() int {
	if s.Workers < 1 {
		return defaultWorkers
	}
	return s.Workers
}

func (s Settings) requestTimeout() time.Duration {
	if s.RequestTimeout <= 0 {
		return defaultRequestTimeout
	}
	return s.RequestTimeout
}
