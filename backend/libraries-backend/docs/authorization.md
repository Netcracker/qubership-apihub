# Libraries authorization

A library call is allowed when the caller is a system administrator, holds the permission on the library's default
role, holds it on a direct library role, or holds it on the parent package. The parent check includes roles on
ancestor packages and each package's default role. Every authenticated user receives the library's default role the
same way a package grants its default role; an API key does not. `GET /api/v1/libraries/{libraryId}` returns that
set as `permissions`.

A caller who can read the library but lacks the permission for the operation receives **403**, code `1900`.
A user who cannot read the library receives **404**, code `3000`, the same answer as a missing library.
An API key whose package scope does not cover the library receives that same **404**. An API key inside its
scope that lacks the permission receives **403**. A missing or unknown import status is **400** and is checked
before the permission. The activity feed, like the library list, returns an empty array when the caller can read
nothing.

## Who holds what

| Principal | read | create and update | delete library | manage draft | manage release | manage members |
|---|---|---|---|---|---|---|
| No credential | | | | | | |
| No package role, library default `none` | | | | | | |
| Library default viewer, no other role | yes | | | | | |
| Viewer | yes | | | | | |
| Editor | yes | | | yes | yes | |
| Owner | yes | yes | yes | yes | yes | |
| Package admin | yes | yes | yes | yes | yes | yes |
| Lib draft | yes | | | yes | | |
| Lib release | yes | | | | yes | |
| Viewer of an ancestor group | yes | | | | | |
| System administrator | yes | yes | yes | yes | yes | yes |

`manage_release_version`, `access_token_management`, and `document_shareability_management` do not grant any other
libraries operation. Package admin is not the system role `System administrator`.

Lib draft and Lib release are custom roles used to separate the two manage permissions. The built-in editor, owner,
and admin roles hold both.

## Operations

| Operation | Permission | Allowed | Denied |
|---|---|---|---|
| Read library, versions, classes, changes, build status, activity | read | Viewer and everyone above | No role |
| List libraries, list activity | read | Viewer, a direct role with read, system administrator | No role |
| List available roles | read | Viewer and everyone above | No role |
| Favorite or unfavorite | read | Viewer | No role |
| Patch a library | create and update | Owner, package admin, system administrator | Viewer, editor |
| Create a library in the parent package | create and update on the parent | Owner, package admin, system administrator | Viewer, editor, no role |
| Delete a library | delete library | Owner, package admin, system administrator | Editor |
| Import with status `draft` | manage draft | Lib draft, editor, owner, package admin, system administrator | Viewer, Lib release |
| Import with status `release` | manage release | Lib release, editor, owner, package admin, system administrator | Viewer, Lib draft |
| Patch a version's status to `draft` | manage draft | Lib draft, editor, owner, package admin, system administrator | Viewer, Lib release |
| Patch a version's status to `release` | manage release | Lib release, editor, owner, package admin, system administrator | Viewer, Lib draft |
| Patch a version's labels | manage permission of the current status | Lib draft on a draft version; Lib release on a release version; editor and above on either | Viewer; Lib release on a draft version; Lib draft on a release version |
| List versions available to import | manage draft or manage release | Lib draft, Lib release, editor and above | Viewer |
| Delete a version | manage draft | Lib draft, editor and above | Viewer, Lib release |
| List, set, or remove members | manage members | Package admin, system administrator | Owner, viewer |
| Poll the build worker, read the log level | system administrator | System administrator, including an API key with that role | Viewer, package admin |

An omitted import status is **400**, code `15`. A status other than `draft` or `release` is **400**, code `9`. An
empty parent package id is **400**, code `15`. An unknown parent package is **400**, code `3005`. A version patch
that sets neither status nor labels is **400**, code `10`. These answers do not depend on the caller's role.

A status change is checked against the new status only, the same way portal-backend checks a version patch.
Changing a draft version to release requires manage release and does not require manage draft. A request that
changes status and labels requires both permissions. Changing labels of a missing version is **404** before the
permission check, because the current status is what the check uses.

A comparison that names a different previous library also requires read on that library. Read on the current
library is not enough.

A direct library role is added to the parent role. A viewer who is also given owner on the library can patch it.
Clearing that direct role leaves the parent viewer role, and patch is forbidden again. An empty role list removes
only the direct roles.

## API keys

An API key is a principal `portal-backend` issues for one package, or for every package when its package id
is `*`. The roles on the key are package roles. Inside its scope the key holds the permissions of those roles
on each library whose parent package is the scope package or a descendant. A key scoped to `*` covers every
library, including a library with no parent. The key holds no direct library role, and neither the library's
default role nor a package default role adds permissions for a key.

A key whose roles include `System administrator` is a system administrator. Package scope does not narrow
that role, so the key can poll the worker and read the log level. The system access token is such a key.

A key with no read permission receives an empty library list and **403** on a library inside its package scope.
Outside that scope the same call is **404**.

Search still asks `portal-backend` for the workspace roots, and that call applies the same scope.

## List

`GET /api/v1/libraries` returns the libraries the caller may read, and paging runs after that filter.
A system administrator receives every matching library. So does an API key whose scope is `*` and whose
roles include read. Any other API key receives libraries whose parent is its package or a descendant of
that package, and only when its roles include read. A key with no read permission receives an empty page.

Any other caller receives a library when its parent package is readable, including through an ancestor
or a package default role, when the library's own default role grants read, or when a direct library role
grants read. A caller who can read no package and holds no such role receives an empty page when every
matching library also has a default role of `none`.

## Search

Library search and class search take one workspace, the same way portal search does. `workspace` is the
top-level package id. The result is limited to the visibility roots portal-backend returns for that
workspace: packages the caller can read there, with a readable parent standing for its descendants. A
workspace whose default role is `none` does not appear for a caller who cannot read it. A system
administrator receives the workspace id as the only root, so the search stays inside that workspace. An
empty root list matches nothing.

## Open to any authenticated user

These routes check the credential and then do not check a library permission. A user with no role receives the
same answer as a viewer.

| Operation | What comes back |
|---|---|
| List one's own favorites | Only that caller's rows. Writing a favorite still requires read |
| List registries | The configured registries |
| Service info | The service version |

## Credentials

| Credential | REST | MCP |
|---|---|---|
| None | 401 | 401 |
| Invalid bearer token | 401 | 401 |
| Portal JWT or access-token cookie | Accepted | 401 |
| API key | Accepted | Accepted |
| Personal access token | Accepted | Accepted |
| `GET /live` and `GET /ready` | Open, no credential | |

The system access token used by the service is a system administrator, so it passes every library check and the
worker and log checks.
