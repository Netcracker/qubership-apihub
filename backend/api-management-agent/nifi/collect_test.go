package nifi

import (
	"context"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func testTLSFileStubs(t *testing.T) (ca, cert, key string) {
	t.Helper()
	dir := t.TempDir()
	ca = filepath.Join(dir, "ca.crt")
	cert = filepath.Join(dir, "tls.crt")
	key = filepath.Join(dir, "tls.key")
	for _, path := range []string{ca, cert, key} {
		if err := os.WriteFile(path, []byte("stub"), 0o600); err != nil {
			t.Fatal(err)
		}
	}
	return ca, cert, key
}

func TestCollectBuildsGroupSkipsDisabledAndExclusion(t *testing.T) {
	ca, cert, key := testTLSFileStubs(t)
	const groupID = "11111111-1111-1111-1111-111111111111"

	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/nifi-api/flow/about":
			_, _ = w.Write([]byte(`{"about":{"version":"2.4.0","title":"NiFi"}}`))
		case "/nifi-api/flow/parameter-contexts":
			_, _ = w.Write([]byte(`{"parameterContexts":[]}`))
		case "/nifi-api/flow/process-groups/root":
			_, _ = w.Write([]byte(`{"processGroupFlow":{"flow":{"processGroups":[{"id":"` + groupID + `","component":{"name":"PG-One"}}]}}}`))
		case "/nifi-api/process-groups/" + groupID + "/download":
			if r.URL.Query().Get("includeReferencedServices") != "true" {
				http.NotFound(w, r)
				return
			}
			_, _ = w.Write([]byte(`{
				"flowContents": {
					"identifier": "` + groupID + `",
					"name": "PG-One",
					"processors": [
						{
							"identifier": "in-1",
							"name": "Pull feed",
							"type": "org.apache.nifi.processors.standard.GetHTTP",
							"scheduledState": "RUNNING",
							"properties": {"URL": "https://api.example.com/v1/items"}
						},
						{
							"identifier": "out-disabled",
							"name": "Call downstream",
							"type": "org.apache.nifi.processors.standard.InvokeHTTP",
							"scheduledState": "DISABLED",
							"properties": {"Remote URL": "https://other.example/echo"}
						},
						{
							"identifier": "out-excluded",
							"name": "Call excluded",
							"type": "org.apache.nifi.processors.standard.InvokeHTTP",
							"scheduledState": "RUNNING",
							"properties": {"Remote URL": "https://blocked.example/excluded"}
						}
					]
				}
			}`))
		default:
			http.NotFound(w, r)
		}
	}))
	defer server.Close()

	settings := Settings{
		Host:          server.URL,
		CaCertFile:    ca,
		TlsCertFile:   cert,
		TlsKeyFile:    key,
		ExcludedHosts: []string{"blocked.example"},
		HTTPClient:    server.Client(),
	}
	artifact, err := Collect(context.Background(), settings)
	if err != nil {
		t.Fatalf("collect: %v", err)
	}
	if len(artifact.Groups) != 1 {
		t.Fatalf("groups=%d", len(artifact.Groups))
	}
	pg := artifact.Groups[0]
	if len(pg.Inbound) != 1 || pg.Inbound[0].ProcessorName != "Pull feed" {
		t.Fatalf("inbound=%#v", pg.Inbound)
	}
	if len(pg.Outbound) != 0 {
		t.Fatalf("outbound=%#v", pg.Outbound)
	}
	warnings := strings.Join(artifact.Warnings, "\n")
	if !strings.Contains(warnings, "disabled") || !strings.Contains(warnings, "Excluded") {
		t.Fatalf("warnings=%q", warnings)
	}
}
