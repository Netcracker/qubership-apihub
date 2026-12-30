package nifi

import (
	"net/url"
	"strings"
)

// APIRoot normalizes a NiFi base URL to the /nifi-api REST prefix.
func APIRoot(host string) string {
	trimmed := strings.TrimSpace(host)
	trimmed = strings.TrimRight(trimmed, "/")
	if strings.HasSuffix(trimmed, "/nifi-api") {
		return trimmed
	}
	if strings.HasSuffix(trimmed, "/nifi") {
		return trimmed[:len(trimmed)-len("/nifi")] + "/nifi-api"
	}
	if u, err := url.Parse(trimmed); err == nil && u.Scheme != "" && u.Host != "" {
		return trimmed + "/nifi-api"
	}
	return trimmed + "/nifi-api"
}
