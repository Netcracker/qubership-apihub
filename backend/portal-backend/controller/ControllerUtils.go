package controller

import (
	"encoding/json"
	"errors"
	"fmt"
	"io/ioutil"
	"net/http"
	"net/url"
	"strconv"
	"strings"

	"github.com/Netcracker/qubership-apihub/backend/portal-backend/responder"

	"github.com/Netcracker/qubership-apihub/backend/portal-backend/service"

	"github.com/Netcracker/qubership-apihub/backend/portal-backend/exception"
	"github.com/Netcracker/qubership-apihub/backend/portal-backend/secctx"
	"github.com/Netcracker/qubership-apihub/backend/portal-backend/view"
	"github.com/gorilla/mux"
)

const (
	maxParamItems = 1000
	maxParamLen   = 8192
)

func getStringParam(r *http.Request, p string) string {
	params := mux.Vars(r)
	return params[p]
}

func getUnescapedStringParam(r *http.Request, p string) (string, error) {
	params := mux.Vars(r)
	return url.QueryUnescape(params[p])
}

func getParamsFromBody(r *http.Request) (map[string]interface{}, error) {
	var params map[string]interface{}
	body, err := ioutil.ReadAll(r.Body)
	if err != nil {
		return nil, err
	}
	if err := json.Unmarshal(body, &params); err != nil {
		return nil, err
	}
	return params, nil
}

func getBodyObjectParam(params map[string]interface{}, p string) (map[string]interface{}, error) {
	if params[p] == nil {
		return nil, fmt.Errorf("parameter %v is missing", p)
	}
	if param, ok := params[p].(map[string]interface{}); ok {
		return param, nil
	}
	return nil, fmt.Errorf("parameter %v has incorrect type", p)
}

func getBodyStringParam(params map[string]interface{}, p string) (string, error) {
	if params[p] == nil {
		return "", nil
	}
	if param, ok := params[p].(string); ok {
		return param, nil
	}
	return "", fmt.Errorf("parameter %v is not a string", p)
}

func getBodyBoolParam(params map[string]interface{}, p string) (*bool, error) {
	if params[p] == nil {
		return nil, nil
	}
	if param, ok := params[p].(bool); ok {
		return &param, nil
	}
	return nil, fmt.Errorf("parameter %v is not boolean", p)
}

func getBodyStrArrayParam(params map[string]interface{}, p string) ([]string, error) {
	if params[p] == nil {
		return nil, fmt.Errorf("parameter %v is missing", p)
	}
	if param, ok := params[p].([]interface{}); ok {
		arr := make([]string, 0)
		for _, el := range param {
			if elStr, ok := el.(string); ok {
				arr = append(arr, elStr)
			}
		}
		return arr, nil
	}
	return nil, fmt.Errorf("parameter %v has incorrect type", p)
}

func IsAcceptableAlias(alias string) bool {
	return alias == url.QueryEscape(alias) && !strings.Contains(alias, ".")
}

func getListFromParam(r *http.Request, param string) ([]string, *exception.CustomError) {
	paramStr := r.URL.Query().Get(param)
	if paramStr == "" {
		return []string{}, nil
	}
	listStr, err := url.QueryUnescape(paramStr)
	if err != nil {
		return nil, &exception.CustomError{
			Status:  http.StatusBadRequest,
			Code:    exception.InvalidURLEscape,
			Message: exception.InvalidURLEscapeMsg,
			Params:  map[string]interface{}{"param": param},
			Debug:   err.Error(),
		}
	}
	//validations were added based on security scan results to avoid resource exhaustion
	if len(paramStr) > maxParamLen {
		return nil, &exception.CustomError{
			Status:  http.StatusBadRequest,
			Code:    exception.InvalidParameterValue,
			Message: exception.InvalidParameterValueLengthMsg,
			Params:  map[string]interface{}{"param": param, "value": paramStr, "maxLen": maxParamLen},
		}
	}
	commaCount := strings.Count(listStr, ",")
	if commaCount+1 > maxParamItems {
		return nil, &exception.CustomError{
			Status:  http.StatusBadRequest,
			Code:    exception.InvalidParameterValue,
			Message: exception.InvalidItemsNumberMsg,
			Params:  map[string]interface{}{"param": param, "maxItems": maxParamItems},
		}
	}

	return strings.Split(listStr, ","), nil
}

