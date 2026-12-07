package repository

import (
	"strings"
	"testing"

	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/view"
)

func TestParentVisibilityClause(t *testing.T) {
	clause, args := ParentVisibilityClause("library.parent_package_id", nil)
	if clause != "FALSE" || args != nil {
		t.Fatalf("empty visibility: clause %q args %v", clause, args)
	}

	clause, args = ParentVisibilityClause("library.parent_package_id", []string{"ws"})
	if clause == "FALSE" || len(args) != 2 {
		t.Fatalf("one root: clause %q args %d", clause, len(args))
	}
}

func TestReadableLibraryClause(t *testing.T) {
	clause, args := ReadableLibraryClause(view.LibraryReadScope{Unrestricted: true})
	if clause != "" || args != nil {
		t.Fatalf("unrestricted: clause %q args %v", clause, args)
	}

	clause, args = ReadableLibraryClause(view.LibraryReadScope{})
	if !strings.Contains(clause, "FALSE") || !strings.Contains(clause, "library_member_role") || len(args) != 3 {
		t.Fatalf("no roots: clause %q args %d", clause, len(args))
	}

	clause, args = ReadableLibraryClause(view.LibraryReadScope{
		Roots:       []string{"ws"},
		UserId:      "alice",
		ReadRoleIds: []string{"viewer"},
	})
	if strings.Contains(clause, "FALSE") || !strings.Contains(clause, "library.parent_package_id") || len(args) != 5 {
		t.Fatalf("one root: clause %q args %d", clause, len(args))
	}
	if !strings.Contains(clause, "library.default_role = ANY") {
		t.Fatalf("the default role is not matched: clause %q", clause)
	}
}
