package service

import (
	"archive/zip"
	"bytes"
	"context"
	"fmt"
	"maps"
	"net/http"
	"reflect"
	"slices"
	"strings"
	"time"

	"github.com/Netcracker/qubership-apihub/backend/portal-backend/archive"
	"github.com/Netcracker/qubership-apihub/backend/portal-backend/entity"
	"github.com/Netcracker/qubership-apihub/backend/portal-backend/exception"
	"github.com/Netcracker/qubership-apihub/backend/portal-backend/repository"
	"github.com/Netcracker/qubership-apihub/backend/portal-backend/secctx"
	"github.com/Netcracker/qubership-apihub/backend/portal-backend/utils"
	"github.com/Netcracker/qubership-apihub/backend/portal-backend/view"
	"github.com/google/uuid"
	log "github.com/sirupsen/logrus"
)

const operationGroupPublishTimeout = 30 * time.Minute

type OperationGroupService interface {
	SetBuildService(buildService BuildService)

	CreateOperationGroup(ctx context.Context, packageId string, version string, apiType string, groupType view.OperationGroupType, createReq view.CreateOperationGroupReq) error
	UpdateOperationGroup(ctx context.Context, packageId string, version string, apiType string, groupType view.OperationGroupType, groupName string, updateReq view.UpdateOperationGroupReq) error
	DeleteOperationGroup(ctx context.Context, packageId string, version string, apiType string, groupType view.OperationGroupType, groupName string) error
	CalculateOperationGroups(ctx context.Context, packageId string, version string, groupingPrefix string) ([]string, error)
	GetGroupedOperations(ctx context.Context, packageId string, version string, apiType string, groupType view.OperationGroupType, groupName string, searchReq view.OperationListReq) (*view.GroupedOperations, error)
	GetOperationGroup(ctx context.Context, packageId string, version string, apiType string, groupType view.OperationGroupType, groupName string) (*entity.OperationGroupEntity, error)
	GetOperationGroupForVersion(ctx context.Context, versionEnt *entity.PublishedVersionEntity, apiType string, groupType view.OperationGroupType, groupName string) (*entity.OperationGroupEntity, error)
	FindOperationGroup(ctx context.Context, versionEnt *entity.PublishedVersionEntity, apiType string, groupType view.OperationGroupType, groupName string) (*entity.OperationGroupEntity, error)
	GetOperationGroupExportTemplate(ctx context.Context, packageId string, version string, apiType string, groupType view.OperationGroupType, groupName string) ([]byte, string, error)
	StartOperationGroupPublish(ctx context.Context, packageId string, version string, apiType string, groupType view.OperationGroupType, groupName string, req view.OperationGroupPublishReq) (string, error)
	GetOperationGroupPublishStatus(ctx context.Context, publishId string) (*view.OperationGroupPublishStatusResponse, error)
}

func NewOperationGroupService(operationRepository repository.OperationRepository, publishedRepo repository.PublishedRepository, exportRepository repository.ExportResultRepository,
	packageVersionEnrichmentService PackageVersionEnrichmentService, activityTrackingService ActivityTrackingService, publishedService PublishedService, systemInfoService SystemInfoService) OperationGroupService {
	return &operationGroupServiceImpl{
		operationRepo:                          operationRepository,
		publishedRepo:                          publishedRepo,
		exportRepository:                       exportRepository,
		packageVersionEnrichmentService:        packageVersionEnrichmentService,
		atService:                              activityTrackingService,
		publishedService:                       publishedService,
		previousVersionStatusValidationEnabled: systemInfoService.GetFeatureFlags().PreviousVersionStatusValidation,
	}
}

type operationGroupServiceImpl struct {
	operationRepo                          repository.OperationRepository
	publishedRepo                          repository.PublishedRepository
	exportRepository                       repository.ExportResultRepository
	packageVersionEnrichmentService        PackageVersionEnrichmentService
	atService                              ActivityTrackingService
	publishedService                       PublishedService
	previousVersionStatusValidationEnabled bool
	buildService                           BuildService
}

func (o *operationGroupServiceImpl) SetBuildService(buildService BuildService) {
	o.buildService = buildService
}

func (o operationGroupServiceImpl) GetOperationGroup(ctx context.Context, packageId string, version string, apiType string, groupType view.OperationGroupType, groupName string) (*entity.OperationGroupEntity, error) {
	versionEnt, err := o.publishedRepo.GetVersion(ctx, packageId, version)
	if err != nil {
		return nil, err
	}
	if versionEnt == nil {
		return nil, &exception.CustomError{
			Status:  http.StatusNotFound,
			Code:    exception.PublishedPackageVersionNotFound,
			Message: exception.PublishedPackageVersionNotFoundMsg,
			Params:  map[string]interface{}{"version": version, "packageId": packageId},
		}
	}
	return o.GetOperationGroupForVersion(ctx, versionEnt, apiType, groupType, groupName)
}

func (o operationGroupServiceImpl) GetOperationGroupForVersion(ctx context.Context, versionEnt *entity.PublishedVersionEntity, apiType string, groupType view.OperationGroupType, groupName string) (*entity.OperationGroupEntity, error) {
	group, err := o.FindOperationGroup(ctx, versionEnt, apiType, groupType, groupName)
	if err != nil {
		return nil, err
	}
	if group == nil {
		return nil, &exception.CustomError{
			Status:  http.StatusNotFound,
			Code:    exception.OperationGroupNotFound,
			Message: exception.OperationGroupNotFoundMsg,
			Params:  map[string]interface{}{"groupName": groupName},
		}
	}
	return group, nil
}

