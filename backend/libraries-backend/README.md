# Libraries backend

Go service that tracks external library registries (Artifactory, Nexus), serves Java build tasks to the
[Java worker](../java-task-consumer/README.md), and turns the worker's results into a browsable API inventory and
version comparison.

A **library** is an artifact this service tracks: a repository plus coordinates, mirroring `portal-backend`'s
`package_group`. Importing a **version** of a library queues an `import` build; the worker resolves the artifact,
runs japicmp and jdeps, and posts back a `report.json` and, against a previous version, a `diff.json`, which this
service parses into classes, methods, and changes.

## HTTP surface

The full contract is [`docs/api/LIBRARIES_API.yaml`](docs/api/LIBRARIES_API.yaml). In outline:

| Area | Endpoints |
|------|-----------|
| Registries, repositories | `GET /api/v1/registries`, `GET /api/v1/registries/{registryId}/repositories` — read-only, from the configuration |
| Libraries | `GET`/`POST /api/v1/libraries`, `GET`/`PATCH`/`DELETE /api/v1/libraries/{libraryId}` |
| Versions | `GET`/`POST /api/v1/libraries/{libraryId}/versions`, `GET`/`PATCH`/`DELETE .../versions/{version}` |
| Content | `GET .../versions/{version}/classes`, `GET .../versions/{version}/classes/{classId}` |
| Changes | `GET .../versions/{version}/changes`, `.../changes/summary` |
| MCP | `/api/v1/mcp/` — Streamable HTTP MCP server for AI agents, see below |
| System | `GET /api/v1/system/info` — backend and last-seen `java-task-consumer` version |
| Build worker | `GET /api/v1/java-builders/{builderId}/tasks?version=…`, `POST /api/v1/java-builders/{builderId}/status` |
| Favorites | `GET /api/v1/favorites/libraries`, `PUT`/`DELETE /api/v1/favorites/libraries/{libraryId}` |
| Activity | `GET /api/v1/activity`, `GET /api/v1/libraries/{libraryId}/activity` |
| Members | `GET .../availableRoles`, `GET .../members`, `PUT`/`DELETE .../members/{userId}` |
| Search | `GET /api/v1/search/libraries`, `GET /api/v1/search/classes` |

The worker endpoints are the contract in [backend-api.md](../java-task-consumer/docs/backend-api.md), verified by the
[Pact file](../java-task-consumer/pacts/java-task-consumer-libraries-backend.json).

## MCP server

`/api/v1/mcp/` serves the `apihub-libraries-mcp` server over Streamable HTTP. It authenticates with an API key
(`api-key` header) or a personal access token (`X-Personal-Access-Token` header), and every tool applies the same
permission checks as the matching REST endpoint. Tools are defined in `service/MCPService.go`:

| Tool | What it does |
|------|--------------|
| `list_libraries`, `get_library` | Find a library and read its coordinates |
| `create_library` | Start tracking a library from a configured repository |
| `list_library_versions`, `get_library_version` | Imported versions |
| `list_available_versions` | Repository versions that are not imported yet |
| `import_library_version` | Import a version: queue its build and return the build id |
| `get_import_status` | Status of an import build |
| `list_library_classes`, `get_library_class` | Classes of a version, and one class with its methods |
| `search_classes` | Full-text search over classes and methods |
| `list_changes` | API changes of a version against a previous one |

## How a version gets its content

1. `POST /api/v1/libraries/{libraryId}/versions` responds with `202` and `{"buildId": "..."}`, and queues an
   `import` build. No version is created yet. The request names the version, its `status` (`draft` or `release`),
   and its predecessor. An empty `previousVersion` imports the version with no comparison. A non-empty
   `previousVersion` must be an imported version of the library.
   `draft` requires `manage_draft_version`, and `release` requires `manage_release_version`.
2. The caller polls `GET /api/v1/builds/{buildId}/status` until `status` is `complete` or `error`; on `error`,
   `message` holds the build error.
3. `java-task-consumer` polls `GET /api/v1/java-builders/{builderId}/tasks?version=…` and receives a ZIP holding
   `config.json`.
4. The worker posts `running` heartbeats, then `complete` with a result ZIP (or `error` with a message) to
   `POST /api/v1/java-builders/{builderId}/status`.
5. On `complete` the service parses `report.json` into `library_class` and `library_method` and `diff.json` into
   the comparison the `changes` endpoints serve. In one transaction it creates the version with the requested
   status, writes the content, the comparison, and the search vectors, and marks the build `complete`. A result that
   cannot be read or stored fails the build, and no version is left behind. There is no endpoint that starts a
   comparison directly.

After the version exists, `PATCH .../versions/{version}` changes its status and labels. A status change requires
the manage permission of the new status. A label change requires the manage permission of the current status.
A request that changes both requires both. An omitted field stays unchanged, and an empty `labels` array clears
the labels.

A build that goes silent longer than `build.keepaliveTimeoutSeconds` returns to the queue, up to
`build.restartLimit` times, then fails. A second import of a version whose build is queued or running is rejected
with `409` and error code `3107`.

## Identity and permissions

This service keeps no users and no roles. Callers are authenticated against `portal-backend` (JWT, API key, cookie,
or personal access token) and the role catalogue is read from there, so a role means the same thing in both systems.
A user's permissions on a library are the permissions of the library's default role, of that user's direct
roles on the library, and of the permissions `portal-backend` reports for the parent package. An API key holds
the permissions of its own roles, and only on a library inside its package scope; it does not receive the
library's default role. `GET /api/v1/libraries/{libraryId}` returns that list as `permissions`. A system
administrator holds every permission. An API key whose roles include `System administrator` is a system
administrator.

Creating a library requires `parentPackageId`. The package must exist in `portal-backend`, and the caller needs the
right to create packages in it. A system administrator skips the rights check but not the existence check.

## Configuration

[`config.template.yaml`](config.template.yaml), mounted as `config.yaml` in a folder named by
**`LIBRARIES_CONFIG_FOLDER`**. Every key has a default the code applies when it is absent, except the mandatory
database and APIHUB settings. Registry credentials live here and never reach the database; a library can only be
created in a repository that `registries[]` lists. See
[`docs/configuration-reference.md`](../../docs/configuration-reference.md) for the Helm and Compose counterparts.

## Authorization

[`docs/authorization.md`](docs/authorization.md) is the permission matrix: which role can call which route, and
which routes only require a credential.

## Data model

[`docs/data-model.md`](docs/data-model.md) describes the PostgreSQL schema; the migrations are in
[`resources/migrations/`](resources/migrations/).

## Build and test

Nx project `libraries-backend` (inferred by `@nx-go/nx-go`, tag `lang:go`):

```bash
pnpm exec nx run libraries-backend:build
pnpm exec nx run libraries-backend:test
```

Without Nx, run `go build ./...` and `go test ./...` from this directory (the module is in `go.work`; the image
builds with `GOWORK=off`).

For where the service sits in the platform, see the [architecture overview](../../docs/architecture/overview.md). The
[backend README](../README.md) describes the Go workspace.
