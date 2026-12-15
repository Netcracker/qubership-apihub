package db

import (
	"errors"
	"testing"

	"github.com/Netcracker/qubership-apihub/backend/api-linter-service/view"
)

type fakePgError struct{ code string }

func (e fakePgError) Error() string { return "pg error " + e.code }
func (e fakePgError) Field(f byte) string {
	if f == 'C' {
		return e.code
	}
	return ""
}
func (e fakePgError) IntegrityViolation() bool { return false }

func baseCreds() view.DbCredentials {
	return view.DbCredentials{Host: "pg", Port: 5432, Database: "db", Username: "user", Password: "pass1"}
}

func TestRefreshIfChangedReplacesPoolWhenCredentialsChange(t *testing.T) {
	next := baseCreds()
	next.Password = "pass2"
	cp := &connectionProviderImpl{creds: baseCreds(), reload: func() (*view.DbCredentials, error) { c := next; return &c, nil }}

	first := cp.GetConnection()
	if err := cp.refreshIfChanged(); err != nil {
		t.Fatal(err)
	}
	second := cp.GetConnection()
	if first == second {
		t.Fatal("pool must be replaced when the credentials changed")
	}
	if got := second.Options().Password; got != "pass2" {
		t.Fatalf("new pool uses password %q, want pass2", got)
	}

	if err := cp.refreshIfChanged(); err != nil {
		t.Fatal(err)
	}
	if cp.GetConnection() != second {
		t.Fatal("pool must not be replaced when the credentials did not change")
	}
}

func TestRefreshIfChangedBeforeFirstConnection(t *testing.T) {
	next := baseCreds()
	next.Username = "other"
	cp := &connectionProviderImpl{creds: baseCreds(), reload: func() (*view.DbCredentials, error) { c := next; return &c, nil }}
	if err := cp.refreshIfChanged(); err != nil {
		t.Fatal(err)
	}
	if got := cp.GetConnection().Options().User; got != "other" {
		t.Fatalf("first connection uses user %q, want other", got)
	}
}

func TestRefreshIfChangedKeepsPoolWhenReloadFails(t *testing.T) {
	cp := &connectionProviderImpl{creds: baseCreds(), reload: func() (*view.DbCredentials, error) { return nil, errors.New("no files") }}
	first := cp.GetConnection()
	if err := cp.refreshIfChanged(); err == nil {
		t.Fatal("reload error must be returned")
	}
	if cp.GetConnection() != first {
		t.Fatal("pool must be kept when the credentials cannot be reread")
	}
}

func TestRefreshCredentialsAfterAuthenticationError(t *testing.T) {
	next := baseCreds()
	next.Password = "pass2"
	cp := &connectionProviderImpl{creds: baseCreds(), reload: func() (*view.DbCredentials, error) { c := next; return &c, nil }}
	failed := cp.GetConnection()
	cp.refreshCredentials(failed)
	replaced := cp.GetConnection()
	if replaced == failed || replaced.Options().Password != "pass2" {
		t.Fatal("pool must be replaced after an authentication error when the credentials changed")
	}
	// An error reported by the already replaced pool must not trigger another replacement.
	next.Password = "pass3"
	cp.refreshCredentials(failed)
	if cp.GetConnection() != replaced {
		t.Fatal("a stale pool must not replace the current one")
	}
}

func TestIsAuthenticationError(t *testing.T) {
	cases := map[string]bool{"28P01": true, "28000": true, "3D000": false, "42P01": false}
	for code, want := range cases {
		if got := isAuthenticationError(fakePgError{code: code}); got != want {
			t.Errorf("code %s: got %v, want %v", code, got, want)
		}
	}
	if isAuthenticationError(errors.New("boom")) || isAuthenticationError(nil) {
		t.Error("non-postgres errors must not be treated as authentication errors")
	}
}
