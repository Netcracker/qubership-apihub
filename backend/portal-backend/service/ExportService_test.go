package service

import (
	"context"
	"fmt"
	"net/http"
	"testing"

	"github.com/Netcracker/qubership-apihub/backend/portal-backend/exception"
	"github.com/Netcracker/qubership-apihub/backend/portal-backend/view"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestMakeAllowedOasExtensions(t *testing.T) {
	tests := []struct {
		name            string
		removeOasExt    bool
		packageId       string
		mockConfig      *view.PackageExportConfig
		mockErr         error
		expectedAllowed *[]string
		expectedErrMsg  string
	}{
		{
			name:            "RemoveOasExtensions is false",
			removeOasExt:    false,
			packageId:       "test-pkg",
			mockConfig:      nil,
			mockErr:         nil,
			expectedAllowed: nil,
			expectedErrMsg:  "",
		},
		{
			name:            "RemoveOasExtensions is true, GetConfig returns error",
			removeOasExt:    true,
			packageId:       "test-pkg",
			mockConfig:      nil,
			mockErr:         fmt.Errorf("config not found"),
			expectedAllowed: nil,
			expectedErrMsg:  "failed to get package test-pkg config: config not found",
		},
		{
			name:         "RemoveOasExtensions is true, GetConfig returns config with allowed extensions",
			removeOasExt: true,
			packageId:    "test-pkg",
			mockConfig: &view.PackageExportConfig{
				AllowedOasExtensions: []view.AllowedOASExtEnriched{
					{OasExtension: "x-ext1", PackageId: "a", PackageName: "a", PackageKind: "package"},
					{OasExtension: "x-ext2", PackageId: "a", PackageName: "a", PackageKind: "package"},
				},
			},
			mockErr:         nil,
			expectedAllowed: &[]string{"x-ext1", "x-ext2"},
			expectedErrMsg:  "",
		},
		{
			name:         "RemoveOasExtensions is true, GetConfig returns config with empty allowed extensions",
			removeOasExt: true,
			packageId:    "test-pkg",
			mockConfig: &view.PackageExportConfig{
				AllowedOasExtensions: []view.AllowedOASExtEnriched{},
			},
			mockErr:         nil,
			expectedAllowed: &[]string{},
			expectedErrMsg:  "",
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			mockPackageExportConfig := &mockPackageExportConfigService{
				GetConfigFunc: func(packageId string) (*view.PackageExportConfig, error) {
					if tt.removeOasExt && tt.name != "RemoveOasExtensions is false" {
						assert.Equal(t, tt.packageId, packageId, "packageId should match")
					}
					return tt.mockConfig, tt.mockErr
				},
			}

			if !tt.removeOasExt && tt.name == "RemoveOasExtensions is false" {
				mockPackageExportConfig.GetConfigFunc = func(packageId string) (*view.PackageExportConfig, error) {
					t.Fatal("GetConfig should not be called when removeOasExtensions is false")
					return nil, nil
				}
			}

			service := &exportServiceImpl{
				packageExportConfigService: mockPackageExportConfig,
			}

			allowed, err := service.makeAllowedOasExtensions(context.Background(), tt.removeOasExt, tt.packageId)

			if tt.expectedErrMsg != "" {
				assert.ErrorContains(t, err, tt.expectedErrMsg, "Error message should match")
			} else {
				assert.NoError(t, err, "Expected no error")
			}

			if tt.expectedAllowed == nil {
				assert.Nil(t, allowed, "Expected allowedOasExtensions to be nil")
			} else {
				assert.NotNil(t, allowed, "Expected allowedOasExtensions to be non-nil")
				assert.ElementsMatch(t, *tt.expectedAllowed, *allowed, "Allowed extensions should match")
			}
		})
	}
}

type mockPackageExportConfigService struct {
	GetConfigFunc func(packageId string) (*view.PackageExportConfig, error)
}

func (m mockPackageExportConfigService) GetConfig(ctx context.Context, packageId string) (*view.PackageExportConfig, error) {
	return m.GetConfigFunc(packageId)
}

func (m mockPackageExportConfigService) SetConfig(ctx context.Context, packageId string, AllowedOasExtensions []string) error {
	return nil
}

type exportBuildServiceStub struct {
	BuildService
	created *int
}

func (s exportBuildServiceStub) CreateBuildWithoutDependencies(_ context.Context, config view.BuildConfig, _ bool, _ string) (string, view.BuildConfig, error) {
	*s.created++
	return "export-id", config, nil
}

func TestStartRESTOpGroupExport(t *testing.T) {
	tests := []struct {
		name          string
		existingType  view.OperationGroupType
		notCalculated bool
		groupType     view.OperationGroupType
		wantCode      string
	}{
		{
			name:         "calculated auto group",
			existingType: view.OperationGroupTypeAuto,
			groupType:    view.OperationGroupTypeAuto,
		},
		{
			name:          "auto group that is not calculated",
			existingType:  view.OperationGroupTypeAuto,
			notCalculated: true,
			groupType:     view.OperationGroupTypeAuto,
			wantCode:      exception.AutoOperationGroupNotCalculated,
		},
		{
			name:          "auto group that is not calculated, found by name",
			existingType:  view.OperationGroupTypeAuto,
			notCalculated: true,
			wantCode:      exception.AutoOperationGroupNotCalculated,
		},
		{
			name:         "manual group",
			existingType: view.OperationGroupTypeManual,
		},
	}
	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			var created int
			service := exportServiceImpl{
				buildService: exportBuildServiceStub{created: &created},
				operationGroupService: &operationGroupServiceImpl{
					operationRepo: operationGroupRepoStub{groupTypes: []view.OperationGroupType{test.existingType}, notCalculated: test.notCalculated},
					publishedRepo: operationGroupVersionRepoStub{},
				},
			}
			req := view.ExportRestOperationsGroupReq{
				PackageId:                    "PKG",
				Version:                      "1.0",
				GroupName:                    "orders",
				GroupType:                    test.groupType,
				OperationsSpecTransformation: view.TransformationReducedSource,
				Format:                       view.FormatJSON,
			}
			exportId, err := service.StartRESTOpGroupExport(context.Background(), req)
			if test.wantCode == "" {
				require.NoError(t, err)
				require.Equal(t, "export-id", exportId)
				require.Equal(t, 1, created)
				return
			}
			var customErr *exception.CustomError
			require.ErrorAs(t, err, &customErr)
			require.Equal(t, http.StatusConflict, customErr.Status)
			require.Equal(t, test.wantCode, customErr.Code)
			require.Equal(t, "orders", customErr.Params["groupName"])
			require.Empty(t, exportId)
			require.Zero(t, created)
		})
	}
}
