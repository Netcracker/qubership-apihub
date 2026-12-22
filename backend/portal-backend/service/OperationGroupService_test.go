package service

import (
	"context"
	"fmt"
	"net/http"
	"testing"

	"github.com/Netcracker/qubership-apihub/backend/portal-backend/entity"
	"github.com/Netcracker/qubership-apihub/backend/portal-backend/exception"
	"github.com/Netcracker/qubership-apihub/backend/portal-backend/repository"
	"github.com/Netcracker/qubership-apihub/backend/portal-backend/view"
	"github.com/stretchr/testify/require"
)

func TestValidateAutoGroupRule(t *testing.T) {
	const (
		and       = view.AutoGroupRuleOperatorAnd
		or        = view.AutoGroupRuleOperatorOr
		anyOf     = view.AutoGroupConditionAnyOf
		allOf     = view.AutoGroupConditionAllOf
		exactly   = view.AutoGroupConditionExactly
		isPresent = view.AutoGroupConditionIsPresent
	)
	maxConditions := make([]view.AutoGroupCondition, 0, view.AutoGroupRuleConditionsLimit)
	for i := range view.AutoGroupRuleConditionsLimit {
		maxConditions = append(maxConditions, view.AutoGroupCondition{Extension: fmt.Sprintf("x-%d", i), Operator: isPresent})
	}
	maxValues := make([]string, view.AutoGroupConditionValuesLimit)

	tests := []struct {
		name           string
		operator       view.AutoGroupRuleOperator
		conditions     []view.AutoGroupCondition
		wantCode       string
		wantMessage    string
		wantExtensions []string
	}{
		{
			name:       "maximum number of conditions",
			operator:   and,
			conditions: maxConditions,
		},
		{
			name:       "too many conditions",
			operator:   and,
			conditions: append(maxConditions, view.AutoGroupCondition{Extension: "x-a", Operator: isPresent}),
			wantCode:   exception.InvalidAutoGroupConditionsNumber,
		},
		{
			name:     "no conditions",
			operator: and,
			wantCode: exception.InvalidAutoGroupConditionsNumber,
		},
		{
			name:        "unknown rule operator",
			operator:    "AND",
			conditions:  maxConditions,
			wantCode:    exception.InvalidAutoGroupRuleOperator,
			wantMessage: "Rule operator 'AND' is not supported",
		},
		{
			name:       "extension with uppercase prefix",
			operator:   and,
			conditions: []view.AutoGroupCondition{{Extension: "X-a", Operator: isPresent}},
			wantCode:   exception.InvalidAutoGroupExtension,
		},
		{
			name:       "unknown condition operator",
			operator:   and,
			conditions: []view.AutoGroupCondition{{Extension: "x-a", Operator: "noneOf", Values: []string{"1"}}},
			wantCode:   exception.InvalidAutoGroupConditionOperator,
		},
		{
			name:        "isPresent with values",
			operator:    and,
			conditions:  []view.AutoGroupCondition{{Extension: "x-a", Operator: isPresent, Values: []string{"1"}}},
			wantCode:    exception.AutoGroupIsPresentWithValues,
			wantMessage: "The condition with operator 'isPresent' on extension 'x-a' must not contain values",
		},
		{
			name:       "comparison without values",
			operator:   and,
			conditions: []view.AutoGroupCondition{{Extension: "x-a", Operator: exactly}},
			wantCode:   exception.InvalidAutoGroupValuesNumber,
		},
		{
			name:       "maximum number of values",
			operator:   and,
			conditions: []view.AutoGroupCondition{{Extension: "x-a", Operator: allOf, Values: maxValues}},
		},
		{
			name:       "too many values even if they repeat",
			operator:   and,
			conditions: []view.AutoGroupCondition{{Extension: "x-a", Operator: allOf, Values: append(maxValues, "")}},
			wantCode:   exception.InvalidAutoGroupValuesNumber,
		},
		{
			name:     "duplicates with values in another order",
			operator: or,
			conditions: []view.AutoGroupCondition{
				{Extension: "x-a", Operator: anyOf, Values: []string{"1", "2"}},
				{Extension: "x-a", Operator: anyOf, Values: []string{"2", "1", "1"}},
			},
			wantCode:       exception.AutoGroupDuplicateConditions,
			wantMessage:    "Duplicate conditions for [x-a]",
			wantExtensions: []string{"x-a"},
		},
		{
			name:     "duplicates of several extensions",
			operator: and,
			conditions: []view.AutoGroupCondition{
				{Extension: "x-b", Operator: isPresent},
				{Extension: "x-a", Operator: isPresent},
				{Extension: "x-b", Operator: isPresent},
				{Extension: "x-a", Operator: isPresent},
				{Extension: "x-a", Operator: isPresent},
			},
			wantCode:       exception.AutoGroupDuplicateConditions,
			wantMessage:    "Duplicate conditions for [x-a x-b]",
			wantExtensions: []string{"x-a", "x-b"},
		},
		{
			name:     "duplicates are reported before conflicts",
			operator: and,
			conditions: []view.AutoGroupCondition{
				{Extension: "x-b", Operator: exactly, Values: []string{"1"}},
				{Extension: "x-b", Operator: exactly, Values: []string{"2"}},
				{Extension: "x-a", Operator: isPresent},
				{Extension: "x-a", Operator: isPresent},
			},
			wantCode:       exception.AutoGroupDuplicateConditions,
			wantMessage:    "Duplicate conditions for [x-a]",
			wantExtensions: []string{"x-a"},
		},
		{
			name:     "conflict of different exact sets",
			operator: and,
			conditions: []view.AutoGroupCondition{
				{Extension: "x-a", Operator: exactly, Values: []string{"1"}},
				{Extension: "x-a", Operator: exactly, Values: []string{"1", "2"}},
			},
			wantCode:       exception.AutoGroupConflictingConditions,
			wantMessage:    "Conflicting conditions for [x-a]",
			wantExtensions: []string{"x-a"},
		},
		{
			name:     "conflict of anyOf with an exact set",
			operator: and,
			conditions: []view.AutoGroupCondition{
				{Extension: "x-a", Operator: anyOf, Values: []string{"3"}},
				{Extension: "x-a", Operator: exactly, Values: []string{"1", "2"}},
			},
			wantCode:       exception.AutoGroupConflictingConditions,
			wantMessage:    "Conflicting conditions for [x-a]",
			wantExtensions: []string{"x-a"},
		},
		{
			name:     "conflict of allOf with an exact set",
			operator: and,
			conditions: []view.AutoGroupCondition{
				{Extension: "x-a", Operator: exactly, Values: []string{"1", "2"}},
				{Extension: "x-a", Operator: allOf, Values: []string{"1", "3"}},
			},
			wantCode:       exception.AutoGroupConflictingConditions,
			wantMessage:    "Conflicting conditions for [x-a]",
			wantExtensions: []string{"x-a"},
		},
		{
			name:     "different exact sets with or",
			operator: or,
			conditions: []view.AutoGroupCondition{
				{Extension: "x-a", Operator: exactly, Values: []string{"1"}},
				{Extension: "x-a", Operator: exactly, Values: []string{"2"}},
			},
		},
		{
			name:     "different exact sets of different extensions",
			operator: and,
			conditions: []view.AutoGroupCondition{
				{Extension: "x-a", Operator: exactly, Values: []string{"1"}},
				{Extension: "x-b", Operator: exactly, Values: []string{"2"}},
			},
		},
		{
			name:     "conditions that an exact set satisfies",
			operator: and,
			conditions: []view.AutoGroupCondition{
				{Extension: "x-a", Operator: exactly, Values: []string{"1", "2"}},
				{Extension: "x-a", Operator: anyOf, Values: []string{"2", "3"}},
				{Extension: "x-a", Operator: allOf, Values: []string{"1"}},
				{Extension: "x-a", Operator: isPresent},
			},
		},
		{
			name:     "disjoint values without an exact set",
			operator: and,
			conditions: []view.AutoGroupCondition{
				{Extension: "x-a", Operator: anyOf, Values: []string{"1"}},
				{Extension: "x-a", Operator: anyOf, Values: []string{"2"}},
				{Extension: "x-a", Operator: allOf, Values: []string{"3"}},
			},
		},
	}
	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			err := validateAutoGroupRule(view.AutoGroupRule{Operator: test.operator, Conditions: test.conditions})
			if test.wantCode == "" {
				require.NoError(t, err)
				return
			}
			var customErr *exception.CustomError
			require.ErrorAs(t, err, &customErr)
			require.Equal(t, http.StatusBadRequest, customErr.Status)
			require.Equal(t, test.wantCode, customErr.Code)
			if test.wantMessage != "" {
				require.Equal(t, test.wantMessage, customErr.Error())
			}
			if test.wantExtensions != nil {
				require.Equal(t, map[string]interface{}{"extensions": test.wantExtensions}, customErr.Params)
			}
		})
	}
}

