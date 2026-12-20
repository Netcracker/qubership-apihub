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
)

// Settings is the CIP connection used by one collect run.
type Settings struct {
	// BaseURL is the CIP gateway the catalog calls go to.
	BaseURL string
	// RolesBaseURL is the host for POST .../catalog/chains/roles when RolesViaEngine is true.
	RolesBaseURL string
	// RolesViaEngine routes the roles catalog POST to RolesBaseURL instead of BaseURL.
	RolesViaEngine bool
	// Idp is the identity provider the access token is requested from.
	Idp            IdpSettings
	Insecure       bool
	Workers        int
	RequestTimeout time.Duration
	// AccessControl resolves the roles of ABAC chains. It is optional: without it
	// ABAC triggers keep no roles and the collect reports a warning.
	AccessControl AccessControlSettings
}

// AccessControlSettings is the Access Control used for ABAC roles. By default Idp.URL is both the token
// endpoint and the REST host. When ApiViaService is true, export and policy GETs use ApiBaseURL instead.
type AccessControlSettings struct {
	Idp IdpSettings
	// ApiBaseURL is the Access Control service host when ApiViaService is true.
	ApiBaseURL string
	// ApiViaService routes /access/v1/config/export and simplifiedPolicies to ApiBaseURL.
	ApiViaService bool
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
	ac.ApiBaseURL = strings.TrimSuffix(strings.TrimSpace(ac.ApiBaseURL), "/")
	return ac
}

// apiBaseURL returns the host for Access Control REST calls (export and domain policies).
func (s AccessControlSettings) apiBaseURL() string {
	idp := strings.TrimSuffix(strings.TrimSpace(s.Idp.URL), "/")
	if s.ApiViaService && s.ApiBaseURL != "" {
		return s.ApiBaseURL
	}
	return idp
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

func (s Settings) rolesBaseURL() string {
	return strings.TrimSuffix(strings.TrimSpace(s.RolesBaseURL), "/")
}

// postBaseURL returns the host used for one POST path. Roles paging uses RolesBaseURL when RolesViaEngine is on.
func (s Settings) postBaseURL(path string) string {
	if path == rolesAPI && s.RolesViaEngine {
		if host := s.rolesBaseURL(); host != "" {
			return host
		}
	}
	return s.baseURL()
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
