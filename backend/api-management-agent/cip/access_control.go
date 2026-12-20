package cip

import (
	"context"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/url"
	"regexp"
	"sort"
	"strings"
	"sync"

	"github.com/Netcracker/qubership-apihub/backend/api-management-agent/idp"
)

const (
	accessControlExportAPI = "/access/v1/config/export"
	accessControlDomainAPI = "/access/v1/simplifiedPolicies/domainPolicies/"
)

// ErrAccessControlMissing means the Access Control location or credentials are not configured.
var ErrAccessControlMissing = errors.New("access control credentials are not configured")

// conditionResource matches the resource literal of an ABAC rule: resource == 'name' or "name".
var conditionResource = regexp.MustCompile(`(?i)\bresource\s*==\s*(?:'([^']*)'|"([^"]*)")`)

// abacRoleResolver returns the roles of the Access Control rules that evaluate one ABAC resource.
// found is false when no rule names the resource with the requested type and operation.
type abacRoleResolver interface {
	RolesFor(ctx context.Context, resourceType, operation, resource string) (roles []string, found bool, err error)
}

// accessControlResolver loads the Access Control rules once per collect run, on the first ABAC trigger.
type accessControlResolver struct {
	parent   Settings
	settings AccessControlSettings
	once     sync.Once
	index    map[string][]accessControlRule
	err      error
}

// accessControlRule is one grant of an Access Control policy, indexed by the resource its condition names.
type accessControlRule struct {
	resourceType string
	operation    string
	roles        []string
}

func newAccessControlResolver(settings Settings) *accessControlResolver {
	return &accessControlResolver{parent: settings, settings: settings.accessControlFor()}
}

func (r *accessControlResolver) RolesFor(ctx context.Context, resourceType, operation, resource string) ([]string, bool, error) {
	r.once.Do(func() {
		r.index, r.err = r.load(ctx)
	})
	if r.err != nil {
		return nil, false, r.err
	}
	roles, found := rolesOf(r.index[strings.ToLower(resource)], resourceType, normalizeAccessControlOperation(operation))
	return roles, found, nil
}

func (r *accessControlResolver) load(ctx context.Context) (map[string][]accessControlRule, error) {
	if !r.settings.Configured() {
		return nil, ErrAccessControlMissing
	}
	client, err := newHTTPClient(r.parent)
	if err != nil {
		return nil, err
	}
	token, err := passwordGrant(ctx, client, idp.GrantRequest{
		Label:    "access control",
		BaseURL:  r.settings.Idp.URL,
		Realm:    strings.TrimSpace(r.settings.Idp.Realm),
		ClientID: strings.TrimSpace(r.settings.Idp.ClientID),
		Username: r.settings.Idp.Username,
		Password: r.settings.Idp.Password,
	})
	if err != nil {
		return nil, err
	}
	tenant := strings.TrimSpace(r.settings.TenantID)
	if tenant == "" {
		tenant = tenantFromToken(token)
	}
	if tenant == "" {
		return nil, errors.New("access control tenant is unknown: set tenantId or use a token with a tenant claim")
	}

	session := accessControlSession{client: client, baseURL: r.settings.apiBaseURL(), token: token, tenant: tenant}
	domains, err := session.domains(ctx)
	if err != nil {
		return nil, err
	}
	index := map[string][]accessControlRule{}
	for _, domain := range domains {
		policies, err := session.policies(ctx, domain)
		if err != nil {
			return nil, fmt.Errorf("domain %s: %w", domain, err)
		}
		for _, policy := range policies {
			policy.addTo(index)
		}
	}
	return index, nil
}

// rolesOf unions the roles of the rules with the given type and normalized operation. The second result
// reports whether any rule matched, so an empty role list is told apart from a missing rule.
func rolesOf(rules []accessControlRule, resourceType, operation string) ([]string, bool) {
	roles := make([]string, 0)
	seen := map[string]bool{}
	found := false
	for _, rule := range rules {
		if !strings.EqualFold(rule.resourceType, resourceType) || rule.operation != operation {
			continue
		}
		found = true
		for _, role := range rule.roles {
			if !seen[role] {
				seen[role] = true
				roles = append(roles, role)
			}
		}
	}
	sort.Strings(roles)
	return roles, found
}