type operationGroupVersionRepoStub struct {
	repository.PublishedRepository
}

func (operationGroupVersionRepoStub) GetVersion(_ context.Context, packageId string, version string) (*entity.PublishedVersionEntity, error) {
	return &entity.PublishedVersionEntity{PackageId: packageId, Version: version, Revision: 1}, nil
}

func (operationGroupVersionRepoStub) GetVersionComparison(context.Context, string) (*entity.VersionComparisonEntity, error) {
	return &entity.VersionComparisonEntity{}, nil
}

func (operationGroupVersionRepoStub) GetVersionRefsV3(context.Context, string, string, int) ([]entity.PublishedReferenceEntity, error) {
	return nil, nil
}

type operationGroupRepoStub struct {
	repository.OperationRepository
	groupTypes       []view.OperationGroupType
	groupTypesByName map[string][]view.OperationGroupType
	notCalculated    bool
	operations       []entity.OperationExtensionsEntity
	ruleProvided     *[]bool
	description      string
	rule             *view.AutoGroupRule
	history          *[]string
	createdGroup     *entity.OperationGroupEntity
}

func (o operationGroupRepoStub) GetOperationGroups(_ context.Context, _ string, _ string, _ int, apiType string, groupType view.OperationGroupType, groupName string) ([]entity.OperationGroupEntity, error) {
	groups := make([]entity.OperationGroupEntity, 0)
	groupTypes, ok := o.groupTypesByName[groupName]
	if !ok {
		groupTypes = o.groupTypes
	}
	for _, existingType := range groupTypes {
		if groupType == "" || groupType == existingType {
			groups = append(groups, entity.OperationGroupEntity{ApiType: apiType, GroupType: existingType, GroupName: groupName, Description: o.description, Rule: o.rule, Calculated: !o.notCalculated})
		}
	}
	return groups, nil
}

