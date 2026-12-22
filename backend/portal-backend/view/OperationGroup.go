package view

import (
	"encoding/json"
	"fmt"
	"slices"

	"github.com/Netcracker/qubership-apihub/backend/portal-backend/utils"
)

const OperationGroupOperationsLimit = 5000
const AutoGroupRuleConditionsLimit = 10
const AutoGroupConditionValuesLimit = 10
const OperationGroupActionCreate = "create"
const OperationGroupActionUpdate = "update"
const OperationGroupActionDelete = "delete"

type OperationGroupType string

const (
	OperationGroupTypeManual     OperationGroupType = "manual"
	OperationGroupTypePathPrefix OperationGroupType = "pathPrefix"
	OperationGroupTypeAuto       OperationGroupType = "auto"
)

func ValidOperationGroupType(groupType OperationGroupType) bool {
	switch groupType {
	case OperationGroupTypeManual, OperationGroupTypePathPrefix, OperationGroupTypeAuto:
		return true
	}
	return false
}

type AutoGroupRuleOperator string

const (
	AutoGroupRuleOperatorAnd AutoGroupRuleOperator = "and"
	AutoGroupRuleOperatorOr  AutoGroupRuleOperator = "or"
)

type AutoGroupConditionOperator string

const (
	AutoGroupConditionAnyOf     AutoGroupConditionOperator = "anyOf"
	AutoGroupConditionAllOf     AutoGroupConditionOperator = "allOf"
	AutoGroupConditionExactly   AutoGroupConditionOperator = "exactly"
	AutoGroupConditionIsPresent AutoGroupConditionOperator = "isPresent"
)

type AutoGroupRule struct {
	Operator   AutoGroupRuleOperator `json:"operator"`
	Conditions []AutoGroupCondition  `json:"conditions"`
}

type AutoGroupCondition struct {
	Extension string                     `json:"extension"`
	Operator  AutoGroupConditionOperator `json:"operator"`
	Values    []string                   `json:"values,omitempty"`
}

// UnmarshalJSON rejects null values, which would otherwise be decoded as empty strings.
func (c *AutoGroupCondition) UnmarshalJSON(data []byte) error {
	var condition struct {
		Extension string                     `json:"extension"`
		Operator  AutoGroupConditionOperator `json:"operator"`
		Values    []*string                  `json:"values"`
	}
	err := json.Unmarshal(data, &condition)
	if err != nil {
		return err
	}
	*c = AutoGroupCondition{Extension: condition.Extension, Operator: condition.Operator}
	for _, value := range condition.Values {
		if value == nil {
			return fmt.Errorf("values of extension %s contain null", condition.Extension)
		}
		c.Values = append(c.Values, *value)
	}
	return nil
}

func (r AutoGroupRule) Matches(extensions map[string][]string) bool {
	for _, condition := range r.Conditions {
		matches := condition.matches(extensions)
		if r.Operator == AutoGroupRuleOperatorOr && matches {
			return true
		}
		if r.Operator == AutoGroupRuleOperatorAnd && !matches {
			return false
		}
	}
	return r.Operator == AutoGroupRuleOperatorAnd
}

func (c AutoGroupCondition) matches(extensions map[string][]string) bool {
	values, exists := extensions[c.Extension]
	if !exists {
		return false
	}
	switch c.Operator {
	case AutoGroupConditionIsPresent:
		return true
	case AutoGroupConditionAnyOf:
		for _, value := range c.Values {
			if slices.Contains(values, value) {
				return true
			}
		}
		return false
	case AutoGroupConditionAllOf:
		return containsAll(values, c.Values)
	case AutoGroupConditionExactly:
		return equalValues(values, c.Values)
	}
	return false
}

func (c AutoGroupCondition) Equals(other AutoGroupCondition) bool {
	return c.Extension == other.Extension && c.Operator == other.Operator &&
		equalValues(c.Values, other.Values)
}

// ConflictsWith reports whether no operation can satisfy both conditions. Only an exact set of values can exclude
// another condition on the same extension.
func (c AutoGroupCondition) ConflictsWith(other AutoGroupCondition) bool {
	if c.Extension != other.Extension {
		return false
	}
	if c.Operator == AutoGroupConditionExactly {
		return !other.matches(map[string][]string{c.Extension: c.Values})
	}
	if other.Operator == AutoGroupConditionExactly {
		return !c.matches(map[string][]string{c.Extension: other.Values})
	}
	return false
}

func containsAll(values []string, required []string) bool {
	for _, value := range required {
		if !slices.Contains(values, value) {
			return false
		}
	}
	return true
}

func equalValues(a, b []string) bool {
	return containsAll(a, b) && containsAll(b, a)
}

type CreateOperationGroupReq struct {
	GroupName        string `json:"groupName" validate:"required"`
	Description      string `json:"description"`
	Template         []byte `json:"template"`
	TemplateFilename string `json:"templateFilename"`
	Rule             *AutoGroupRule
}

type UpdateOperationGroupReq struct {
	GroupName   *string
	Description *string
	Template    *OperationGroupTemplate
	Rule        *AutoGroupRule
	Operations  *[]GroupOperations `json:"operations" validate:"dive,required"`
}

type OperationGroupTemplate struct {
	TemplateData     []byte
	TemplateFilename string
}

type GroupOperations struct {
	PackageId   string `json:"packageId"`
	Version     string `json:"version"`
	OperationId string `json:"operationId" validate:"required"`
}

type CalculatedOperationGroups struct {
	Groups []string `json:"groups"`
}

func MakeOperationGroupId(packageId string, version string, revision int, apiType string, groupType OperationGroupType, groupName string) string {
	uniqueString := fmt.Sprintf("%v@%v@%v@%v@%v@%v", packageId, version, revision, apiType, groupType, groupName)
	return utils.GetEncodedChecksum([]byte(uniqueString))
}

type OperationGroupPublishReq struct {
	PackageId                string   `json:"packageId" validate:"required"`
	Version                  string   `json:"version" validate:"required"`
	PreviousVersion          string   `json:"previousVersion"`
	PreviousVersionPackageId string   `json:"previousVersionPackageId"`
	Status                   string   `json:"status" validate:"required"`
	VersionLabels            []string `json:"versionLabels"`
}

type OperationGroupPublishResp struct {
	PublishId string `json:"publishId"`
}

type OperationGroupPublishStatusResponse struct {
	Status  string `json:"status"`
	Message string `json:"message"`
}
