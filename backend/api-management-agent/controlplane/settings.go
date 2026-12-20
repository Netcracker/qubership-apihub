package controlplane

import (
	"strings"
	"time"
)

const (
	routeConfigsAPI   = "/api/v1/control-plane/routes/route-configs"
	userAgent         = "qubership-apihub-api-management-agent/1.0"
	defaultTimeout    = 2 * time.Minute
	cipRoutePrefix    = "/cip-routes"
	internalPrefix    = "/routes"
)

// Settings is the Control Plane connection used during CIP collect.
type Settings struct {
	BaseURL string
	Idp     IdpSettings
	Insecure bool
	RequestTimeout time.Duration
}

// Configured reports whether route-configs can be fetched. Idp.URL is the default gateway host; BaseURL
// or CONTROL_PLANE_BASE_URL overrides it when set.
func (s Settings) Configured() bool {
	return s.Idp.complete()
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
	if host := strings.TrimSuffix(strings.TrimSpace(s.BaseURL), "/"); host != "" {
		return host
	}
	return s.idpURL()
}

func (s Settings) idpURL() string {
	return strings.TrimSuffix(strings.TrimSpace(s.Idp.URL), "/")
}

func (s Settings) requestTimeout() time.Duration {
	if s.RequestTimeout <= 0 {
		return defaultTimeout
	}
	return s.RequestTimeout
}