func (o operationGroupRepoStub) CreateOperationGroup(_ context.Context, ent *entity.OperationGroupEntity, _ *entity.OperationGroupTemplateEntity, _ []entity.GroupedOperationEntity) error {
	*o.createdGroup = *ent
	return nil
}

func (o operationGroupRepoStub) UpdateOperationGroup(_ context.Context, _ *entity.OperationGroupEntity, _ *entity.OperationGroupEntity, _ *entity.OperationGroupTemplateEntity, _ *[]entity.GroupedOperationEntity, ruleProvided bool) error {
	if o.ruleProvided != nil {
		*o.ruleProvided = append(*o.ruleProvided, ruleProvided)
	}
	return nil
}

func (o operationGroupRepoStub) AddOperationGroupHistory(_ context.Context, ent *entity.OperationGroupHistoryEntity) error {
	if o.history != nil {
		*o.history = append(*o.history, ent.Action)
	}
	return nil
}

func (o operationGroupRepoStub) GetOperationExtensions(context.Context, string, string, int, []string) ([]entity.OperationExtensionsEntity, error) {
	return o.operations, nil
}

func (o operationGroupRepoStub) GetGroupedOperations(context.Context, string, string, int, string, string, view.OperationListReq) ([]entity.OperationRichEntity, error) {
	return nil, nil
}

