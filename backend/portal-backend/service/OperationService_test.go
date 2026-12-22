package service

import (
	"context"
	"net/http"
	"strings"
	"testing"

	"github.com/Netcracker/qubership-apihub/backend/portal-backend/entity"
	"github.com/Netcracker/qubership-apihub/backend/portal-backend/exception"
	"github.com/Netcracker/qubership-apihub/backend/portal-backend/view"
	"github.com/stretchr/testify/require"
)

func TestGetSelectableExtensionValues(t *testing.T) {
	longest := strings.Repeat("é", selectableExtensionValueLimit)
	tooLong := strings.Repeat("a", selectableExtensionValueLimit+1)
	tests := []struct {
		name       string
		extensions []entity.OperationExtensionValues
		want       map[string][]string
	}{
		{
			name: "no operations",
			want: map[string][]string{},
		},
		{
			name: "sorted distinct values of several operations",
			extensions: []entity.OperationExtensionValues{
				{"x-owner": {"orders", "billing"}},
				{"x-owner": {"billing"}, "x-domain": {"sales"}},
			},
			want: map[string][]string{"x-owner": {"billing", "orders"}, "x-domain": {"sales"}},
		},
		{
			name: "extension without values",
			extensions: []entity.OperationExtensionValues{
				{"x-owner": nil},
			},
			want: map[string][]string{"x-owner": {}},
		},
		{
			name: "extension without values in one of the operations",
			extensions: []entity.OperationExtensionValues{
				{"x-owner": nil},
				{"x-owner": {"billing"}},
			},
			want: map[string][]string{"x-owner": {}},
		},
		{
			name: "empty array in one of the operations",
			extensions: []entity.OperationExtensionValues{
				{"x-owner": {}},
				{"x-owner": {"billing"}},
			},
			want: map[string][]string{"x-owner": {"billing"}},
		},
		{
			name: "empty arrays only",
			extensions: []entity.OperationExtensionValues{
				{"x-owner": {}},
				{"x-owner": {}},
			},
			want: map[string][]string{"x-owner": {}},
		},
		{
			name: "empty array and a value that cannot be listed",
			extensions: []entity.OperationExtensionValues{
				{"x-owner": {}},
				{"x-owner": nil},
				{"x-owner": {"billing"}},
			},
			want: map[string][]string{"x-owner": {}},
		},
		{
			name: "values that look the same",
			extensions: []entity.OperationExtensionValues{
				{"x-code": {"200", "200"}},
				{"x-code": {"200", "true"}},
			},
			want: map[string][]string{"x-code": {"200", "true"}},
		},
		{
			name: "extension missing in one of the operations",
			extensions: []entity.OperationExtensionValues{
				{"x-domain": nil},
				{"x-owner": {"billing"}},
			},
			want: map[string][]string{"x-owner": {"billing"}, "x-domain": {}},
		},
		{
			name: "longest and empty values",
			extensions: []entity.OperationExtensionValues{
				{"x-owner": {longest, ""}},
			},
			want: map[string][]string{"x-owner": {"", longest}},
		},
		{
			name: "too long value in one of the operations",
			extensions: []entity.OperationExtensionValues{
				{"x-owner": {"orders"}},
				{"x-owner": {"billing", tooLong}},
			},
			want: map[string][]string{"x-owner": {}},
		},
	}
	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			operations := make([]entity.OperationExtensionsEntity, 0, len(test.extensions))
			for _, extensions := range test.extensions {
				operations = append(operations, entity.OperationExtensionsEntity{Extensions: extensions})
			}
			require.Equal(t, test.want, getSelectableExtensionValues(operations))
		})
	}
}

func TestGetOperationExtensions(t *testing.T) {
	service := operationServiceImpl{
		publishedRepo: operationGroupVersionRepoStub{},
		operationRepository: operationGroupRepoStub{operations: []entity.OperationExtensionsEntity{
			{ApiType: string(view.RestApiType), Extensions: entity.OperationExtensionValues{"x-owner": {"orders"}}},
			{ApiType: string(view.RestApiType), Extensions: entity.OperationExtensionValues{"x-owner": nil, "x-empty": {}}},
			{ApiType: string(view.AsyncapiApiType), Extensions: entity.OperationExtensionValues{"x-owner": {"billing"}, "x-tags": {}}},
			{ApiType: string(view.AsyncapiApiType), Extensions: entity.OperationExtensionValues{"x-tags": {"api"}}},
		}},
	}
	extensions, err := service.GetOperationExtensions(context.Background(), "PKG", "1.0")
	require.NoError(t, err)
	require.Equal(t, []view.OperationExtension{
		{ApiType: string(view.AsyncapiApiType), Name: "x-owner", ValuesListable: true, Values: []string{"billing"}},
		{ApiType: string(view.AsyncapiApiType), Name: "x-tags", ValuesListable: true, Values: []string{"api"}},
		{ApiType: string(view.RestApiType), Name: "x-empty", ValuesListable: false, Values: []string{}},
		{ApiType: string(view.RestApiType), Name: "x-owner", ValuesListable: false, Values: []string{}},
	}, extensions.Extensions)
}

func TestOperationListsOfNotCalculatedAutoGroup(t *testing.T) {
	tests := []struct {
		name      string
		groupType view.OperationGroupType
	}{
		{
			name:      "group type",
			groupType: view.OperationGroupTypeAuto,
		},
		{
			name: "group name only",
		},
	}
	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			service := operationServiceImpl{
				publishedRepo:         operationGroupVersionRepoStub{},
				operationGroupService: &operationGroupServiceImpl{operationRepo: operationGroupRepoStub{groupTypes: []view.OperationGroupType{view.OperationGroupTypeAuto}, notCalculated: true}},
			}
			apiType := string(view.RestApiType)
			_, operationsErr := service.GetOperations(context.Background(), "PKG", "1.0", false,
				view.OperationListReq{ApiType: apiType, Group: "orders", GroupType: test.groupType})
			_, deprecatedErr := service.GetDeprecatedOperations(context.Background(), "PKG", "1.0",
				view.DeprecatedOperationListReq{ApiType: apiType, Group: "orders", GroupType: test.groupType})
			_, changesErr := service.GetVersionChanges(context.Background(), "PKG", "2.0", apiType,
				view.VersionChangesReq{PreviousVersion: "1.0", PreviousVersionPackageId: "PKG", Group: "orders", GroupType: test.groupType})
			for _, err := range []error{operationsErr, deprecatedErr, changesErr} {
				var customErr *exception.CustomError
				require.ErrorAs(t, err, &customErr)
				require.Equal(t, http.StatusConflict, customErr.Status)
				require.Equal(t, exception.AutoOperationGroupNotCalculated, customErr.Code)
				require.Equal(t, "orders", customErr.Params["groupName"])
			}
		})
	}
}
