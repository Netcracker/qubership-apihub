package nifi

import "testing"

func TestClassifyGetHTTPInbound(t *testing.T) {
	spec, ok := classifyProcessor("org.apache.nifi.processors.standard.GetHTTP")
	if !ok || spec.direction != dirInbound || spec.apiType != apiTypeREST {
		t.Fatalf("spec=%+v ok=%v", spec, ok)
	}
}

func TestClassifyInvokeHTTPOutbound(t *testing.T) {
	spec, ok := classifyProcessor("org.apache.nifi.processors.standard.InvokeHTTP")
	if !ok || spec.direction != dirOutbound {
		t.Fatalf("spec=%+v", spec)
	}
}