func TestGetOperationGroup(t *testing.T) {
	tests := []struct {
		name          string
		existingTypes []view.OperationGroupType
		groupType     view.OperationGroupType
		wantType      view.OperationGroupType
		wantStatus    int
		wantCode      string
	}{
		{
			name:       "no group",
			wantStatus: http.StatusNotFound,
			wantCode:   exception.OperationGroupNotFound,
		},
		{
			name:          "name matches one group",
			existingTypes: []view.OperationGroupType{view.OperationGroupTypeAuto},
			wantType:      view.OperationGroupTypeAuto,
		},
		{
			name:          "name matches several groups",
			existingTypes: []view.OperationGroupType{view.OperationGroupTypeManual, view.OperationGroupTypeAuto},
			wantStatus:    http.StatusConflict,
			wantCode:      exception.OperationGroupNameAmbiguous,
		},
		{
			name:          "type selects one of several groups",
			existingTypes: []view.OperationGroupType{view.OperationGroupTypeManual, view.OperationGroupTypeAuto},
			groupType:     view.OperationGroupTypeManual,
			wantType:      view.OperationGroupTypeManual,
		},
		{
			name:          "group has another type",
			existingTypes: []view.OperationGroupType{view.OperationGroupTypeManual},
			groupType:     view.OperationGroupTypeAuto,
			wantStatus:    http.StatusNotFound,
			wantCode:      exception.OperationGroupNotFound,
		},
	}
	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			service := operationGroupServiceImpl{
				operationRepo: operationGroupRepoStub{groupTypes: test.existingTypes},
				publishedRepo: operationGroupVersionRepoStub{},
			}
			group, err := service.GetOperationGroup(context.Background(), "PKG", "1.0", string(view.RestApiType), test.groupType, "orders")
			if test.wantCode == "" {
				require.NoError(t, err)
				require.Equal(t, test.wantType, group.GroupType)
				return
			}
			require.Nil(t, group)
			var customErr *exception.CustomError
			require.ErrorAs(t, err, &customErr)
			require.Equal(t, test.wantStatus, customErr.Status)
			require.Equal(t, test.wantCode, customErr.Code)
		})
	}
}

type transformedDocumentsRepoStub struct {
	repository.ExportResultRepository
	requestedVersion string
}

func (s *transformedDocumentsRepoStub) GetTransformedDocuments(_ context.Context, _ string, version string, _ string, _ string, _ view.BuildType, _ string) (*entity.TransformedContentDataEntity, error) {
	s.requestedVersion = version
	return nil, nil
}

func (s *transformedDocumentsRepoStub) DeleteTransformedDocuments(context.Context, string, string, int, string, string) error {
	return nil
}

type operationGroupActivityStub struct {
	ActivityTrackingService
	events []view.ActivityTrackingEvent
}

func (s *operationGroupActivityStub) TrackEvent(_ context.Context, event view.ActivityTrackingEvent) {
	s.events = append(s.events, event)
}

func TestCreateOperationGroupWithDeprecatedEndpoint(t *testing.T) {
	createdGroup := entity.OperationGroupEntity{}
	service := operationGroupServiceImpl{
		operationRepo: operationGroupRepoStub{groupTypes: []view.OperationGroupType{view.OperationGroupTypePathPrefix, view.OperationGroupTypeAuto}, createdGroup: &createdGroup},
		publishedRepo: operationGroupVersionRepoStub{},
		atService:     &operationGroupActivityStub{},
	}
	err := service.CreateOperationGroup(context.Background(), "PKG", "1.0", string(view.RestApiType), "", view.CreateOperationGroupReq{GroupName: "payments"})
	require.NoError(t, err)
	require.Equal(t, view.OperationGroupTypeManual, createdGroup.GroupType)
	require.Equal(t, "payments", createdGroup.GroupName)
}

func TestRenameOperationGroupWithDeprecatedEndpoint(t *testing.T) {
	unknownOperations := &[]view.GroupOperations{{PackageId: "OTHER", Version: "1.0", OperationId: "get-orders"}}
	tests := []struct {
		name       string
		takenBy    []view.OperationGroupType
		operations *[]view.GroupOperations
		wantCode   string
	}{
		{
			name: "free name",
		},
		{
			name:    "name of groups of other types",
			takenBy: []view.OperationGroupType{view.OperationGroupTypePathPrefix, view.OperationGroupTypeAuto},
		},
		{
			name:     "name of a group of the same type",
			takenBy:  []view.OperationGroupType{view.OperationGroupTypeManual},
			wantCode: exception.OperationGroupAlreadyExists,
		},
		{
			name:       "name of a group of the same type and unknown operations",
			takenBy:    []view.OperationGroupType{view.OperationGroupTypeManual},
			operations: unknownOperations,
			wantCode:   exception.OperationGroupAlreadyExists,
		},
	}
	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			newName := "payments"
			var history []string
			service := operationGroupServiceImpl{
				operationRepo: operationGroupRepoStub{
					groupTypes:       []view.OperationGroupType{view.OperationGroupTypeManual},
					groupTypesByName: map[string][]view.OperationGroupType{newName: test.takenBy},
					history:          &history,
				},
				publishedRepo:    operationGroupVersionRepoStub{},
				exportRepository: &transformedDocumentsRepoStub{},
				atService:        &operationGroupActivityStub{},
			}
			err := service.UpdateOperationGroup(context.Background(), "PKG", "1.0", string(view.RestApiType), "", "orders", view.UpdateOperationGroupReq{GroupName: &newName, Operations: test.operations})
			if test.wantCode != "" {
				var customErr *exception.CustomError
				require.ErrorAs(t, err, &customErr)
				require.Equal(t, http.StatusBadRequest, customErr.Status)
				require.Equal(t, test.wantCode, customErr.Code)
				require.Equal(t, newName, customErr.Params["groupName"])
				require.Empty(t, history)
				return
			}
			require.NoError(t, err)
			require.Equal(t, []string{view.OperationGroupActionDelete, view.OperationGroupActionCreate}, history)
		})
	}
}

