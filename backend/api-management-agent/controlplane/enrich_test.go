package controlplane

import (
	"context"
	"testing"

	"github.com/Netcracker/qubership-apihub/backend/api-management-agent/cip"
)

func TestEnrichTriggersSkipsWhenNotConfigured(t *testing.T) {
	triggers := []cip.Trigger{{
		Path:          "/cip-routes/billing/invoices",
		ExternalRoute: true,
		Methods:       []string{"GET"},
	}}
	warnings, totals := EnrichTriggers(context.Background(), &triggers, Settings{})
	if len(warnings) != 0 {
		t.Fatalf("warnings=%v", warnings)
	}
	if triggers[0].GatewayExposure.State != "" {
		t.Fatalf("exposure=%+v", triggers[0].GatewayExposure)
	}
	if totals["gatewayPublished"] != 0 {
		t.Fatalf("totals=%v", totals)
	}
}