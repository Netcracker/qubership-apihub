package repository

import "testing"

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