func TestUpdatePathPrefixOperationGroup(t *testing.T) {
	newName, sameName, takenName, description := "renamed", "orders", "payments", "Orders API"
	operations := &[]view.GroupOperations{}
	unknownOperations := &[]view.GroupOperations{{PackageId: "OTHER", Version: "1.0", OperationId: "get-orders"}}
	template := &view.OperationGroupTemplate{}
	tests := []struct {
		name           string
		groupType      view.OperationGroupType
		updateReq      view.UpdateOperationGroupReq
		wantCode       string
		wantParameters []string
		wantHistory    []string
	}{
		{
			name:      "deprecated endpoint rejects a new name only",
			updateReq: view.UpdateOperationGroupReq{GroupName: &newName},
			wantCode:  exception.OperationGroupNotModifiable,
		},
		{
			name:      "deprecated endpoint rejects operations only",
			updateReq: view.UpdateOperationGroupReq{Operations: operations},
			wantCode:  exception.OperationGroupNotModifiable,
		},
		{
			name:      "deprecated endpoint rejects an empty request",
			updateReq: view.UpdateOperationGroupReq{},
			wantCode:  exception.OperationGroupNotModifiable,
		},
		{
			name:           "deprecated endpoint accepts a new name and operations with a description",
			updateReq:      view.UpdateOperationGroupReq{GroupName: &newName, Description: &description, Operations: operations},
			wantParameters: []string{"name", "description", "operations"},
			wantHistory:    []string{view.OperationGroupActionDelete, view.OperationGroupActionCreate},
		},
		{
			name:           "deprecated endpoint accepts a new name and operations with a template",
			updateReq:      view.UpdateOperationGroupReq{GroupName: &newName, Template: template, Operations: operations},
			wantParameters: []string{"name", "operations"},
			wantHistory:    []string{view.OperationGroupActionDelete, view.OperationGroupActionCreate},
		},
		{
			name:      "deprecated endpoint reports a taken name before unknown operations",
			updateReq: view.UpdateOperationGroupReq{GroupName: &takenName, Description: &description, Operations: unknownOperations},
			wantCode:  exception.OperationGroupAlreadyExists,
		},
		{
			name:      "new name with a description",
			groupType: view.OperationGroupTypePathPrefix,
			updateReq: view.UpdateOperationGroupReq{GroupName: &newName, Description: &description},
			wantCode:  exception.OperationGroupNotModifiable,
		},
		{
			name:      "operations with a template",
			groupType: view.OperationGroupTypePathPrefix,
			updateReq: view.UpdateOperationGroupReq{Template: template, Operations: operations},
			wantCode:  exception.OperationGroupNotModifiable,
		},
		{
			name:           "same name with a description",
			groupType:      view.OperationGroupTypePathPrefix,
			updateReq:      view.UpdateOperationGroupReq{GroupName: &sameName, Description: &description},
			wantParameters: []string{"description"},
			wantHistory:    []string{view.OperationGroupActionUpdate},
		},
	}
	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			activity := &operationGroupActivityStub{}
			var history []string
			service := operationGroupServiceImpl{
				operationRepo:    operationGroupRepoStub{groupTypes: []view.OperationGroupType{view.OperationGroupTypePathPrefix}, groupTypesByName: map[string][]view.OperationGroupType{newName: nil}, history: &history},
				publishedRepo:    operationGroupVersionRepoStub{},
				exportRepository: &transformedDocumentsRepoStub{},
				atService:        activity,
			}
			err := service.UpdateOperationGroup(context.Background(), "PKG", "1.0", string(view.RestApiType), test.groupType, "orders", test.updateReq)
			if test.wantCode != "" {
				var customErr *exception.CustomError
				require.ErrorAs(t, err, &customErr)
				require.Equal(t, http.StatusBadRequest, customErr.Status)
				require.Equal(t, test.wantCode, customErr.Code)
				require.Empty(t, activity.events)
				require.Empty(t, history)
				return
			}
			require.NoError(t, err)
			require.Equal(t, test.wantHistory, history)
			require.Len(t, activity.events, 1)
			require.Equal(t, test.wantParameters, activity.events[0].Data["groupParameters"])
		})
	}
}

