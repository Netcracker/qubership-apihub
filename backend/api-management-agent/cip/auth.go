package cip

import (
	"context"
	"crypto/tls"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strings"
	"time"

	"github.com/Netcracker/qubership-apihub/backend/api-management-agent/utils"
)

const tokenTimeout = 30 * time.Second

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
	return passwordGrant(ctx, client, passwordGrantRequest{
		label:    "cip",
		baseURL:  settings.idpURL(),
		realm:    strings.TrimSpace(settings.Idp.Realm),
		clientID: strings.TrimSpace(settings.Idp.ClientID),
		username: settings.Idp.Username,
		password: settings.Idp.Password,
	})
}

// passwordGrantRequest is one Keycloak password grant against a realm of a gateway.
type passwordGrantRequest struct {
	label    string
	baseURL  string
	realm    string
	clientID string
	username string
	password string
}

func passwordGrant(ctx context.Context, client *http.Client, grant passwordGrantRequest) (string, error) {
	endpoint := grant.baseURL +
		"/auth/realms/" + url.PathEscape(grant.realm) + "/protocol/openid-connect/token"

	form := url.Values{}
	form.Set("grant_type", "password")
	form.Set("client_id", grant.clientID)
	form.Set("username", grant.username)
	form.Set("password", grant.password)

	tokenCtx, cancel := context.WithTimeout(ctx, tokenTimeout)
	defer cancel()

	request, err := http.NewRequestWithContext(tokenCtx, http.MethodPost, endpoint, strings.NewReader(form.Encode()))
	if err != nil {
		return "", fmt.Errorf("build %s token request: %w", grant.label, err)
	}
	request.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	request.Header.Set("Accept", "application/json")
	request.Header.Set("User-Agent", userAgent)

	response, err := client.Do(request)
	if err != nil {
		return "", fmt.Errorf("get %s token: %w", grant.label, err)
	}
	defer response.Body.Close()

	body, err := io.ReadAll(response.Body)
	if err != nil {
		return "", fmt.Errorf("read %s token: %w", grant.label, err)
	}
	if response.StatusCode < http.StatusOK || response.StatusCode >= http.StatusMultipleChoices {
		return "", fmt.Errorf("get %s token: HTTP %d", grant.label, response.StatusCode)
	}

	var payload struct {
		AccessToken string `json:"access_token"`
	}
	if err := json.Unmarshal(body, &payload); err != nil {
		return "", fmt.Errorf("parse %s token: %w", grant.label, err)
	}
	if payload.AccessToken == "" {
		return "", fmt.Errorf("%s token: empty access_token", grant.label)
	}
	return payload.AccessToken, nil
}
