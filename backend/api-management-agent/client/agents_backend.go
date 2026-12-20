package client

import (
	"encoding/json"
	"fmt"
	"net/http"
	"os"
	"strings"
	"time"

	"github.com/Netcracker/qubership-apihub/backend/api-management-agent/utils"
	"github.com/Netcracker/qubership-apihub/backend/api-management-agent/view"
	"gopkg.in/resty.v1"
)

type AgentsBackendClient interface {
	SendKeepaliveMessage(pathPrefix string, msg view.AgentKeepaliveMessage) (string, error)
}

func NewAgentsBackendClient(apihubUrl string, accessToken string) (AgentsBackendClient, error) {
	httpClient, err := utils.CreateSecureHTTPClient(time.Second*60, "api-management-agents-backend")
	if err != nil {
		return nil, err
	}
	return &agentsBackendClientImpl{
		apihubUrl:   apihubUrl,
		accessToken: accessToken,
		restyClient: resty.NewWithClient(httpClient),
	}, nil
}

type agentsBackendClientImpl struct {
	apihubUrl   string
	accessToken string
	restyClient *resty.Client
}

func (a agentsBackendClientImpl) SendKeepaliveMessage(pathPrefix string, msg view.AgentKeepaliveMessage) (string, error) {
	req := a.restyClient.R()
	req.SetHeader("api-key", a.accessToken)
	req.SetBody(msg)

	targetURL := fmt.Sprintf("%s/%s/api/v2/agents", a.apihubUrl, pathPrefix)
	if directURL := strings.TrimSpace(os.Getenv("API_MANAGEMENT_AGENTS_BACKEND_URL")); directURL != "" {
		targetURL = strings.TrimRight(directURL, "/") + "/api/v2/agents"
	}
	resp, err := req.Post(targetURL)
	if err != nil {
		return "", err
	}
	if resp.StatusCode() != http.StatusOK {
		return "", fmt.Errorf("failed to send registration message with error code %d", resp.StatusCode())
	}
	body := resp.Body()
	if len(body) > 0 {
		type agentVersion struct {
			Version string `json:"version"`
		}
		var version agentVersion
		err = json.Unmarshal(body, &version)
		if err != nil {
			return "", err
		}
		return version.Version, nil
	}

	return "", nil
}
