package repository

import (
	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/view"
	"github.com/go-pg/pg/v10"
)

// ParentVisibilityClause matches parentColumn to a visibility root or its descendants. An empty root list
// matches nothing, so a caller who can read nothing in the workspace does not see every catalog item.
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

// ReadableCatalogClause matches items the caller may read. An unrestricted caller has no clause.
// An empty root list matches no parent. An item whose default role grants read, or a direct role that
// grants read, still matches on its own.
func ReadableCatalogClause(scope view.CatalogReadScope) (string, []interface{}) {
	if scope.Unrestricted {
		return "", nil
	}
	parent, args := ParentVisibilityClause("catalog.parent_package_id", scope.Roots)
	roleIds := scope.ReadRoleIds
	if roleIds == nil {
		roleIds = []string{}
	}
	clause := "(" + parent + ` OR catalog.default_role = ANY(?::varchar[]) OR catalog.id IN (
		SELECT member.catalog_item_id
		FROM catalog_item_member_role AS member
		WHERE member.user_id = ?
		  AND member.roles && ?::varchar[]
	))`
	return clause, append(args, pg.Array(roleIds), scope.UserId, pg.Array(roleIds))
}
