package secctx

import (
	"context"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/view"
	"github.com/shaj13/go-guardian/v2/auth"
)

func TestIsSysadmRecognizesAnApiKeyRole(t *testing.T) {
	viewer := apiKeyContext("QS", "viewer")
	if IsSysadm(viewer) {
		t.Fatal("viewer key is a system administrator")
	}
	admin := apiKeyContext("QS", view.SysadmRole)
	if !IsSysadm(admin) {
		t.Fatal("system administrator key was not recognized")
	}
	if GetApiKeyPackageId(admin) != "QS" {
		t.Fatalf("package = %s", GetApiKeyPackageId(admin))
	}
	roles := GetApiKeyRoles(admin)
	if len(roles) != 1 || roles[0] != view.SysadmRole {
		t.Fatalf("roles = %v", roles)
	}
	if !IsSysadm(userSysadminContext()) {
		t.Fatal("system role was not recognized")
	}
}

func apiKeyContext(packageId string, roles ...string) context.Context {
	req := httptest.NewRequest(http.MethodGet, "/", nil)
	req.Header.Set("api-key", "secret")
	extensions := auth.Extensions{}
	extensions.Set(ApikeyPackageIdExt, packageId)
	for _, role := range roles {
		extensions.Add(ApikeyRoleExt, role)
	}
	req = auth.RequestWithUser(auth.NewUserInfo("ci", "api-key_1", nil, extensions), req)
	return MakeUserContext(req)
}

func userSysadminContext() context.Context {
	req := httptest.NewRequest(http.MethodGet, "/", nil)
	extensions := auth.Extensions{}
	extensions.Add(SystemRoleExt, view.SysadmRole)
	req = auth.RequestWithUser(auth.NewUserInfo("root", "root", nil, extensions), req)
	return MakeUserContext(req)
}
