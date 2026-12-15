package security

import (
	"fmt"
	"net/http"
	"sync"
	"time"

	"github.com/Netcracker/qubership-apihub/backend/api-management-agent/client"
	"github.com/Netcracker/qubership-apihub/backend/api-management-agent/exception"
	"github.com/Netcracker/qubership-apihub/backend/api-management-agent/responder"
	log "github.com/sirupsen/logrus"
)

const (
	apiKeyHeader       = "api-key"
	customApiKeyHeader = "X-Apihub-ApiKey"
	apiKeyCacheTTL     = 4 * time.Hour
)

type cachedKey struct {
	valid   bool
	expires time.Time
}

// ApiKeyAuthenticator accepts an APIHUB api-key on CIP collect routes.
// Agents-backend calls the agent with its configured access token.
type ApiKeyAuthenticator struct {
	client   client.ApihubClient
	resp     responder.Responder
	mu       sync.Mutex
	validity map[string]cachedKey
}

func NewApiKeyAuthenticator(apihubClient client.ApihubClient, resp responder.Responder) *ApiKeyAuthenticator {
	return &ApiKeyAuthenticator{
		client:   apihubClient,
		resp:     resp,
		validity: map[string]cachedKey{},
	}
}

func (a *ApiKeyAuthenticator) Secure(next http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		apiKey := r.Header.Get(apiKeyHeader)
		if apiKey == "" {
			apiKey = r.Header.Get(customApiKeyHeader)
		}
		if apiKey == "" {
			a.resp.RespondWithCustomError(w, &exception.CustomError{
				Status:  http.StatusUnauthorized,
				Message: http.StatusText(http.StatusUnauthorized),
				Debug:   "api-key is empty",
			})
			return
		}
		valid, err := a.cachedValid(apiKey)
		if err != nil {
			log.Debugf("api-key validation failed: %v", err)
			a.resp.RespondWithCustomError(w, &exception.CustomError{
				Status:  http.StatusUnauthorized,
				Message: http.StatusText(http.StatusUnauthorized),
				Debug:   fmt.Sprintf("%v", err),
			})
			return
		}
		if !valid {
			a.resp.RespondWithCustomError(w, &exception.CustomError{
				Status:  http.StatusUnauthorized,
				Message: http.StatusText(http.StatusUnauthorized),
				Debug:   "api-key is not valid",
			})
			return
		}
		next.ServeHTTP(w, r)
	}
}

func (a *ApiKeyAuthenticator) cachedValid(apiKey string) (bool, error) {
	now := time.Now()
	a.mu.Lock()
	cached, ok := a.validity[apiKey]
	if ok && now.Before(cached.expires) {
		a.mu.Unlock()
		return cached.valid, nil
	}
	a.mu.Unlock()

	valid, err := a.client.CheckApiKeyValid(apiKey)
	if err != nil {
		return false, err
	}
	a.mu.Lock()
	a.validity[apiKey] = cachedKey{valid: valid, expires: now.Add(apiKeyCacheTTL)}
	a.mu.Unlock()
	return valid, nil
}