func TestGetOperationGroupExportTemplateOfMissingGroup(t *testing.T) {
	tests := []struct {
		name      string
		groupType view.OperationGroupType
		wantCode  string
	}{
		{
			name:     "deprecated endpoint",
			wantCode: exception.OperationGroupExportTemplateNotFound,
		},
		{
			name:      "endpoint with a group type",
			groupType: view.OperationGroupTypeManual,
			wantCode:  exception.OperationGroupNotFound,
		},
	}
	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			service := operationGroupServiceImpl{
				operationRepo: operationGroupRepoStub{},
				publishedRepo: operationGroupVersionRepoStub{},
			}
			_, _, err := service.GetOperationGroupExportTemplate(context.Background(), "PKG", "1.0", string(view.RestApiType), test.groupType, "orders")
			var customErr *exception.CustomError
			require.ErrorAs(t, err, &customErr)
			require.Equal(t, http.StatusNotFound, customErr.Status)
			require.Equal(t, test.wantCode, customErr.Code)
		})
	}
}

func TestValidateAutoGroupRuleForVersion(t *testing.T) {
	makeRule := func(extension string, operator view.AutoGroupConditionOperator, values ...string) *view.AutoGroupRule {
		return &view.AutoGroupRule{
			Operator:   view.AutoGroupRuleOperatorAnd,
			Conditions: []view.AutoGroupCondition{{Extension: extension, Operator: operator, Values: values}},
		}
	}
	operations := []entity.OperationExtensionsEntity{
		{OperationId: "get-orders", Extensions: entity.OperationExtensionValues{"x-owner": {"orders"}, "x-object": nil, "x-tags": {}, "x-empty": {}}},
		{OperationId: "get-bills", Extensions: entity.OperationExtensionValues{"x-owner": {"billing"}, "x-object": {"orders"}, "x-tags": {"api"}, "x-empty": {}}},
	}
	tests := []struct {
		name        string
		rule        *view.AutoGroupRule
		currentRule *view.AutoGroupRule
		operations  []entity.OperationExtensionsEntity
		wantCode    string
		wantMessage string
	}{
		{
			name:       "new group",
			rule:       makeRule("x-owner", view.AutoGroupConditionAnyOf, "orders"),
			operations: operations,
		},
		{
			name: "new group in a version without operations",
			rule: makeRule("x-owner", view.AutoGroupConditionAnyOf, "orders"),
		},
		{
			name:     "invalid rule",
			rule:     makeRule("owner", view.AutoGroupConditionAnyOf, "orders"),
			wantCode: exception.InvalidAutoGroupExtension,
		},
		{
			name:       "extension that no operation has",
			rule:       makeRule("x-absent", view.AutoGroupConditionAnyOf, "orders"),
			operations: operations,
		},
		{
			name:       "presence of an extension without selectable values",
			rule:       makeRule("x-object", view.AutoGroupConditionIsPresent),
			operations: operations,
		},
		{
			name:        "comparison with an extension without selectable values",
			rule:        makeRule("x-object", view.AutoGroupConditionAnyOf, "orders"),
			operations:  operations,
			wantCode:    exception.AutoGroupExtensionNotListable,
			wantMessage: "Extension 'x-object' has no selectable values in this version, so only operator 'isPresent' is supported",
		},
		{
			name:        "changed comparison with an extension without selectable values",
			rule:        makeRule("x-object", view.AutoGroupConditionExactly, "orders"),
			currentRule: makeRule("x-object", view.AutoGroupConditionAnyOf, "orders"),
			operations:  operations,
			wantCode:    exception.AutoGroupExtensionNotListable,
		},
		{
			name:        "unchanged comparison with an extension without selectable values",
			rule:        makeRule("x-object", view.AutoGroupConditionAnyOf, "orders"),
			currentRule: makeRule("x-object", view.AutoGroupConditionAnyOf, "orders"),
			operations:  operations,
		},
		{
			name:       "comparison with an extension that is an empty array in one operation",
			rule:       makeRule("x-tags", view.AutoGroupConditionAnyOf, "api"),
			operations: operations,
		},
		{
			name:       "presence of an extension that is an empty array in every operation",
			rule:       makeRule("x-empty", view.AutoGroupConditionIsPresent),
			operations: operations,
		},
		{
			name:       "comparison with an extension that is an empty array in every operation",
			rule:       makeRule("x-empty", view.AutoGroupConditionAnyOf, "api"),
			operations: operations,
			wantCode:   exception.AutoGroupExtensionNotListable,
		},
	}
	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			service := operationGroupServiceImpl{operationRepo: operationGroupRepoStub{operations: test.operations}}
			err := service.validateAutoGroupRuleForVersion(context.Background(), entity.OperationGroupEntity{Rule: test.rule}, test.currentRule)
			if test.wantCode == "" {
				require.NoError(t, err)
				return
			}
			var customErr *exception.CustomError
			require.ErrorAs(t, err, &customErr)
			require.Equal(t, http.StatusBadRequest, customErr.Status)
			require.Equal(t, test.wantCode, customErr.Code)
			if test.wantMessage != "" {
				require.Equal(t, test.wantMessage, customErr.Error())
			}
		})
	}
}

