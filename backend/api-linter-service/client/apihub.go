package client

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/url"
	"strconv"
	"strings"

	"github.com/Netcracker/qubership-apihub/backend/api-linter-service/exception"
	"github.com/Netcracker/qubership-apihub/backend/api-linter-service/secctx"
	"github.com/Netcracker/qubership-apihub/backend/api-linter-service/utils"
	"github.com/Netcracker/qubership-apihub/backend/api-linter-service/view"

	"time"

	log "github.com/sirupsen/logrus"
	"gopkg.in/resty.v1"
)

const (
	apihubCompareTimeout       = 120 * time.Second
	apihubComparePollInterval  = time.Second
	apihubCompareStatusRunning = "running"
	apihubCompareStatusError   = "error"
)

type ApihubClient interface {
	GetRsaPublicKey(ctx context.Context) (*view.PublicKey, error)
	GetApiKeyByKey(apiKey string) (*view.ApihubApiKeyView, error)

	GetPackagesList(ctx context.Context, packageListReq view.PackageListReq) (*view.Packages, error)
	GetPackageById(ctx context.Context, id string) (*view.SimplePackage, error)
	GetVersion(ctx context.Context, id, version string, includeSummary bool, includeOperations bool) (*view.VersionContent, error)
	ListPackageVersions(ctx context.Context, packageId string) ([]view.PackageVersion, error)

	GetVersionDocuments(ctx context.Context, packageId, version string) (*view.VersionDocuments, error)
	GetDocumentRawData(ctx context.Context, packageId, version string, fileId string) ([]byte, error)
	GetDocumentDetails(ctx context.Context, packageId, version string, slug string) (*view.PublishedDocument, error)
	GetVersionChanges(ctx context.Context, packageId string, version string, prevVersionPackageId string, prevVersion string, apiType string, limit int, page int) (*view.VersionChangesView, error)

	GetOperationsList(ctx context.Context, packageId string, version string, apiType view.OpApiType, operationListReq view.OperationListRequest) (*view.CommonOperations, error)
	GetOperationWithData(ctx context.Context, packageId, version string, apiType view.OpApiType, operationId string) (*view.Operation, error)

	CheckAuthToken(ctx context.Context, token string) (bool, error)
	GetUserByPAT(ctx context.Context, token string) (*view.User, error)
	GetPatByPAT(ctx context.Context, token string) (*view.PersonalAccessTokenExtAuthView, error)

	GetAvailableRoles(ctx context.Context, packageId string) (*view.PackageRoles, error)

	GetSystemInfo(ctx context.Context) (*view.ApihubSystemInfo, error)
}

func NewApihubClient(apihubUrl, accessToken string) (ApihubClient, error) {
	parsedApihubUrl, err := url.Parse(apihubUrl)
	apihubHost := ""
	if err != nil {
		log.Errorf("Can't parse apihub url: %v", err)
	} else {
		apihubHost = parsedApihubUrl.Hostname()
	}

	cl, err := newSecureHTTPClient(time.Second * 60)
	if err != nil {
		return nil, fmt.Errorf("create APIHUB HTTP client: %w", err)
	}
	client := resty.NewWithClient(cl)
	if apihubHost != "" {
		// resty.DomainCheckRedirectPolicy refuses a redirect with an error that can be recognized only by
		// its text. This policy returns a CustomError instead, which apihubTransportError returns as is,
		// so the refusal is not retried.
		client.SetRedirectPolicy(resty.RedirectPolicyFunc(func(req *http.Request, _ []*http.Request) error {
			if !strings.EqualFold(req.URL.Hostname(), apihubHost) {
				return &exception.CustomError{
					Status:  http.StatusBadGateway,
					Code:    exception.ApihubRequestFailed,
					Message: exception.ApihubRequestFailedMsg,
					Debug:   fmt.Sprintf("redirect to host %s is not allowed", req.URL.Hostname()),
				}
			}
			return nil
		}))
	}

	return &apihubClientImpl{apihubUrl: apihubUrl, accessToken: accessToken, apiHubHost: apihubHost, client: client}, nil
}

type apihubClientImpl struct {
	apihubUrl   string
	accessToken string
	apiHubHost  string
	client      *resty.Client
}