func getRepeatedListFromParam(r *http.Request, param string) ([]string, *exception.CustomError) {
	values := r.URL.Query()[param]
	if len(values) == 0 {
		return []string{}, nil
	}
	//validations were added based on security scan results to avoid resource exhaustion
	totalLen := 0
	for _, value := range values {
		totalLen += len(value)
	}
	if totalLen > maxParamLen {
		return nil, &exception.CustomError{
			Status:  http.StatusBadRequest,
			Code:    exception.InvalidParameterValue,
			Message: exception.InvalidParameterValueLengthMsg,
			Params:  map[string]interface{}{"param": param, "value": strings.Join(values, ","), "maxLen": maxParamLen},
		}
	}
	items := make([]string, 0, len(values))
	for _, value := range values {
		for _, item := range strings.Split(value, ",") {
			if item == "" {
				continue
			}
			items = append(items, item)
		}
	}
	if len(items) > maxParamItems {
		return nil, &exception.CustomError{
			Status:  http.StatusBadRequest,
			Code:    exception.InvalidParameterValue,
			Message: exception.InvalidItemsNumberMsg,
			Params:  map[string]interface{}{"param": param, "maxItems": maxParamItems},
		}
	}
	return items, nil
}

func parseVersionStatusQueryParam(r *http.Request) ([]string, *exception.CustomError) {
	statusParts, customError := getListFromParam(r, "status")
	if customError != nil {
		return nil, customError
	}
	statuses, err := view.ParseVersionStatuses(statusParts)
	if err != nil {
		value := statusParts[0]
		var invalidStatusErr *view.InvalidVersionStatusError
		if errors.As(err, &invalidStatusErr) {
			value = invalidStatusErr.Value
		}
		return nil, &exception.CustomError{
			Status:  http.StatusBadRequest,
			Code:    exception.InvalidParameterValue,
			Message: exception.InvalidParameterValueMsg,
			Params:  map[string]interface{}{"param": "status", "value": value},
			Debug:   err.Error(),
		}
	}
	return statuses, nil
}

func getLimitQueryParam(r *http.Request) (int, *exception.CustomError) {
	return getLimitQueryParamBase(r, 100, 100)
}

func getLimitQueryParamWithIncreasedMax(r *http.Request) (int, *exception.CustomError) {
	return getLimitQueryParamBase(r, 100, 500)
}

func getLimitQueryParamWithExtendedMax(r *http.Request) (int, *exception.CustomError) {
	return getLimitQueryParamBase(r, 100, 1000)
}

func getLimitQueryParamBase(r *http.Request, defaultLimit, maxLimit int) (int, *exception.CustomError) {
	if r.URL.Query().Get("limit") != "" {
		limit, err := strconv.Atoi(r.URL.Query().Get("limit"))
		if err != nil {
			return 0, &exception.CustomError{
				Status:  http.StatusBadRequest,
				Code:    exception.IncorrectParamType,
				Message: exception.IncorrectParamTypeMsg,
				Params:  map[string]interface{}{"param": "limit", "type": "int"},
				Debug:   err.Error(),
			}
		}
		if limit < 1 || limit > maxLimit {
			return 0, &exception.CustomError{
				Status:  http.StatusBadRequest,
				Code:    exception.InvalidParameterValue,
				Message: exception.InvalidLimitMsg,
				Params:  map[string]interface{}{"value": limit, "maxLimit": maxLimit},
			}
		}
		return limit, nil
	}
	return defaultLimit, nil
}

func getOffsetQueryParam(r *http.Request) (int, *exception.CustomError) {
	if r.URL.Query().Get("offset") == "" {
		return 0, nil
	}
	offset, err := strconv.Atoi(r.URL.Query().Get("offset"))
	if err != nil {
		return 0, &exception.CustomError{
			Status:  http.StatusBadRequest,
			Code:    exception.IncorrectParamType,
			Message: exception.IncorrectParamTypeMsg,
			Params:  map[string]interface{}{"param": "offset", "type": "int"},
			Debug:   err.Error(),
		}
	}
	if offset < 0 {
		return 0, &exception.CustomError{
			Status:  http.StatusBadRequest,
			Code:    exception.InvalidParameterValue,
			Message: exception.InvalidParameterValueMsg,
			Params:  map[string]interface{}{"param": "offset", "value": offset},
		}
	}
	return offset, nil
}

