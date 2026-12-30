package repository

import (
	"strings"
	"testing"

	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/view"
)

func TestParentVisibilityClause(t *testing.T) {
	clause, args := ParentVisibilityClause("catalog.parent_package_id", nil)
	if clause != "FALSE" || args != nil {
		t.Fatalf("empty visibility: clause %q args %v", clause, args)
	}

	clause, args = ParentVisibilityClause("catalog.parent_package_id", []string{"ws"})
	if clause == "FALSE" || len(args) != 2 {
		t.Fatalf("one root: clause %q args %d", clause, len(args))
	}
}

func TestReadableCatalogClause(t *testing.T) {
	clause, args := ReadableCatalogClause(view.CatalogReadScope{Unrestricted: true})
	if clause != "" || args != nil {
		t.Fatalf("unrestricted: clause %q args %v", clause, args)
	}

	clause, args = ReadableCatalogClause(view.CatalogReadScope{})
	if !strings.Contains(clause, "FALSE") || !strings.Contains(clause, "catalog_item_member_role") || len(args) != 3 {
		t.Fatalf("no roots: clause %q args %d", clause, len(args))
	}

	clause, args = ReadableCatalogClause(view.CatalogReadScope{
		Roots:       []string{"ws"},
		UserId:      "alice",
		ReadRoleIds: []string{"viewer"},
	})
	if strings.Contains(clause, "FALSE") || !strings.Contains(clause, "catalog.parent_package_id") || len(args) != 5 {
		t.Fatalf("one root: clause %q args %d", clause, len(args))
	}
	if !strings.Contains(clause, "catalog.default_role = ANY") {
		t.Fatalf("the default role is not matched: clause %q", clause)
	}
}