func (a apihubClientImpl) GetApiKeyByKey(apiKey string) (*view.ApihubApiKeyView, error) {
	cl, err := newSecureHTTPClient(time.Second * 60)
	if err != nil {
		return nil, err
	}

	client := resty.NewWithClient(cl)
	req := client.R()

	req.SetHeader("api-key", apiKey)

	resp, err := req.Get(fmt.Sprintf("%s/api/v2/auth/apiKey", a.apihubUrl))
	if err != nil {
		return nil, fmt.Errorf("failed to get api key: %w", apihubTransportError(err))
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
		return nil, fmt.Errorf("failed to get api key: %w", apihubStatusError(resp.StatusCode()))
	}

	var apiKeyView view.ApihubApiKeyView
	err = json.Unmarshal(resp.Body(), &apiKeyView)
	if err != nil {
		return nil, fmt.Errorf("failed to unmarshal api key: %w", apihubUnmarshalError(err))
	}

	return &apiKeyView, nil
}

func checkUnauthorized(resp *resty.Response) error {
	if resp != nil && (resp.StatusCode() == http.StatusUnauthorized || resp.StatusCode() == http.StatusForbidden) {
		log.Errorf("Incorrect api key detected!")
		return &exception.CustomError{
			Status:  http.StatusFailedDependency,
			Code:    exception.NoApihubAccess,
			Message: exception.NoApihubAccessMsg,
			Params:  map[string]interface{}{"code": strconv.Itoa(resp.StatusCode())},
		}
	}
	return nil
}

func (a apihubClientImpl) GetRsaPublicKey(ctx context.Context) (*view.PublicKey, error) {
	req := a.makeRequest(ctx)
	resp, err := req.Get(fmt.Sprintf("%s/api/v2/auth/publicKey", a.apihubUrl))
	if err != nil {
		return nil, fmt.Errorf("failed to get rsa public key: %w", apihubTransportError(err))
	}
	if resp.StatusCode() != http.StatusOK {
		if authErr := checkUnauthorized(resp); authErr != nil {
			return nil, authErr
		}
		if resp.StatusCode() == http.StatusNotFound {
			return nil, nil
		}
		return nil, fmt.Errorf("failed to get rsa public key: %w", apihubStatusError(resp.StatusCode()))
	}

	publicKey := view.PublicKey{
		Value: resp.Body(),
	}
	return &publicKey, nil
}

func (a apihubClientImpl) GetPackagesList(ctx context.Context, packageListReq view.PackageListReq) (*view.Packages, error) {
	req := a.makeRequest(ctx)

	if packageListReq.TextFilter != "" {
		req.SetQueryParam("textFilter", packageListReq.TextFilter)
	}
	if packageListReq.ParentID != "" {
		req.SetQueryParam("parentId", packageListReq.ParentID)
	}
	if len(packageListReq.Kind) > 0 {
		req.SetQueryParam("kind", strings.Join(packageListReq.Kind, ","))
	}
	if packageListReq.ServiceName != "" {
		req.SetQueryParam("serviceName", packageListReq.ServiceName)
	}

	if packageListReq.ShowParents != nil {
		req.SetQueryParam("showParents", strconv.FormatBool(*packageListReq.ShowParents))
	}
	if packageListReq.LastReleaseVersionDetails != nil {
		req.SetQueryParam("lastReleaseVersionDetails", strconv.FormatBool(*packageListReq.LastReleaseVersionDetails))
	}
	if packageListReq.ShowAllDescendants != nil {
		req.SetQueryParam("showAllDescendants", strconv.FormatBool(*packageListReq.ShowAllDescendants))
	}

	// Set integer parameters
	if packageListReq.Limit != nil {
		req.SetQueryParam("limit", strconv.Itoa(*packageListReq.Limit))
	}
	if packageListReq.Page != nil {
		req.SetQueryParam("page", strconv.Itoa(*packageListReq.Page))
	}

	resp, err := req.Get(fmt.Sprintf("%s/api/v2/packages", a.apihubUrl))
	if err != nil {
		return nil, fmt.Errorf("failed to list packages: %w", apihubTransportError(err))
	}

	// Check for error status codes
	if resp.StatusCode() != http.StatusOK {
		if resp.StatusCode() == http.StatusNotFound {
			return nil, nil
		}
		if authErr := checkUnauthorized(resp); authErr != nil {
			return nil, authErr
		}
		return nil, fmt.Errorf("failed to list packages: %w", apihubStatusError(resp.StatusCode()))
	}

	// Parse successful response
	var packageResponse view.Packages
	err = json.Unmarshal(resp.Body(), &packageResponse)
	if err != nil {
		return nil, fmt.Errorf("failed to unmarshal packages: %w", apihubUnmarshalError(err))
	}

	return &packageResponse, nil
}