func TestUpdateAutoOperationGroup(t *testing.T) {
	description, newDescription, name, newName := "Orders API", "Billing API", "orders", "billing"
	makeRule := func(extension string) *view.AutoGroupRule {
		return &view.AutoGroupRule{
			Operator:   view.AutoGroupRuleOperatorAnd,
			Conditions: []view.AutoGroupCondition{{Extension: extension, Operator: view.AutoGroupConditionIsPresent}},
		}
	}
	tests := []struct {
		name             string
		notCalculated    bool
		updateReq        view.UpdateOperationGroupReq
		wantRuleProvided []bool
		wantParameters   []string
		wantHistory      []string
	}{
		{
			name:      "empty request to a calculated group",
			updateReq: view.UpdateOperationGroupReq{},
		},
		{
			name:             "empty request to a group that is not calculated",
			notCalculated:    true,
			updateReq:        view.UpdateOperationGroupReq{},
			wantRuleProvided: []bool{false},
		},
		{
			name:             "unchanged description of a calculated group",
			updateReq:        view.UpdateOperationGroupReq{Description: &description},
			wantRuleProvided: []bool{false},
		},
		{
			name:             "unchanged description of a group that is not calculated",
			notCalculated:    true,
			updateReq:        view.UpdateOperationGroupReq{Description: &description},
			wantRuleProvided: []bool{false},
		},
		{
			name:             "unchanged group name",
			updateReq:        view.UpdateOperationGroupReq{GroupName: &name},
			wantRuleProvided: []bool{false},
		},
		{
			name:             "unchanged rule",
			updateReq:        view.UpdateOperationGroupReq{Rule: makeRule("x-owner")},
			wantRuleProvided: []bool{true},
		},
		{
			name:             "removal of an absent template",
			updateReq:        view.UpdateOperationGroupReq{Template: &view.OperationGroupTemplate{}},
			wantRuleProvided: []bool{false},
		},
		{
			name:             "unchanged rule of a group that is not calculated",
			notCalculated:    true,
			updateReq:        view.UpdateOperationGroupReq{Rule: makeRule("x-owner")},
			wantRuleProvided: []bool{true},
		},
		{
			name:             "rule of a group that is not calculated",
			notCalculated:    true,
			updateReq:        view.UpdateOperationGroupReq{Rule: makeRule("x-domain")},
			wantRuleProvided: []bool{true},
			wantParameters:   []string{"rule"},
			wantHistory:      []string{view.OperationGroupActionUpdate},
		},
		{
			name:             "description of a group that is not calculated",
			notCalculated:    true,
			updateReq:        view.UpdateOperationGroupReq{Description: &newDescription},
			wantRuleProvided: []bool{false},
			wantParameters:   []string{"description"},
			wantHistory:      []string{view.OperationGroupActionUpdate},
		},
		{
			name:             "rule",
			updateReq:        view.UpdateOperationGroupReq{Rule: makeRule("x-domain")},
			wantRuleProvided: []bool{true},
			wantParameters:   []string{"rule"},
			wantHistory:      []string{view.OperationGroupActionUpdate},
		},
		{
			name:             "group name",
			updateReq:        view.UpdateOperationGroupReq{GroupName: &newName},
			wantRuleProvided: []bool{false},
			wantParameters:   []string{"name"},
			wantHistory:      []string{view.OperationGroupActionDelete, view.OperationGroupActionCreate},
		},
	}
	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			activity := &operationGroupActivityStub{}
			var ruleProvided []bool
			var history []string
			service := operationGroupServiceImpl{
				operationRepo: operationGroupRepoStub{
					groupTypes:    []view.OperationGroupType{view.OperationGroupTypeAuto},
					notCalculated: test.notCalculated,
					ruleProvided:  &ruleProvided,
					description:   description,
					rule:          makeRule("x-owner"),
					history:       &history,
				},
				publishedRepo:    operationGroupVersionRepoStub{},
				exportRepository: &transformedDocumentsRepoStub{},
				atService:        activity,
			}
			err := service.UpdateOperationGroup(context.Background(), "PKG", "1.0", string(view.RestApiType), view.OperationGroupTypeAuto, name, test.updateReq)
			require.NoError(t, err)
			require.Equal(t, test.wantRuleProvided, ruleProvided)
			require.Equal(t, test.wantHistory, history)
			if test.wantParameters == nil {
				require.Empty(t, activity.events)
				return
			}
			require.Len(t, activity.events, 1)
			require.Equal(t, test.wantParameters, activity.events[0].Data["groupParameters"])
		})
	}
}

