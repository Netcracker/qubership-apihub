package cip

import (
	"os"
	"strings"
)

const (
	// EnvBaseURL is the CIP gateway URL used for the catalog calls. It overrides technicalParameters.cip.baseUrl.
	EnvBaseURL = "CIP_BASE_URL"
	// EnvRolesBaseURL overrides technicalParameters.cip.rolesBaseUrl (roles catalog POST host).
	EnvRolesBaseURL = "CIP_ROLES_BASE_URL"
	// EnvRolesViaEngine when true sends POST /api/v1/cip/catalog/chains/roles to rolesBaseUrl.
	EnvRolesViaEngine = "CIP_ROLES_VIA_ENGINE"
)

const (
	// EnvIdpURL is the identity provider (Keycloak) URL the access token is requested from.
	// Helm maps secret key cip_idp_url to this variable.
	EnvIdpURL = "CIP_IDP_URL"
	// EnvIdpUsername is the user of the password grant. Helm maps secret key cip_idp_username to it.
	EnvIdpUsername = "CIP_IDP_USERNAME"
	// EnvIdpPassword is the password of the password grant. Helm maps secret key cip_idp_password to it.
	EnvIdpPassword = "CIP_IDP_PASSWORD"
	// EnvIdpRealm is the Keycloak realm of the password grant. Helm maps secret key cip_idp_realm to it.
	EnvIdpRealm = "CIP_IDP_REALM"
	// EnvIdpClientID is the Keycloak client of the password grant. Helm maps secret key cip_idp_client_id to it.
	EnvIdpClientID = "CIP_IDP_CLIENT_ID"
)

const (
	// EnvAccessControlIdpURL is the Keycloak base URL for the Access Control password grant. When
	// ACCESS_CONTROL_API_VIA_SERVICE is off, REST calls also use this host.
	// Helm maps secret key access_control_idp_url to this variable.
	EnvAccessControlIdpURL = "ACCESS_CONTROL_IDP_URL"
	// EnvAccessControlIdpUsername is the user of the Access Control password grant.
	// Helm maps secret key access_control_idp_username to it.
	EnvAccessControlIdpUsername = "ACCESS_CONTROL_IDP_USERNAME"
	// EnvAccessControlIdpPassword is the password of the Access Control password grant.
	// Helm maps secret key access_control_idp_password to it.
	EnvAccessControlIdpPassword = "ACCESS_CONTROL_IDP_PASSWORD"
	// EnvAccessControlIdpRealm is the Keycloak realm of the Access Control password grant.
	// Helm maps secret key access_control_idp_realm to it.
	EnvAccessControlIdpRealm = "ACCESS_CONTROL_IDP_REALM"
	// EnvAccessControlIdpClientID is the Keycloak client of the Access Control password grant.
	// Helm maps secret key access_control_idp_client_id to it.
	EnvAccessControlIdpClientID = "ACCESS_CONTROL_IDP_CLIENT_ID"
	// EnvAccessControlTenantID is the Access Control tenant for export and policy API calls.
	// Helm maps secret key access_control_tenant_id to it.
	EnvAccessControlTenantID = "ACCESS_CONTROL_TENANT_ID"
	// EnvAccessControlAPIBaseURL overrides technicalParameters.accessControl.apiBaseUrl.
	EnvAccessControlAPIBaseURL = "ACCESS_CONTROL_API_BASE_URL"
	// EnvAccessControlAPIViaService when true sends export and policy GETs to ACCESS_CONTROL_API_BASE_URL.
	EnvAccessControlAPIViaService = "ACCESS_CONTROL_API_VIA_SERVICE"
)

// IdpSettings is the identity provider location and the credentials of the password grant.
type IdpSettings struct {
	URL      string
	Username string
	Password string
	Realm    string
	ClientID string
}

