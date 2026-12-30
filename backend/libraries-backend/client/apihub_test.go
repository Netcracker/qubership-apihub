package client

import (
	"context"
	"encoding/json"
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

func TestResolveUsersByEmailsUsesSystemKey(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/api/internal/users/resolveByEmail" {
			t.Errorf("path = %q, want internal email resolver", r.URL.Path)
		}
		if r.Header.Get("api-key") != "service-key" {
			t.Errorf("api-key = %q, want service key", r.Header.Get("api-key"))
		}
		var body struct {
			Emails []string `json:"emails"`
		}
		if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
			t.Errorf("decode request body: %v", err)
		} else if len(body.Emails) != 1 || body.Emails[0] != "ada@example.com" {
			t.Errorf("emails = %v, want the requested email", body.Emails)
		}
		_, _ = w.Write([]byte(`{"users":[{"id":"ada","email":"ADA@example.com","name":"Ada"}]}`))
	}))
	defer server.Close()

	apihub := apihubClientImpl{apihubUrl: server.URL, accessToken: "service-key", client: resty.New()}
	users, err := apihub.ResolveUsersByEmails(secctx.MakeSysadminContext(context.Background()), []string{"ada@example.com"})
	if err != nil {
		t.Fatal(err)
	}
	if users == nil || len(users.Users) != 1 || users.Users[0].Id != "ada" {
		t.Fatalf("users = %+v, want resolved user", users)
	}
}

func TestGetApiKeyByIdUsesSystemKey(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/api/v1/auth/apiKey/key-1" {
			t.Errorf("path = %q, want API key lookup path", r.URL.Path)
		}
		if r.Header.Get("api-key") != "service-key" {
			t.Errorf("api-key = %q, want service key", r.Header.Get("api-key"))
		}
		_, _ = w.Write([]byte(`{"id":"key-1","name":"Build publisher"}`))
	}))
	defer server.Close()

	apihub := apihubClientImpl{apihubUrl: server.URL, accessToken: "service-key", client: resty.New()}
	apiKey, err := apihub.GetApiKeyById(secctx.MakeSysadminContext(context.Background()), "key-1")
	if err != nil {
		t.Fatal(err)
	}
	if apiKey == nil || apiKey.Id != "key-1" || apiKey.Name != "Build publisher" {
		t.Fatalf("API key = %+v, want key id and display name", apiKey)
	}
}
