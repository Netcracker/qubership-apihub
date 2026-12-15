package client

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"time"

	"github.com/Netcracker/qubership-apihub/backend/api-management-agents-backend/utils"
	"github.com/Netcracker/qubership-apihub/backend/api-management-agents-backend/view"
	"gopkg.in/resty.v1"
)

type ApihubClient interface {
	CheckAuthToken(ctx context.Context, token string) (bool, error)
	GetApiKeyByKey(ctx context.Context, apiKey string) (*view.ApihubApiKeyView, error)
	GetPatByPAT(ctx context.Context, token string) (*view.PersonalAccessTokenExtAuthView, error)
}

func NewApihubClient(apihubUrl string, accessToken string) (ApihubClient, error) {
	tlsConfig, err := utils.BuildSecureTLSConfig(nil)
	if err != nil {
		return nil, fmt.Errorf("build TLS config: %w", err)
	}
	tr := http.Transport{TLSClientConfig: tlsConfig}
	cl := http.Client{Transport: &tr, Timeout: time.Second * 60}
	client := resty.NewWithClient(&cl)
	return &apihubClientImpl{client: client, apihubUrl: apihubUrl, accessToken: accessToken}, nil
}

type apihubClientImpl struct {
	client      *resty.Client
	apihubUrl   string
	accessToken string
}

func (a apihubClientImpl) CheckAuthToken(ctx context.Context, token string) (bool, error) {
	req := a.client.R()
	req.SetContext(ctx)
	req.SetHeader("Cookie", fmt.Sprintf("%s=%s", view.AccessTokenCookieName, token))

	resp, err := req.Get(fmt.Sprintf("%s/api/v1/auth/token", a.apihubUrl))
	if err != nil || resp.StatusCode() != http.StatusOK {
		return false, err
	}
	return true, nil
}

func (a apihubClientImpl) GetApiKeyByKey(ctx context.Context, apiKey string) (*view.ApihubApiKeyView, error) {
	req := a.client.R()
	req.SetContext(ctx)
	req.SetHeader("api-key", apiKey)

	resp, err := req.Get(fmt.Sprintf("%s/api/v2/auth/apiKey", a.apihubUrl))
	if err != nil || resp.StatusCode() != http.StatusOK {
		if resp != nil && resp.StatusCode() == http.StatusNotFound {
			return nil, nil
		}
		return nil, err
	}

	var apiKeyView view.ApihubApiKeyView
	err = json.Unmarshal(resp.Body(), &apiKeyView)
	if err != nil {
		return nil, err
	}

	return &apiKeyView, nil
}

func (a apihubClientImpl) GetPatByPAT(ctx context.Context, token string) (*view.PersonalAccessTokenExtAuthView, error) {
	req := a.client.R()
	req.SetContext(ctx)
	req.SetHeader("X-Personal-Access-Token", token)

	resp, err := req.Get(fmt.Sprintf("%s/api/v2/auth/pat", a.apihubUrl))
	if err != nil || resp.StatusCode() != http.StatusOK {
		if resp != nil && resp.StatusCode() == http.StatusNotFound {
			return nil, nil
		}
		return nil, err
	}

	var patView view.PersonalAccessTokenExtAuthView
	err = json.Unmarshal(resp.Body(), &patView)
	if err != nil {
		return nil, err
	}

	return &patView, nil
}