// IdpFromEnv reads the identity provider settings. They come from the environment only, so the
// credentials never reach config.yaml.
func IdpFromEnv(getenv func(string) string) IdpSettings {
	if getenv == nil {
		getenv = os.Getenv
	}
	return IdpSettings{
		URL:      strings.TrimSpace(getenv(EnvIdpURL)),
		Username: strings.TrimSpace(getenv(EnvIdpUsername)),
		Password: strings.TrimSpace(getenv(EnvIdpPassword)),
		Realm:    strings.TrimSpace(getenv(EnvIdpRealm)),
		ClientID: strings.TrimSpace(getenv(EnvIdpClientID)),
	}
}

// OverlayBaseURL replaces the CIP gateway URL when CIP_BASE_URL is non-empty.
func OverlayBaseURL(baseURL string, getenv func(string) string) string {
	if getenv == nil {
		getenv = os.Getenv
	}
	if value := strings.TrimSpace(getenv(EnvBaseURL)); value != "" {
		return value
	}
	return baseURL
}

// OverlayRolesBaseURL replaces rolesBaseUrl when CIP_ROLES_BASE_URL is non-empty.
func OverlayRolesBaseURL(rolesBaseURL string, getenv func(string) string) string {
	if getenv == nil {
		getenv = os.Getenv
	}
	if value := strings.TrimSpace(getenv(EnvRolesBaseURL)); value != "" {
		return value
	}
	return rolesBaseURL
}

// RolesViaEngineFromEnv returns whether the roles catalog POST uses rolesBaseUrl. A non-empty
// CIP_ROLES_VIA_ENGINE of true or 1 enables it; false or 0 disables; otherwise the config flag applies.
func RolesViaEngineFromEnv(configured bool, getenv func(string) string) bool {
	if getenv == nil {
		getenv = os.Getenv
	}
	switch strings.ToLower(strings.TrimSpace(getenv(EnvRolesViaEngine))) {
	case "1", "true", "yes", "on":
		return true
	case "0", "false", "no", "off":
		return false
	default:
		return configured
	}
}

// AccessControlIdpFromEnv reads the Access Control location and the credentials of its password grant.
// They come from the environment only, so the credentials never reach config.yaml.
func AccessControlIdpFromEnv(getenv func(string) string) IdpSettings {
	if getenv == nil {
		getenv = os.Getenv
	}
	return IdpSettings{
		URL:      strings.TrimSpace(getenv(EnvAccessControlIdpURL)),
		Username: strings.TrimSpace(getenv(EnvAccessControlIdpUsername)),
		Password: strings.TrimSpace(getenv(EnvAccessControlIdpPassword)),
		Realm:    strings.TrimSpace(getenv(EnvAccessControlIdpRealm)),
		ClientID: strings.TrimSpace(getenv(EnvAccessControlIdpClientID)),
	}
}

// AccessControlTenantFromEnv reads the Access Control tenant id. It comes from the environment only,
// so the value never reaches config.yaml.
func AccessControlTenantFromEnv(getenv func(string) string) string {
	if getenv == nil {
		getenv = os.Getenv
	}
	return strings.TrimSpace(getenv(EnvAccessControlTenantID))
}

// OverlayAccessControlAPIBaseURL replaces apiBaseUrl when ACCESS_CONTROL_API_BASE_URL is non-empty.
func OverlayAccessControlAPIBaseURL(apiBaseURL string, getenv func(string) string) string {
	if getenv == nil {
		getenv = os.Getenv
	}
	if value := strings.TrimSpace(getenv(EnvAccessControlAPIBaseURL)); value != "" {
		return value
	}
	return apiBaseURL
}

// AccessControlAPIViaServiceFromEnv returns whether REST calls use apiBaseUrl. Env true/false wins when set.
func AccessControlAPIViaServiceFromEnv(configured bool, getenv func(string) string) bool {
	if getenv == nil {
		getenv = os.Getenv
	}
	switch strings.ToLower(strings.TrimSpace(getenv(EnvAccessControlAPIViaService))) {
	case "1", "true", "yes", "on":
		return true
	case "0", "false", "no", "off":
		return false
	default:
		return configured
	}
}
