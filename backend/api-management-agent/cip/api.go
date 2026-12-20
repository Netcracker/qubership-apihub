package cip

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"strings"
)

// API is one authenticated CIP session.
type API struct {
	client       *http.Client
	baseURL      string
	rolesBaseURL string
	realm        string
	token        string
}

type jsonAPI interface {
	PostJSON(ctx context.Context, path string, payload any) ([]byte, error)
	GetJSON(ctx context.Context, path string) ([]byte, error)
	Source() SourceInfo
}

// NewAPI authenticates with the password grant against the identity provider and returns a session.
func NewAPI(ctx context.Context, settings Settings) (*API, error) {
	client, err := newHTTPClient(settings)
	if err != nil {
		return nil, err
	}
	accessToken, err := token(ctx, settings, client)
	if err != nil {
		return nil, err
	}
	rolesHost := ""
	if settings.RolesViaEngine {
		rolesHost = settings.postBaseURL(rolesAPI)
		if rolesHost == settings.baseURL() {
			rolesHost = ""
		}
	}
	return &API{
		client:       client,
		baseURL:      settings.baseURL(),
		rolesBaseURL: rolesHost,
		realm:        strings.TrimSpace(settings.Idp.Realm),
		token:        accessToken,
	}, nil
}

// Source tells where the answers came from.
func (a *API) Source() SourceInfo {
	return SourceInfo{BaseURL: a.baseURL, Realm: a.realm}
}

// GetJSON reads one CIP endpoint.
func (a *API) GetJSON(ctx context.Context, path string) ([]byte, error) {
	request, err := http.NewRequestWithContext(ctx, http.MethodGet, a.baseURL+path, nil)
	if err != nil {
		return nil, fmt.Errorf("build %s request: %w", path, err)
	}
	request.Header.Set("Accept", "application/json")
	a.authorize(request)
	return doRequest(a.client, request, path)
}

// PostJSON sends a JSON body and reads the answer.
func (a *API) PostJSON(ctx context.Context, path string, payload any) ([]byte, error) {
	encoded, err := json.Marshal(payload)
	if err != nil {
		return nil, fmt.Errorf("encode %s request: %w", path, err)
	}
	host := a.baseURL
	if path == rolesAPI && a.rolesBaseURL != "" {
		host = a.rolesBaseURL
	}
	request, err := http.NewRequestWithContext(ctx, http.MethodPost, host+path, strings.NewReader(string(encoded)))
	if err != nil {
		return nil, fmt.Errorf("build %s request: %w", path, err)
	}
	request.Header.Set("Content-Type", "application/json")
	request.Header.Set("Accept", "application/json")
	a.authorize(request)
	return doRequest(a.client, request, path)
}

func (a *API) authorize(request *http.Request) {
	request.Header.Set("User-Agent", userAgent)
	request.Header.Set("Authorization", "Bearer "+a.token)
}

func doRequest(client *http.Client, request *http.Request, path string) ([]byte, error) {
	response, err := client.Do(request)
	if err != nil {
		return nil, fmt.Errorf("call %s: %w", path, err)
	}
	defer response.Body.Close()

	body, err := io.ReadAll(response.Body)
	if err != nil {
		return nil, fmt.Errorf("read %s: %w", path, err)
	}
	if response.StatusCode < http.StatusOK || response.StatusCode >= http.StatusMultipleChoices {
		return nil, fmt.Errorf("call %s: HTTP %d: %s", path, response.StatusCode, snippet(body))
	}
	return body, nil
}

func snippet(body []byte) string {
	const limit = 200
	text := strings.TrimSpace(string(body))
	if len(text) > limit {
		return text[:limit] + "…"
	}
	return text
}
