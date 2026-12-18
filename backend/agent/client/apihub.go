package client

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/url"
	"strconv"
	"time"

	log "github.com/sirupsen/logrus"

	"github.com/Netcracker/qubership-apihub/backend/agent/exception"
	"github.com/Netcracker/qubership-apihub/backend/agent/secctx"
	"github.com/Netcracker/qubership-apihub/backend/agent/utils"
	"github.com/Netcracker/qubership-apihub/backend/agent/view"
	"gopkg.in/resty.v1"
)

// //go:generate mockgen -destination ../mock_client/apihub.go github.com/Netcracker/qubership-apihub/backend/agent/client ApihubClient

type ApihubClient interface {
	GetVersions(ctx secctx.SecurityContext, id string, status string, page, limit int) (*view.PublishedVersionsView, error)

	GetPackageByServiceName(ctx secctx.SecurityContext, workspaceId string, serviceName string) (*view.SimplePackage, error)

	GetUserPackagesPromoteStatuses(ctx secctx.SecurityContext, packagesReq view.PackagesReq) (view.AvailablePackagePromoteStatuses, error)

	GetSystemConfiguration() (*view.ApihubSystemConfigurationInfo, error)

	GetRsaPublicKey(ctx secctx.SecurityContext) (*view.PublicKey, error)
	CheckApiKeyValid(apiKey string) (bool, error)
	CheckAuthToken(ctx context.Context, token string) (bool, error)
	GetApiKeyByKey(ctx context.Context, apiKey string) (*view.ApihubApiKeyView, error)
	GetPatByPAT(ctx context.Context, pat string) (*view.PersonalAccessTokenExtAuthView, error)
}

func NewApihubClient(apihubUrl string, accessToken string, cloudName string) (ApihubClient, error) {
	httpClient, err := utils.CreateSecureHTTPClient(time.Second*60, "apihub")
	if err != nil {
		return nil, err
	}
	return &apihubClientImpl{
		apihubUrl:   apihubUrl,
		accessToken: accessToken,
		cloudName:   cloudName,
		restyClient: resty.NewWithClient(httpClient),
	}, nil
}

type apihubClientImpl struct {
	apihubUrl   string
	accessToken string
	cloudName   string
	restyClient *resty.Client
}

func checkUnauthorized(resp *resty.Response) error {
	if resp != nil && (resp.StatusCode() == http.StatusUnauthorized || resp.StatusCode() == http.StatusForbidden) {
		log.Errorf("Not sufficient rights or incorrect api key. Code = %d. Request = %s", resp.StatusCode(), resp.Request.URL)
		// TODO: need to improve the check. Detect incorrect api keys if suitable(check context) or user missing grants
		return &exception.CustomError{
			Status:  http.StatusFailedDependency,
			Code:    exception.NoApihubAccess,
			Message: exception.NoApihubAccessMsg,
			Params:  map[string]interface{}{"code": strconv.Itoa(resp.StatusCode())},
		}
	}
	return nil
}

func (a apihubClientImpl) GetVersions(ctx secctx.SecurityContext, id string, status string, page, limit int) (*view.PublishedVersionsView, error) {
	req := a.makeRequest(ctx)
	reqUrl := fmt.Sprintf("%s/api/v3/packages/%s/versions?page=%d&limit=%d", a.apihubUrl, url.PathEscape(id), page, limit)
	if status != "" {
		reqUrl += "&status=" + url.QueryEscape(status)
	}
	resp, err := req.Get(reqUrl)
	if err != nil {
		return nil, fmt.Errorf("failed to get versions for %s: %s", id, err.Error())
	}
	if resp.StatusCode() != http.StatusOK {
		if resp.StatusCode() == http.StatusNotFound {
			return nil, nil
		}
		if authErr := checkUnauthorized(resp); authErr != nil {
			return nil, authErr
		}
		return nil, fmt.Errorf("failed to get versions for %s: status code %d", id, resp.StatusCode())
	}
	var versions view.PublishedVersionsView
	err = json.Unmarshal(resp.Body(), &versions)
	if err != nil {
		return nil, err
	}
	return &versions, nil
}

