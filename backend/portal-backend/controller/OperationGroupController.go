package controller

import (
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"path/filepath"
	"strconv"
	"strings"

	"github.com/Netcracker/qubership-apihub/backend/portal-backend/entity"
	"github.com/Netcracker/qubership-apihub/backend/portal-backend/exception"
	"github.com/Netcracker/qubership-apihub/backend/portal-backend/responder"
	"github.com/Netcracker/qubership-apihub/backend/portal-backend/secctx"
	"github.com/Netcracker/qubership-apihub/backend/portal-backend/service"
	"github.com/Netcracker/qubership-apihub/backend/portal-backend/utils"
	"github.com/Netcracker/qubership-apihub/backend/portal-backend/view"
	log "github.com/sirupsen/logrus"
	"gopkg.in/yaml.v3"
)

type OperationGroupController interface {
	GetGroupedOperations_deprecated(w http.ResponseWriter, r *http.Request)
	GetGroupedOperations(w http.ResponseWriter, r *http.Request)
	CreateOperationGroup_deprecated(w http.ResponseWriter, r *http.Request)
	CreateOperationGroup(w http.ResponseWriter, r *http.Request)
	DeleteOperationGroup_deprecated(w http.ResponseWriter, r *http.Request)
	DeleteOperationGroup(w http.ResponseWriter, r *http.Request)
	UpdateOperationGroup_deprecated(w http.ResponseWriter, r *http.Request)
	UpdateOperationGroup(w http.ResponseWriter, r *http.Request)
	GetGroupExportTemplate_deprecated(w http.ResponseWriter, r *http.Request)
	GetGroupExportTemplate(w http.ResponseWriter, r *http.Request)
	StartOperationGroupPublish_deprecated(w http.ResponseWriter, r *http.Request)
	StartOperationGroupPublish(w http.ResponseWriter, r *http.Request)
	GetOperationGroupPublishStatus_deprecated(w http.ResponseWriter, r *http.Request)
	GetOperationGroupPublishStatus(w http.ResponseWriter, r *http.Request)
}

func NewOperationGroupController(roleService service.RoleService, operationGroupService service.OperationGroupService, versionService service.VersionService, systemInfoService service.SystemInfoService, packageService service.PackageService, ptHandler service.PackageTransitionHandler, responder responder.Responder) OperationGroupController {
	return &operationGroupControllerImpl{
		roleService:           roleService,
		operationGroupService: operationGroupService,
		versionService:        versionService,
		packageService:        packageService,
		ptHandler:             ptHandler,
		templateSizeLimit:     systemInfoService.GetTemplateSizeLimitMB(),
		responder:             responder,
	}
}

type operationGroupControllerImpl struct {
	roleService           service.RoleService
	operationGroupService service.OperationGroupService
	versionService        service.VersionService
	packageService        service.PackageService
	ptHandler             service.PackageTransitionHandler
	templateSizeLimit     int64
	responder             responder.Responder
}

func (o operationGroupControllerImpl) GetGroupedOperations_deprecated(w http.ResponseWriter, r *http.Request) {
	o.getGroupedOperations(w, r, "")
}

func (o operationGroupControllerImpl) GetGroupedOperations(w http.ResponseWriter, r *http.Request) {
	groupType, customError := getGroupTypePathParam(r)
	if customError != nil {
		o.responder.RespondWithCustomError(w, customError)
		return
	}
	o.getGroupedOperations(w, r, groupType)
}