func (a apihubClientImpl) GetPackageById(ctx context.Context, id string) (*view.SimplePackage, error) {
	req := a.makeRequest(ctx)

	resp, err := req.Get(fmt.Sprintf("%s/api/v2/packages/%s", a.apihubUrl, url.PathEscape(id)))

	if err != nil {
		return nil, fmt.Errorf("failed to get package %s: %w", id, apihubTransportError(err))
	}
	if resp.StatusCode() != http.StatusOK {
		if resp.StatusCode() == http.StatusNotFound {
			return nil, nil
		}
		if authErr := checkUnauthorized(resp); authErr != nil {
			return nil, authErr
		}
		return nil, fmt.Errorf("failed to get package by id %s: %w", id, apihubStatusError(resp.StatusCode()))
	}

	var pkg view.SimplePackage

	err = json.Unmarshal(resp.Body(), &pkg)
	if err != nil {
		return nil, fmt.Errorf("failed to unmarshal package %s: %w", id, apihubUnmarshalError(err))
	}
	return &pkg, nil
}

func (a apihubClientImpl) GetVersion(ctx context.Context, id, version string, includeSummary bool, includeOperations bool) (*view.VersionContent, error) {
	req := a.makeRequest(ctx)

	if includeSummary {
		req.SetQueryParam("includeSummary", strconv.FormatBool(includeSummary))
	}
	if includeOperations {
		req.SetQueryParam("includeOperations", strconv.FormatBool(includeOperations))
	}

	resp, err := req.Get(fmt.Sprintf("%s/api/v3/packages/%s/versions/%s", a.apihubUrl, url.PathEscape(id), url.PathEscape(version)))
	if err != nil {
		return nil, fmt.Errorf("failed to get version %s for id %s: %w", version, id, apihubTransportError(err))
	}
	if resp.StatusCode() != http.StatusOK {
		if resp.StatusCode() == http.StatusNotFound {
			return nil, nil
		}
		if authErr := checkUnauthorized(resp); authErr != nil {
			return nil, authErr
		}
		return nil, fmt.Errorf("failed to get version %s for id %s: %w", version, id, apihubStatusError(resp.StatusCode()))
	}
	var pVersion view.VersionContent
	err = json.Unmarshal(resp.Body(), &pVersion)
	if err != nil {
		return nil, fmt.Errorf("failed to unmarshal version %s for id %s: %w", version, id, apihubUnmarshalError(err))
	}
	return &pVersion, nil
}

func (a apihubClientImpl) ListPackageVersions(ctx context.Context, packageId string) ([]view.PackageVersion, error) {
	var allVersions []view.PackageVersion
	limit := 100
	page := 0

	for {
		req := a.makeRequest(ctx)
		req.SetQueryParam("limit", strconv.Itoa(limit))
		req.SetQueryParam("page", strconv.Itoa(page))

		resp, err := req.Get(fmt.Sprintf("%s/api/v3/packages/%s/versions", a.apihubUrl, url.PathEscape(packageId)))
		if err != nil {
			return nil, fmt.Errorf("failed to list versions for package %s: %w", packageId, apihubTransportError(err))
		}

		if resp.StatusCode() != http.StatusOK {
			if resp.StatusCode() == http.StatusNotFound {
				return nil, nil
			}
			if authErr := checkUnauthorized(resp); authErr != nil {
				return nil, authErr
			}
			return nil, fmt.Errorf("failed to list versions for package %s: %w", packageId, apihubStatusError(resp.StatusCode()))
		}

		var versionsResp view.PackageVersionsResponse
		if err := json.Unmarshal(resp.Body(), &versionsResp); err != nil {
			return nil, fmt.Errorf("failed to unmarshal versions for package %s: %w", packageId, apihubUnmarshalError(err))
		}

		allVersions = append(allVersions, versionsResp.Versions...)
		if len(versionsResp.Versions) < limit {
			break
		}
		page++
	}

	return allVersions, nil
}