func (a apihubClientImpl) GetPackageByServiceName(ctx secctx.SecurityContext, workspaceId string, serviceName string) (*view.SimplePackage, error) {
	req := a.makeRequest(ctx)

	resp, err := req.Get(fmt.Sprintf("%s/api/v2/packages?kind=package&serviceName=%s&parentId=%s&showAllDescendants=true", a.apihubUrl, url.QueryEscape(serviceName), workspaceId))
	if err != nil {
		return nil, err
	}
	if resp.StatusCode() != http.StatusOK {
		if resp.StatusCode() == http.StatusNotFound {
			return nil, nil
		}
		if authErr := checkUnauthorized(resp); authErr != nil {
			return nil, authErr
		}
		return nil, fmt.Errorf("failed to get package by service name - %s: status code %d", serviceName, resp.StatusCode())
	}
	var packages view.SimplePackages

	err = json.Unmarshal(resp.Body(), &packages)
	if err != nil {
		return nil, err
	}

	if len(packages.Packages) == 0 {
		return nil, nil
	}

	if len(packages.Packages) != 1 {
		return nil, fmt.Errorf("unable to get package by id: unexpected number of packages returned %d", len(packages.Packages))
	}
	return &packages.Packages[0], nil
}
func (a apihubClientImpl) GetRsaPublicKey(ctx secctx.SecurityContext) (*view.PublicKey, error) {
	req := a.makeRequest(ctx)
	resp, err := req.Get(fmt.Sprintf("%s/api/v2/auth/publicKey", a.apihubUrl))
	if err != nil {
		return nil, err
	}
	if resp.StatusCode() != http.StatusOK {
		if resp.StatusCode() == http.StatusNotFound {
			return nil, nil
		}
		if authErr := checkUnauthorized(resp); authErr != nil {
			return nil, authErr
		}
		return nil, fmt.Errorf("failed to get rsa public key from apihub: status code %d", resp.StatusCode())
	}
	publicKey := view.PublicKey{
		Value: resp.Body(),
	}
	return &publicKey, nil
}

func (a apihubClientImpl) GetUserPackagesPromoteStatuses(ctx secctx.SecurityContext, packagesReq view.PackagesReq) (view.AvailablePackagePromoteStatuses, error) {
	req := a.makeRequest(ctx)
	req.SetBody(packagesReq)

	resp, err := req.Post(fmt.Sprintf("%s/api/v2/users/%s/availablePackagePromoteStatuses", a.apihubUrl, url.QueryEscape(ctx.GetUserId())))
	if err != nil {
		return nil, err
	}
	if resp.StatusCode() != http.StatusOK {
		if resp.StatusCode() == http.StatusNotFound {
			return nil, nil
		}
		if authErr := checkUnauthorized(resp); authErr != nil {
			return nil, authErr
		}
		return nil, fmt.Errorf("failed to get user packages promote statuses by request %v: status code %d", packagesReq, resp.StatusCode())
	}
	var result view.AvailablePackagePromoteStatuses
	err = json.Unmarshal(resp.Body(), &result)
	if err != nil {
		return nil, err
	}
	return result, nil
}

func (a apihubClientImpl) CheckApiKeyValid(apiKey string) (bool, error) {
	req := a.restyClient.R()

	req.SetHeader("api-key", apiKey)

	resp, err := req.Get(fmt.Sprintf("%s/api/v1/system/info", a.apihubUrl))
	if err != nil {
		return false, fmt.Errorf("failed to check api key: %w", err)
	}
	if resp.StatusCode() != http.StatusOK {
		if authErr := checkUnauthorized(resp); authErr != nil {
			return false, nil
		}
		log.Errorf("Failed to check api key: unexpected status code %d", resp.StatusCode())
		return false, fmt.Errorf("failed to check api key: status code %d", resp.StatusCode())
	}
	return true, nil
}

