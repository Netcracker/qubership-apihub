package security

import (
	"fmt"

	"github.com/Netcracker/qubership-apihub/backend/agents-backend/client"
	"github.com/Netcracker/qubership-apihub/backend/agents-backend/responder"
	"github.com/shaj13/go-guardian/v2/auth"
	"github.com/shaj13/go-guardian/v2/auth/strategies/union"
)

const CustomJwtAuthHeader = "X-Apihub-Authorization"

type Authenticator struct {
	responder     responder.Responder
	strategy      union.Union
	proxyStrategy auth.Strategy
	mcpStrategy   auth.Strategy
}

func NewAuthenticator(apihubClient client.ApihubClient, r responder.Responder) (Authenticator, error) {
	if apihubClient == nil {
		return Authenticator{}, fmt.Errorf("apihubClient is nil")
	}

	bearerTokenStrategy := NewBearerTokenStrategy(apihubClient)
	cookieTokenStrategy := NewCookieTokenStrategy(apihubClient)
	apihubApiKeyStrategy := NewApihubApiKeyStrategy(apihubClient)
	patStrategy := NewApihubPATStrategy(apihubClient)
	strategy := union.New(bearerTokenStrategy, cookieTokenStrategy, apihubApiKeyStrategy, patStrategy)

	customJwtStrategy := NewCustomJWTStrategy(apihubClient)
	proxyStrategy := union.New(customJwtStrategy, cookieTokenStrategy)

	mcpStrategy := union.New(apihubApiKeyStrategy, patStrategy)

	return Authenticator{
		responder:     r,
		strategy:      strategy,
		proxyStrategy: proxyStrategy,
		mcpStrategy:   mcpStrategy,
	}, nil
}