func (o operationGroupControllerImpl) getGroupedOperations(w http.ResponseWriter, r *http.Request, groupType view.OperationGroupType) {
	packageId := getStringParam(r, "packageId")
	ctx := secctx.MakeUserContext(r)
	sufficientPrivileges, err := o.roleService.HasRequiredPermissions(ctx, packageId, view.ReadPermission)
	if err != nil {
		respondWithOperationGroupError(w, r, o.responder, o.ptHandler, packageId, groupType, "Failed to check user privileges", err)
		return
	}
	if !sufficientPrivileges {
		o.responder.RespondWithCustomError(w, &exception.CustomError{
			Status:  http.StatusForbidden,
			Code:    exception.InsufficientPrivileges,
			Message: exception.InsufficientPrivilegesMsg,
		})
		return
	}
	versionName, err := getUnescapedStringParam(r, "version")
	if err != nil {
		o.responder.RespondWithCustomError(w, &exception.CustomError{
			Status:  http.StatusBadRequest,
			Code:    exception.InvalidURLEscape,
			Message: exception.InvalidURLEscapeMsg,
			Params:  map[string]interface{}{"param": "version"},
			Debug:   err.Error(),
		})
		return
	}
	apiType, err := getUnescapedStringParam(r, "apiType")
	if err != nil {
		o.responder.RespondWithCustomError(w, &exception.CustomError{
			Status:  http.StatusBadRequest,
			Code:    exception.InvalidURLEscape,
			Message: exception.InvalidURLEscapeMsg,
			Params:  map[string]interface{}{"param": "apiType"},
			Debug:   err.Error(),
		})
		return
	}
	_, err = view.ParseApiType(apiType)
	if err != nil {
		o.responder.RespondWithCustomError(w, &exception.CustomError{
			Status:  http.StatusBadRequest,
			Code:    exception.InvalidParameterValue,
			Message: exception.InvalidParameterValueMsg,
			Params:  map[string]interface{}{"param": "apiType", "value": apiType},
			Debug:   err.Error(),
		})
		return
	}
	groupName, err := getUnescapedStringParam(r, "groupName")
	if err != nil {
		o.responder.RespondWithCustomError(w, &exception.CustomError{
			Status:  http.StatusBadRequest,
			Code:    exception.InvalidURLEscape,
			Message: exception.InvalidURLEscapeMsg,
			Params:  map[string]interface{}{"param": "groupName"},
			Debug:   err.Error(),
		})
		return
	}

	textFilter, err := url.QueryUnescape(r.URL.Query().Get("textFilter"))
	if err != nil {
		o.responder.RespondWithCustomError(w, &exception.CustomError{
			Status:  http.StatusBadRequest,
			Code:    exception.InvalidURLEscape,
			Message: exception.InvalidURLEscapeMsg,
			Params:  map[string]interface{}{"param": "textFilter"},
			Debug:   err.Error(),
		})
		return
	}

	kind, err := url.QueryUnescape(r.URL.Query().Get("kind"))
	if err != nil {
		o.responder.RespondWithCustomError(w, &exception.CustomError{
			Status:  http.StatusBadRequest,
			Code:    exception.InvalidURLEscape,
			Message: exception.InvalidURLEscapeMsg,
			Params:  map[string]interface{}{"param": "kind"},
			Debug:   err.Error(),
		})
		return
	}
	apiAudience := r.URL.Query().Get("apiAudience")
	if apiAudience == "all" {
		apiAudience = ""
	}
	if apiAudience != "" && !view.ValidApiAudience(apiAudience) {
		o.responder.RespondWithCustomError(w, &exception.CustomError{
			Status:  http.StatusBadRequest,
			Code:    exception.InvalidParameterValue,
			Message: exception.InvalidParameterValueMsg,
			Params:  map[string]interface{}{"param": "apiAudience", "value": apiAudience},
		})
		return
	}
	tag, err := url.QueryUnescape(r.URL.Query().Get("tag"))
	if err != nil {
		o.responder.RespondWithCustomError(w, &exception.CustomError{
			Status:  http.StatusBadRequest,
			Code:    exception.InvalidURLEscape,
			Message: exception.InvalidURLEscapeMsg,
			Params:  map[string]interface{}{"param": "tag"},
			Debug:   err.Error(),
		})
		return
	}

	limit, customError := getLimitQueryParamWithIncreasedMax(r)
	if customError != nil {
		o.responder.RespondWithCustomError(w, customError)
		return
	}

	page := 0
	if r.URL.Query().Get("page") != "" {
		page, err = strconv.Atoi(r.URL.Query().Get("page"))
		if err != nil {
			o.responder.RespondWithCustomError(w, &exception.CustomError{
				Status:  http.StatusBadRequest,
				Code:    exception.IncorrectParamType,
				Message: exception.IncorrectParamTypeMsg,
				Params:  map[string]interface{}{"param": "page", "type": "int"},
				Debug:   err.Error(),
			})
			return
		}
	}
	var deprecated *bool
	deprecatedStr := r.URL.Query().Get("deprecated")
	if deprecatedStr != "" {
		deprecatedBool, err := strconv.ParseBool(deprecatedStr)
		if err == nil {
			deprecated = &deprecatedBool
		}
	}

	emptyTag := false
	if r.URL.Query().Get("emptyTag") != "" {
		emptyTag, err = strconv.ParseBool(r.URL.Query().Get("emptyTag"))
		if err != nil {
			o.responder.RespondWithCustomError(w, &exception.CustomError{
				Status:  http.StatusBadRequest,
				Code:    exception.IncorrectParamType,
				Message: exception.IncorrectParamTypeMsg,
				Params:  map[string]interface{}{"param": "emptyTag", "type": "boolean"},
				Debug:   err.Error(),
			})
			return
		}
	}
	if emptyTag {
		tag = ""
	}

	documentSlug, err := url.QueryUnescape(r.URL.Query().Get("documentSlug"))
	if err != nil {
		o.responder.RespondWithCustomError(w, &exception.CustomError{
			Status:  http.StatusBadRequest,
			Code:    exception.InvalidURLEscape,
			Message: exception.InvalidURLEscapeMsg,
			Params:  map[string]interface{}{"param": "documentSlug"},
			Debug:   err.Error(),
		})
		return
	}

	refPackageId, err := url.QueryUnescape(r.URL.Query().Get("refPackageId"))
	if err != nil {
		o.responder.RespondWithCustomError(w, &exception.CustomError{
			Status:  http.StatusBadRequest,
			Code:    exception.InvalidURLEscape,
			Message: exception.InvalidURLEscapeMsg,
			Params:  map[string]interface{}{"param": "refPackageId"},
			Debug:   err.Error(),
		})
		return
	}
	onlyAddable := false
	if r.URL.Query().Get("onlyAddable") != "" {
		onlyAddable, err = strconv.ParseBool(r.URL.Query().Get("onlyAddable"))
		if err != nil {
			o.responder.RespondWithCustomError(w, &exception.CustomError{
				Status:  http.StatusBadRequest,
				Code:    exception.IncorrectParamType,
				Message: exception.IncorrectParamTypeMsg,
				Params:  map[string]interface{}{"param": "onlyAddable", "type": "boolean"},
				Debug:   err.Error(),
			})
			return
		}
	}

	asyncapiChannel, err := url.QueryUnescape(r.URL.Query().Get("asyncapiChannel"))
	if err != nil {
		o.responder.RespondWithCustomError(w, &exception.CustomError{
			Status:  http.StatusBadRequest,
			Code:    exception.InvalidURLEscape,
			Message: exception.InvalidURLEscapeMsg,
			Params:  map[string]interface{}{"param": "asyncapiChannel"},
			Debug:   err.Error(),
		})
		return
	}
	asyncapiProtocol, err := url.QueryUnescape(r.URL.Query().Get("asyncapiProtocol"))
	if err != nil {
		o.responder.RespondWithCustomError(w, &exception.CustomError{
			Status:  http.StatusBadRequest,
			Code:    exception.InvalidURLEscape,
			Message: exception.InvalidURLEscapeMsg,
			Params:  map[string]interface{}{"param": "asyncapiProtocol"},
			Debug:   err.Error(),
		})
		return
	}

	groupedOperationListReq := view.OperationListReq{
		Deprecated:       deprecated,
		Kind:             kind,
		EmptyTag:         emptyTag,
		Tag:              tag,
		Limit:            limit,
		Page:             page,
		TextFilter:       textFilter,
		ApiType:          apiType,
		DocumentSlug:     documentSlug,
		RefPackageId:     refPackageId,
		OnlyAddable:      onlyAddable,
		ApiAudience:      apiAudience,
		AsyncapiChannel:  asyncapiChannel,
		AsyncapiProtocol: asyncapiProtocol,
	}

	groupedOperations, err := o.operationGroupService.GetGroupedOperations(ctx, packageId, versionName, apiType, groupType, groupName, groupedOperationListReq)
	if err != nil {
		respondWithOperationGroupError(w, r, o.responder, o.ptHandler, packageId, groupType, "Failed to get operations from group", err)
		return
	}
	o.responder.RespondWithJson(w, http.StatusOK, groupedOperations)
}

