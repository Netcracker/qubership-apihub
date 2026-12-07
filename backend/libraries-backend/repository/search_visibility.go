package repository

import (
	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/view"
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

// ReadableLibraryClause matches libraries the caller may read. An unrestricted caller has no clause.
// An empty root list matches no parent. A library whose default role grants read, or a direct role that
// grants read, still matches on its own.
func ReadableLibraryClause(scope view.LibraryReadScope) (string, []interface{}) {
	if scope.Unrestricted {
		return "", nil
	}
	parent, args := ParentVisibilityClause("library.parent_package_id", scope.Roots)
	roleIds := scope.ReadRoleIds
	if roleIds == nil {
		roleIds = []string{}
	}
	clause := "(" + parent + ` OR library.default_role = ANY(?::varchar[]) OR library.id IN (
		SELECT member.library_id
		FROM library_member_role AS member
		WHERE member.user_id = ?
		  AND member.roles && ?::varchar[]
	))`
	return clause, append(args, pg.Array(roleIds), scope.UserId, pg.Array(roleIds))
}