func getOperationGroupQueryParams(r *http.Request) (group string, groupType view.OperationGroupType, emptyGroup bool, customError *exception.CustomError) {
	query := r.URL.Query()
	if query.Get("emptyGroup") != "" {
		var err error
		emptyGroup, err = strconv.ParseBool(query.Get("emptyGroup"))
		if err != nil {
			return "", "", false, &exception.CustomError{
				Status:  http.StatusBadRequest,
				Code:    exception.IncorrectParamType,
				Message: exception.IncorrectParamTypeMsg,
				Params:  map[string]interface{}{"param": "emptyGroup", "type": "boolean"},
				Debug:   err.Error(),
			}
		}
	}
	group = query.Get("group")
	groupType = view.OperationGroupType(query.Get("groupType"))
	if emptyGroup && (group != "" || groupType != "") {
		overlappingParam := "group"
		if group == "" {
			overlappingParam = "groupType"
		}
		return "", "", false, &exception.CustomError{
			Status:  http.StatusBadRequest,
			Code:    exception.OverlappingQueryParameter,
			Message: exception.OverlappingQueryParameterMsg,
			Params:  map[string]interface{}{"param1": "emptyGroup", "param2": overlappingParam},
		}
	}
	if groupType != "" && !view.ValidOperationGroupType(groupType) {
		return "", "", false, &exception.CustomError{
			Status:  http.StatusBadRequest,
			Code:    exception.InvalidParameterValue,
			Message: exception.InvalidParameterValueMsg,
			Params:  map[string]interface{}{"param": "groupType", "value": groupType},
		}
	}
	if groupType != "" && group == "" {
		return "", "", false, &exception.CustomError{
			Status:  http.StatusBadRequest,
			Code:    exception.GroupTypeWithoutGroup,
			Message: exception.GroupTypeWithoutGroupMsg,
		}
	}
	return group, groupType, emptyGroup, nil
}

func getGroupTypePathParam(r *http.Request) (view.OperationGroupType, *exception.CustomError) {
	groupType := view.OperationGroupType(getStringParam(r, "groupType"))
	if !view.ValidOperationGroupType(groupType) {
		return "", &exception.CustomError{
			Status:  http.StatusBadRequest,
			Code:    exception.InvalidParameterValue,
			Message: exception.InvalidParameterValueMsg,
			Params:  map[string]interface{}{"param": "groupType", "value": groupType},
		}
	}
	return groupType, nil
}

// checkReadAccess responds with 403 and returns false when the user lacks read permission on packageId.
func checkReadAccess(w http.ResponseWriter, r *http.Request, roleService service.RoleService, ptHandler service.PackageTransitionHandler, resp responder.Responder, packageId string) bool {
	ctx := secctx.MakeUserContext(r)
	ok, err := roleService.HasRequiredPermissions(ctx, packageId, view.ReadPermission)
	if err != nil {
		handlePkgRedirectOrRespondWithError(w, r, resp, ptHandler, packageId, "Failed to check user privileges", err)
		return false
	}
	if !ok {
		resp.RespondWithCustomError(w, &exception.CustomError{
			Status:  http.StatusForbidden,
			Code:    exception.InsufficientPrivileges,
			Message: exception.InsufficientPrivilegesMsg,
		})
		return false
	}
	return true
}

// checkManageVersionAccess responds with 403 and returns false when the user lacks permission to manage
// versionName given its current status.
func checkManageVersionAccess(w http.ResponseWriter, r *http.Request, roleService service.RoleService, versionService service.VersionService, ptHandler service.PackageTransitionHandler, resp responder.Responder, packageId, versionName string) bool {
	ctx := secctx.MakeUserContext(r)
	versionStatus, err := versionService.GetVersionStatus(ctx, packageId, versionName)
	if err != nil {
		handlePkgRedirectOrRespondWithError(w, r, resp, ptHandler, packageId, "Failed to check user privileges", err)
		return false
	}
	ok, err := roleService.HasManageVersionPermission(ctx, packageId, versionStatus)
	if err != nil {
		handlePkgRedirectOrRespondWithError(w, r, resp, ptHandler, packageId, "Failed to check user privileges", err)
		return false
	}
	if !ok {
		resp.RespondWithCustomError(w, &exception.CustomError{
			Status:  http.StatusForbidden,
			Code:    exception.InsufficientPrivileges,
			Message: exception.InsufficientPrivilegesMsg,
		})
		return false
	}
	return true
}

// TODO: duplicate in v2
func handlePkgRedirectOrRespondWithError(w http.ResponseWriter, r *http.Request, responder responder.Responder, ptHandler service.PackageTransitionHandler, packageId, msg string, err error) {
	ctx := r.Context()
	if customError, ok := err.(*exception.CustomError); ok {
		if ptHandler != nil && strings.Contains(r.URL.Path, packageId) &&
			(customError.Code == exception.PackageNotFound ||
				customError.Code == exception.PublishedPackageVersionNotFound ||
				customError.Code == exception.PublishedVersionNotFound) {
			newPkg, err := ptHandler.HandleMissingPackageId(ctx, packageId)
			if err != nil {
				responder.RespondWithError(w, r, "Package not found, failed to check package move", err)
				return
			}
			if newPkg != "" {
				//the package id can occur in other parts of the path, for example in a version or a group name
				path := strings.Replace(r.URL.EscapedPath(), "/packages/"+packageId, "/packages/"+newPkg, 1)
				if r.URL.RawQuery != "" {
					path += "?" + r.URL.RawQuery
				}
				w.Header().Add("Location", path)
				w.Header().Add("X-New-Package-Id", newPkg)
				w.WriteHeader(http.StatusMovedPermanently)
				return
			}
		}
	}
	responder.RespondWithError(w, r, msg, err)
}