func (a apihubClientImpl) GetVersionDocuments(ctx context.Context, packageId, version string) (*view.VersionDocuments, error) {
	req := a.makeRequest(ctx)
	resp, err := req.Get(fmt.Sprintf("%s/api/v2/packages/%s/versions/%s/documents", a.apihubUrl, url.PathEscape(packageId), url.PathEscape(version)))
	if err != nil {
		return nil, fmt.Errorf("failed to get version %s for id %s: %w", version, packageId, apihubTransportError(err))
	}

	if resp.StatusCode() != http.StatusOK {
		if resp.StatusCode() == http.StatusNotFound {
			return nil, nil
		}
		if authErr := checkUnauthorized(resp); authErr != nil {
			return nil, authErr
		}
		return nil, fmt.Errorf("failed to get version documents for version %s, id %s: %w", version, packageId, apihubStatusError(resp.StatusCode()))
	}
	var versionDocuments view.VersionDocuments
	err = json.Unmarshal(resp.Body(), &versionDocuments)
	if err != nil {
		return nil, fmt.Errorf("failed to unmarshal version documents for version %s, id %s: %w", version, packageId, apihubUnmarshalError(err))
	}
	return &versionDocuments, nil
}

func (a apihubClientImpl) GetDocumentRawData(ctx context.Context, packageId, version string, fileSlug string) ([]byte, error) {
	req := a.makeRequest(ctx)
	resp, err := req.Get(fmt.Sprintf("%s/api/v2/packages/%s/versions/%s/files/%s/raw", a.apihubUrl, url.PathEscape(packageId), url.PathEscape(version), url.PathEscape(fileSlug)))
	if err != nil {
		return nil, fmt.Errorf("failed to get document %s for package %s, version %s: %w", fileSlug, packageId, version, apihubTransportError(err))
	}
	if resp.StatusCode() != http.StatusOK {
		if resp.StatusCode() == http.StatusNotFound {
			return nil, nil
		}
		if authErr := checkUnauthorized(resp); authErr != nil {
			return nil, authErr
		}
		return nil, fmt.Errorf("failed to get document %s for package %s, version %s: %w", fileSlug, packageId, version, apihubStatusError(resp.StatusCode()))
	}

	body := resp.Body()
	if len(body) == 0 {
		// Return a non-nil empty slice so callers can distinguish a 0-byte 200 OK body from a 404 (nil).
		return []byte{}, nil
	}
	return body, nil
}

func (a apihubClientImpl) GetDocumentDetails(ctx context.Context, packageId, version string, slug string) (*view.PublishedDocument, error) {
	req := a.makeRequest(ctx)
	resp, err := req.Get(fmt.Sprintf("%s/api/v3/packages/%s/versions/%s/documents/%s", a.apihubUrl, url.PathEscape(packageId), url.PathEscape(version), url.PathEscape(slug)))
	if err != nil {
		return nil, fmt.Errorf("failed to get document details for package %s, version %s, slug %s: %w", packageId, version, slug, apihubTransportError(err))
	}
	if resp.StatusCode() != http.StatusOK {
		if resp.StatusCode() == http.StatusNotFound {
			return nil, nil
		}
		if authErr := checkUnauthorized(resp); authErr != nil {
			return nil, authErr
		}
		return nil, fmt.Errorf("failed to get document details for version %s, id %s: %w", version, packageId, apihubStatusError(resp.StatusCode()))
	}
	var publishedDocument view.PublishedDocument
	err = json.Unmarshal(resp.Body(), &publishedDocument)
	if err != nil {
		return nil, fmt.Errorf("failed to unmarshal document details for package %s, version %s, slug %s: %w", packageId, version, slug, apihubUnmarshalError(err))
	}
	return &publishedDocument, nil
}

