package client

import (
	"context"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/secctx"
	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/view"
	"gopkg.in/resty.v1"
)

func TestGetPackageMembersUsesSystemKeyAndDecodesInheritedRole(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/api/v2/packages/workspace/members" {
			t.Errorf("path = %q, want package members endpoint", r.URL.Path)
		}
		if r.Header.Get("api-key") != "service-key" {
			t.Errorf("api-key = %q, want service key", r.Header.Get("api-key"))
		}
		_, _ = w.Write([]byte(`{"members":[{"user":{"id":"ada","email":"ada@example.com",` +
			`"name":"Ada","avatarUrl":"ada.png"},"roles":[{"roleId":"viewer",` +
			`"role":"Viewer","inheritance":{"packageId":"workspace",` +
			`"kind":"workspace","name":"Workspace"}}]}]}`))
	}))
	defer server.Close()

	apihub := apihubClientImpl{apihubUrl: server.URL, accessToken: "service-key", client: resty.New()}
	members, err := apihub.GetPackageMembers(secctx.MakeSysadminContext(context.Background()), "workspace")
	if err != nil {
		t.Fatal(err)
	}
	if len(members.Members) != 1 {
		t.Fatalf("members = %+v, want one member", members.Members)
	}
	member := members.Members[0]
	if member.User != (view.MemberUser{Id: "ada", Email: "ada@example.com", Name: "Ada", AvatarUrl: "ada.png"}) {
		t.Errorf("user = %+v, want full profile", member.User)
	}
	if len(member.Roles) != 1 || member.Roles[0].Inheritance == nil ||
		member.Roles[0].Inheritance.PackageId != "workspace" {
		t.Errorf("roles = %+v, want inherited viewer role", member.Roles)
	}
}
