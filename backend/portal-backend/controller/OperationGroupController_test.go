package controller

import (
	"bytes"
	"context"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/Netcracker/qubership-apihub/backend/portal-backend/exception"
	"github.com/Netcracker/qubership-apihub/backend/portal-backend/responder"
	"github.com/Netcracker/qubership-apihub/backend/portal-backend/service"
	"github.com/Netcracker/qubership-apihub/backend/portal-backend/view"
	"github.com/gorilla/mux"
	"github.com/shaj13/go-guardian/v2/auth"
	"github.com/stretchr/testify/require"
)

type operationGroupVersionServiceStub struct {
	service.VersionService
	err error
}

func (o operationGroupVersionServiceStub) GetVersionStatus(context.Context, string, string) (string, error) {
	return string(view.Draft), o.err
}

type operationGroupRoleServiceStub struct {
	service.RoleService
}

func (o operationGroupRoleServiceStub) HasManageVersionPermission(context.Context, string, ...string) (bool, error) {
	return true, nil
}

type operationGroupServiceStub struct {
	service.OperationGroupService
	createReq *view.CreateOperationGroupReq
	updateReq *view.UpdateOperationGroupReq
}

func (o *operationGroupServiceStub) CreateOperationGroup(_ context.Context, _ string, _ string, _ string, _ view.OperationGroupType, createReq view.CreateOperationGroupReq) error {
	o.createReq = &createReq
	return nil
}

func (o *operationGroupServiceStub) UpdateOperationGroup(_ context.Context, _ string, _ string, _ string, _ view.OperationGroupType, _ string, updateReq view.UpdateOperationGroupReq) error {
	o.updateReq = &updateReq
	return nil
}

func makeOperationGroupRequest(t *testing.T, query string, groupType view.OperationGroupType, fields map[string]string) *http.Request {
	body := &bytes.Buffer{}
	writer := multipart.NewWriter(body)
	for name, value := range fields {
		require.NoError(t, writer.WriteField(name, value))
	}
	require.NoError(t, writer.Close())
	r := httptest.NewRequest(http.MethodPost, "/api/packages/PKG/groups"+query, body)
	r.Header.Set("Content-Type", writer.FormDataContentType())
	r = auth.RequestWithUser(auth.NewUserInfo("user", "user", nil, auth.Extensions{}), r)
	return mux.SetURLVars(r, map[string]string{"packageId": "PKG", "version": "1.0", "apiType": "rest", "groupType": string(groupType), "groupName": "orders"})
}

func TestCreateOperationGroup(t *testing.T) {
	tests := []struct {
		name       string
		deprecated bool
		query      string
		fields     map[string]string
		wantReq    *view.CreateOperationGroupReq
	}{
		{
			name:       "deprecated endpoint prefers the query",
			deprecated: true,
			query:      "?groupName=query&description=query",
			fields:     map[string]string{"groupName": "body", "description": "body"},
			wantReq:    &view.CreateOperationGroupReq{GroupName: "query", Description: "query"},
		},
		{
			name:       "deprecated endpoint ignores the rule",
			deprecated: true,
			fields:     map[string]string{"groupName": "body", "rule": "{"},
			wantReq:    &view.CreateOperationGroupReq{GroupName: "body"},
		},
		{
			name:       "deprecated endpoint rejects a template in the query",
			deprecated: true,
			query:      "?template=text",
			fields:     map[string]string{"groupName": "body"},
		},
		{
			name:    "query is ignored",
			query:   "?groupName=query&description=query&template=text",
			fields:  map[string]string{"groupName": "body"},
			wantReq: &view.CreateOperationGroupReq{GroupName: "body"},
		},
		{
			name:   "name only in the query",
			query:  "?groupName=query",
			fields: map[string]string{"description": "body"},
		},
		{
			name:   "rule of a manual group",
			fields: map[string]string{"groupName": "body", "rule": "{"},
		},
	}
	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			groupService := &operationGroupServiceStub{}
			controller := operationGroupControllerImpl{
				roleService:           operationGroupRoleServiceStub{},
				operationGroupService: groupService,
				versionService:        operationGroupVersionServiceStub{},
				responder:             responder.NewResponder(false),
			}
			w := httptest.NewRecorder()
			if test.deprecated {
				controller.CreateOperationGroup_deprecated(w, makeOperationGroupRequest(t, test.query, "", test.fields))
			} else {
				controller.CreateOperationGroup(w, makeOperationGroupRequest(t, test.query, view.OperationGroupTypeManual, test.fields))
			}
			require.Equal(t, test.wantReq, groupService.createReq)
			if test.wantReq == nil {
				require.Equal(t, http.StatusBadRequest, w.Code)
				return
			}
			require.Equal(t, http.StatusCreated, w.Code)
		})
	}
}