// accessControlSession reads the Access Control endpoints for one tenant.
type accessControlSession struct {
	client  *http.Client
	baseURL string
	token   string
	tenant  string
}

func (s accessControlSession) get(ctx context.Context, path string) ([]byte, error) {
	request, err := http.NewRequestWithContext(ctx, http.MethodGet, s.baseURL+path, nil)
	if err != nil {
		return nil, fmt.Errorf("build %s request: %w", path, err)
	}
	request.Header.Set("Accept", "application/json")
	request.Header.Set("User-Agent", userAgent)
	request.Header.Set("Authorization", "Bearer "+s.token)
	return doRequest(s.client, request, path)
}

func (s accessControlSession) domains(ctx context.Context) ([]string, error) {
	path := accessControlExportAPI + "?tenant_id=" + url.QueryEscape(s.tenant)
	body, err := s.get(ctx, path)
	if err != nil {
		return nil, err
	}
	return parseAccessControlDomains(body)
}

func (s accessControlSession) policies(ctx context.Context, domain string) ([]rawAccessControlPolicy, error) {
	path := accessControlDomainAPI + url.PathEscape(domain) + "?tenant_id=" + url.QueryEscape(s.tenant)
	body, err := s.get(ctx, path)
	if err != nil {
		return nil, err
	}
	return parseAccessControlPolicies(body, domain)
}

type accessControlDomainEntry struct {
	Domain string `json:"domain"`
	Name   string `json:"name"`
}

func (e accessControlDomainEntry) value() string {
	if trimmed := strings.TrimSpace(e.Domain); trimmed != "" {
		return trimmed
	}
	return strings.TrimSpace(e.Name)
}

// parseAccessControlDomains accepts the shapes the export endpoint uses: a list of names,
// a list of objects, or an envelope with policySets or domains.
func parseAccessControlDomains(raw []byte) ([]string, error) {
	var names []string
	if err := json.Unmarshal(raw, &names); err == nil {
		return normalizeAccessControlNames(names), nil
	}
	var entries []accessControlDomainEntry
	if err := json.Unmarshal(raw, &entries); err == nil {
		return normalizeAccessControlNames(domainValues(entries)), nil
	}
	var envelope struct {
		PolicySets []accessControlDomainEntry `json:"policySets"`
		Domains    []accessControlDomainEntry `json:"domains"`
	}
	if err := json.Unmarshal(raw, &envelope); err != nil {
		return nil, fmt.Errorf("parse config export: %w", err)
	}
	return normalizeAccessControlNames(append(domainValues(envelope.PolicySets), domainValues(envelope.Domains)...)), nil
}

func domainValues(entries []accessControlDomainEntry) []string {
	values := make([]string, 0, len(entries))
	for _, entry := range entries {
		values = append(values, entry.value())
	}
	return values
}

func normalizeAccessControlNames(values []string) []string {
	seen := map[string]bool{}
	unique := make([]string, 0, len(values))
	for _, value := range values {
		value = strings.TrimSpace(value)
		if value == "" || seen[value] {
			continue
		}
		seen[value] = true
		unique = append(unique, value)
	}
	sort.Strings(unique)
	return unique
}

// rawAccessControlPolicy is one policy as the domain endpoint returns it.
type rawAccessControlPolicy struct {
	ResourceType  string          `json:"resourceType"`
	Resource      string          `json:"resource"`
	Operation     string          `json:"operation"`
	Operations    []string        `json:"operations"`
	Condition     *string         `json:"condition"`
	RsqlPredicate *string         `json:"rsqlPredicate"`
	Roles         json.RawMessage `json:"roles"`
	Role          string          `json:"role"`
}

