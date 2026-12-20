package idp

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strings"
	"time"
)

const defaultTokenTimeout = 30 * time.Second

// GrantRequest is one Keycloak password grant against a realm of a gateway.
type GrantRequest struct {
	Label      string
	BaseURL    string
	Realm      string
	ClientID   string
	Username   string
	Password   string
	UserAgent  string
}

// PasswordGrant requests an access token with grant_type=password.
func PasswordGrant(ctx context.Context, client *http.Client, grant GrantRequest) (string, error) {
	baseURL := strings.TrimSuffix(strings.TrimSpace(grant.BaseURL), "/")
	realm := strings.TrimSpace(grant.Realm)
	clientID := strings.TrimSpace(grant.ClientID)
	if baseURL == "" || realm == "" || clientID == "" || grant.Username == "" || grant.Password == "" {
		return "", fmt.Errorf("%s token: identity provider settings are incomplete", grant.Label)
	}

	endpoint := baseURL + "/auth/realms/" + url.PathEscape(realm) + "/protocol/openid-connect/token"

	form := url.Values{}
	form.Set("grant_type", "password")
	form.Set("client_id", clientID)
	form.Set("username", grant.Username)
	form.Set("password", grant.Password)

	tokenCtx, cancel := context.WithTimeout(ctx, defaultTokenTimeout)
	defer cancel()

	request, err := http.NewRequestWithContext(tokenCtx, http.MethodPost, endpoint, strings.NewReader(form.Encode()))
	if err != nil {
		return "", fmt.Errorf("build %s token request: %w", grant.Label, err)
	}
	request.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	request.Header.Set("Accept", "application/json")
	if grant.UserAgent != "" {
		request.Header.Set("User-Agent", grant.UserAgent)
	}

	response, err := client.Do(request)
	if err != nil {
		return "", fmt.Errorf("get %s token: %w", grant.Label, err)
	}
	defer response.Body.Close()

	body, err := io.ReadAll(response.Body)
	if err != nil {
		return "", fmt.Errorf("read %s token: %w", grant.Label, err)
	}
	if response.StatusCode < http.StatusOK || response.StatusCode >= http.StatusMultipleChoices {
		return "", fmt.Errorf("get %s token: HTTP %d", grant.Label, response.StatusCode)
	}

	var payload struct {
		AccessToken string `json:"access_token"`
	}
	if err := json.Unmarshal(body, &payload); err != nil {
		return "", fmt.Errorf("parse %s token: %w", grant.Label, err)
	}
	if payload.AccessToken == "" {
		return "", fmt.Errorf("%s token: empty access_token", grant.Label)
	}
	return payload.AccessToken, nil
}