func (o operationGroupControllerImpl) CreateOperationGroup_deprecated(w http.ResponseWriter, r *http.Request) {
	o.createOperationGroup(w, r, "", nil)
}

func (o operationGroupControllerImpl) CreateOperationGroup(w http.ResponseWriter, r *http.Request) {
	groupType, customError := getGroupTypePathParam(r)
	if customError != nil {
		o.responder.RespondWithCustomError(w, customError)
		return
	}
	if groupType == view.OperationGroupTypePathPrefix {
		o.responder.RespondWithCustomError(w, &exception.CustomError{
			Status:  http.StatusBadRequest,
			Code:    exception.InvalidParameterValue,
			Message: exception.InvalidParameterValueMsg,
			Params:  map[string]interface{}{"param": "groupType", "value": groupType},
		})
		return
	}
	o.createOperationGroup(w, r, groupType, o.ptHandler)
}

func (o operationGroupControllerImpl) createOperationGroup(w http.ResponseWriter, r *http.Request, groupType view.OperationGroupType, ptHandler service.PackageTransitionHandler) {
	packageId := getStringParam(r, "packageId")
	ctx := secctx.MakeUserContext(r)
	versionName, err := getUnescapedStringParam(r, "version")
	if err != nil {
		o.responder.RespondWithCustomError(w, &exception.CustomError{
			Status:  http.StatusBadRequest,
			Code:    exception.InvalidURLEscape,
			Message: exception.InvalidURLEscapeMsg,
			Params:  map[string]interface{}{"param": "version"},
			Debug:   err.Error(),
		})
		return
	}
	apiType, err := getUnescapedStringParam(r, "apiType")
	if err != nil {
		o.responder.RespondWithCustomError(w, &exception.CustomError{
			Status:  http.StatusBadRequest,
			Code:    exception.InvalidURLEscape,
			Message: exception.InvalidURLEscapeMsg,
			Params:  map[string]interface{}{"param": "apiType"},
			Debug:   err.Error(),
		})
		return
	}
	_, err = view.ParseApiType(apiType)
	if err != nil {
		o.responder.RespondWithCustomError(w, &exception.CustomError{
			Status:  http.StatusBadRequest,
			Code:    exception.InvalidParameterValue,
			Message: exception.InvalidParameterValueMsg,
			Params:  map[string]interface{}{"param": "apiType", "value": apiType},
			Debug:   err.Error(),
		})
		return
	}

	if !checkManageVersionAccess(w, r, o.roleService, o.versionService, ptHandler, o.responder, packageId, versionName) {
		return
	}

	form, customError := o.parseOperationGroupForm(w, r, groupType)
	if customError != nil {
		o.responder.RespondWithCustomError(w, customError)
		return
	}
	defer func() {
		err := r.MultipartForm.RemoveAll()
		if err != nil {
			log.Debugf("failed to remove temporal data: %+v", err)
		}
	}()
	createOperationGroupReq := view.CreateOperationGroupReq{}
	createOperationGroupReq.GroupName = form.Get("groupName")
	createOperationGroupReq.Description = form.Get("description")
	if groupType == view.OperationGroupTypeAuto && !hasMultipartField(r, "rule") {
		o.responder.RespondWithCustomError(w, &exception.CustomError{
			Status:  http.StatusBadRequest,
			Code:    exception.RequiredParamsMissing,
			Message: exception.RequiredParamsMissingMsg,
			Params:  map[string]interface{}{"params": "rule"},
		})
		return
	}
	createOperationGroupReq.Rule, customError = getAutoGroupRuleFormParam(r, groupType)
	if customError != nil {
		o.responder.RespondWithCustomError(w, customError)
		return
	}
	template, customError := o.getTemplateFile(r)
	if customError != nil {
		o.responder.RespondWithCustomError(w, customError)
		return
	}
	if template != nil {
		createOperationGroupReq.Template = template.TemplateData
		createOperationGroupReq.TemplateFilename = template.TemplateFilename
	} else if form.Get("template") != "" {
		o.responder.RespondWithCustomError(w, &exception.CustomError{
			Status:  http.StatusBadRequest,
			Code:    exception.InvalidGroupExportTemplateType,
			Message: exception.InvalidGroupExportTemplateTypeMsg,
		})
		return
	}

	if apiType != string(view.RestApiType) && createOperationGroupReq.TemplateFilename != "" {
		o.responder.RespondWithCustomError(w, &exception.CustomError{
			Status:  http.StatusBadRequest,
			Code:    exception.OperationGroupTemplateNotSupported,
			Message: exception.OperationGroupTemplateNotSupportedMsg,
			Params:  map[string]interface{}{"apiType": apiType},
		})
		return
	}

	validationErr := utils.ValidateObject(createOperationGroupReq)
	if validationErr != nil {
		if customError, ok := validationErr.(*exception.CustomError); ok {
			o.responder.RespondWithCustomError(w, customError)
			return
		}
	}

	err = o.operationGroupService.CreateOperationGroup(ctx, packageId, versionName, apiType, groupType, createOperationGroupReq)
	if err != nil {
		handlePkgRedirectOrRespondWithError(w, r, o.responder, ptHandler, packageId, "Failed to create operation group", err)
		return
	}
	w.WriteHeader(http.StatusCreated)
}