func TestUpdateOperationGroup(t *testing.T) {
	empty, body, query := "", "body", "query"
	tests := []struct {
		name       string
		deprecated bool
		groupType  view.OperationGroupType
		query      string
		fields     map[string]string
		noForm     bool
		wantReq    *view.UpdateOperationGroupReq
		wantCode   string
	}{
		{
			name:       "deprecated endpoint prefers the query",
			deprecated: true,
			query:      "?groupName=query&description=query&operations=[]",
			fields:     map[string]string{"groupName": "body", "description": "body", "operations": "{"},
			wantReq:    &view.UpdateOperationGroupReq{GroupName: &query, Description: &query, Operations: &[]view.GroupOperations{}},
		},
		{
			name:       "deprecated endpoint ignores empty and unknown fields",
			deprecated: true,
			fields:     map[string]string{"groupName": "", "description": "", "operations": "", "rule": "{"},
			wantReq:    &view.UpdateOperationGroupReq{},
		},
		{
			name:       "deprecated endpoint removes the template by the query",
			deprecated: true,
			query:      "?template=",
			wantReq:    &view.UpdateOperationGroupReq{Template: &view.OperationGroupTemplate{}},
		},
		{
			name:    "query is ignored",
			query:   "?groupName=query&description=query&operations=[]&template=",
			fields:  map[string]string{"description": "body"},
			wantReq: &view.UpdateOperationGroupReq{Description: &body},
		},
		{
			name:    "empty fields are passed",
			fields:  map[string]string{"groupName": "", "description": "", "template": ""},
			wantReq: &view.UpdateOperationGroupReq{GroupName: &empty, Description: &empty, Template: &view.OperationGroupTemplate{}},
		},
		{
			name:    "empty form",
			wantReq: &view.UpdateOperationGroupReq{},
		},
		{
			name:   "empty operations",
			fields: map[string]string{"operations": ""},
		},
		{
			name:   "rule of a manual group",
			fields: map[string]string{"rule": "{"},
		},
		{
			name:      "empty form of an auto group",
			groupType: view.OperationGroupTypeAuto,
			wantReq:   &view.UpdateOperationGroupReq{},
		},
		{
			name:      "empty rule of an auto group",
			groupType: view.OperationGroupTypeAuto,
			fields:    map[string]string{"rule": ""},
			wantCode:  exception.InvalidAutoGroupRule,
		},
		{
			name:      "auto group without a form",
			groupType: view.OperationGroupTypeAuto,
			noForm:    true,
			wantCode:  exception.BadRequestBody,
		},
	}
	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			groupService := &operationGroupServiceStub{}
			controller := operationGroupControllerImpl{
				roleService:           operationGroupRoleServiceStub{},
				operationGroupService: groupService,
				versionService:        operationGroupVersionServiceStub{},
				responder:             responder.NewResponder(false),
			}
			w := httptest.NewRecorder()
			if test.deprecated {
				controller.UpdateOperationGroup_deprecated(w, makeOperationGroupRequest(t, test.query, "", test.fields))
			} else {
				groupType := test.groupType
				if groupType == "" {
					groupType = view.OperationGroupTypeManual
				}
				r := makeOperationGroupRequest(t, test.query, groupType, test.fields)
				if test.noForm {
					r.Header.Set("Content-Type", "application/json")
				}
				controller.UpdateOperationGroup(w, r)
			}
			require.Equal(t, test.wantReq, groupService.updateReq)
			if test.wantReq == nil {
				require.Equal(t, http.StatusBadRequest, w.Code)
				if test.wantCode != "" {
					require.Contains(t, w.Body.String(), `"code":"`+test.wantCode+`"`)
				}
				return
			}
			require.Equal(t, http.StatusNoContent, w.Code)
		})
	}
}

func TestManageOperationGroupOfMovedPackage(t *testing.T) {
	controller := operationGroupControllerImpl{
		versionService: operationGroupVersionServiceStub{err: &exception.CustomError{Status: http.StatusNotFound, Code: exception.PublishedPackageVersionNotFound}},
		ptHandler:      packageTransitionHandlerStub{newPackageId: "NEW"},
		responder:      responder.NewResponder(false),
	}
	tests := []struct {
		name         string
		handler      http.HandlerFunc
		wantStatus   int
		wantLocation string
	}{
		{
			name:       "deprecated create",
			handler:    controller.CreateOperationGroup_deprecated,
			wantStatus: http.StatusNotFound,
		},
		{
			name:       "deprecated update",
			handler:    controller.UpdateOperationGroup_deprecated,
			wantStatus: http.StatusNotFound,
		},
		{
			name:       "deprecated delete",
			handler:    controller.DeleteOperationGroup_deprecated,
			wantStatus: http.StatusNotFound,
		},
		{
			name:         "create",
			handler:      controller.CreateOperationGroup,
			wantStatus:   http.StatusMovedPermanently,
			wantLocation: "/api/packages/NEW/groups",
		},
		{
			name:         "update",
			handler:      controller.UpdateOperationGroup,
			wantStatus:   http.StatusMovedPermanently,
			wantLocation: "/api/packages/NEW/groups",
		},
		{
			name:         "delete",
			handler:      controller.DeleteOperationGroup,
			wantStatus:   http.StatusMovedPermanently,
			wantLocation: "/api/packages/NEW/groups",
		},
	}
	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			w := httptest.NewRecorder()
			test.handler(w, makeOperationGroupRequest(t, "", view.OperationGroupTypeManual, nil))
			require.Equal(t, test.wantStatus, w.Code)
			require.Equal(t, test.wantLocation, w.Header().Get("Location"))
		})
	}
}
