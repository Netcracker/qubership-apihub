package client

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"strings"
	"time"

	"github.com/Netcracker/qubership-apihub/backend/api-management-agents-backend/exception"
	"github.com/Netcracker/qubership-apihub/backend/api-management-agents-backend/utils"
	"gopkg.in/resty.v1"
)

const apiKeyHeader = "api-key"

type ManagementAgentClient interface {
	StartCipCollect(ctx context.Context, agentUrl string) (int, []byte, error)
	GetCipCollect(ctx context.Context, agentUrl string) (int, []byte, error)
	StartNiFiCollect(ctx context.Context, agentUrl string) (int, []byte, error)
	GetNiFiCollect(ctx context.Context, agentUrl string) (int, []byte, error)
}

func NewManagementAgentClient(accessToken string) (ManagementAgentClient, error) {
	tlsConfig, err := utils.BuildSecureTLSConfig(nil)
	if err != nil {
		return nil, fmt.Errorf("build TLS config: %w", err)
	}
	transport := &http.Transport{TLSClientConfig: tlsConfig}
	httpClient := &http.Client{Transport: transport, Timeout: time.Second * 60}
	return &managementAgentClientImpl{
		client:      resty.NewWithClient(httpClient),
		accessToken: accessToken,
	}, nil
}

type managementAgentClientImpl struct {
	client      *resty.Client
	accessToken string
}

func (a managementAgentClientImpl) StartCipCollect(ctx context.Context, agentUrl string) (int, []byte, error) {
	return a.call(ctx, http.MethodPost, agentUrl, "/api/v2/cip/collect")
}

func (a managementAgentClientImpl) GetCipCollect(ctx context.Context, agentUrl string) (int, []byte, error) {
	return a.call(ctx, http.MethodGet, agentUrl, "/api/v2/cip/collect")
}

func (a managementAgentClientImpl) StartNiFiCollect(ctx context.Context, agentUrl string) (int, []byte, error) {
	return a.call(ctx, http.MethodPost, agentUrl, "/api/v2/nifi/collect")
}

func (a managementAgentClientImpl) GetNiFiCollect(ctx context.Context, agentUrl string) (int, []byte, error) {
	return a.call(ctx, http.MethodGet, agentUrl, "/api/v2/nifi/collect")
}

func (a managementAgentClientImpl) call(ctx context.Context, method string, agentUrl string, path string) (int, []byte, error) {
	req := a.client.R()
	req.SetContext(ctx)
	req.SetHeader(apiKeyHeader, a.accessToken)
	resp, err := req.Execute(method, strings.TrimRight(agentUrl, "/")+path)
	if err != nil {
		return 0, nil, fmt.Errorf("failed to call agent %s %s: %w", method, path, err)
	}
	if resp.StatusCode() >= http.StatusInternalServerError {
		if custom := customErrorFrom(resp.Body()); custom != nil {
			return 0, nil, custom
		}
		return 0, nil, fmt.Errorf("agent %s %s failed: status code %d", method, path, resp.StatusCode())
	}
	return resp.StatusCode(), resp.Body(), nil
}

func customErrorFrom(body []byte) error {
	if len(body) == 0 {
		return nil
	}
	var customErr exception.CustomError
	if err := json.Unmarshal(body, &customErr); err != nil {
		return nil
	}
	if customErr.Code == "" && customErr.Message == "" {
		return nil
	}
	return &customErr
}
