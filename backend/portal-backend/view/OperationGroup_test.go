package view

import (
	"encoding/json"
	"testing"

	"github.com/stretchr/testify/require"
)

func TestAutoGroupConditionMatches(t *testing.T) {
	extensions := map[string][]string{"x-codes": {"200", "200", "404"}, "x-tags": {}, "x-object": nil}
	tests := []struct {
		name      string
		condition AutoGroupCondition
		want      bool
	}{
		{
			name:      "exactly with values that look the same",
			condition: AutoGroupCondition{Extension: "x-codes", Operator: AutoGroupConditionExactly, Values: []string{"404", "200"}},
			want:      true,
		},
		{
			name:      "presence of an empty array",
			condition: AutoGroupCondition{Extension: "x-tags", Operator: AutoGroupConditionIsPresent},
			want:      true,
		},
		{
			name:      "comparison with an empty array",
			condition: AutoGroupCondition{Extension: "x-tags", Operator: AutoGroupConditionAnyOf, Values: []string{"api"}},
		},
		{
			name:      "presence of a value that cannot be listed",
			condition: AutoGroupCondition{Extension: "x-object", Operator: AutoGroupConditionIsPresent},
			want:      true,
		},
		{
			name:      "presence of a missing extension",
			condition: AutoGroupCondition{Extension: "x-absent", Operator: AutoGroupConditionIsPresent},
		},
	}
	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			require.Equal(t, test.want, test.condition.matches(extensions))
		})
	}
}

func TestAutoGroupRuleJSON(t *testing.T) {
	data := `{"operator":"or","conditions":[{"extension":"x-owner","operator":"anyOf","values":["orders"]},{"extension":"x-tags","operator":"isPresent"}]}`
	var rule AutoGroupRule
	require.NoError(t, json.Unmarshal([]byte(data), &rule))
	require.Equal(t, AutoGroupRuleOperatorOr, rule.Operator)
	require.Equal(t, AutoGroupConditionAnyOf, rule.Conditions[0].Operator)
	require.Equal(t, AutoGroupConditionIsPresent, rule.Conditions[1].Operator)
	encoded, err := json.Marshal(rule)
	require.NoError(t, err)
	require.JSONEq(t, data, string(encoded))
}

func TestValidOperationGroupType(t *testing.T) {
	tests := []struct {
		name      string
		groupType OperationGroupType
		want      bool
	}{
		{name: "manual", groupType: OperationGroupTypeManual, want: true},
		{name: "path prefix", groupType: OperationGroupTypePathPrefix, want: true},
		{name: "auto", groupType: OperationGroupTypeAuto, want: true},
		{name: "empty"},
		{name: "another case", groupType: "AUTO"},
	}
	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			require.Equal(t, test.want, ValidOperationGroupType(test.groupType))
		})
	}
}

func TestMakeOperationGroupId(t *testing.T) {
	tests := []struct {
		name      string
		groupType OperationGroupType
		want      string
	}{
		{name: "manual", groupType: OperationGroupTypeManual, want: "60c38ae96b472d27c7a9af41d2f39104"},
		{name: "path prefix", groupType: OperationGroupTypePathPrefix, want: "a8642a73b8c982119aa104dea10453aa"},
		{name: "auto", groupType: OperationGroupTypeAuto, want: "9a3f57b4e0ef0fd05bdf842e38987bb3"},
	}
	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			require.Equal(t, test.want, MakeOperationGroupId("PKG", "1.0", 1, "rest", test.groupType, "orders"))
		})
	}
}