func (a apihubClientImpl) GetVersionChanges(ctx context.Context, packageId string, version string, prevVersionPackageId string, prevVersion string, apiType string, limit int, page int) (*view.VersionChangesView, error) {
	req := a.makeRequest(ctx)
	if prevVersionPackageId == "" {
		prevVersionPackageId = packageId
	}
	req.QueryParam.Add("limit", strconv.Itoa(limit))
	req.QueryParam.Add("page", strconv.Itoa(page))
	req.QueryParam.Add("previousVersionPackageId", prevVersionPackageId)
	req.QueryParam.Add("previousVersion", prevVersion)
	changesUrl := fmt.Sprintf("%s/api/v4/packages/%s/versions/%s/%s/changes", a.apihubUrl, url.PathEscape(packageId), url.PathEscape(version), apiType)
	resp, err := req.Get(changesUrl)
	if err != nil {
		return nil, fmt.Errorf("failed to get version %s changes for package id %s: %w", version, packageId, apihubTransportError(err))
	}

	if resp.StatusCode() != http.StatusOK {
		if authErr := checkUnauthorized(resp); authErr != nil {
			return nil, authErr
		}
		if resp.StatusCode() == http.StatusNotFound {
			log.Infof("Missing changes detected for packageId = %s, version = %s, prev version = %s. Trying to build it.", packageId, version, prevVersion)
			compareCtx, cancel := context.WithTimeout(ctx, apihubCompareTimeout)
			defer cancel()
			for {
				if compareCtx.Err() != nil {
					if ctx.Err() == nil {
						return nil, apihubCompareTimeoutError(packageId, version, prevVersion)
					}
					return nil, fmt.Errorf("failed to wait for %s version comparison for package id %s: %w", version, packageId, apihubTransportError(ctx.Err()))
				}
				compReqBody := view.CompareVersionsReq{
					PackageId:                packageId,
					Version:                  version,
					PreviousVersion:          prevVersion,
					PreviousVersionPackageId: prevVersionPackageId,
				}

				compReq := a.makeRequest(compareCtx)
				compReq.SetBody(compReqBody)
				compResp, err := compReq.Post(fmt.Sprintf("%s/api/v2/compare", a.apihubUrl))
				if err != nil {
					if authErr := checkUnauthorized(compResp); authErr != nil {
						return nil, authErr
					}
					if ctx.Err() == nil && errors.Is(compareCtx.Err(), context.DeadlineExceeded) {
						return nil, apihubCompareTimeoutError(packageId, version, prevVersion)
					}
					return nil, fmt.Errorf("failed to start %s version comparison for package id %s: %w", version, packageId, apihubTransportError(err))
				}
				if compResp.StatusCode() == http.StatusCreated || compResp.StatusCode() == http.StatusAccepted {
					if compResp.StatusCode() == http.StatusAccepted {
						var compareStatus struct {
							Status  string `json:"status"`
							Message string `json:"message"`
						}
						if err := json.Unmarshal(compResp.Body(), &compareStatus); err != nil {
							return nil, fmt.Errorf("failed to parse %s version comparison status for package id %s: %w", version, packageId, apihubUnmarshalError(err))
						}
						switch compareStatus.Status {
						case apihubCompareStatusRunning:
						case apihubCompareStatusError:
							details := compareStatus.Message
							if details == "" {
								details = fmt.Sprintf("package %s, version %s, previous version %s", packageId, version, prevVersion)
							}
							var compareErr error = &exception.CustomError{
								Status:  http.StatusBadGateway,
								Code:    exception.ApihubCompareFailed,
								Message: exception.ApihubCompareFailedMsg,
								Debug:   details,
							}
							return nil, fmt.Errorf("failed to compare version %s for package id %s: %w", version, packageId, compareErr)
						default:
							var statusErr error = &exception.CustomError{
								Status:  http.StatusBadGateway,
								Code:    exception.ApihubRequestFailed,
								Message: exception.ApihubRequestFailedMsg,
								Debug:   fmt.Sprintf("unexpected compare status %q", compareStatus.Status),
							}
							return nil, fmt.Errorf("failed to compare version %s for package id %s: %w", version, packageId, statusErr)
						}
					}
					timer := time.NewTimer(apihubComparePollInterval)
					select {
					case <-compareCtx.Done():
						timer.Stop()
						if ctx.Err() == nil {
							return nil, apihubCompareTimeoutError(packageId, version, prevVersion)
						}
						return nil, fmt.Errorf("failed to wait for %s version comparison for package id %s: %w", version, packageId, apihubTransportError(ctx.Err()))
					case <-timer.C:
					}
					continue
				}
				if compResp.StatusCode() == http.StatusOK {
					resp, err = req.SetContext(compareCtx).Get(changesUrl)
					if err != nil {
						if ctx.Err() == nil && errors.Is(compareCtx.Err(), context.DeadlineExceeded) {
							return nil, apihubCompareTimeoutError(packageId, version, prevVersion)
						}
						return nil, fmt.Errorf("failed to get version %s changes after generate for package id %s: %w", version, packageId, apihubTransportError(err))
					}

					if resp.StatusCode() == http.StatusOK {
						break
					}
					if authErr := checkUnauthorized(resp); authErr != nil {
						return nil, authErr
					}
					return nil, fmt.Errorf("failed to get version changes after generate for version %s, package id %s: %w", version, packageId, apihubStatusError(resp.StatusCode()))
				}
				if authErr := checkUnauthorized(compResp); authErr != nil {
					return nil, authErr
				}
				return nil, fmt.Errorf("failed to start %s version comparison for package id %s: %w", version, packageId, apihubStatusError(compResp.StatusCode()))
			}
		} else {
			return nil, fmt.Errorf("failed to get version changes for version %s, package id %s: %w", version, packageId, apihubStatusError(resp.StatusCode()))
		}
	}
	var pVersion view.VersionChangesView
	err = json.Unmarshal(resp.Body(), &pVersion)
	if err != nil {
		return nil, fmt.Errorf("failed to unmarshal version changes for version %s, package id %s: %w", version, packageId, apihubUnmarshalError(err))
	}
	return &pVersion, nil
}