// respondWithOperationGroupError does not redirect requests of deprecated endpoints, which have no group type.
func respondWithOperationGroupError(w http.ResponseWriter, r *http.Request, responder responder.Responder, ptHandler service.PackageTransitionHandler, packageId string, groupType view.OperationGroupType, msg string, err error) {
	if groupType == "" {
		responder.RespondWithError(w, r, msg, err)
		return
	}
	handlePkgRedirectOrRespondWithError(w, r, responder, ptHandler, packageId, msg, err)
}

func getTemplatePath(r *http.Request) string {
	route := mux.CurrentRoute(r)
	if route == nil {
		return ""
	}
	templatePath, _ := route.GetPathTemplate()
	return templatePath
}

func validatePublishPackageKind(kind string, allowedKinds []string) *exception.CustomError {
	for _, allowedKind := range allowedKinds {
		if kind == allowedKind {
			return nil
		}
	}

	return &exception.CustomError{
		Status:  http.StatusBadRequest,
		Code:    exception.PublishNotAllowedForPackageKind,
		Message: exception.PublishNotAllowedForPackageKindMsg,
		Params: map[string]interface{}{
			"kind":         kind,
			"allowedKinds": strings.Join(allowedKinds, ", "),
		},
	}
}

func getNotificationsFilter(r *http.Request) (*view.NotificationsFilter, *exception.CustomError) {
	severities, customError := getRepeatedListFromParam(r, "severity")
	if customError != nil {
		return nil, customError
	}
	for _, severity := range severities {
		if !view.ValidNotificationSeverity(severity) {
			return nil, &exception.CustomError{
				Status:  http.StatusBadRequest,
				Code:    exception.InvalidParameterValue,
				Message: exception.InvalidParameterValueMsg,
				Params:  map[string]interface{}{"param": "severity", "value": severity},
			}
		}
	}
	categories, customError := getRepeatedListFromParam(r, "category")
	if customError != nil {
		return nil, customError
	}
	documentId := r.URL.Query().Get("documentId")
	emptyDocumentId := false
	if emptyDocumentIdStr := r.URL.Query().Get("emptyDocumentId"); emptyDocumentIdStr != "" {
		var err error
		emptyDocumentId, err = strconv.ParseBool(emptyDocumentIdStr)
		if err != nil {
			return nil, &exception.CustomError{
				Status:  http.StatusBadRequest,
				Code:    exception.IncorrectParamType,
				Message: exception.IncorrectParamTypeMsg,
				Params:  map[string]interface{}{"param": "emptyDocumentId", "type": "boolean"},
				Debug:   err.Error(),
			}
		}
	}
	if emptyDocumentId && documentId != "" {
		return nil, &exception.CustomError{
			Status:  http.StatusBadRequest,
			Code:    exception.OverlappingQueryParameter,
			Message: exception.OverlappingQueryParameterMsg,
			Params:  map[string]interface{}{"param1": "emptyDocumentId", "param2": "documentId"},
		}
	}
	return &view.NotificationsFilter{
		DocumentId:      documentId,
		EmptyDocumentId: emptyDocumentId,
		Severities:      severities,
		Categories:      categories,
	}, nil
}

func applyNotificationsPaging(r *http.Request, filter *view.NotificationsFilter) *exception.CustomError {
	limit, customError := getLimitQueryParam(r)
	if customError != nil {
		return customError
	}
	page := 0
	if r.URL.Query().Get("page") != "" {
		parsedPage, err := strconv.Atoi(r.URL.Query().Get("page"))
		if err != nil {
			return &exception.CustomError{
				Status:  http.StatusBadRequest,
				Code:    exception.IncorrectParamType,
				Message: exception.IncorrectParamTypeMsg,
				Params:  map[string]interface{}{"param": "page", "type": "int"},
				Debug:   err.Error(),
			}
		}
		if parsedPage < 0 {
			return &exception.CustomError{
				Status:  http.StatusBadRequest,
				Code:    exception.InvalidParameterValue,
				Message: exception.InvalidParameterValueMsg,
				Params:  map[string]interface{}{"param": "page", "value": parsedPage},
			}
		}
		page = parsedPage
	}
	filter.Limit = limit
	filter.Offset = limit * page
	return nil
}
