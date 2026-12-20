package controlplane

import (
	"os"
	"strings"
)

const (
	// EnvBaseURL is the gateway host for route-configs. It overrides technicalParameters.controlPlane.baseUrl.
	EnvBaseURL = "CONTROL_PLANE_BASE_URL"
	// EnvIdpURL is the gateway and Keycloak host for Control Plane (token and route-configs unless
	// CONTROL_PLANE_BASE_URL overrides the API host). Helm maps secret key control_plane_idp_url to it.
	EnvIdpURL = "CONTROL_PLANE_IDP_URL"
	// EnvIdpUsername is the user of the password grant.
	EnvIdpUsername = "CONTROL_PLANE_IDP_USERNAME"
	// EnvIdpPassword is the password of the password grant.
	EnvIdpPassword = "CONTROL_PLANE_IDP_PASSWORD"
	// EnvIdpRealm is the Keycloak realm of the password grant.
	EnvIdpRealm = "CONTROL_PLANE_IDP_REALM"
	// EnvIdpClientID is the Keycloak client of the password grant.
	EnvIdpClientID = "CONTROL_PLANE_IDP_CLIENT_ID"
)

// IdpSettings is the identity provider location and the credentials of the password grant.
type IdpSettings struct {
	URL      string
	Username string
	Password string
	Realm    string
	ClientID string
}

// IdpFromEnv reads identity provider settings from the environment only.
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

// OverlayBaseURL replaces baseUrl when CONTROL_PLANE_BASE_URL is non-empty.
func OverlayBaseURL(baseURL string, getenv func(string) string) string {
	if getenv == nil {
		getenv = os.Getenv
	}
	if value := strings.TrimSpace(getenv(EnvBaseURL)); value != "" {
		return value
	}
	return baseURL
}