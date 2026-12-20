package cip

import (
	"context"
	"crypto/tls"
	"errors"
	"net/http"
	"strings"

	"github.com/Netcracker/qubership-apihub/backend/api-management-agent/idp"
	"github.com/Netcracker/qubership-apihub/backend/api-management-agent/utils"
)

// ErrConfigMissing means the CIP location or the identity provider parameters are not configured.
var ErrConfigMissing = errors.New("cloud integration platform credentials are not configured")

func token(ctx context.Context, settings Settings, client *http.Client) (string, error) {
	if !settings.Configured() {
		return "", ErrConfigMissing
	}
	return fetchToken(ctx, settings, client)
}

func newHTTPClient(settings Settings) (*http.Client, error) {
	tlsConfig, err := tlsConfigFor(settings)
	if err != nil {
		return nil, err
	}
	return &http.Client{
		Timeout: settings.requestTimeout(),
		Transport: &http.Transport{
			Proxy:           http.ProxyFromEnvironment,
			TLSClientConfig: tlsConfig,
		},
	}, nil
}

func tlsConfigFor(settings Settings) (*tls.Config, error) {
	if settings.Insecure {
		return &tls.Config{InsecureSkipVerify: true}, nil
	}
	return utils.BuildSecureTLSConfig(nil)
}

func fetchToken(ctx context.Context, settings Settings, client *http.Client) (string, error) {
	return idp.PasswordGrant(ctx, client, idp.GrantRequest{
		Label:     "cip",
		BaseURL:   settings.idpURL(),
		Realm:     strings.TrimSpace(settings.Idp.Realm),
		ClientID:  strings.TrimSpace(settings.Idp.ClientID),
		Username:  settings.Idp.Username,
		Password:  settings.Idp.Password,
		UserAgent: userAgent,
	})
}

func passwordGrant(ctx context.Context, client *http.Client, grant idp.GrantRequest) (string, error) {
	if grant.UserAgent == "" {
		grant.UserAgent = userAgent
	}
	return idp.PasswordGrant(ctx, client, grant)
}