type publishProcessRepoStub struct {
	operationGroupVersionRepoStub
	stored *int
}

func (s publishProcessRepoStub) StoreOperationGroupPublishProcess(context.Context, *entity.OperationGroupPublishEntity) error {
	*s.stored++
	return nil
}

func TestStartOperationGroupPublishOfNotCalculatedAutoGroup(t *testing.T) {
	var stored int
	service := operationGroupServiceImpl{
		operationRepo: operationGroupRepoStub{groupTypes: []view.OperationGroupType{view.OperationGroupTypeAuto}, notCalculated: true},
		publishedRepo: publishProcessRepoStub{stored: &stored},
	}
	req := view.OperationGroupPublishReq{PackageId: "TARGET", Version: "1.0", Status: string(view.Draft)}
	publishId, err := service.StartOperationGroupPublish(context.Background(), "PKG", "1.0", string(view.RestApiType), view.OperationGroupTypeAuto, "orders", req)
	var customErr *exception.CustomError
	require.ErrorAs(t, err, &customErr)
	require.Equal(t, http.StatusConflict, customErr.Status)
	require.Equal(t, exception.AutoOperationGroupNotCalculated, customErr.Code)
	require.Equal(t, "orders", customErr.Params["groupName"])
	require.Empty(t, publishId)
	require.Zero(t, stored)
}

type packageVersionRefsStub struct {
	PackageVersionEnrichmentService
}

func (packageVersionRefsStub) GetPackageVersionRefsMap(context.Context, map[string][]string) (map[string]view.PackageVersionRef, error) {
	return nil, nil
}

func TestGetGroupedOperationsOfAutoGroup(t *testing.T) {
	tests := []struct {
		name          string
		groupType     view.OperationGroupType
		notCalculated bool
		wantCode      string
	}{
		{
			name:      "calculated group",
			groupType: view.OperationGroupTypeAuto,
		},
		{
			name:          "group that is not calculated",
			groupType:     view.OperationGroupTypeAuto,
			notCalculated: true,
			wantCode:      exception.AutoOperationGroupNotCalculated,
		},
		{
			name:          "deprecated endpoint and a group that is not calculated",
			notCalculated: true,
		},
	}
	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			service := operationGroupServiceImpl{
				operationRepo:                   operationGroupRepoStub{groupTypes: []view.OperationGroupType{view.OperationGroupTypeAuto}, notCalculated: test.notCalculated},
				publishedRepo:                   operationGroupVersionRepoStub{},
				packageVersionEnrichmentService: packageVersionRefsStub{},
			}
			_, err := service.GetGroupedOperations(context.Background(), "PKG", "1.0", string(view.RestApiType), test.groupType, "orders", view.OperationListReq{})
			if test.wantCode == "" {
				require.NoError(t, err)
				return
			}
			var customErr *exception.CustomError
			require.ErrorAs(t, err, &customErr)
			require.Equal(t, http.StatusConflict, customErr.Status)
			require.Equal(t, test.wantCode, customErr.Code)
			require.Equal(t, "orders", customErr.Params["groupName"])
		})
	}
}