func (o operationGroupServiceImpl) FindOperationGroup(ctx context.Context, versionEnt *entity.PublishedVersionEntity, apiType string, groupType view.OperationGroupType, groupName string) (*entity.OperationGroupEntity, error) {
	groups, err := o.operationRepo.GetOperationGroups(ctx, versionEnt.PackageId, versionEnt.Version, versionEnt.Revision, apiType, groupType, groupName)
	if err != nil {
		return nil, err
	}
	switch len(groups) {
	case 0:
		return nil, nil
	case 1:
		return &groups[0], nil
	default:
		return nil, &exception.CustomError{
			Status:  http.StatusConflict,
			Code:    exception.OperationGroupNameAmbiguous,
			Message: exception.OperationGroupNameAmbiguousMsg,
			Params:  map[string]interface{}{"groupName": groupName},
		}
	}
}

// checkOperationGroupCalculated returns an error for an auto group whose operations are not calculated: the operations
// stored for such a group can be missing or outdated.
func checkOperationGroupCalculated(group *entity.OperationGroupEntity) error {
	if group.GroupType == view.OperationGroupTypeAuto && !group.Calculated {
		return &exception.CustomError{
			Status:  http.StatusConflict,
			Code:    exception.AutoOperationGroupNotCalculated,
			Message: exception.AutoOperationGroupNotCalculatedMsg,
			Params:  map[string]interface{}{"groupName": group.GroupName},
		}
	}
	return nil
}

func (o operationGroupServiceImpl) CreateOperationGroup(ctx context.Context, packageId string, version string, apiType string, groupType view.OperationGroupType, createReq view.CreateOperationGroupReq) error {
	versionEnt, err := o.publishedRepo.GetVersion(ctx, packageId, version)
	if err != nil {
		return err
	}
	if versionEnt == nil {
		return &exception.CustomError{
			Status:  http.StatusNotFound,
			Code:    exception.PublishedPackageVersionNotFound,
			Message: exception.PublishedPackageVersionNotFoundMsg,
			Params:  map[string]interface{}{"version": version, "packageId": packageId},
		}
	}
	if createReq.GroupName == "" {
		return &exception.CustomError{
			Status:  http.StatusBadRequest,
			Code:    exception.EmptyOperationGroupName,
			Message: exception.EmptyOperationGroupNameMsg,
		}
	}

	if groupType == view.OperationGroupTypeAuto && apiType != string(view.RestApiType) && apiType != string(view.AsyncapiApiType) {
		return &exception.CustomError{
			Status:  http.StatusBadRequest,
			Code:    exception.UnsupportedApiType,
			Message: exception.UnsupportedApiTypeMsg,
			Params:  map[string]interface{}{"apiType": apiType},
		}
	}
	if groupType == "" {
		// TODO(#1143) Discuss during review whether v3 creates and renames should allow a Manual group
		// to share a name with another group type. Legacy clients that look up that name then get HTTP 409.
		groupType = view.OperationGroupTypeManual
	}
	newGroupEntity := &entity.OperationGroupEntity{
		PackageId:   versionEnt.PackageId,
		Version:     versionEnt.Version,
		Revision:    versionEnt.Revision,
		ApiType:     apiType,
		GroupType:   groupType,
		GroupName:   createReq.GroupName,
		GroupId:     view.MakeOperationGroupId(versionEnt.PackageId, versionEnt.Version, versionEnt.Revision, apiType, groupType, createReq.GroupName),
		Description: createReq.Description,
		Rule:        createReq.Rule,
		Calculated:  true,
	}
	var templateEnt *entity.OperationGroupTemplateEntity
	if createReq.TemplateFilename != "" {
		templateEnt = entity.MakeOperationGroupTemplateEntity(createReq.Template)
		newGroupEntity.TemplateChecksum = templateEnt.Checksum
		newGroupEntity.TemplateFilename = createReq.TemplateFilename
	}
	if groupType == view.OperationGroupTypeAuto {
		err = o.validateAutoGroupRuleForVersion(ctx, *newGroupEntity, nil)
		if err != nil {
			return err
		}
	}
	err = o.operationRepo.CreateOperationGroup(ctx, newGroupEntity, templateEnt, nil)
	if err != nil {
		return err
	}
	err = o.operationRepo.AddOperationGroupHistory(ctx, entity.MakeOperationGroupHistoryEntity(*newGroupEntity, view.OperationGroupActionCreate, secctx.GetUserId(ctx)))
	if err != nil {
		log.Errorf("failed to insert operation group history: %v", err.Error())
	}
	eventType := view.ATETCreateManualGroup
	if groupType == view.OperationGroupTypeAuto {
		eventType = view.ATETCreateAutoGroup
	}
	o.trackOperationGroupEvent(ctx, eventType, *newGroupEntity, nil)
	return nil
}

// validateAutoGroupRuleForVersion validates the rule of an auto group. For a new group, currentRule is nil.
func (o operationGroupServiceImpl) validateAutoGroupRuleForVersion(ctx context.Context, group entity.OperationGroupEntity, currentRule *view.AutoGroupRule) error {
	err := validateAutoGroupRule(*group.Rule)
	if err != nil {
		return err
	}
	// The request does not change the rule, so the rule is not checked against the extensions of this revision.
	// Otherwise the request would fail if the rule was valid in an earlier revision but is invalid in this one.
	if reflect.DeepEqual(currentRule, group.Rule) {
		return nil
	}
	operations, err := o.operationRepo.GetOperationExtensions(ctx, group.PackageId, group.Version, group.Revision, []string{group.ApiType})
	if err != nil {
		return err
	}
	return validateAutoGroupRuleExtensions(*group.Rule, operations)
}

