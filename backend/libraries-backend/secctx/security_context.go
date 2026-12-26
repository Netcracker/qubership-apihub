package secctx

import (
	"context"
	"net/http"
	"strings"

	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/view"
	"github.com/shaj13/go-guardian/v2/auth"
)

const (
	SystemRoleExt = "systemRole"
	// ApikeyRoleExt is one package role id held by an API key.
	ApikeyRoleExt = "apikeyRole"
	// ApikeyPackageIdExt is the package scope of an API key. The value "*" covers every package.
	ApikeyPackageIdExt = "apikeyPackageId"
)

func MakeUserContext(r *http.Request) context.Context {
	user := auth.User(r)
	userId := user.GetID()

	sysRoles := user.GetExtensions().Values(SystemRoleExt)
	apiKeyRoles := append([]string(nil), user.GetExtensions().Values(ApikeyRoleExt)...)

	token := getAuthorizationToken(r)
	apiKey := getApihubApiKey(r)
	pat := getPersonalAccessToken(r)

	return context.WithValue(r.Context(), "secCtx", securityContextImpl{
		userId:              userId,
		userName:            user.GetUserName(),
		token:               token,
		apiKey:              apiKey,
		apiKeyPackageId:     user.GetExtensions().Get(ApikeyPackageIdExt),
		apiKeyRoles:         apiKeyRoles,
		personalAccessToken: pat,
		isSystem:            false,
		systemRoles:         sysRoles,
	})
}

// Detach keeps the security data of ctx and drops its cancellation, so work started from a request
// can finish after the handler returns.
func Detach(ctx context.Context) context.Context {
	return context.WithoutCancel(ctx)
}

func MakeSysadminContext(ctx context.Context) context.Context {
	return context.WithValue(ctx, "secCtx", securityContextImpl{userId: "system", isSystem: true})
}

type securityContextImpl struct {
	userId              string
	userName            string
	token               string
	apiKey              string
	apiKeyPackageId     string
	apiKeyRoles         []string
	personalAccessToken string
	isSystem            bool     // TODO: bad naming
	systemRoles         []string // TODO: bad naming
}

func getAuthorizationToken(r *http.Request) string {
	if token := getTokenFromAuthHeader(r); token != "" {
		return token
	}
	return getTokenFromCookie(r)
}

func getPersonalAccessToken(r *http.Request) string {
	return r.Header.Get("X-Personal-Access-Token")
}

func getTokenFromAuthHeader(r *http.Request) string {
	authHeader := r.Header.Get("Authorization")
	if authHeader == "" || !strings.HasPrefix(strings.ToLower(authHeader), "bearer ") {
		return ""
	}
	return strings.TrimSpace(authHeader[7:])
}

func getTokenFromCookie(r *http.Request) string {
	accessTokenCookie, err := r.Cookie("apihub-access-token")
	if err != nil {
		return ""
	}

	return accessTokenCookie.Value
}

func getApihubApiKey(r *http.Request) string {
	return r.Header.Get("api-key")
}

func IsSystem(ctx context.Context) bool {
	val := ctx.Value("secCtx")
	if val == nil {
		return false
	}
	return val.(securityContextImpl).isSystem
}

// IsSysadm reports whether the caller is a system administrator. That is a user who holds the system role,
// or an API key whose roles include it. Package scope does not narrow an API key that holds the role.
func IsSysadm(ctx context.Context) bool {
	val := ctx.Value("secCtx")
	if val == nil {
		return false
	}
	sec := val.(securityContextImpl)
	for _, role := range sec.systemRoles {
		if role == view.SysadmRole {
			return true
		}
	}
	for _, role := range sec.apiKeyRoles {
		if role == view.SysadmRole {
			return true
		}
	}
	return false
}

func GetUserId(ctx context.Context) string {
	val := ctx.Value("secCtx")
	if val == nil {
		return ""
	}
	return val.(securityContextImpl).userId
}

func GetUserName(ctx context.Context) string {
	val := ctx.Value("secCtx")
	if val == nil {
		return ""
	}
	return val.(securityContextImpl).userName
}

func GetUserToken(ctx context.Context) string {
	val := ctx.Value("secCtx")
	if val == nil {
		return ""
	}
	return val.(securityContextImpl).token
}

func GetApiKey(ctx context.Context) string {
	val := ctx.Value("secCtx")
	if val == nil {
		return ""
	}
	return val.(securityContextImpl).apiKey
}

// GetApiKeyPackageId returns the package scope of an API key caller. It is empty for any other caller.
func GetApiKeyPackageId(ctx context.Context) string {
	val := ctx.Value("secCtx")
	if val == nil {
		return ""
	}
	return val.(securityContextImpl).apiKeyPackageId
}

// GetApiKeyRoles returns the package role ids of an API key caller. It is empty for any other caller.
func GetApiKeyRoles(ctx context.Context) []string {
	val := ctx.Value("secCtx")
	if val == nil {
		return []string{}
	}
	roles := val.(securityContextImpl).apiKeyRoles
	if roles == nil {
		return []string{}
	}
	return roles
}

func GetPersonalAccessToken(ctx context.Context) string {
	val := ctx.Value("secCtx")
	if val == nil {
		return ""
	}
	return val.(securityContextImpl).personalAccessToken
}
