package controlplane

import (
	"context"
	"crypto/tls"
	"fmt"
	"io"
	"net/http"
	"strings"

	"github.com/Netcracker/qubership-apihub/backend/api-management-agent/idp"
	"github.com/Netcracker/qubership-apihub/backend/api-management-agent/utils"
)

// FetchRouteConfigs authenticates and returns the raw route-configs JSON body.
func FetchRouteConfigs(ctx context.Context, settings Settings) ([]byte, error) {
	if !settings.Configured() {
		return nil, ErrConfigMissing
	}
	client, err := newHTTPClient(settings)
	if err != nil {
		return nil, err
	}
	token, err := idp.PasswordGrant(ctx, client, idp.GrantRequest{
		Label:     "control plane",
		BaseURL:   settings.idpURL(),
		Realm:     strings.TrimSpace(settings.Idp.Realm),
		ClientID:  strings.TrimSpace(settings.Idp.ClientID),
		Username:  settings.Idp.Username,
		Password:  settings.Idp.Password,
		UserAgent: userAgent,
	})
	if err != nil {
		return nil, err
	}
	return getJSON(ctx, client, settings.baseURL()+routeConfigsAPI, token)
}

func newHTTPClient(settings Settings) (*http.Client, error) {
	var tlsConfig *tls.Config
	if settings.Insecure {
		tlsConfig = &tls.Config{InsecureSkipVerify: true}
	} else {
		var err error
		tlsConfig, err = utils.BuildSecureTLSConfig(nil)
		if err != nil {
			return nil, err
		}
	}
	return &http.Client{
		Timeout: settings.requestTimeout(),
		Transport: &http.Transport{
			Proxy:           http.ProxyFromEnvironment,
			TLSClientConfig: tlsConfig,
		},
	}, nil
}

func getJSON(ctx context.Context, client *http.Client, url, token string) ([]byte, error) {
	request, err := http.NewRequestWithContext(ctx, http.MethodGet, url, nil)
	if err != nil {
		return nil, fmt.Errorf("build route-configs request: %w", err)
	}
	request.Header.Set("Accept", "application/json")
	request.Header.Set("User-Agent", userAgent)
	request.Header.Set("Authorization", "Bearer "+token)

	response, err := client.Do(request)
	if err != nil {
		return nil, fmt.Errorf("get route-configs: %w", err)
	}
	defer response.Body.Close()

	body, err := io.ReadAll(response.Body)
	if err != nil {
		return nil, fmt.Errorf("read route-configs: %w", err)
	}
	if response.StatusCode < http.StatusOK || response.StatusCode >= http.StatusMultipleChoices {
		return nil, fmt.Errorf("get route-configs: HTTP %d: %s", response.StatusCode, snippet(body))
	}
	return body, nil
}

func snippet(body []byte) string {
	text := strings.TrimSpace(string(body))
	if len(text) > 200 {
		return text[:200] + "…"
	}
	return text
}