func (a apihubClientImpl) CheckAuthToken(ctx context.Context, token string) (bool, error) {
	req := a.restyClient.R()
	req.SetContext(ctx)
	req.SetHeader("Cookie", fmt.Sprintf("%s=%s", view.AccessTokenCookieName, token))

	resp, err := req.Get(fmt.Sprintf("%s/api/v1/auth/token", a.apihubUrl))
	if err != nil {
		return false, fmt.Errorf("failed to check auth token: %w", err)
	}
	if resp.StatusCode() != http.StatusOK {
		if authErr := checkUnauthorized(resp); authErr != nil {
			return false, nil
		}
		log.Errorf("Failed to check auth token: unexpected status code %d", resp.StatusCode())
		return false, fmt.Errorf("failed to check auth token: status code %d", resp.StatusCode())
	}
	return true, nil
}

func (a apihubClientImpl) GetSystemConfiguration() (*view.ApihubSystemConfigurationInfo, error) {
	req := a.makeRequest(secctx.CreateSystemContext())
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

func (a apihubClientImpl) GetApiKeyByKey(ctx context.Context, apiKey string) (*view.ApihubApiKeyView, error) {
	req := a.restyClient.R()
	req.SetContext(ctx)
	req.SetHeader("api-key", apiKey)

	resp, err := req.Get(fmt.Sprintf("%s/api/v2/auth/apiKey", a.apihubUrl))
	if err != nil {
		return nil, fmt.Errorf("failed to get api key: %w", err)
	}
	if resp.StatusCode() != http.StatusOK {
		if resp.StatusCode() == http.StatusNotFound {
			return nil, nil
		}
		if resp.StatusCode() == http.StatusUnauthorized || resp.StatusCode() == http.StatusForbidden {
			// an unknown or rejected key means invalid credentials, not a service failure
			return nil, nil
		}
		log.Errorf("Failed to get api key: unexpected status code %d", resp.StatusCode())
		return nil, fmt.Errorf("failed to get api key: status code %d", resp.StatusCode())
	}

	var apiKeyView view.ApihubApiKeyView
	err = json.Unmarshal(resp.Body(), &apiKeyView)
	if err != nil {
		return nil, err
	}

	return &apiKeyView, nil
}

func (a apihubClientImpl) GetPatByPAT(ctx context.Context, pat string) (*view.PersonalAccessTokenExtAuthView, error) {
	req := a.restyClient.R()
	req.SetContext(ctx)
	req.SetHeader("X-Personal-Access-Token", pat)

	resp, err := req.Get(fmt.Sprintf("%s/api/v2/auth/pat", a.apihubUrl))
	if err != nil {
		return nil, fmt.Errorf("failed to get pat by token: %w", err)
	}
	if resp.StatusCode() != http.StatusOK {
		if resp.StatusCode() == http.StatusNotFound {
			return nil, nil
		}
		if authErr := checkUnauthorized(resp); authErr != nil {
			return nil, authErr
		}
		log.Errorf("Failed to get pat by token: unexpected status code %d", resp.StatusCode())
		return nil, fmt.Errorf("failed to get pat by token: status code %d", resp.StatusCode())
	}

	var patView view.PersonalAccessTokenExtAuthView
	err = json.Unmarshal(resp.Body(), &patView)
	if err != nil {
		return nil, err
	}

	return &patView, nil
}

func (a apihubClientImpl) makeRequest(ctx secctx.SecurityContext) *resty.Request {
	req := a.restyClient.R()
	if ctx.GetUserToken() != "" {
		req.SetHeader("Authorization", fmt.Sprintf("Bearer %s", ctx.GetUserToken()))
	} else {
		req.SetHeader("api-key", a.accessToken)
	}
	return req
}
