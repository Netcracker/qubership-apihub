package cip

import "testing"

func TestIdpFromEnv(t *testing.T) {
	env := map[string]string{
		EnvIdpURL:      " https://idp.example ",
		EnvIdpUsername: "user",
		EnvIdpPassword: "pass",
		EnvIdpRealm:    "realm",
		EnvIdpClientID: "client",
	}
	idp := IdpFromEnv(func(key string) string { return env[key] })
	want := IdpSettings{URL: "https://idp.example", Username: "user", Password: "pass", Realm: "realm", ClientID: "client"}
	if idp != want {
		t.Fatalf("got %+v, want %+v", idp, want)
	}
}

func TestAccessControlIdpFromEnv(t *testing.T) {
	env := map[string]string{
		EnvAccessControlIdpURL:      "https://ac.example",
		EnvAccessControlIdpUsername: "ac-user",
		EnvAccessControlIdpPassword: "ac-pass",
		EnvAccessControlIdpRealm:    "ac-realm",
		EnvAccessControlIdpClientID: "ac-client",
		// The CIP variables must not leak into the Access Control settings.
		EnvIdpURL: "https://idp.example",
	}
	idp := AccessControlIdpFromEnv(func(key string) string { return env[key] })
	want := IdpSettings{URL: "https://ac.example", Username: "ac-user", Password: "ac-pass", Realm: "ac-realm", ClientID: "ac-client"}
	if idp != want {
		t.Fatalf("got %+v, want %+v", idp, want)
	}
	if !(AccessControlSettings{Idp: idp}).Configured() {
		t.Fatal("complete Access Control settings must be configured")
	}
	idp.Realm = ""
	if (AccessControlSettings{Idp: idp}).Configured() {
		t.Fatal("a missing realm must leave Access Control unconfigured")
	}
}

func TestSettingsConfigured(t *testing.T) {
	full := IdpSettings{URL: "https://idp.example", Username: "user", Password: "pass", Realm: "realm", ClientID: "client"}
	cases := []struct {
		name     string
		settings Settings
		want     bool
	}{
		{name: "all set", settings: Settings{BaseURL: "https://cip.example", Idp: full}, want: true},
		{name: "empty", settings: Settings{}, want: false},
		{name: "no base url", settings: Settings{Idp: full}, want: false},
		{name: "no idp url", settings: withIdp(full, func(i *IdpSettings) { i.URL = "" }), want: false},
		{name: "no username", settings: withIdp(full, func(i *IdpSettings) { i.Username = "" }), want: false},
		{name: "no password", settings: withIdp(full, func(i *IdpSettings) { i.Password = "" }), want: false},
		{name: "no realm", settings: withIdp(full, func(i *IdpSettings) { i.Realm = "" }), want: false},
		{name: "no client id", settings: withIdp(full, func(i *IdpSettings) { i.ClientID = "" }), want: false},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			if got := tc.settings.Configured(); got != tc.want {
				t.Fatalf("Configured() = %v, want %v", got, tc.want)
			}
		})
	}
}

func withIdp(idp IdpSettings, change func(*IdpSettings)) Settings {
	change(&idp)
	return Settings{BaseURL: "https://cip.example", Idp: idp}
}

func TestAccessControlTenantFromEnv(t *testing.T) {
	env := map[string]string{EnvAccessControlTenantID: " test-tenant-id "}
	if got := AccessControlTenantFromEnv(func(key string) string { return env[key] }); got != "test-tenant-id" {
		t.Fatalf("got %q", got)
	}
	if got := AccessControlTenantFromEnv(func(string) string { return "" }); got != "" {
		t.Fatalf("empty env must return empty tenant, got %q", got)
	}
}

func TestAccessControlAPIBaseURL(t *testing.T) {
	settings := AccessControlSettings{
		Idp: IdpSettings{URL: "https://private-gateway.example"},
	}
	if got := settings.apiBaseURL(); got != "https://private-gateway.example" {
		t.Fatalf("service host = %q", got)
	}
	settings.ApiViaService = true
	settings.ApiBaseURL = "https://access-control-v1:8080"
	if got := settings.apiBaseURL(); got != "https://access-control-v1:8080" {
		t.Fatalf("service host with apiViaService = %q", got)
	}
}

func TestRolesPostBaseURL(t *testing.T) {
	settings := Settings{BaseURL: "https://gateway.example"}
	if got := settings.postBaseURL(rolesAPI); got != "https://gateway.example" {
		t.Fatalf("roles host = %q", got)
	}
	settings.RolesViaEngine = true
	settings.RolesBaseURL = "https://engine.example"
	if got := settings.postBaseURL(rolesAPI); got != "https://engine.example" {
		t.Fatalf("roles host via engine = %q", got)
	}
}

func TestOverlayBaseURL(t *testing.T) {
	env := func(value string) func(string) string {
		return func(key string) string {
			if key == EnvBaseURL {
				return value
			}
			return ""
		}
	}
	if got := OverlayBaseURL("https://from-file", env("https://from-env")); got != "https://from-env" {
		t.Fatalf("env must override config, got %q", got)
	}
	if got := OverlayBaseURL("https://from-file", env("  ")); got != "https://from-file" {
		t.Fatalf("blank env must keep config, got %q", got)
	}
}