func validateAutoGroupRule(rule view.AutoGroupRule) error {
	if rule.Operator != view.AutoGroupRuleOperatorAnd && rule.Operator != view.AutoGroupRuleOperatorOr {
		return makeInvalidAutoGroupRuleError(exception.InvalidAutoGroupRuleOperator, exception.InvalidAutoGroupRuleOperatorMsg, map[string]interface{}{"operator": rule.Operator})
	}
	if len(rule.Conditions) == 0 || len(rule.Conditions) > view.AutoGroupRuleConditionsLimit {
		return makeInvalidAutoGroupRuleError(exception.InvalidAutoGroupConditionsNumber, exception.InvalidAutoGroupConditionsNumberMsg, map[string]interface{}{"limit": view.AutoGroupRuleConditionsLimit})
	}
	for _, condition := range rule.Conditions {
		err := validateAutoGroupCondition(condition)
		if err != nil {
			return err
		}
	}

	duplicates := make(map[string]struct{})
	conflicts := make(map[string]struct{})
	for i, condition := range rule.Conditions {
		for _, other := range rule.Conditions[i+1:] {
			if condition.Equals(other) {
				duplicates[condition.Extension] = struct{}{}
			} else if rule.Operator == view.AutoGroupRuleOperatorAnd && condition.ConflictsWith(other) {
				conflicts[condition.Extension] = struct{}{}
			}
		}
	}
	if len(duplicates) > 0 {
		return &exception.CustomError{
			Status:  http.StatusBadRequest,
			Code:    exception.AutoGroupDuplicateConditions,
			Message: exception.AutoGroupDuplicateConditionsMsg,
			Params:  map[string]interface{}{"extensions": slices.Sorted(maps.Keys(duplicates))},
		}
	}
	if len(conflicts) > 0 {
		return &exception.CustomError{
			Status:  http.StatusBadRequest,
			Code:    exception.AutoGroupConflictingConditions,
			Message: exception.AutoGroupConflictingConditionsMsg,
			Params:  map[string]interface{}{"extensions": slices.Sorted(maps.Keys(conflicts))},
		}
	}
	return nil
}

func validateAutoGroupCondition(condition view.AutoGroupCondition) error {
	params := map[string]interface{}{"extension": condition.Extension, "operator": condition.Operator}
	if !strings.HasPrefix(condition.Extension, view.OperationExtensionPrefix) {
		return makeInvalidAutoGroupRuleError(exception.InvalidAutoGroupExtension, exception.InvalidAutoGroupExtensionMsg, params)
	}
	switch condition.Operator {
	case view.AutoGroupConditionIsPresent:
		if len(condition.Values) > 0 {
			return makeInvalidAutoGroupRuleError(exception.AutoGroupIsPresentWithValues, exception.AutoGroupIsPresentWithValuesMsg, params)
		}
	case view.AutoGroupConditionAnyOf, view.AutoGroupConditionAllOf, view.AutoGroupConditionExactly:
		if len(condition.Values) == 0 || len(condition.Values) > view.AutoGroupConditionValuesLimit {
			params["limit"] = view.AutoGroupConditionValuesLimit
			return makeInvalidAutoGroupRuleError(exception.InvalidAutoGroupValuesNumber, exception.InvalidAutoGroupValuesNumberMsg, params)
		}
	default:
		return makeInvalidAutoGroupRuleError(exception.InvalidAutoGroupConditionOperator, exception.InvalidAutoGroupConditionOperatorMsg, params)
	}
	return nil
}

// validateAutoGroupRuleExtensions returns an error if the rule uses an operator other than isPresent for an extension
// that has no selectable values. If none of the operations have the extension, the rule is still valid, because the
// extension can appear in a later revision.
func validateAutoGroupRuleExtensions(rule view.AutoGroupRule, operations []entity.OperationExtensionsEntity) error {
	selectableValues := getSelectableExtensionValues(operations)
	for _, condition := range rule.Conditions {
		values, exists := selectableValues[condition.Extension]
		if exists && len(values) == 0 && condition.Operator != view.AutoGroupConditionIsPresent {
			return makeInvalidAutoGroupRuleError(exception.AutoGroupExtensionNotListable, exception.AutoGroupExtensionNotListableMsg, map[string]interface{}{"extension": condition.Extension, "operator": view.AutoGroupConditionIsPresent})
		}
	}
	return nil
}

func makeInvalidAutoGroupRuleError(code string, message string, params map[string]interface{}) error {
	return &exception.CustomError{
		Status:  http.StatusBadRequest,
		Code:    code,
		Message: message,
		Params:  params,
	}
}

func (o operationGroupServiceImpl) trackOperationGroupEvent(ctx context.Context, eventType view.ATEventType, group entity.OperationGroupEntity, updateDetails map[string]interface{}) {
	dataMap := map[string]interface{}{
		"groupName": group.GroupName,
		"version":   group.Version,
		"revision":  group.Revision,
		"apiType":   group.ApiType,
	}
	maps.Copy(dataMap, updateDetails)
	o.atService.TrackEvent(ctx, view.ActivityTrackingEvent{
		Type:      eventType,
		Data:      dataMap,
		PackageId: group.PackageId,
		Date:      time.Now(),
		UserId:    secctx.GetUserId(ctx),
	})
}