func (o operationGroupControllerImpl) DeleteOperationGroup_deprecated(w http.ResponseWriter, r *http.Request) {
	o.deleteOperationGroup(w, r, "", nil)
}

func (o operationGroupControllerImpl) DeleteOperationGroup(w http.ResponseWriter, r *http.Request) {
	groupType, customError := getGroupTypePathParam(r)
	if customError != nil {
		o.responder.RespondWithCustomError(w, customError)
		return
	}
	o.deleteOperationGroup(w, r, groupType, o.ptHandler)
}

func (o operationGroupControllerImpl) deleteOperationGroup(w http.ResponseWriter, r *http.Request, groupType view.OperationGroupType, ptHandler service.PackageTransitionHandler) {
	packageId := getStringParam(r, "packageId")
	ctx := secctx.MakeUserContext(r)
	versionName, err := getUnescapedStringParam(r, "version")
	if err != nil {
		o.responder.RespondWithCustomError(w, &exception.CustomError{
			Status:  http.StatusBadRequest,
			Code:    exception.InvalidURLEscape,
			Message: exception.InvalidURLEscapeMsg,
			Params:  map[string]interface{}{"param": "version"},
			Debug:   err.Error(),
		})
		return
	}
	apiType, err := getUnescapedStringParam(r, "apiType")
	if err != nil {
		o.responder.RespondWithCustomError(w, &exception.CustomError{
			Status:  http.StatusBadRequest,
			Code:    exception.InvalidURLEscape,
			Message: exception.InvalidURLEscapeMsg,
			Params:  map[string]interface{}{"param": "apiType"},
			Debug:   err.Error(),
		})
		return
	}
	_, err = view.ParseApiType(apiType)
	if err != nil {
		o.responder.RespondWithCustomError(w, &exception.CustomError{
			Status:  http.StatusBadRequest,
			Code:    exception.InvalidParameterValue,
			Message: exception.InvalidParameterValueMsg,
			Params:  map[string]interface{}{"param": "apiType", "value": apiType},
			Debug:   err.Error(),
		})
		return
	}
	groupName, err := getUnescapedStringParam(r, "groupName")
	if err != nil {
		o.responder.RespondWithCustomError(w, &exception.CustomError{
			Status:  http.StatusBadRequest,
			Code:    exception.InvalidURLEscape,
			Message: exception.InvalidURLEscapeMsg,
			Params:  map[string]interface{}{"param": "groupName"},
			Debug:   err.Error(),
		})
		return
	}

	if !checkManageVersionAccess(w, r, o.roleService, o.versionService, ptHandler, o.responder, packageId, versionName) {
		return
	}

	err = o.operationGroupService.DeleteOperationGroup(ctx, packageId, versionName, apiType, groupType, groupName)
	if err != nil {
		handlePkgRedirectOrRespondWithError(w, r, o.responder, ptHandler, packageId, "Failed to delete operation group", err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (o operationGroupControllerImpl) UpdateOperationGroup_deprecated(w http.ResponseWriter, r *http.Request) {
	o.updateOperationGroup(w, r, "", nil)
}

func (o operationGroupControllerImpl) UpdateOperationGroup(w http.ResponseWriter, r *http.Request) {
	groupType, customError := getGroupTypePathParam(r)
	if customError != nil {
		o.responder.RespondWithCustomError(w, customError)
		return
	}
	o.updateOperationGroup(w, r, groupType, o.ptHandler)
}

func (o operationGroupControllerImpl) updateOperationGroup(w http.ResponseWriter, r *http.Request, groupType view.OperationGroupType, ptHandler service.PackageTransitionHandler) {
	packageId := getStringParam(r, "packageId")
	ctx := secctx.MakeUserContext(r)
	versionName, err := getUnescapedStringParam(r, "version")
	if err != nil {
		o.responder.RespondWithCustomError(w, &exception.CustomError{
			Status:  http.StatusBadRequest,
			Code:    exception.InvalidURLEscape,
			Message: exception.InvalidURLEscapeMsg,
			Params:  map[string]interface{}{"param": "version"},
			Debug:   err.Error(),
		})
		return
	}
	apiType, err := getUnescapedStringParam(r, "apiType")
	if err != nil {
		o.responder.RespondWithCustomError(w, &exception.CustomError{
			Status:  http.StatusBadRequest,
			Code:    exception.InvalidURLEscape,
			Message: exception.InvalidURLEscapeMsg,
			Params:  map[string]interface{}{"param": "apiType"},
			Debug:   err.Error(),
		})
		return
	}
	_, err = view.ParseApiType(apiType)
	if err != nil {
		o.responder.RespondWithCustomError(w, &exception.CustomError{
			Status:  http.StatusBadRequest,
			Code:    exception.InvalidParameterValue,
			Message: exception.InvalidParameterValueMsg,
			Params:  map[string]interface{}{"param": "apiType", "value": apiType},
			Debug:   err.Error(),
		})
		return
	}
	groupName, err := getUnescapedStringParam(r, "groupName")
	if err != nil {
		o.responder.RespondWithCustomError(w, &exception.CustomError{
			Status:  http.StatusBadRequest,
			Code:    exception.InvalidURLEscape,
			Message: exception.InvalidURLEscapeMsg,
			Params:  map[string]interface{}{"param": "groupName"},
			Debug:   err.Error(),
		})
		return
	}

	if !checkManageVersionAccess(w, r, o.roleService, o.versionService, ptHandler, o.responder, packageId, versionName) {
		return
	}

	form, customError := o.parseOperationGroupForm(w, r, groupType)
	if customError != nil {
		o.responder.RespondWithCustomError(w, customError)
		return
	}
	defer func() {
		err := r.MultipartForm.RemoveAll()
		if err != nil {
			log.Debugf("failed to remove temporal data: %+v", err)
		}
	}()
	updateOperationGroupReq := view.UpdateOperationGroupReq{}
	//deprecated endpoints, which have no group type, ignore empty fields
	newGroupName := form.Get("groupName")
	if newGroupName != "" || groupType != "" && form.Has("groupName") {
		updateOperationGroupReq.GroupName = &newGroupName
	}
	description := form.Get("description")
	if description != "" || groupType != "" && form.Has("description") {
		updateOperationGroupReq.Description = &description
	}
	updateOperationGroupReq.Rule, customError = getAutoGroupRuleFormParam(r, groupType)
	if customError != nil {
		o.responder.RespondWithCustomError(w, customError)
		return
	}
	operationsProvided := form.Get("operations") != "" || groupType != "" && hasMultipartField(r, "operations")
	if operationsProvided && groupType != "" && groupType != view.OperationGroupTypeManual {
		o.responder.RespondWithCustomError(w, &exception.CustomError{
			Status:  http.StatusBadRequest,
			Code:    exception.OperationGroupFieldNotModifiable,
			Message: exception.OperationGroupFieldNotModifiableMsg,
			Params:  map[string]interface{}{"param": "operations", "groupType": groupType},
		})
		return
	}
	template, customError := o.getTemplateFile(r)
	if customError != nil {
		o.responder.RespondWithCustomError(w, customError)
		return
	}
	if template != nil {
		updateOperationGroupReq.Template = template
	} else if form.Has("template") {
		if form.Get("template") != "" {
			o.responder.RespondWithCustomError(w, &exception.CustomError{
				Status:  http.StatusBadRequest,
				Code:    exception.InvalidGroupExportTemplateType,
				Message: exception.InvalidGroupExportTemplateTypeMsg,
			})
			return
		}
		updateOperationGroupReq.Template = &view.OperationGroupTemplate{
			TemplateData:     nil,
			TemplateFilename: "",
		}
	}

	if apiType != string(view.RestApiType) && updateOperationGroupReq.Template != nil {
		o.responder.RespondWithCustomError(w, &exception.CustomError{
			Status:  http.StatusBadRequest,
			Code:    exception.OperationGroupTemplateNotSupported,
			Message: exception.OperationGroupTemplateNotSupportedMsg,
			Params:  map[string]interface{}{"apiType": apiType},
		})
		return
	}

	if operationsProvided {
		var operations []view.GroupOperations
		err = json.Unmarshal([]byte(form.Get("operations")), &operations)
		if _, isFile := r.MultipartForm.File["operations"]; isFile && groupType != "" {
			err = errors.New("operations are sent as a file")
		}
		if err != nil {
			o.responder.RespondWithCustomError(w, &exception.CustomError{
				Status:  http.StatusBadRequest,
				Code:    exception.BadRequestBody,
				Message: exception.BadRequestBodyMsg,
				Debug:   fmt.Sprintf("failed to unmarshal operations field: %v", err.Error()),
			})
			return
		}
		updateOperationGroupReq.Operations = &operations
	}
	validationErr := utils.ValidateObject(updateOperationGroupReq)
	if validationErr != nil {
		if customError, ok := validationErr.(*exception.CustomError); ok {
			o.responder.RespondWithCustomError(w, customError)
			return
		}
	}

	err = o.operationGroupService.UpdateOperationGroup(ctx, packageId, versionName, apiType, groupType, groupName, updateOperationGroupReq)
	if err != nil {
		handlePkgRedirectOrRespondWithError(w, r, o.responder, ptHandler, packageId, "Failed to update operation group", err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

// parseOperationGroupForm returns the text fields of the form. Deprecated endpoints, which have no group type, also accept
// the fields in the query.
func (o operationGroupControllerImpl) parseOperationGroupForm(w http.ResponseWriter, r *http.Request, groupType view.OperationGroupType) (url.Values, *exception.CustomError) {
	// Template size + 10MB overhead for multipart boundaries, form fields, and encoding
	r.Body = http.MaxBytesReader(w, r.Body, o.templateSizeLimit+10<<20)
	err := r.ParseMultipartForm(0)
	if err != nil {
		if strings.Contains(err.Error(), "http: request body too large") {
			return nil, &exception.CustomError{
				Status:  http.StatusRequestEntityTooLarge,
				Code:    exception.TemplateSizeExceeded,
				Message: exception.TemplateSizeExceededMsg,
				Params:  map[string]interface{}{"size": fmt.Sprintf("%dMB", o.templateSizeLimit/1048576)},
			}
		}
		return nil, &exception.CustomError{
			Status:  http.StatusBadRequest,
			Code:    exception.BadRequestBody,
			Message: exception.BadRequestBodyMsg,
			Debug:   err.Error(),
		}
	}
	if groupType == "" {
		return r.Form, nil
	}
	return r.PostForm, nil
}

// getTemplateFile returns nil if the request has no template file.
func (o operationGroupControllerImpl) getTemplateFile(r *http.Request) (*view.OperationGroupTemplate, *exception.CustomError) {
	template, templateFileHeader, err := r.FormFile("template")
	if err == http.ErrMissingFile {
		return nil, nil
	}
	if err != nil {
		return nil, &exception.CustomError{
			Status:  http.StatusBadRequest,
			Code:    exception.IncorrectMultipartFile,
			Message: exception.IncorrectMultipartFileMsg,
			Debug:   err.Error(),
		}
	}
	templateData, err := io.ReadAll(io.LimitReader(template, o.templateSizeLimit+1))
	closeErr := template.Close()
	if closeErr != nil {
		log.Debugf("failed to close temporal file: %+v", err)
	}
	if err != nil {
		return nil, &exception.CustomError{
			Status:  http.StatusBadRequest,
			Code:    exception.IncorrectMultipartFile,
			Message: exception.IncorrectMultipartFileMsg,
			Debug:   err.Error(),
		}
	}
	encoding := r.Header.Get("Content-Transfer-Encoding")
	if strings.EqualFold(encoding, "base64") {
		n, decodeErr := base64.StdEncoding.Decode(templateData, templateData)
		if decodeErr != nil {
			return nil, &exception.CustomError{
				Status:  http.StatusBadRequest,
				Code:    exception.IncorrectMultipartFile,
				Message: exception.IncorrectMultipartFileMsg,
				Debug:   decodeErr.Error(),
			}
		}
		templateData = templateData[:n]
	}
	if int64(len(templateData)) > o.templateSizeLimit {
		return nil, &exception.CustomError{
			Status:  http.StatusRequestEntityTooLarge,
			Code:    exception.TemplateSizeExceeded,
			Message: exception.TemplateSizeExceededMsg,
			Params:  map[string]interface{}{"size": fmt.Sprintf("%dMB", o.templateSizeLimit/1048576)},
		}
	}
	if validationErr := o.validateTemplateFile(templateFileHeader.Filename, templateData); validationErr != nil {
		return nil, validationErr
	}
	return &view.OperationGroupTemplate{
		TemplateData:     templateData,
		TemplateFilename: utils.SanitizeFilename(templateFileHeader.Filename, "template"),
	}, nil
}

func (o operationGroupControllerImpl) GetGroupExportTemplate_deprecated(w http.ResponseWriter, r *http.Request) {
	o.getGroupExportTemplate(w, r, "")
}

func (o operationGroupControllerImpl) GetGroupExportTemplate(w http.ResponseWriter, r *http.Request) {
	groupType, customError := getGroupTypePathParam(r)
	if customError != nil {
		o.responder.RespondWithCustomError(w, customError)
		return
	}
	o.getGroupExportTemplate(w, r, groupType)
}

func (o operationGroupControllerImpl) getGroupExportTemplate(w http.ResponseWriter, r *http.Request, groupType view.OperationGroupType) {
	packageId := getStringParam(r, "packageId")
	ctx := secctx.MakeUserContext(r)
	versionName, err := getUnescapedStringParam(r, "version")
	if err != nil {
		o.responder.RespondWithCustomError(w, &exception.CustomError{
			Status:  http.StatusBadRequest,
			Code:    exception.InvalidURLEscape,
			Message: exception.InvalidURLEscapeMsg,
			Params:  map[string]interface{}{"param": "version"},
			Debug:   err.Error(),
		})
		return
	}
	apiType, err := getUnescapedStringParam(r, "apiType")
	if err != nil {
		o.responder.RespondWithCustomError(w, &exception.CustomError{
			Status:  http.StatusBadRequest,
			Code:    exception.InvalidURLEscape,
			Message: exception.InvalidURLEscapeMsg,
			Params:  map[string]interface{}{"param": "apiType"},
			Debug:   err.Error(),
		})
		return
	}
	_, err = view.ParseApiType(apiType)
	if err != nil {
		o.responder.RespondWithCustomError(w, &exception.CustomError{
			Status:  http.StatusBadRequest,
			Code:    exception.InvalidParameterValue,
			Message: exception.InvalidParameterValueMsg,
			Params:  map[string]interface{}{"param": "apiType", "value": apiType},
			Debug:   err.Error(),
		})
		return
	}
	if apiType != string(view.RestApiType) {
		o.responder.RespondWithCustomError(w, &exception.CustomError{
			Status:  http.StatusBadRequest,
			Code:    exception.OperationGroupTemplateNotSupported,
			Message: exception.OperationGroupTemplateNotSupportedMsg,
			Params:  map[string]interface{}{"apiType": apiType},
		})
		return
	}
	groupName, err := getUnescapedStringParam(r, "groupName")
	if err != nil {
		o.responder.RespondWithCustomError(w, &exception.CustomError{
			Status:  http.StatusBadRequest,
			Code:    exception.InvalidURLEscape,
			Message: exception.InvalidURLEscapeMsg,
			Params:  map[string]interface{}{"param": "groupName"},
			Debug:   err.Error(),
		})
		return
	}

	sufficientPrivileges, err := o.roleService.HasRequiredPermissions(ctx, packageId, view.ReadPermission)
	if err != nil {
		respondWithOperationGroupError(w, r, o.responder, o.ptHandler, packageId, groupType, "Failed to check user privileges", err)
		return
	}
	if !sufficientPrivileges {
		o.responder.RespondWithCustomError(w, &exception.CustomError{
			Status:  http.StatusForbidden,
			Code:    exception.InsufficientPrivileges,
			Message: exception.InsufficientPrivilegesMsg,
		})
		return
	}

	template, templateFilename, err := o.operationGroupService.GetOperationGroupExportTemplate(ctx, packageId, versionName, apiType, groupType, groupName)
	if err != nil {
		respondWithOperationGroupError(w, r, o.responder, o.ptHandler, packageId, groupType, "Failed to get group export template", err)
		return
	}
	w.Header().Set("Content-Type", "application/octet-stream")
	w.Header().Set("Content-Disposition", fmt.Sprintf("attachment; filename=%v", templateFilename))
	w.WriteHeader(http.StatusOK)
	w.Write(template)
}

func (o operationGroupControllerImpl) StartOperationGroupPublish_deprecated(w http.ResponseWriter, r *http.Request) {
	o.startOperationGroupPublish(w, r, "")
}

func (o operationGroupControllerImpl) StartOperationGroupPublish(w http.ResponseWriter, r *http.Request) {
	groupType, customError := getGroupTypePathParam(r)
	if customError != nil {
		o.responder.RespondWithCustomError(w, customError)
		return
	}
	o.startOperationGroupPublish(w, r, groupType)
}

func (o operationGroupControllerImpl) startOperationGroupPublish(w http.ResponseWriter, r *http.Request, groupType view.OperationGroupType) {
	packageId := getStringParam(r, "packageId")
	version, err := getUnescapedStringParam(r, "version")
	if err != nil {
		o.responder.RespondWithCustomError(w, &exception.CustomError{
			Status:  http.StatusBadRequest,
			Code:    exception.InvalidURLEscape,
			Message: exception.InvalidURLEscapeMsg,
			Params:  map[string]interface{}{"param": "version"},
			Debug:   err.Error(),
		})
		return
	}
	apiType, err := getUnescapedStringParam(r, "apiType")
	if err != nil {
		o.responder.RespondWithCustomError(w, &exception.CustomError{
			Status:  http.StatusBadRequest,
			Code:    exception.InvalidURLEscape,
			Message: exception.InvalidURLEscapeMsg,
			Params:  map[string]interface{}{"param": "apiType"},
			Debug:   err.Error(),
		})
		return
	}
	if apiType != string(view.RestApiType) && apiType != string(view.GraphqlApiType) && apiType != string(view.AsyncapiApiType) {
		o.responder.RespondWithCustomError(w, &exception.CustomError{
			Status:  http.StatusBadRequest,
			Code:    exception.UnsupportedApiType,
			Message: exception.UnsupportedApiTypeMsg,
			Params:  map[string]interface{}{"param": "apiType", "value": apiType},
		})
		return
	}

	groupName, err := getUnescapedStringParam(r, "groupName")
	if err != nil {
		o.responder.RespondWithCustomError(w, &exception.CustomError{
			Status:  http.StatusBadRequest,
			Code:    exception.InvalidURLEscape,
			Message: exception.InvalidURLEscapeMsg,
			Params:  map[string]interface{}{"param": "groupName"},
			Debug:   err.Error(),
		})
		return
	}
	ctx := secctx.MakeUserContext(r)
	sufficientPrivileges, err := o.roleService.HasRequiredPermissions(ctx, packageId, view.ReadPermission)
	if err != nil {
		o.responder.RespondWithError(w, r, "Failed to check user privileges", err)
		return
	}
	if !sufficientPrivileges {
		o.responder.RespondWithCustomError(w, &exception.CustomError{
			Status:  http.StatusForbidden,
			Code:    exception.InsufficientPrivileges,
			Message: exception.InsufficientPrivilegesMsg,
		})
		return
	}

	defer r.Body.Close()
	body, err := io.ReadAll(r.Body)
	if err != nil {
		o.responder.RespondWithCustomError(w, &exception.CustomError{
			Status:  http.StatusBadRequest,
			Code:    exception.BadRequestBody,
			Message: exception.BadRequestBodyMsg,
			Debug:   err.Error(),
		})
		return
	}
	var req view.OperationGroupPublishReq
	err = json.Unmarshal(body, &req)
	if err != nil {
		o.responder.RespondWithCustomError(w, &exception.CustomError{
			Status:  http.StatusBadRequest,
			Code:    exception.BadRequestBody,
			Message: exception.BadRequestBodyMsg,
			Debug:   err.Error(),
		})
		return
	}
	validationErr := utils.ValidateObject(req)
	if validationErr != nil {
		if customError, ok := validationErr.(*exception.CustomError); ok {
			o.responder.RespondWithCustomError(w, customError)
			return
		}
	}

	packageKind, err := o.packageService.GetPackageKind(ctx, req.PackageId)
	if err != nil {
		o.responder.RespondWithError(w, r, "Failed to get package info", err)
		return
	}

	if validationErr := validatePublishPackageKind(packageKind, []string{entity.KIND_PACKAGE}); validationErr != nil {
		o.responder.RespondWithCustomError(w, validationErr)
		return
	}

	_, err = view.ParseVersionStatus(req.Status)
	if err != nil {
		o.responder.RespondWithCustomError(w, &exception.CustomError{
			Status:  http.StatusBadRequest,
			Code:    exception.InvalidParameter,
			Message: err.Error(),
		})
		return
	}
	sufficientPrivileges, err = o.roleService.HasManageVersionPermission(ctx, req.PackageId, req.Status)
	if err != nil {
		o.responder.RespondWithError(w, r, "Failed to check user privileges", err)
		return
	}
	if !sufficientPrivileges {
		o.responder.RespondWithCustomError(w, &exception.CustomError{
			Status:  http.StatusForbidden,
			Code:    exception.InsufficientPrivileges,
			Message: exception.InsufficientPrivilegesMsg,
		})
		return
	}

	publishId, err := o.operationGroupService.StartOperationGroupPublish(ctx, packageId, version, apiType, groupType, groupName, req)
	if err != nil {
		o.responder.RespondWithError(w, r, "Failed to start operation group publish process", err)
		return
	}
	o.responder.RespondWithJson(w, http.StatusAccepted, view.OperationGroupPublishResp{PublishId: publishId})
}

func (o operationGroupControllerImpl) GetOperationGroupPublishStatus_deprecated(w http.ResponseWriter, r *http.Request) {
	o.GetOperationGroupPublishStatus(w, r)
}

func (o operationGroupControllerImpl) GetOperationGroupPublishStatus(w http.ResponseWriter, r *http.Request) {
	packageId := getStringParam(r, "packageId")
	publishId := getStringParam(r, "publishId")
	ctx := secctx.MakeUserContext(r)
	sufficientPrivileges, err := o.roleService.HasRequiredPermissions(ctx, packageId, view.ReadPermission)
	if err != nil {
		o.responder.RespondWithError(w, r, "Failed to check user privileges", err)
		return
	}
	if !sufficientPrivileges {
		o.responder.RespondWithCustomError(w, &exception.CustomError{
			Status:  http.StatusForbidden,
			Code:    exception.InsufficientPrivileges,
			Message: exception.InsufficientPrivilegesMsg,
		})
		return
	}

	publishStatus, err := o.operationGroupService.GetOperationGroupPublishStatus(ctx, publishId)
	if err != nil {
		o.responder.RespondWithError(w, r, "Failed to get operation group publish status", err)
		return
	}
	o.responder.RespondWithJson(w, http.StatusOK, publishStatus)
}

func (o operationGroupControllerImpl) validateTemplateFile(filename string, data []byte) *exception.CustomError {
	ext := strings.ToLower(filepath.Ext(filename))
	allowedExtensions := []string{".yaml", ".yml", ".json"}
	allowed := false
	for _, a := range allowedExtensions {
		if ext == a {
			allowed = true
			break
		}
	}
	if !allowed {
		return &exception.CustomError{
			Status:  http.StatusBadRequest,
			Code:    exception.InvalidTemplateFileExtension,
			Message: exception.InvalidTemplateFileExtensionMsg,
			Params:  map[string]interface{}{"extension": ext, "allowedExtensions": strings.Join(allowedExtensions, ", ")},
		}
	}

	// Validate content
	switch ext {
	//TODO: do we need to check the exact structure of the files ?
	case ".json":
		var js interface{}
		if err := json.Unmarshal(data, &js); err != nil {
			return &exception.CustomError{
				Status:  http.StatusBadRequest,
				Code:    exception.InvalidTemplateContent,
				Message: exception.InvalidTemplateContentMsg,
				Params:  map[string]interface{}{"format": "JSON"},
				Debug:   err.Error(),
			}
		}
	case ".yaml", ".yml":
		var ym interface{}
		if err := yaml.Unmarshal(data, &ym); err != nil {
			return &exception.CustomError{
				Status:  http.StatusBadRequest,
				Code:    exception.InvalidTemplateContent,
				Message: exception.InvalidTemplateContentMsg,
				Params:  map[string]interface{}{"format": "YAML"},
				Debug:   err.Error(),
			}
		}
	}

	return nil
}

// hasMultipartField also finds a field that is empty or sent as a file, so that the request is rejected later instead of
// losing the field silently.
func hasMultipartField(r *http.Request, name string) bool {
	_, isFile := r.MultipartForm.File[name]
	return isFile || r.PostForm.Has(name)
}

// getAutoGroupRuleFormParam returns nil if the rule is omitted. Deprecated endpoints, which have no group type, ignore it.
func getAutoGroupRuleFormParam(r *http.Request, groupType view.OperationGroupType) (*view.AutoGroupRule, *exception.CustomError) {
	if groupType == "" || !hasMultipartField(r, "rule") {
		return nil, nil
	}
	if groupType != view.OperationGroupTypeAuto {
		return nil, &exception.CustomError{
			Status:  http.StatusBadRequest,
			Code:    exception.OperationGroupFieldNotModifiable,
			Message: exception.OperationGroupFieldNotModifiableMsg,
			Params:  map[string]interface{}{"param": "rule", "groupType": groupType},
		}
	}
	var rule view.AutoGroupRule
	err := json.Unmarshal([]byte(r.PostFormValue("rule")), &rule)
	if _, isFile := r.MultipartForm.File["rule"]; isFile {
		err = errors.New("rule is sent as a file")
	}
	if err != nil {
		return nil, &exception.CustomError{
			Status:  http.StatusBadRequest,
			Code:    exception.InvalidAutoGroupRule,
			Message: exception.InvalidAutoGroupRuleMsg,
			Debug:   err.Error(),
		}
	}
	return &rule, nil
}