func (a apihubClientImpl) GetOperationsList(ctx context.Context, packageId string, version string, apiType view.OpApiType, operationListReq view.OperationListRequest) (*view.CommonOperations, error) {
	req := a.makeRequest(ctx)
	req.QueryParam.Add("page", strconv.Itoa(operationListReq.Page))
	req.QueryParam.Add("limit", strconv.Itoa(operationListReq.Limit))
	req.QueryParam.Add("deprecated", operationListReq.Deprecated)
	req.QueryParam.Add("kind", operationListReq.Kind)
	resp, err := req.Get(fmt.Sprintf("%s/api/v2/packages/%s/versions/%s/%s/operations", a.apihubUrl, url.PathEscape(packageId), url.PathEscape(version), apiType))
	if err != nil {
		return nil, fmt.Errorf("failed to get version rest operations: %w", apihubTransportError(err))
	}

	if resp.StatusCode() != http.StatusOK {
		if resp.StatusCode() == http.StatusNotFound {
			return nil, nil
		}
		if authErr := checkUnauthorized(resp); authErr != nil {
			return nil, authErr
		}
		return nil, fmt.Errorf("failed to get version rest operations: %w", apihubStatusError(resp.StatusCode()))
	}

	var operations view.CommonOperations
	err = json.Unmarshal(resp.Body(), &operations)
	if err != nil {
		return nil, fmt.Errorf("failed to unmarshal version rest operations: %w", apihubUnmarshalError(err))
	}
	return &operations, nil
}

func (a apihubClientImpl) GetOperationWithData(ctx context.Context, packageId, version string, apiType view.OpApiType, operationId string) (*view.Operation, error) {
	req := a.makeRequest(ctx)
	resp, err := req.Get(fmt.Sprintf("%s/api/v2/packages/%s/versions/%s/%s/operations/%s", a.apihubUrl, url.PathEscape(packageId), url.PathEscape(version), apiType, url.PathEscape(operationId)))
	if err != nil {
		return nil, fmt.Errorf("failed to get operation with data for package %s, version %s, operation id %s: %w", packageId, version, operationId, apihubTransportError(err))
	}
	if resp.StatusCode() != http.StatusOK {
		if authErr := checkUnauthorized(resp); authErr != nil {
			return nil, authErr
		}
		return nil, fmt.Errorf("failed to get operation with data for package %s, version %s, operation id %s: %w", packageId, version, operationId, apihubStatusError(resp.StatusCode()))
	}
	var operation view.Operation
	err = json.Unmarshal(resp.Body(), &operation)
	if err != nil {
		return nil, fmt.Errorf("failed to unmarshal operation with data for package %s, version %s, operation id %s: %w", packageId, version, operationId, apihubUnmarshalError(err))
	}
	return &operation, nil
}

func (a apihubClientImpl) CheckAuthToken(ctx context.Context, token string) (bool, error) {
	cl, err := newSecureHTTPClient(time.Second * 60)
	if err != nil {
		return false, err
	}

	client := resty.NewWithClient(cl)
	req := client.R()
	req.SetContext(ctx)
	req.SetHeader("Cookie", fmt.Sprintf("%s=%s", view.AccessTokenCookieName, token))

	resp, err := req.Get(fmt.Sprintf("%s/api/v1/auth/token", a.apihubUrl))
	if err != nil {
		return false, fmt.Errorf("failed to check auth token: %w", apihubTransportError(err))
	}
	if resp.StatusCode() != http.StatusOK {
		if authErr := checkUnauthorized(resp); authErr != nil {
			return false, nil
		}
		log.Errorf("Failed to check auth token: unexpected status code %d", resp.StatusCode())
		return false, fmt.Errorf("failed to check auth token: %w", apihubStatusError(resp.StatusCode()))
	}
	return true, nil
}

