package controlplane

import (
	"testing"

	"github.com/Netcracker/qubership-apihub/backend/api-management-agent/cip"
)

func TestMatchPublishedPrefix(t *testing.T) {
	routes, err := ParseRouteConfigs([]byte(`[
  {
    "nodeGroup": "public-gateway-service",
    "virtualHosts": [{
      "routes": [{
        "uuid": "r-1",
        "matcher": {"prefix": "/cip-routes/billing/invoices", "headers": []},
        "action": {"clusterName": "cip||cip||8080"},
        "deploymentVersion": {"stage": "ACTIVE"}
      }]
    }]
  }
]`))
	if err != nil {
		t.Fatalf("parse: %v", err)
	}
	m := newMatcher(routes)
	matches, blocked := m.matchMethod("GET", "/cip-routes/billing/invoices")
	if len(blocked) != 0 || len(matches) != 1 {
		t.Fatalf("matches=%+v blocked=%v", matches, blocked)
	}
	if matches[0].RouteID != "r-1" || matches[0].MatchKind != "path" {
		t.Fatalf("match=%+v", matches[0])
	}
}

func TestMatchMethodRestrictedNoPost(t *testing.T) {
	routes, err := ParseRouteConfigs([]byte(`[
  {
    "nodeGroup": "public-gateway-service",
    "virtualHosts": [{
      "routes": [{
        "uuid": "r-get",
        "matcher": {
          "prefix": "/cip-routes/billing/invoices",
          "headers": [{"name": ":method", "exactMatch": "GET"}]
        },
        "action": {"clusterName": "cip||cip||8080"},
        "deploymentVersion": {"stage": "ACTIVE"}
      }]
    }]
  }
]`))
	if err != nil {
		t.Fatalf("parse: %v", err)
	}
	m := newMatcher(routes)
	if got, _ := m.matchMethod("GET", "/cip-routes/billing/invoices"); len(got) != 1 {
		t.Fatalf("GET: %+v", got)
	}
	if got, _ := m.matchMethod("POST", "/cip-routes/billing/invoices"); len(got) != 0 {
		t.Fatalf("POST should not match: %+v", got)
	}
}

func TestMatchUnpublishedRefunds(t *testing.T) {
	trigger := cip.Trigger{
		Path:          "/cip-routes/billing/refunds",
		ExternalRoute: true,
		Methods:       []string{"POST"},
	}
	routes, err := ParseRouteConfigs([]byte(`[
  {
    "nodeGroup": "public-gateway-service",
    "virtualHosts": [{
      "routes": [{
        "uuid": "r-inv",
        "matcher": {"prefix": "/cip-routes/billing/invoices"},
        "action": {"clusterName": "cip||cip||8080"},
        "deploymentVersion": {"stage": "ACTIVE"}
      }]
    }]
  }
]`))
	if err != nil {
		t.Fatalf("parse: %v", err)
	}
	m := newMatcher(routes)
	exposure := matchTrigger(m, trigger, "https://gw.example")
	if exposure.State != StateUnpublished || exposure.Reason != ReasonPathNotRouted {
		t.Fatalf("exposure=%+v", exposure)
	}
}