func (o operationGroupServiceImpl) makeGroupedOperationEntities(ctx context.Context, groupEntity *entity.OperationGroupEntity, operations []view.GroupOperations) ([]entity.GroupedOperationEntity, error) {
	if len(operations) > view.OperationGroupOperationsLimit {
		return nil, &exception.CustomError{
			Status:  http.StatusBadRequest,
			Code:    exception.GroupOperationsLimitExceeded,
			Message: exception.GroupOperationsLimitExceededMsg,
			Params:  map[string]interface{}{"limit": view.OperationGroupOperationsLimit},
		}
	}
	operationEntities := make([]entity.GroupedOperationEntity, 0)
	allowedVersions := make(map[string]struct{}, 0)
	refs, err := o.publishedRepo.GetVersionRefsV3(ctx, groupEntity.PackageId, groupEntity.Version, groupEntity.Revision)
	if err != nil {
		return nil, err
	}
	if len(refs) > 0 {
		for _, ref := range refs {
			if ref.Excluded {
				continue
			}
			allowedVersions[view.MakePackageRefKey(ref.RefPackageId, ref.RefVersion, ref.RefRevision)] = struct{}{}
		}
	} else {
		allowedVersions[view.MakePackageRefKey(groupEntity.PackageId, groupEntity.Version, groupEntity.Revision)] = struct{}{}
	}
	versionMapCache := make(map[string]entity.PublishedVersionEntity, 0)
	for _, operation := range operations {
		operationEnt := entity.GroupedOperationEntity{
			GroupId:     groupEntity.GroupId,
			OperationId: operation.OperationId,
		}
		if operation.PackageId == "" || operation.Version == "" {
			operationEnt.PackageId = groupEntity.PackageId
			operationEnt.Version = groupEntity.Version
			operationEnt.Revision = groupEntity.Revision
		} else {
			operationVersion, operationRevision, err := repository.SplitVersionRevision(operation.Version)
			if err != nil {
				return nil, err
			}
			//versionMapCache includes version revision so any version without specified '@revision' will not hit the cache
			if versionEnt, cached := versionMapCache[view.MakePackageRefKey(operation.PackageId, operationVersion, operationRevision)]; cached {
				operationEnt.PackageId = versionEnt.PackageId
				operationEnt.Version = versionEnt.Version
				operationEnt.Revision = versionEnt.Revision
			} else {
				versionEnt, err := o.publishedRepo.GetVersion(ctx, operation.PackageId, operation.Version)
				if err != nil {
					return nil, err
				}
				if versionEnt == nil {
					return nil, &exception.CustomError{
						Status:  http.StatusNotFound,
						Code:    exception.PublishedPackageVersionNotFound,
						Message: exception.PublishedPackageVersionNotFoundMsg,
						Params:  map[string]interface{}{"version": operation.Version, "packageId": operation.PackageId},
					}
				}
				versionKey := view.MakePackageRefKey(versionEnt.PackageId, versionEnt.Version, versionEnt.Revision)
				if _, allowed := allowedVersions[versionKey]; !allowed {
					return nil, &exception.CustomError{
						Status:  http.StatusBadRequest,
						Code:    exception.GroupingVersionNotAllowed,
						Message: exception.GroupingVersionNotAllowedMsg,
						Params:  map[string]interface{}{"version": operation.Version, "packageId": operation.PackageId},
					}
				}
				versionMapCache[versionKey] = *versionEnt
				operationEnt.PackageId = versionEnt.PackageId
				operationEnt.Version = versionEnt.Version
				operationEnt.Revision = versionEnt.Revision
			}
		}
		operationEntities = append(operationEntities, operationEnt)
	}
	return operationEntities, nil
}