func (a apihubClientImpl) GetUserByPAT(ctx context.Context, token string) (*view.User, error) {
	cl, err := newSecureHTTPClient(time.Second * 60)
	if err != nil {
		return nil, err
	}

	client := resty.NewWithClient(cl)
	req := client.R()
	req.SetContext(ctx)
	req.SetHeader("X-Personal-Access-Token", token)

	resp, err := req.Get(fmt.Sprintf("%s/api/v1/user", a.apihubUrl))
	if err != nil {
		return nil, fmt.Errorf("failed to get user by PAT: %w", apihubTransportError(err))
	}
	if resp.StatusCode() != http.StatusOK {
		if resp.StatusCode() == http.StatusNotFound {
			return nil, nil
		}
		if authErr := checkUnauthorized(resp); authErr != nil {
			return nil, nil
		}
		log.Errorf("Failed to get user by PAT: unexpected status code %d", resp.StatusCode())
		return nil, fmt.Errorf("failed to get user by PAT: %w", apihubStatusError(resp.StatusCode()))
	}

	var user view.User
	err = json.Unmarshal(resp.Body(), &user)
	if err != nil {
		return nil, fmt.Errorf("failed to unmarshal user by PAT: %w", apihubUnmarshalError(err))
	}

	return &user, nil
}

func (a apihubClientImpl) GetPatByPAT(ctx context.Context, token string) (*view.PersonalAccessTokenExtAuthView, error) {
	cl, err := newSecureHTTPClient(time.Second * 60)
	if err != nil {
		return nil, err
	}

	client := resty.NewWithClient(cl)
	req := client.R()
	req.SetContext(ctx)
	req.SetHeader("X-Personal-Access-Token", token)

	resp, err := req.Get(fmt.Sprintf("%s/api/v2/auth/pat", a.apihubUrl))
	if err != nil {
		return nil, fmt.Errorf("failed to get pat by token: %w", apihubTransportError(err))
	}
	if resp.StatusCode() != http.StatusOK {
		if resp.StatusCode() == http.StatusNotFound {
			return nil, nil
		}
		if authErr := checkUnauthorized(resp); authErr != nil {
			return nil, nil
		}
		log.Errorf("Failed to get pat by token: unexpected status code %d", resp.StatusCode())
		return nil, fmt.Errorf("failed to get pat by token: %w", apihubStatusError(resp.StatusCode()))
	}

	var pat view.PersonalAccessTokenExtAuthView
	err = json.Unmarshal(resp.Body(), &pat)
	if err != nil {
		return nil, fmt.Errorf("failed to unmarshal pat by token: %w", apihubUnmarshalError(err))
	}

	return &pat, nil
}

func (a apihubClientImpl) GetAvailableRoles(ctx context.Context, packageId string) (*view.PackageRoles, error) {
	req := a.makeRequest(ctx)

	resp, err := req.Get(fmt.Sprintf("%s/api/v2/packages/%s/availableRoles", a.apihubUrl, packageId))
	if err != nil {
		return nil, fmt.Errorf("failed to get available roles for package '%s': %w", packageId, apihubTransportError(err))
	}
	if resp.StatusCode() != http.StatusOK {
		if resp.StatusCode() == http.StatusNotFound {
			// APIHUB answers 404 for a package that does not exist or is out of the api key scope
			return nil, nil
		}
		if authErr := checkUnauthorized(resp); authErr != nil {
			return nil, nil
		}
		return nil, fmt.Errorf("failed to get available roles for package '%s': %w", packageId, apihubStatusError(resp.StatusCode()))
	}

	var roles view.PackageRoles
	err = json.Unmarshal(resp.Body(), &roles)
	if err != nil {
		return nil, fmt.Errorf("failed to unmarshal available roles for package '%s': %w", packageId, apihubUnmarshalError(err))
	}

	return &roles, nil
}

func (a apihubClientImpl) GetSystemInfo(ctx context.Context) (*view.ApihubSystemInfo, error) {
	req := a.makeRequest(ctx)
	resp, err := req.Get(fmt.Sprintf("%s/api/v1/system/info", a.apihubUrl))
	if err != nil {
		return nil, fmt.Errorf("failed to get APIHUB system info: %w", apihubTransportError(err))
	}
	if resp.StatusCode() != http.StatusOK {
		return nil, fmt.Errorf("failed to get APIHUB system info: %w", apihubStatusError(resp.StatusCode()))
	}
	var config view.ApihubSystemInfo
	err = json.Unmarshal(resp.Body(), &config)
	if err != nil {
		return nil, fmt.Errorf("failed to unmarshal APIHUB system info: %w", apihubUnmarshalError(err))
	}
	return &config, nil
}

