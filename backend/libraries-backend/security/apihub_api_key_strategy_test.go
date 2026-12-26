package security

import (
	"context"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/client"
	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/secctx"
	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/view"
)

type apiKeyClient struct {
	client.ApihubClient
	key *view.ApihubApiKeyView
	err error
}

func (c apiKeyClient) GetApiKeyByKey(string) (*view.ApihubApiKeyView, error) {
	return c.key, c.err
}

func TestApiKeyStrategyKeepsPackageRolesOffTheSystemRole(t *testing.T) {
	strategy := NewApihubApiKeyStrategy(apiKeyClient{key: &view.ApihubApiKeyView{
		Id:        "api-key_1",
		PackageId: "QS.PKG",
		Name:      "ci",
		Roles:     []string{"viewer", "editor"},
	}})
	req := httptest.NewRequest(http.MethodGet, "/", nil)
	req.Header.Set("api-key", "secret")

	info, err := strategy.Authenticate(context.Background(), req)
	if err != nil {
		t.Fatal(err)
	}
	if info.GetID() != "api-key_1" {
		t.Fatalf("id = %s", info.GetID())
	}
	if info.GetExtensions().Get(secctx.ApikeyPackageIdExt) != "QS.PKG" {
		t.Fatalf("package = %s", info.GetExtensions().Get(secctx.ApikeyPackageIdExt))
	}
	roles := info.GetExtensions().Values(secctx.ApikeyRoleExt)
	if len(roles) != 2 || roles[0] != "viewer" || roles[1] != "editor" {
		t.Fatalf("roles = %v", roles)
	}
	if systemRoles := info.GetExtensions().Values(secctx.SystemRoleExt); len(systemRoles) != 0 {
		t.Fatalf("package roles stored as system roles: %v", systemRoles)
	}
}

func TestApiKeyStrategyRejectsARevokedKey(t *testing.T) {
	strategy := NewApihubApiKeyStrategy(apiKeyClient{key: &view.ApihubApiKeyView{Id: "api-key_1", Revoked: true}})
	req := httptest.NewRequest(http.MethodGet, "/", nil)
	req.Header.Set("api-key", "secret")

	if _, err := strategy.Authenticate(context.Background(), req); err == nil {
		t.Fatal("revoked key was accepted")
	}
}

func TestApiKeyStrategyRejectsAnEmptyHeader(t *testing.T) {
	strategy := NewApihubApiKeyStrategy(apiKeyClient{})
	req := httptest.NewRequest(http.MethodGet, "/", nil)

	if _, err := strategy.Authenticate(context.Background(), req); err == nil {
		t.Fatal("empty header was accepted")
	}
}
