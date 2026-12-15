package repository

import (
	"testing"
	"time"

	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/entity"
)

func TestSelectLatestReleasesByMavenVersion(t *testing.T) {
	releases := []entity.LibraryVersionEntity{
		{LibraryId: "library-a", Version: "2.13.5", CreatedAt: time.Date(2026, 1, 1, 0, 0, 0, 0, time.UTC)},
		{LibraryId: "library-a", Version: "2.18.2", CreatedAt: time.Date(2026, 1, 2, 0, 0, 0, 0, time.UTC)},
		{LibraryId: "library-a", Version: "2.16.0", CreatedAt: time.Date(2026, 1, 3, 0, 0, 0, 0, time.UTC)},
		{LibraryId: "library-b", Version: "2.9.0", CreatedAt: time.Date(2026, 1, 4, 0, 0, 0, 0, time.UTC)},
		{LibraryId: "library-b", Version: "2.10.0", CreatedAt: time.Date(2026, 1, 3, 0, 0, 0, 0, time.UTC)},
	}

	got := selectLatestReleasesByMavenVersion(releases)
	if len(got) != 2 {
		t.Fatalf("got %d releases, want one per library", len(got))
	}
	if got[0].LibraryId != "library-a" || got[0].Version != "2.18.2" {
		t.Errorf("latest release for library-a = %+v, want 2.18.2 despite later import of 2.16.0", got[0])
	}
	if got[1].LibraryId != "library-b" || got[1].Version != "2.10.0" {
		t.Errorf("latest release for library-b = %+v, want 2.10.0", got[1])
	}
}
