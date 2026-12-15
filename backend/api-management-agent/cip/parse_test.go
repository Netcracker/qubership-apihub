package cip

import (
	"encoding/json"
	"testing"
)

func TestBuildTriggersEnrichesHttpTrigger(t *testing.T) {
	records := []rawRecord{{
		ChainID:          "chain-1",
		ChainName:        "Create order",
		ElementID:        "el-1",
		ElementName:      "Inbound",
		DeploymentStatus: []string{"DEPLOYED"},
		Properties: rawProperties{
			AccessControlType: "rbac",
			ContextPath:       "orders//",
			Roles:             []string{" ORDER_READ ", ""},
			ExternalRoute:     boolPtr(true),
		},
	}}
	chainJSON := []byte(`{
		"id": "chain-1",
		"name": "Create order",
		"navigationPath": {"chain-1": "Create order", "folder-child": "Child", "folder-root": "Root"},
		"elements": [{
			"id": "el-1",
			"name": "Inbound",
			"type": "http-trigger",
			"properties": {"httpMethodRestrict": "post, GET, post", "contextPath": "/ignored"}
		}]
	}`)
	var chain rawChain
	if err := json.Unmarshal(chainJSON, &chain); err != nil {
		t.Fatalf("unmarshal chain: %v", err)
	}

	triggers := buildTriggers(records, map[string]rawChain{"chain-1": chain})
	if len(triggers) != 1 {
		t.Fatalf("triggers = %d", len(triggers))
	}
	got := triggers[0]
	if got.Path != "/cip-routes/orders" {
		t.Fatalf("path = %q", got.Path)
	}
	if len(got.Methods) != 2 || got.Methods[0] != "GET" || got.Methods[1] != "POST" {
		t.Fatalf("methods = %#v", got.Methods)
	}
	if got.AccessControl != "RBAC" {
		t.Fatalf("accessControl = %q", got.AccessControl)
	}
	if got.Folder != "Root / Child" {
		t.Fatalf("folder = %q", got.Folder)
	}
	if !got.Deployed || !got.ExternalRoute {
		t.Fatalf("flags deployed=%v external=%v", got.Deployed, got.ExternalRoute)
	}
	if len(got.Roles) != 1 || got.Roles[0] != "ORDER_READ" {
		t.Fatalf("roles = %#v", got.Roles)
	}
	if got.Abac != nil {
		t.Fatalf("rbac trigger must not carry abac")
	}
}

func TestAbacDefaults(t *testing.T) {
	trigger := Trigger{AccessControl: "ABAC", Path: "/cip-routes/orders"}
	abac := abacOf(trigger, nil)
	if abac == nil {
		t.Fatal("expected abac")
	}
	if abac.ResourceType != abacResourceType || abac.Operation != abacOperationAll {
		t.Fatalf("abac = %#v", abac)
	}
	if abac.ResourceString != "/cip-routes/orders" {
		t.Fatalf("resourceString = %q", abac.ResourceString)
	}
}

func TestRoutePrefixedPath(t *testing.T) {
	if got := routePrefixedPath("orders//", true); got != "/cip-routes/orders" {
		t.Fatalf("external = %q", got)
	}
	if got := routePrefixedPath("/orders", false); got != "/routes/orders" {
		t.Fatalf("internal = %q", got)
	}
	if got := routePrefixedPath(" ", false); got != "" {
		t.Fatalf("empty = %q", got)
	}
}

func TestBuildTriggersPathFallsBackToIntegrationOperationPath(t *testing.T) {
	records := []rawRecord{{
		ChainID:          "dcf769b8-3612-40e6-9643-09caa6213c11",
		ChainName:        "Manage Budget",
		ElementID:        "70aa8e9b-e81b-412c-bb41-9d32b1f112d5",
		ElementName:      "HTTP Trigger",
		DeploymentStatus: []string{"DEPLOYED", "DEPLOYED"},
		Properties: rawProperties{
			ExternalRoute:              boolPtr(true),
			AccessControlType:          "ABAC",
			IntegrationOperationPath:   "sonic/v1/manageBudget",
			PrivateRoute:               boolPtr(false),
			AbacResource:               "sonic_manage_budget_outbound",
			IntegrationSpecificationID: "152f99f9-e69a-45a8-b2a1-bcec5c608f46-sonic_implemented-2.0.0",
		},
	}}
	triggers := buildTriggers(records, nil)
	if len(triggers) != 1 {
		t.Fatalf("triggers = %d", len(triggers))
	}
	got := triggers[0]
	if got.Path != "/cip-routes/sonic/v1/manageBudget" {
		t.Fatalf("path = %q", got.Path)
	}
	if got.Abac == nil || got.Abac.ResourceString != "/cip-routes/sonic/v1/manageBudget" {
		t.Fatalf("abac = %#v", got.Abac)
	}
	if got.IntegrationOperationPath == nil || *got.IntegrationOperationPath != "sonic/v1/manageBudget" {
		t.Fatalf("integrationOperationPath = %#v", got.IntegrationOperationPath)
	}
}

func TestBuildTriggersInternalRoutePrefix(t *testing.T) {
	records := []rawRecord{{
		ChainID: "c", ChainName: "C", ElementID: "e", ElementName: "in",
		Properties: rawProperties{
			AccessControlType: "NONE",
			ContextPath:       "/orders",
			ExternalRoute:     boolPtr(false),
		},
	}}
	triggers := buildTriggers(records, nil)
	if len(triggers) != 1 {
		t.Fatalf("triggers = %d", len(triggers))
	}
	if triggers[0].Path != "/routes/orders" {
		t.Fatalf("path = %q", triggers[0].Path)
	}
	if triggers[0].ExternalRoute {
		t.Fatal("externalRoute must be false")
	}
}

func TestEnsureHTTPMethodsFillsDefaultWhenUnset(t *testing.T) {
	got := EnsureHTTPMethods(nil)
	if len(got) != len(DefaultHTTPMethods) {
		t.Fatalf("methods = %#v", got)
	}
	for i, want := range DefaultHTTPMethods {
		if got[i] != want {
			t.Fatalf("methods[%d] = %q, want %q", i, got[i], want)
		}
	}
	records := []rawRecord{{
		ChainID: "c", ChainName: "C", ElementID: "e", ElementName: "in",
		Properties: rawProperties{AccessControlType: "NONE", ContextPath: "/x"},
	}}
	chainJSON := []byte(`{"id":"c","name":"C","elements":[{"id":"e","type":"http-trigger","properties":{}}]}`)
	var chain rawChain
	if err := json.Unmarshal(chainJSON, &chain); err != nil {
		t.Fatalf("unmarshal: %v", err)
	}
	triggers := buildTriggers(records, map[string]rawChain{"c": chain})
	if len(triggers) != 1 {
		t.Fatalf("triggers = %d", len(triggers))
	}
	if len(triggers[0].Methods) != len(DefaultHTTPMethods) {
		t.Fatalf("methods = %#v", triggers[0].Methods)
	}
}

func TestNormalizePath(t *testing.T) {
	if got := NormalizePath("  //a//b/ "); got != "/a/b" {
		t.Fatalf("got %q", got)
	}
	if got := NormalizePath(" "); got != "" {
		t.Fatalf("empty path = %q", got)
	}
}

func boolPtr(value bool) *bool {
	return &value
}
