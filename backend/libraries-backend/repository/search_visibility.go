package repository

import (
	"github.com/go-pg/pg/v10"
)

// ParentVisibilityClause matches parentColumn to a visibility root or its descendants. An empty root list
// matches nothing, so a caller who can read nothing in the workspace does not see every library.
func ParentVisibilityClause(parentColumn string, roots []string) (string, []interface{}) {
	if len(roots) == 0 {
		return "FALSE", nil
	}
	clause := parentColumn + ` IN (?) OR EXISTS (
		SELECT 1 FROM unnest(?::text[]) AS vis(parent)
		WHERE ` + parentColumn + ` ~>=~ (vis.parent || '.')
		  AND ` + parentColumn + ` ~<~ (vis.parent || '/')
	)`
	return "(" + clause + ")", []interface{}{pg.In(roots), pg.Array(roots)}
}
