package service

import (
	"context"
	"net/http"
	"testing"

	"github.com/Netcracker/qubership-apihub/backend/portal-backend/exception"
	"github.com/Netcracker/qubership-apihub/backend/portal-backend/view"
	"github.com/stretchr/testify/require"
)

func TestGetDataForDocumentsTransformationOfNotCalculatedAutoGroup(t *testing.T) {
	service := transformationServiceImpl{
		publishedRepo:         operationGroupVersionRepoStub{},
		operationGroupService: &operationGroupServiceImpl{operationRepo: operationGroupRepoStub{groupTypes: []view.OperationGroupType{view.OperationGroupTypeAuto}, notCalculated: true}},
	}
	filterReq := view.DocumentsForTransformationFilterReq{
		ApiType:                string(view.RestApiType),
		FilterByOperationGroup: "orders",
		OperationGroupType:     view.OperationGroupTypeAuto,
	}
	_, err := service.GetDataForDocumentsTransformation(context.Background(), "PKG", "1.0", filterReq)
	var customErr *exception.CustomError
	require.ErrorAs(t, err, &customErr)
	require.Equal(t, http.StatusConflict, customErr.Status)
	require.Equal(t, exception.AutoOperationGroupNotCalculated, customErr.Code)
	require.Equal(t, "orders", customErr.Params["groupName"])
}
