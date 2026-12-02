package view

import (
	"encoding/json"
	"reflect"
	"testing"
)

func TestRequiredPatchPermissions(t *testing.T) {
	draft := VersionStatusDraft
	release := VersionStatusRelease
	labels := []string{"lts"}
	tests := []struct {
		name    string
		current VersionStatus
		req     LibraryVersionPatchReq
		want    []RolePermission
		ok      bool
	}{
		{
			name:    "a new release status needs manage release only",
			current: VersionStatusDraft,
			req:     LibraryVersionPatchReq{Status: &release},
			want:    []RolePermission{ManageReleaseVersionPermission},
			ok:      true,
		},
		{
			name:    "a new draft status needs manage draft only",
			current: VersionStatusRelease,
			req:     LibraryVersionPatchReq{Status: &draft},
			want:    []RolePermission{ManageDraftVersionPermission},
			ok:      true,
		},
		{
			name:    "labels need the permission of the current status",
			current: VersionStatusRelease,
			req:     LibraryVersionPatchReq{Labels: &labels},
			want:    []RolePermission{ManageReleaseVersionPermission},
			ok:      true,
		},
		{
			name:    "status and labels need both permissions",
			current: VersionStatusDraft,
			req:     LibraryVersionPatchReq{Status: &release, Labels: &labels},
			want:    []RolePermission{ManageReleaseVersionPermission, ManageDraftVersionPermission},
			ok:      true,
		},
		{
			name:    "the same permission is listed once",
			current: VersionStatusRelease,
			req:     LibraryVersionPatchReq{Status: &release, Labels: &labels},
			want:    []RolePermission{ManageReleaseVersionPermission},
			ok:      true,
		},
		{
			name: "neither field",
			ok:   false,
		},
		{
			name:    "an unknown current status",
			current: "archived",
			req:     LibraryVersionPatchReq{Labels: &labels},
			ok:      false,
		},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got, ok := RequiredPatchPermissions(tt.current, tt.req)
			if ok != tt.ok || !reflect.DeepEqual(got, tt.want) {
				t.Errorf("got %v, %v; want %v, %v", got, ok, tt.want, tt.ok)
			}
		})
	}
}

func TestLibraryVersionPatchReqJSON(t *testing.T) {
	tests := []struct {
		name       string
		body       string
		wantStatus bool
		wantLabels bool
		labelCount int
	}{
		{name: "omitted", body: `{}`},
		{name: "null labels", body: `{"labels":null}`},
		{name: "empty labels clear the list", body: `{"labels":[]}`, wantLabels: true},
		{name: "status only", body: `{"status":"release"}`, wantStatus: true},
		{name: "labels replaced", body: `{"labels":["lts"]}`, wantLabels: true, labelCount: 1},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			var req LibraryVersionPatchReq
			if err := json.Unmarshal([]byte(tt.body), &req); err != nil {
				t.Fatalf("unmarshal: %v", err)
			}
			if (req.Status != nil) != tt.wantStatus {
				t.Errorf("status present = %v, want %v", req.Status != nil, tt.wantStatus)
			}
			if (req.Labels != nil) != tt.wantLabels {
				t.Errorf("labels present = %v, want %v", req.Labels != nil, tt.wantLabels)
			}
			if req.Labels != nil && len(*req.Labels) != tt.labelCount {
				t.Errorf("got %d labels, want %d", len(*req.Labels), tt.labelCount)
			}
		})
	}
}