// parseAccessControlPolicies accepts a bare list of policies or an envelope with one of the
// collections the endpoint returns for a domain.
func parseAccessControlPolicies(raw []byte, domain string) ([]rawAccessControlPolicy, error) {
	var list []rawAccessControlPolicy
	if err := json.Unmarshal(raw, &list); err == nil {
		return list, nil
	}
	var envelope struct {
		Policies           []rawAccessControlPolicy `json:"policies"`
		DomainPolicies     []rawAccessControlPolicy `json:"domainPolicies"`
		SimplifiedPolicies []rawAccessControlPolicy `json:"simplifiedPolicies"`
		PolicySets         []struct {
			Policies []rawAccessControlPolicy `json:"policies"`
		} `json:"policySets"`
	}
	if err := json.Unmarshal(raw, &envelope); err != nil {
		return nil, fmt.Errorf("parse domain %s policies: %w", domain, err)
	}
	collected := make([]rawAccessControlPolicy, 0)
	collected = append(collected, envelope.Policies...)
	collected = append(collected, envelope.DomainPolicies...)
	collected = append(collected, envelope.SimplifiedPolicies...)
	for _, set := range envelope.PolicySets {
		collected = append(collected, set.Policies...)
	}
	return collected, nil
}

// addTo indexes the rule under every resource literal its condition or RSQL predicate names.
// A policy with several operations yields one rule per operation.
func (p rawAccessControlPolicy) addTo(index map[string][]accessControlRule) {
	resourceType := strings.TrimSpace(p.ResourceType)
	if resourceType == "" {
		resourceType = strings.TrimSpace(p.Resource)
	}
	operations := p.Operations
	if len(operations) == 0 {
		operations = []string{p.Operation}
	}
	resources := conditionResources(p.Condition, p.RsqlPredicate)
	if len(resources) == 0 {
		return
	}
	roles := p.roles()
	for _, operation := range operations {
		rule := accessControlRule{
			resourceType: resourceType,
			operation:    normalizeAccessControlOperation(operation),
			roles:        roles,
		}
		for _, resource := range resources {
			key := strings.ToLower(resource)
			index[key] = append(index[key], rule)
		}
	}
}

// roles reads the role list, which is either plain strings or objects with a name or role field.
func (p rawAccessControlPolicy) roles() []string {
	roles := make([]string, 0, 2)
	if len(p.Roles) > 0 {
		var plain []string
		if err := json.Unmarshal(p.Roles, &plain); err == nil {
			roles = append(roles, plain...)
		} else {
			var objects []struct {
				Name string `json:"name"`
				Role string `json:"role"`
			}
			if err := json.Unmarshal(p.Roles, &objects); err == nil {
				for _, object := range objects {
					roles = append(roles, firstNonEmpty(object.Name, object.Role))
				}
			}
		}
	}
	if role := strings.TrimSpace(p.Role); role != "" {
		roles = append(roles, role)
	}
	return normalizeAccessControlNames(roles)
}

// normalizeAccessControlOperation maps the Access Control spelling onto the CIP one:
// an empty value, "*" and TRUE mean any operation, and RETREIVE is a typo in stand data.
func normalizeAccessControlOperation(operation string) string {
	switch normalized := strings.ToUpper(strings.TrimSpace(operation)); normalized {
	case "", "*", "TRUE":
		return abacOperationAll
	case "RETREIVE":
		return "RETRIEVE"
	default:
		return normalized
	}
}

// conditionResources extracts the resource literals a condition or RSQL predicate compares against.
func conditionResources(conditions ...*string) []string {
	resources := make([]string, 0, 2)
	seen := map[string]bool{}
	for _, condition := range conditions {
		if condition == nil || *condition == "" {
			continue
		}
		for _, match := range conditionResource.FindAllStringSubmatch(*condition, -1) {
			resource := strings.TrimSpace(match[1] + match[2])
			if resource == "" || seen[resource] {
				continue
			}
			seen[resource] = true
			resources = append(resources, resource)
		}
	}
	return resources
}

// tenantFromToken reads the tenant claim without verifying the token: the Access Control
// calls themselves prove that the token is valid.
func tenantFromToken(token string) string {
	parts := strings.Split(strings.TrimSpace(token), ".")
	if len(parts) < 2 || parts[1] == "" {
		return ""
	}
	payload, err := base64.RawURLEncoding.DecodeString(strings.TrimRight(parts[1], "="))
	if err != nil {
		return ""
	}
	var claims map[string]any
	if err := json.Unmarshal(payload, &claims); err != nil {
		return ""
	}
	for _, key := range []string{"tenant-id", "tenant_id", "tenantId"} {
		if value, ok := claims[key].(string); ok && strings.TrimSpace(value) != "" {
			return strings.TrimSpace(value)
		}
	}
	return ""
}
