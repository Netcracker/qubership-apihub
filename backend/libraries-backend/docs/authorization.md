# Catalog authorization

Libraries and dashboards use the same Portal roles and permissions. A catalog item's ID is also its
`libraryId` or `dashboardId`. Each resource API returns **404** when the ID belongs to the other kind.

A user's permissions combine the item's default role, direct membership, and roles inherited from the parent
Portal package. Inheritance includes ancestor packages and package default roles. A new item defaults to
`viewer` when the request omits `defaultRole`. Set `defaultRole` to `none` to grant no access by default.
Removing direct roles leaves the other grants in place.
For example, a viewer of the parent package can edit an item while they hold a direct owner role on it.
Removing that owner role leaves the user with read access.

`GET /api/v1/libraries/{libraryId}` and `GET /api/v1/dashboards/{dashboardId}` include the caller's effective
`permissions`. Users who lack read access receive **404**. A caller who can read the item but lacks a required
permission receives **403**, code `1900`. A system administrator holds every permission.
The **404** response for a hidden item matches the missing-item response for that resource. The code is
`3400` for the catalog, `3000` for libraries, and `3401` for dashboards. Build status returns **404**, code
`3305`, when the owning catalog item is hidden or missing.

## Who holds what

| Principal | Read | Create and update | Delete item | Manage draft | Manage release | Manage members |
|---|---|---|---|---|---|---|
| No credential | | | | | | |
| No package or direct role, item default `none` | | | | | | |
| Item default viewer, no other role | yes | | | | | |
| Viewer | yes | | | | | |
| Editor | yes | | | yes | yes | |
| Owner | yes | yes | yes | yes | yes | |
| Package admin | yes | yes | yes | yes | yes | yes |
| Lib draft | yes | | | yes | | |
| Lib release | yes | | | | yes | |
| Viewer of an ancestor group | yes | | | | | |
| System administrator | yes | yes | yes | yes | yes | yes |

Lib draft and Lib release are custom roles that separate the two management permissions.
The built-in editor, owner, and admin roles hold both. The package admin role grants permissions within
a package. The `System administrator` role applies across the service.

## Operations

| Operation | Required permission |
|---|---|
| Read item metadata, versions, revision history, activity, or build status | `read` on the item |
| List available roles, add a favorite, or remove a favorite | `read` on the item |
| Create a library or dashboard | `create_and_update_package` on the parent package |
| Update a library or dashboard | `create_and_update_package` on the item |
| Delete a library or dashboard | `delete_package` on the item |
| List, add, update, or remove members | `user_access_management` on the item |
| List versions available for import | `manage_draft_version` or `manage_release_version` on the library |
| Import a library or publish a dashboard with status `draft` | `manage_draft_version` on the item |
| Import a library or publish a dashboard with status `release` | `manage_release_version` on the item |
| Change version status | Management permission for the new status |
| Change labels | Management permission for the current status |
| Delete a library version | `manage_draft_version` on the library |
| Delete a dashboard revision | Management permission for its current status |
| Read library classes and changes | `read` on the library and on any other library named in the comparison |
| Poll worker tasks, report worker status, or manage log levels | System administrator |

A patch that changes both labels and status requires permission for both the current and new statuses.
For example, changing a draft to a release requires `manage_release_version`. If the request also changes
labels, it requires `manage_draft_version` as well.

Use `/api/v1/catalog/{catalogItemId}/members` for direct membership and
`/api/v1/catalog/{catalogItemId}/availableRoles` to see which roles the caller can assign. The highest role
the caller holds limits which roles they can assign. The list excludes `none`. Inherited roles belong to
their Portal packages. Editing direct membership leaves those roles unchanged.

### Dashboard dependencies

Publication also requires read access to every library and nested dashboard in the submitted revision and
its predecessor. The service pins each reference to a version or exact dashboard revision.

The following operations check the caller's access to all dependencies again at read time.

- Read the reference hierarchy or submitted jdeps report.
- List classes or read class details, including the complete inventory with `usedOnly=false`.
- Read comparison counts, affected classes, class changes, or the breakdown by reference.
- Read a publication failure message through the build status endpoint.

A missing or unreadable dependency blocks access to the result. The dependency check returns **404**, code
`3402`, without listing the inaccessible IDs. Dashboard metadata, version metadata, and revision history
remain available to a dashboard reader. When `lastReleaseVersionDetails=true`, the catalog omits the
comparison summary if the caller cannot read every dependency.

## API keys

Portal issues an API key for one package subtree or for all packages (`*`). The key's roles grant permissions
within that scope. A key receives no user membership, item default role, or package default role. A key with
the `System administrator` role can access every package regardless of scope. The service uses such a key
for system operations.

An out-of-scope item returns **404**. Within scope, a key missing the required permission receives **403**.
A key without read access receives empty discovery results. A key scoped to one workspace can read a dashboard
there but cannot read its linked inventory if a dependency belongs to another workspace.

## Discovery and activity

`GET /api/v1/catalog` lists the items the caller can read. Use `kind=library` or `kind=dashboard` to narrow
the result. The service applies visibility and filters before pagination. Language and repository filters
exclude dashboards.

`GET /api/v1/catalog/search` and `GET /api/v1/catalog/search/classes` require a top-level `workspace` ID.
Search stays inside that workspace even for administrators. Users can find items through a readable parent,
the item's default role, or a direct role. Class and method results identify the library that owns the inventory.

`GET /api/v1/catalog/favorites` and `onlyFavorite=true` restrict results to the caller's own readable favorites.
`GET /api/v1/catalog/activity` applies the same read checks. An item-specific activity feed can include events
for a deleted item. The service checks read access against the retained catalog row.

Any authenticated user can read service information and the configured registries.

## Credentials

| Credential | REST | MCP |
|---|---|---|
| None | 401 | 401 |
| Invalid bearer token | 401 | 401 |
| Portal JWT or access-token cookie | Accepted | 401 |
| API key | Accepted | Accepted |
| Personal access token | Accepted | Accepted |
| `GET /live` and `GET /ready` | Open, no credential | |

MCP applies the same catalog and dependency checks as REST.