func (o operationGroupServiceImpl) UpdateOperationGroup(ctx context.Context, packageId string, version string, apiType string, groupType view.OperationGroupType, groupName string, updateReq view.UpdateOperationGroupReq) error {
	existingGroup, err := o.GetOperationGroup(ctx, packageId, version, apiType, groupType, groupName)
	if err != nil {
		return err
	}
	nameOnlyLookup := groupType == ""
	renamed := updateReq.GroupName != nil && *updateReq.GroupName != existingGroup.GroupName
	if nameOnlyLookup && existingGroup.GroupType == view.OperationGroupTypeAuto {
		return &exception.CustomError{
			Status:  http.StatusBadRequest,
			Code:    exception.AutoOperationGroupNotModifiable,
			Message: exception.AutoOperationGroupNotModifiableMsg,
			Params:  map[string]interface{}{"groupName": groupName},
		}
	}
	if existingGroup.GroupType == view.OperationGroupTypePathPrefix {
		var notModifiable bool
		if nameOnlyLookup {
			//the deprecated endpoint accepts a new name and operations together with a description or a template
			notModifiable = updateReq.Description == nil && updateReq.Template == nil
		} else {
			notModifiable = renamed || updateReq.Operations != nil
		}
		if notModifiable {
			return &exception.CustomError{
				Status:  http.StatusBadRequest,
				Code:    exception.OperationGroupNotModifiable,
				Message: exception.OperationGroupNotModifiableMsg,
				Params:  map[string]interface{}{"groupName": groupName},
			}
		}
	}
	//an empty request to an auto group whose operations are not calculated starts the calculation again
	emptyRequest := updateReq.GroupName == nil && updateReq.Description == nil && updateReq.Template == nil && updateReq.Operations == nil && updateReq.Rule == nil
	if emptyRequest && (existingGroup.GroupType != view.OperationGroupTypeAuto || existingGroup.Calculated) {
		return nil
	}
	updatedGroup := *existingGroup
	if renamed {
		if *updateReq.GroupName == "" {
			return &exception.CustomError{
				Status:  http.StatusBadRequest,
				Code:    exception.EmptyOperationGroupName,
				Message: exception.EmptyOperationGroupNameMsg,
			}
		}
		if nameOnlyLookup {
			//the primary key rejects a taken name too, here it is reported before invalid operations
			groupsWithNewName, err := o.operationRepo.GetOperationGroups(ctx, existingGroup.PackageId, existingGroup.Version, existingGroup.Revision, apiType, existingGroup.GroupType, *updateReq.GroupName)
			if err != nil {
				return err
			}
			if len(groupsWithNewName) > 0 {
				return &exception.CustomError{
					Status:  http.StatusBadRequest,
					Code:    exception.OperationGroupAlreadyExists,
					Message: exception.OperationGroupAlreadyExistsMsg,
					Params:  map[string]interface{}{"groupName": *updateReq.GroupName},
				}
			}
		}
		updatedGroup.GroupName = *updateReq.GroupName
		updatedGroup.GroupId = view.MakeOperationGroupId(updatedGroup.PackageId, updatedGroup.Version, updatedGroup.Revision, updatedGroup.ApiType, updatedGroup.GroupType, updatedGroup.GroupName)
	}
	if updateReq.Description != nil {
		updatedGroup.Description = *updateReq.Description
	}
	var templateEnt *entity.OperationGroupTemplateEntity
	if updateReq.Template != nil {
		updatedGroup.TemplateFilename = updateReq.Template.TemplateFilename
		if updateReq.Template.TemplateFilename != "" {
			templateEnt = entity.MakeOperationGroupTemplateEntity(updateReq.Template.TemplateData)
			updatedGroup.TemplateChecksum = templateEnt.Checksum
		} else {
			updatedGroup.TemplateChecksum = ""
		}
	}
	var newGroupedOperationEntities *[]entity.GroupedOperationEntity
	if updateReq.Operations != nil {
		groupedOperationEntities, err := o.makeGroupedOperationEntities(ctx, &updatedGroup, *updateReq.Operations)
		if err != nil {
			return err
		}
		newGroupedOperationEntities = &groupedOperationEntities
	}
	if updateReq.Rule != nil {
		updatedGroup.Rule = updateReq.Rule
		err = o.validateAutoGroupRuleForVersion(ctx, updatedGroup, existingGroup.Rule)
		if err != nil {
			return err
		}
	}

	err = o.operationRepo.UpdateOperationGroup(ctx, existingGroup, &updatedGroup, templateEnt, newGroupedOperationEntities, updateReq.Rule != nil)
	if err != nil {
		return err
	}

	//the repository has replaced both groups with the stored state before and after the update
	groupParameters := make([]string, 0)
	if existingGroup.GroupName != updatedGroup.GroupName {
		groupParameters = append(groupParameters, "name")
	}
	if existingGroup.Description != updatedGroup.Description {
		groupParameters = append(groupParameters, "description")
	}
	if existingGroup.TemplateChecksum != updatedGroup.TemplateChecksum || existingGroup.TemplateFilename != updatedGroup.TemplateFilename {
		groupParameters = append(groupParameters, "template")
	}
	if updateReq.Operations != nil {
		groupParameters = append(groupParameters, "operations")
	}
	if !reflect.DeepEqual(existingGroup.Rule, updatedGroup.Rule) {
		groupParameters = append(groupParameters, "rule")
	}
	//a request that changes nothing of an auto group, such as a repeated calculation, leaves no history
	if len(groupParameters) == 0 && updatedGroup.GroupType == view.OperationGroupTypeAuto {
		return nil
	}
	if existingGroup.GroupName != updatedGroup.GroupName {
		err = o.operationRepo.AddOperationGroupHistory(ctx, entity.MakeOperationGroupHistoryEntity(*existingGroup, view.OperationGroupActionDelete, secctx.GetUserId(ctx)))
		if err != nil {
			log.Errorf("failed to insert operation group history: %v", err.Error())
		}
		err = o.operationRepo.AddOperationGroupHistory(ctx, entity.MakeOperationGroupHistoryEntity(updatedGroup, view.OperationGroupActionCreate, secctx.GetUserId(ctx)))
		if err != nil {
			log.Errorf("failed to insert operation group history: %v", err.Error())
		}
	} else {
		err = o.operationRepo.AddOperationGroupHistory(ctx, entity.MakeOperationGroupHistoryEntity(updatedGroup, view.OperationGroupActionUpdate, secctx.GetUserId(ctx)))
		if err != nil {
			log.Errorf("failed to insert operation group history: %v", err.Error())
		}
	}
	if len(groupParameters) == 0 {
		return nil
	}
	o.trackOperationGroupEvent(ctx, view.ATETOperationsGroupParameters, updatedGroup, map[string]interface{}{
		"groupType":       updatedGroup.GroupType,
		"isPrefixGroup":   updatedGroup.GroupType == view.OperationGroupTypePathPrefix,
		"groupParameters": groupParameters,
	})
	return nil
}

func (o operationGroupServiceImpl) DeleteOperationGroup(ctx context.Context, packageId string, version string, apiType string, groupType view.OperationGroupType, groupName string) error {
	existingGroup, err := o.GetOperationGroup(ctx, packageId, version, apiType, groupType, groupName)
	if err != nil {
		return err
	}
	if existingGroup.GroupType == view.OperationGroupTypePathPrefix {
		return &exception.CustomError{
			Status:  http.StatusBadRequest,
			Code:    exception.OperationGroupNotModifiable,
			Message: exception.OperationGroupNotModifiableMsg,
			Params:  map[string]interface{}{"groupName": groupName},
		}
	}
	if groupType == "" && existingGroup.GroupType == view.OperationGroupTypeAuto {
		return &exception.CustomError{
			Status:  http.StatusBadRequest,
			Code:    exception.AutoOperationGroupNotModifiable,
			Message: exception.AutoOperationGroupNotModifiableMsg,
			Params:  map[string]interface{}{"groupName": groupName},
		}
	}
	err = o.operationRepo.DeleteOperationGroup(ctx, existingGroup)
	if err != nil {
		return err
	}
	err = o.clearOperationGroupCache(ctx, *existingGroup)
	if err != nil {
		return err
	}
	err = o.operationRepo.AddOperationGroupHistory(ctx, entity.MakeOperationGroupHistoryEntity(*existingGroup, view.OperationGroupActionDelete, secctx.GetUserId(ctx)))
	if err != nil {
		log.Errorf("failed to insert operation group history: %v", err.Error())
	}
	eventType := view.ATETDeleteManualGroup
	if existingGroup.GroupType == view.OperationGroupTypeAuto {
		eventType = view.ATETDeleteAutoGroup
	}
	o.trackOperationGroupEvent(ctx, eventType, *existingGroup, nil)
	return nil
}

