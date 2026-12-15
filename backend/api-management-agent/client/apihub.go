package client

import (
	"encoding/json"
	"fmt"
	"net/http"
	"time"

	"github.com/Netcracker/qubership-apihub/backend/api-management-agent/utils"
	"github.com/Netcracker/qubership-apihub/backend/api-management-agent/view"
	"gopkg.in/resty.v1"
)

type ApihubClient interface {
	GetSystemConfiguration() (*view.ApihubSystemConfigurationInfo, error)
	CheckApiKeyValid(apiKey string) (bool, error)
}

func NewApihubClient(apihubUrl string, accessToken string) (ApihubClient, error) {
	httpClient, err := utils.CreateSecureHTTPClient(time.Second*60, "apihub")
	if err != nil {
		return nil, err
	}
	return &apihubClientImpl{
		apihubUrl:   apihubUrl,
		accessToken: accessToken,
		restyClient: resty.NewWithClient(httpClient),
	}, nil
}

type apihubClientImpl struct {
	apihubUrl   string
	accessToken string
	restyClient *resty.Client
}

func (a apihubClientImpl) GetSystemConfiguration() (*view.ApihubSystemConfigurationInfo, error) {
	req := a.restyClient.R()
	req.SetHeader("api-key", a.accessToken)
	resp, err := req.Get(fmt.Sprintf("%s/api/v2/system/configuration", a.apihubUrl))
	if err != nil {
		return nil, fmt.Errorf("failed to get APIHUB system configuration: %s", err.Error())
	}
	if resp.StatusCode() != http.StatusOK {
		return nil, fmt.Errorf("failed to get APIHUB system configuration: status code %d", resp.StatusCode())
	}
	var config view.ApihubSystemConfigurationInfo
	err = json.Unmarshal(resp.Body(), &config)
	if err != nil {
		return nil, err
	}
	return &config, nil
}

func (a apihubClientImpl) CheckApiKeyValid(apiKey string) (bool, error) {
	req := a.restyClient.R()
	req.SetHeader("api-key", apiKey)
	resp, err := req.Get(fmt.Sprintf("%s/api/v1/system/info", a.apihubUrl))
	if err != nil {
		return false, err
	}
	if resp.StatusCode() == http.StatusOK {
		return true, nil
	}
	if resp.StatusCode() == http.StatusUnauthorized || resp.StatusCode() == http.StatusForbidden {
		return false, nil
	}
	return false, fmt.Errorf("failed to validate api key: status code %d", resp.StatusCode())
}