func apihubTransportError(err error) error {
	if errors.Is(err, context.Canceled) {
		return err
	}
	// The Go HTTP client returns the error of a failed request as *url.Error, with the cause in Err.
	// Err is a CustomError only when the redirect policy above refuses a redirect; it is returned as is.
	var urlErr *url.Error
	if errors.As(err, &urlErr) {
		if customErr, ok := urlErr.Err.(*exception.CustomError); ok {
			return customErr
		}
	}
	return &exception.CustomError{
		Status:    http.StatusBadGateway,
		Code:      exception.ApihubRequestFailed,
		Message:   exception.ApihubRequestFailedMsg,
		Debug:     err.Error(),
		Retriable: !isPermanentTransportError(err),
	}
}

func isPermanentTransportError(err error) bool {
	if utils.IsTLSError(err) || errors.Is(err, http.ErrSchemeMismatch) {
		return true
	}
	var urlErr *url.Error
	return errors.As(err, &urlErr) && urlErr.Op == "parse"
}

func apihubStatusError(statusCode int) error {
	details := fmt.Sprintf("status code %d", statusCode)
	if statusCode == http.StatusNotFound {
		return &exception.CustomError{
			Status:    http.StatusNotFound,
			Code:      exception.ApihubResourceNotFound,
			Message:   exception.ApihubResourceNotFoundMsg,
			Debug:     details,
			Retriable: true,
		}
	}
	retriable := statusCode == http.StatusRequestTimeout ||
		statusCode == http.StatusTooEarly ||
		statusCode == http.StatusTooManyRequests ||
		(statusCode >= http.StatusInternalServerError &&
			statusCode != http.StatusNotImplemented &&
			statusCode != http.StatusHTTPVersionNotSupported)
	return &exception.CustomError{
		Status:    http.StatusBadGateway,
		Code:      exception.ApihubRequestFailed,
		Message:   exception.ApihubRequestFailedMsg,
		Debug:     details,
		Retriable: retriable,
	}
}

func apihubCompareTimeoutError(packageId string, version string, prevVersion string) error {
	log.Warnf("VersionChanges timed out for package %s version %s!", packageId, version)
	var timeoutErr error = &exception.CustomError{
		Status:    http.StatusGatewayTimeout,
		Code:      exception.ApihubCompareTimeout,
		Message:   exception.ApihubCompareTimeoutMsg,
		Debug:     fmt.Sprintf("package %s, version %s, previous version %s", packageId, version, prevVersion),
		Retriable: true,
	}
	return fmt.Errorf("failed to get version changes for package id %s, version %s: %w", packageId, version, timeoutErr)
}

func apihubUnmarshalError(err error) error {
	return &exception.CustomError{
		Status:  http.StatusBadGateway,
		Code:    exception.ApihubRequestFailed,
		Message: exception.ApihubRequestFailedMsg,
		Debug:   fmt.Sprintf("invalid JSON response: %s", err.Error()),
	}
}

func newSecureHTTPClient(timeout time.Duration) (*http.Client, error) {
	tlsConfig, err := utils.BuildSecureTLSConfig(nil)
	if err != nil {
		return nil, err
	}
	tr := http.Transport{TLSClientConfig: tlsConfig}
	return &http.Client{Transport: &tr, Timeout: timeout}, nil
}

func (a apihubClientImpl) makeRequest(ctx context.Context) *resty.Request {
	req := a.client.R()
	req.SetContext(ctx)

	if secctx.IsSystem(ctx) {
		req.SetHeader("api-key", a.accessToken)
	} else {
		if secctx.GetUserToken(ctx) != "" {
			req.SetHeader("Authorization", fmt.Sprintf("Bearer %s", secctx.GetUserToken(ctx)))
		} else if secctx.GetApiKey(ctx) != "" {
			req.SetHeader("api-key", secctx.GetApiKey(ctx))
		} else if secctx.GetPersonalAccessToken(ctx) != "" {
			req.SetHeader("X-Personal-Access-Token", secctx.GetPersonalAccessToken(ctx))
		}
	}
	return req
}
