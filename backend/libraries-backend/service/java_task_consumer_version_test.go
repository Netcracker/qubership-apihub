package service

import "testing"

func TestJavaTaskConsumerVersionServiceLastVersion(t *testing.T) {
	svc := NewJavaTaskConsumerVersionService()
	if got := svc.LastVersion(); got != "" {
		t.Fatalf("LastVersion() = %q, want empty", got)
	}

	svc.Record("builder-a", "1.0.0")
	if got := svc.LastVersion(); got != "1.0.0" {
		t.Fatalf("LastVersion() = %q, want 1.0.0", got)
	}

	svc.Record("builder-b", "2.0.0")
	if got := svc.LastVersion(); got != "2.0.0" {
		t.Fatalf("LastVersion() = %q, want last reported 2.0.0", got)
	}
}

func TestJavaTaskConsumerVersionServiceIgnoresBlankInput(t *testing.T) {
	svc := NewJavaTaskConsumerVersionService()
	svc.Record("", "1.0.0")
	svc.Record("builder-a", "")
	if got := svc.LastVersion(); got != "" {
		t.Fatalf("LastVersion() = %q, want empty after blank records", got)
	}
}