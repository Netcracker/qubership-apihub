package nifi

import "testing"

func TestAPIRoot(t *testing.T) {
	if got := APIRoot("https://host/nifi"); got != "https://host/nifi-api" {
		t.Fatalf("ui url: %s", got)
	}
	if got := APIRoot("https://host/nifi-api"); got != "https://host/nifi-api" {
		t.Fatalf("api url: %s", got)
	}
}
