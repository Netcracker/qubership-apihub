package controlplane

import "testing"

func TestSettingsConfiguredRequiresIdpOnly(t *testing.T) {
	if (Settings{Idp: IdpSettings{
		URL: "https://gateway.example", Username: "u", Password: "p", Realm: "r", ClientID: "c",
	}}).Configured() != true {
		t.Fatal("expected configured when identity provider is complete")
	}
	if (Settings{BaseURL: "https://gateway.example"}).Configured() {
		t.Fatal("expected not configured without identity provider")
	}
}

func TestSettingsBaseURLFallsBackToIdpURL(t *testing.T) {
	settings := Settings{
		Idp: IdpSettings{URL: "https://idp.example/"},
	}
	if got := settings.baseURL(); got != "https://idp.example" {
		t.Fatalf("baseURL() = %q, want idp URL fallback", got)
	}
	settings.BaseURL = "https://override.example"
	if got := settings.baseURL(); got != "https://override.example" {
		t.Fatalf("baseURL() = %q, want override", got)
	}
}