func (o operationGroupServiceImpl) CalculateOperationGroups(ctx context.Context, packageId string, version string, groupingPrefix string) ([]string, error) {
	versionEnt, err := o.publishedRepo.GetVersion(ctx, packageId, version)
	if err != nil {
		return nil, err
	}
	if versionEnt == nil {
		return nil, &exception.CustomError{
			Status:  http.StatusNotFound,
			Code:    exception.PublishedPackageVersionNotFound,
			Message: exception.PublishedPackageVersionNotFoundMsg,
			Params:  map[string]interface{}{"version": version, "packageId": packageId},
		}
	}
	operationGroups, err := o.operationRepo.CalculateOperationGroups(ctx, versionEnt.PackageId, versionEnt.Version, versionEnt.Revision, groupingPrefix)
	if err != nil {
		return nil, err
	}
	return operationGroups, nil
}

func (o operationGroupServiceImpl) GetGroupedOperations(ctx context.Context, packageId string, version string, apiType string, groupType view.OperationGroupType, groupName string, searchReq view.OperationListReq) (*view.GroupedOperations, error) {
	if searchReq.RefPackageId != "" {
		packageEnt, err := o.publishedRepo.GetPackage(ctx, packageId)
		if err != nil {
			return nil, err
		}
		if packageEnt == nil {
			return nil, &exception.CustomError{
				Status:  http.StatusNotFound,
				Code:    exception.PackageNotFound,
				Message: exception.PackageNotFoundMsg,
				Params:  map[string]interface{}{"packageId": packageId},
			}
		}
		if packageEnt.Kind != entity.KIND_DASHBOARD {
			return nil, &exception.CustomError{
				Status:  http.StatusBadRequest,
				Code:    exception.UnsupportedQueryParam,
				Message: exception.UnsupportedQueryParamMsg,
				Params:  map[string]interface{}{"param": "refPackageId"}}
		}
	}
	existingGroup, err := o.GetOperationGroup(ctx, packageId, version, apiType, groupType, groupName)
	if err != nil {
		return nil, err
	}
	//deprecated endpoints, which have no group type, return the members as they are
	if groupType != "" {
		err = checkOperationGroupCalculated(existingGroup)
		if err != nil {
			return nil, err
		}
	}
	if searchReq.Kind == "all" {
		searchReq.Kind = ""
	}
	searchReq.CustomTagKey, searchReq.CustomTagValue, err = parseTextFilterToCustomTagKeyValue(searchReq.TextFilter)
	if err != nil {
		return nil, err
	}
	operationEnts, err := o.operationRepo.GetGroupedOperations(ctx, existingGroup.PackageId, existingGroup.Version, existingGroup.Revision, apiType, existingGroup.GroupId, searchReq)
	if err != nil {
		return nil, err
	}
	operationList := make([]interface{}, 0)
	packageVersions := make(map[string][]string, 0)
	for _, ent := range operationEnts {
		operationList = append(operationList, entity.MakeOperationView(ent))
		packageVersions[ent.PackageId] = append(packageVersions[ent.PackageId], view.MakeVersionRefKey(ent.Version, ent.Revision))
	}
	packagesRefs, err := o.packageVersionEnrichmentService.GetPackageVersionRefsMap(ctx, packageVersions)
	if err != nil {
		return nil, err
	}
	operations := view.GroupedOperations{
		Operations: operationList,
		Packages:   packagesRefs,
	}
	return &operations, nil
}

func (o operationGroupServiceImpl) clearOperationGroupCache(ctx context.Context, group entity.OperationGroupEntity) error {
	return o.exportRepository.DeleteTransformedDocuments(ctx, group.PackageId, group.Version, group.Revision, group.ApiType, group.GroupId)
}

func (o operationGroupServiceImpl) GetOperationGroupExportTemplate(ctx context.Context, packageId string, version string, apiType string, groupType view.OperationGroupType, groupName string) ([]byte, string, error) {
	versionEnt, err := o.publishedRepo.GetVersion(ctx, packageId, version)
	if err != nil {
		return nil, "", err
	}
	if versionEnt == nil {
		return nil, "", &exception.CustomError{
			Status:  http.StatusNotFound,
			Code:    exception.PublishedPackageVersionNotFound,
			Message: exception.PublishedPackageVersionNotFoundMsg,
			Params:  map[string]interface{}{"version": version, "packageId": packageId},
		}
	}
	existingGroup, err := o.FindOperationGroup(ctx, versionEnt, apiType, groupType, groupName)
	if err != nil {
		return nil, "", err
	}
	//the deprecated endpoint reports a missing group as a missing template
	if existingGroup == nil && groupType != "" {
		return nil, "", &exception.CustomError{
			Status:  http.StatusNotFound,
			Code:    exception.OperationGroupNotFound,
			Message: exception.OperationGroupNotFoundMsg,
			Params:  map[string]interface{}{"groupName": groupName},
		}
	}
	var template *entity.OperationGroupTemplateEntity
	if existingGroup != nil && existingGroup.TemplateChecksum != "" {
		template, err = o.operationRepo.GetOperationGroupTemplate(ctx, existingGroup.TemplateChecksum)
		if err != nil {
			return nil, "", err
		}
	}
	if template == nil {
		return nil, "", &exception.CustomError{
			Status:  http.StatusNotFound,
			Code:    exception.OperationGroupExportTemplateNotFound,
			Message: exception.OperationGroupExportTemplateNotFoundMsg,
			Params:  map[string]interface{}{"groupName": groupName},
		}
	}
	return template.Template, existingGroup.TemplateFilename, nil
}

