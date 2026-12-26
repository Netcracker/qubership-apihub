# Libraries backend

Use the catalog to find libraries and dashboards by name, alias, description, or artifact coordinates.
Both kinds share IDs, favorites, membership, activity, and [permissions](docs/authorization.md).

A library tracks an artifact in a repository. Each import creates a version with a Java API inventory and,
if the request names a predecessor, a full comparison. A dashboard groups imported libraries and other
dashboards. Each publication pins their versions and can filter API changes with a service's jdeps report.

## HTTP API

All paths below start with `/api/v1`. See the [OpenAPI contract](docs/api/LIBRARIES_API.yaml) for parameters and
response schemas.

| Resource | Operations |
|---|---|
| Catalog | `GET /catalog`, `GET /catalog/search`, `GET /catalog/search/classes` |
| Favorites | `GET /catalog/favorites`, `PUT` or `DELETE /catalog/favorites/{catalogItemId}` |
| Activity | `GET /catalog/activity`, `GET /catalog/{catalogItemId}/activity` |
| Membership | `GET /catalog/{catalogItemId}/availableRoles`, `GET` or `POST .../members`, `PATCH` or `DELETE .../members/{userId}` |
| Libraries | `POST /libraries`, `GET`, `PATCH`, or `DELETE /libraries/{libraryId}`, `GET .../available-versions` |
| Dashboards | `POST /dashboards`, `GET`, `PATCH`, or `DELETE /dashboards/{dashboardId}`, `POST .../publish` |
| Versions | `GET .../versions`, `GET`, `PATCH`, or `DELETE .../versions/{version}`. Use `POST .../versions` to import a library version. |
| Dashboard revisions | `GET .../versions/{version}/revisions`, `.../references`, `.../jdeps`, `.../changes/references` |
| Inventory | `GET .../versions/{version}/classes`, `.../classes/{classId}` |
| Comparisons | `GET .../versions/{version}/changes`, `.../changes/summary`, `.../classes/{classId}/changes` |
| Registries | `GET /registries`, `GET /registries/{registryId}/repositories` |
| Builds | `GET /builds/{buildId}/status`, `GET /java-builders/{builderId}/tasks`, `POST /java-builders/{builderId}/status` |
| System | `GET /system/info` |

### Upgrading clients

The discovery and shared routes moved to the catalog without aliases. Replace the former library list with
`GET /catalog?kind=library`. Read `items` and use each item's `kind` to choose the resource. Pass the same
`catalogItemId` as `libraryId` or `dashboardId`. A request for the wrong kind returns HTTP 404.

For full-text search, use `/catalog/search?kind=library` or `/catalog/search/classes` with `workspace` and
`textFilter`. Omit `kind` on catalog discovery to include dashboards. Language and repository filters select
libraries only. Move favorites, activity, and member requests to the shared routes above.

The worker endpoints are the contract in [backend-api.md](../java-task-consumer/docs/backend-api.md), verified by the
[Pact file](../java-task-consumer/pacts/java-task-consumer-libraries-backend.json).

## MCP server

`/api/v1/mcp/` serves the `apihub-libraries-mcp` server over Streamable HTTP. It authenticates with an API key
(`api-key` header) or a personal access token (`X-Personal-Access-Token` header), and every tool applies the same
permission checks as the matching REST endpoint. See [catalog and library tools](service/MCPService.go) and
[dashboard tools](service/MCPDashboard.go).

| Tool | What it does |
|------|--------------|
| `list_catalog_items`, `search_catalog` | Discover readable libraries and dashboards |
| `get_library` | Read a library and its coordinates |
| `create_library` | Start tracking a library from a configured repository |
| `list_library_versions`, `get_library_version` | Imported versions; list supports filters, sorting, and paging |
| `list_available_versions` | Repository versions that are not imported yet |
| `import_library_version` | Import a version: queue its build and return the build id |
| `get_import_status` | Status of an import build |
| `list_library_classes`, `get_library_class` | Classes of a version, and one class with its methods |
| `search_classes` | Full-text search over classes and methods |
| `list_changes` | API changes of a version against a previous one |
| `create_dashboard`, `get_dashboard` | Create or inspect a dashboard |
| `publish_dashboard`, `get_dashboard_publish_status` | Queue and monitor publication |
| `list_dashboard_versions`, `get_dashboard_version`, `list_dashboard_revisions` | Inspect versions and revisions |
| `get_dashboard_references`, `get_dashboard_jdeps` | Read pinned references and submitted usage |
| `list_dashboard_classes`, `get_dashboard_class` | Browse the linked inventory |
| `get_dashboard_changes_summary`, `list_dashboard_changes` | Read aggregate counts and affected classes |
| `get_dashboard_class_changes`, `list_dashboard_reference_changes` | Inspect changes by class or reference |

## Publish a dashboard revision

After you create a dashboard, send a JSON body like this one to `POST /api/v1/dashboards/workspace.orders/publish`.
The previous version and both referenced versions must already exist.

```json
{
  "version": "2.0",
  "status": "release",
  "previousVersion": "1.0",
  "references": [
    {"libraryId": "workspace.commons", "version": "2.6"},
    {"dashboardId": "workspace.billing", "version": "3.0@2"}
  ],
  "jdeps": "   com.example.OrderService -> org.apache.commons.lang.StringUtils commons-lang-2.6.jar"
}
```

Omit `previousVersion` for the first publication. The service returns HTTP 202 and a `buildId`. Poll
`GET /api/v1/builds/{buildId}/status`. A worker that advertises `capabilities=publish-dashboard` must be running.
After a successful build, `2.0` selects the latest active revision and `2.0@1` selects the first.
Updates and deletes select a revision the same way. Publication resolves bare child versions and predecessors
before queuing work. Republishing a child leaves existing parents unchanged.

Submit the output of `jdeps -verbose:class` to select the directly referenced classes a service uses.
An upgrade or removal uses the source revision's report. An added library uses the target revision's report.
A report with no matching classes selects nothing. Without a report, the service includes every linked class
and applicable change. Use `usedOnly=false` to see the entire inventory even when a report is present.

## Import a library version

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

Set `LIBRARIES_TEST_DATABASE_URL` to a PostgreSQL connection URL with permission to create schemas to include
migration, catalog, and publication integration tests. Each test creates and removes its own schema.
The [Newman collection](../../tests/postman-collections/use_cases/libraries-catalog.postman_collection.json)
also exercises the worker. See the [Postman instructions](../../tests/postman-collections/README.md).

For where the service sits in the platform, see the [architecture overview](../../docs/architecture/overview.md). The
[backend README](../README.md) describes the Go workspace.