func (o operationGroupServiceImpl) StartOperationGroupPublish(ctx context.Context, packageId string, version string, apiType string, groupType view.OperationGroupType, groupName string, req view.OperationGroupPublishReq) (string, error) {
	versionEnt, err := o.publishedRepo.GetVersion(ctx, packageId, version)
	if err != nil {
		return "", err
	}
	if versionEnt == nil {
		return "", &exception.CustomError{
			Status:  http.StatusNotFound,
			Code:    exception.PublishedVersionNotFound,
			Message: exception.PublishedVersionNotFoundMsg,
			Params:  map[string]interface{}{"version": version},
		}
	}
	group, err := o.GetOperationGroupForVersion(ctx, versionEnt, apiType, groupType, groupName)
	if err != nil {
		return "", err
	}
	if groupType != "" {
		err = checkOperationGroupCalculated(group)
		if err != nil {
			return "", err
		}
	}
	if req.PreviousVersion != "" {
		previousVersionPackageId := req.PreviousVersionPackageId
		if previousVersionPackageId == "" {
			previousVersionPackageId = req.PackageId
		}
		previousVersionStatus, previousVersionHasErrors, previousVersionFound, err := o.publishedService.GetVersionStatus(ctx, previousVersionPackageId, req.PreviousVersion)
		if err != nil {
			return "", err
		}
		if o.previousVersionStatusValidationEnabled {
			if !previousVersionFound {
				return "", &exception.CustomError{
					Status:  http.StatusNotFound,
					Code:    exception.PublishedPackageVersionNotFound,
					Message: exception.PublishedPackageVersionNotFoundMsg,
					Params:  map[string]interface{}{"packageId": previousVersionPackageId, "version": req.PreviousVersion},
				}
			}
			// A release version's previous version must be a release; a draft version may reference a draft previous version.
			if req.Status == string(view.Release) && previousVersionStatus == string(view.Draft) {
				return "", newReleaseVersionPreviousVersionNotReleaseError(ctx, req.PackageId, req.Version, previousVersionPackageId, req.PreviousVersion)
			}
		}
		if previousVersionHasErrors {
			return "", &exception.CustomError{
				Status:  http.StatusBadRequest,
				Code:    exception.VersionHasErrors,
				Message: exception.PreviousVersionHasErrorsMsg,
				Params: map[string]interface{}{
					"previousVersionPackageId": previousVersionPackageId,
					"previousVersion":          req.PreviousVersion,
				},
			}
		}
	}

	// Publishing this version as a draft must not leave a release version that references it as its previous version.
	if o.previousVersionStatusValidationEnabled && req.Status == string(view.Draft) {
		if err := o.publishedService.CheckNoReleaseDependentVersions(ctx, req.PackageId, req.Version); err != nil {
			return "", err
		}
	}

	publishId := uuid.NewString()
	operationGroupPublishEnt := &entity.OperationGroupPublishEntity{
		PublishId: publishId,
		Status:    string(view.StatusRunning),
	}
	err = o.publishedRepo.StoreOperationGroupPublishProcess(ctx, operationGroupPublishEnt)
	if err != nil {
		return "", fmt.Errorf("failed to create operation group publish process: %w", err)
	}
	// Detach from the request context so the async operation-group publish survives the response, but
	// keep a safety-net bound so a runaway publish can't run forever.
	bgCtx, cancel := context.WithTimeout(secctx.Detach(ctx), operationGroupPublishTimeout)
	utils.SafeAsync(func() {
		defer cancel()
		o.publishOperationGroup(bgCtx, group, req, operationGroupPublishEnt)
	})
	return publishId, nil
}

func (o operationGroupServiceImpl) publishOperationGroup(ctx context.Context, group *entity.OperationGroupEntity, req view.OperationGroupPublishReq, publishEnt *entity.OperationGroupPublishEntity) {
	var buildConfig view.BuildConfig
	if group.ApiType == string(view.RestApiType) {
		buildConfig = view.BuildConfig{
			PackageId:                    group.PackageId,
			Version:                      view.MakeVersionRefKey(group.Version, group.Revision),
			BuildType:                    view.ExportRestOperationsGroup,
			CreatedBy:                    secctx.GetUserId(ctx),
			ApiType:                      string(view.RestApiType),
			GroupName:                    group.GroupName,
			GroupType:                    group.GroupType,
			OperationsSpecTransformation: view.TransformationReducedSource,
			Format:                       view.FormatJSON,
		}
	} else if group.ApiType == string(view.GraphqlApiType) {
		buildConfig = view.BuildConfig{
			PackageId:                    group.PackageId,
			Version:                      view.MakeVersionRefKey(group.Version, group.Revision),
			BuildType:                    view.ExportGraphqlOperationsGroup,
			CreatedBy:                    secctx.GetUserId(ctx),
			ApiType:                      string(view.GraphqlApiType),
			GroupName:                    group.GroupName,
			GroupType:                    group.GroupType,
			OperationsSpecTransformation: view.TransformationReducedSource,
			Format:                       "graphql",
		}
	} else if group.ApiType == string(view.AsyncapiApiType) {
		buildConfig = view.BuildConfig{
			PackageId:                    group.PackageId,
			Version:                      view.MakeVersionRefKey(group.Version, group.Revision),
			BuildType:                    view.ExportAsyncapiOperationsGroup,
			CreatedBy:                    secctx.GetUserId(ctx),
			ApiType:                      string(view.AsyncapiApiType),
			GroupName:                    group.GroupName,
			GroupType:                    group.GroupType,
			OperationsSpecTransformation: view.TransformationReducedSource,
			Format:                       view.FormatJSON,
		}
	} else {
		o.updatePublishProcess(ctx, publishEnt, string(view.StatusError), fmt.Sprintf("unsupported API type: %s", group.ApiType))
		return
	}
	exportBuildId, _, err := o.buildService.CreateBuildWithoutDependencies(ctx, buildConfig, false, "")
	if err != nil {
		o.updatePublishProcess(ctx, publishEnt, string(view.StatusError), fmt.Sprintf("failed to create export build: %v", utils.WrapContextError(ctx, err)))
		return
	}

	err = o.buildService.AwaitBuildCompletion(ctx, exportBuildId)
	if err != nil {
		o.updatePublishProcess(ctx, publishEnt, string(view.StatusError), fmt.Sprintf("export build failed: %v", utils.WrapContextError(ctx, err)))
		return
	}
	exportResult, err := o.exportRepository.GetExportResult(ctx, exportBuildId)
	if err != nil {
		o.updatePublishProcess(ctx, publishEnt, string(view.StatusError), fmt.Sprintf("failed to get export result: %v", utils.WrapContextError(ctx, err)))
		return
	}
	if exportResult == nil {
		o.updatePublishProcess(ctx, publishEnt, string(view.StatusError), "export result not found")
		return
	}

	files := make([]view.BCFile, 0)
	publishFile := true
	var data []byte
	if strings.HasSuffix(exportResult.Filename, ".zip") {
		r, err := zip.NewReader(bytes.NewReader(exportResult.Data), int64(len(exportResult.Data)))
		if err != nil {
			o.updatePublishProcess(ctx, publishEnt, string(view.StatusError), "failed to read export result")
			return
		}
		for _, f := range r.File {
			files = append(files, view.BCFile{
				FileId:  f.Name,
				Publish: &publishFile,
			})
		}
		data = exportResult.Data
	} else {
		var buf bytes.Buffer
		zw := zip.NewWriter(&buf)
		if err := archive.AddFileToZip(zw, exportResult.Filename, exportResult.Data); err != nil {
			o.updatePublishProcess(ctx, publishEnt, string(view.StatusError), "failed to create source archive")
			return
		}
		if err := zw.Close(); err != nil {
			o.updatePublishProcess(ctx, publishEnt, string(view.StatusError), "failed to create source archive")
			return
		}
		files = append(files, view.BCFile{
			FileId:  exportResult.Filename,
			Publish: &publishFile,
		})
		data = buf.Bytes()
	}

	groupPublishBuildConfig := view.BuildConfig{
		PackageId:                req.PackageId,
		Version:                  req.Version,
		BuildType:                view.PublishType,
		PreviousVersion:          req.PreviousVersion,
		PreviousVersionPackageId: req.PreviousVersionPackageId,
		Status:                   req.Status,
		Files:                    files,
		CreatedBy:                secctx.GetUserId(ctx),
		Metadata: view.BuildConfigMetadata{
			VersionLabels: req.VersionLabels,
		},
	}
	build, err := o.buildService.PublishVersion(ctx, groupPublishBuildConfig, data, false, "", nil, false, false)
	if err != nil {
		o.updatePublishProcess(ctx, publishEnt, string(view.StatusError), fmt.Sprintf("failed to start operation group publish: %v", utils.WrapContextError(ctx, err)))
		return
	}
	err = o.buildService.AwaitBuildCompletion(ctx, build.PublishId)
	if err != nil {
		o.updatePublishProcess(ctx, publishEnt, string(view.StatusError), fmt.Sprintf("failed to publish operation group: %v", utils.WrapContextError(ctx, err)))
		return
	}
	o.updatePublishProcess(ctx, publishEnt, string(view.StatusComplete), "")
}

func (o operationGroupServiceImpl) updatePublishProcess(ctx context.Context, publishEnt *entity.OperationGroupPublishEntity, status string, details string) {
	publishEnt.Status = status
	publishEnt.Details = details
	// Persist the terminal status on an independent short-lived context so a timed-out work context
	// cannot leave the publish record stuck at 'running' (see statusFinalizationTimeout).
	finCtx, cancel := context.WithTimeout(secctx.Detach(ctx), statusFinalizationTimeout)
	defer cancel()
	err := o.publishedRepo.UpdateOperationGroupPublishProcess(finCtx, publishEnt)
	if err != nil {
		log.Errorf("failed to update operation group publish process: %v", err.Error())
	}
}

func (o operationGroupServiceImpl) GetOperationGroupPublishStatus(ctx context.Context, publishId string) (*view.OperationGroupPublishStatusResponse, error) {
	publishProcess, err := o.publishedRepo.GetOperationGroupPublishProcess(ctx, publishId)
	if err != nil {
		return nil, err
	}
	if publishProcess == nil {
		return nil, &exception.CustomError{
			Status:  http.StatusNotFound,
			Code:    exception.PublishProcessNotFound,
			Message: exception.PublishProcessNotFoundMsg,
			Params:  map[string]interface{}{"publishId": publishId},
		}
	}
	return &view.OperationGroupPublishStatusResponse{
		Status:  publishProcess.Status,
		Message: publishProcess.Details,
	}, nil
}
