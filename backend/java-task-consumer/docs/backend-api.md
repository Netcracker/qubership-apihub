# Java build API contract (backend specification)

This document describes the HTTP contract between **java-task-consumer** (JTC) and
**libraries-backend**. The executable Pact file and provider-verification guide are in
[pact-libraries-backend.md](pact-libraries-backend.md).

JTC mirrors the existing **build-task-consumer** pull-worker pattern with a dedicated Java
build queue.

## Authentication

All requests use the `api-key` header (system access token). Task polling requires sysadmin
privileges (same as `POST /api/v2/builders/{builderId}/tasks` today).

## Endpoints

### Poll for a task

```http
GET /api/v1/java-builders/{builderId}/tasks?version={workerVersion}&capabilities=publish-dashboard
```

| Query | Required | Meaning |
|-------|----------|---------|
| `version` | yes | `java-task-consumer` release version (JAR `Implementation-Version`) |
| `capabilities` | no | Include `publish-dashboard` to accept dashboard publications alongside imports. |

| Response | Meaning |
|----------|---------|
| `204 No Content` | No free tasks |
| `200 OK` | Task assigned; body is `application/zip` |

Workers that omit the dashboard capability continue to receive library builds only.
The **task ZIP** must contain `config.json` at the archive root.

### Post build status

```http
POST /api/v1/java-builders/{builderId}/status
Content-Type: multipart/form-data
```

`builderId` is the same worker identity as on the poll endpoint.

| Field | Required | Values |
|-------|----------|--------|
| `status` | yes | `running`, `complete`, `error` |
| `buildId` | yes | Build id from the task's `config.json` |
| `data` | when `complete` | ZIP file (`package.zip`); see [Result ZIP](#result-zip) |
| `errors` | when `error` | Human-readable error text |

Success response: `204 No Content`. A builder that no longer owns the build receives `403 Forbidden`.
If the assignment changes or finishes while a status request is being processed, the backend rejects the
update with `409 Conflict`.

## `config.json` schema

```json
{
  "buildId": "string",
  "libraryId": "string",
  "buildType": "import | java-api-report | java-api-diff | java-upgrade-impact",
  "metadata": { }
}
```

The configuration above applies to library tasks. The backend queues `import` and `publish-dashboard` builds.
A dashboard task carries `dashboardId` in place of `libraryId`. Both identify rows in the shared catalog.
The debug harness can run the individual Java pipelines.

### `import`

Imports one library version: the API report of `version` and, when `previousVersion` is set, the diff from
`previousVersion` to `version`.

```json
{
  "groupId": "com.example",
  "artifactId": "lib",
  "version": "2.0.0",
  "previousVersion": "1.0.0"
}
```

`previousVersion` is omitted for the first version of a library. The metadata may carry other fields, such as
`labels` and `status`, that the worker does not read. `status` is `draft` or `release`. libraries-backend stores
it on the version when the build completes.

### `publish-dashboard`

The backend pins each reference and the predecessor before queueing a task. It expands the graph into one
pair per distinct service and exact source and target revisions. The worker receives `config.json` like this.

```json
{
  "buildId": "pub-99",
  "dashboardId": "demo-service",
  "buildType": "publish-dashboard",
  "metadata": {
    "version": "1.0@1",
    "status": "release",
    "references": [{"libraryId":"demo-lib","version":"2.0.0"}],
    "jdeps": "   demo.Owner -> demo.Widget lib-2.0.0.jar",
    "pairs": [{
      "id": "p0",
      "dashboardId": "demo-service",
      "version": "1.0@1",
      "paths": [["demo-service"]],
      "libraries": [{
        "libraryId": "demo-lib",
        "groupId": "com.example",
        "artifactId": "lib",
        "version": "2.0.0",
        "classes": [{"classId":"demo.Widget","kind":"class"}]
      }]
    }]
  }
}
```

With no `metadata.previousVersion`, the worker records usage and returns no changes. Otherwise each pair
carries the service's `previousVersion`, `version`, and the paths that lead to it. Each pair lists only
direct libraries. A missing source or target version means an addition or removal.

- The worker parses the root's `jdeps -verbose:class` report. It matches qualified names in the directly
  linked target classes, removes duplicate edges, and sorts the consuming classes. A nonempty report
  must contain a class dependency. An invalid report fails the build.
- Nested pairs carry their own `usage` and `previousUsage` maps from class names to consumer lists.
  Missing or null maps include every applicable change. An empty map includes none.
- `pair.changes` contains cached filtered changes for that service pair. `library.changes` contains
  full `ApiChange` entries for the exact library version pair. An empty array at either level is a cache
  hit. A missing or null array requires comparison.
- Equal library versions have no changes. The worker computes each missing library diff once per build
  and filters it independently for each service. Upgrades and removals use source usage. Additions use
  target usage. All member changes on a used class qualify.
- The worker synthesizes one class change per added or removed library inventory entry from `classes`
  or `previousClasses`. It returns additions and removals only within the service comparison.

### `java-api-report`

```json
{
  "gav": "groupId:artifactId:version"
}
```

Or separate fields: `groupId`, `artifactId`, `version`, optional `classifier`.

### `java-api-diff`

```json
{
  "groupId": "com.example",
  "artifactId": "lib",
  "oldVersion": "1.0.0",
  "newVersion": "2.0.0"
}
```

### `java-upgrade-impact`

```json
{
  "subject": {
    "type": "gav",
    "groupId": "com.app",
    "artifactId": "service",
    "version": "1.0.0"
  },
  "upgrades": [
    { "groupId": "org.lib", "artifactId": "core", "version": "2.0.0" }
  ]
}
```

`subject.type = docker` (qubership-java-base or Quarkus fast-jar under `/app`):

```json
{
  "type": "docker",
  "imageReference": "ghcr.io/org/app:1.0.0",
  "jarPathInImage": "service.jar"
}
```

The worker inventories library versions from `pom.properties` inside JARs in the image. Maven is
used only for the upgrade targets (old version as found in the image, new version from `upgrades`)
and for expanding a requested BOM. `groupId` / `artifactId` / `version` on the subject are optional
report labels. Quarkus images use `/app/app/*.jar` for jdeps; `quarkus-run.jar` is skipped.

The module JAR is extracted from `/app` by pulling OCI image layers over HTTPS (no container
runtime). Private registries: configure credentials in Docker config (`DOCKER_CONFIG` or
`~/.docker/config.json`). In Kubernetes, use Helm `registryAuth.existingSecret` or
`registryAuth.configJson` (see JTC README).

## Result ZIP

For `publish-dashboard`, the result ZIP contains one `report.json`. The example above produces this report.

```json
{
  "usage": {"demo.Widget": ["demo.Owner"]},
  "pairs": [{"id":"p0","changes":[]}],
  "diffs": []
}
```

Each pair ID identifies its service revisions and all reference paths in the input. Each filtered change
has a `libraryId`, a `change` in the engine's `ApiChange` format, and a `usedBy` array of consuming class names.
Each new full diff has a `libraryId`, `previousVersion`, `version`, and an unfiltered `report` of type `DiffReport`.
The backend validates the result and stores the revision, usage, comparisons, and new library diffs in one
transaction. A failed build leaves no revision or partial cache entry.

For other build types each entry is canonical `DiffReport` JSON from jdiff-engine.

| Entry | Present |
|-------|---------|
| `report.json` | Always. For `import` it is the API report of `version`; for the other types, their single report. |
| `diff.json` | For `import` with `previousVersion` only: the diff from `previousVersion` to `version`. |

libraries-backend rejects an `import` result that lacks `diff.json` while `previousVersion` is set, or carries it
while `previousVersion` is not, and fails the build.

## Worker identity

Each JTC instance generates a `builderId` (UUID) on startup, or reads `JAVA_BUILDER_ID`.
Use a distinct builder ID for each running instance. The backend assigns a task to one builder atomically
and checks its ownership on status posts. The worker must keep reporting `running` while processing the task.
If the keepalive expires, the backend can assign the task to another builder, subject to the restart limit.
Only the current assignment can commit its result.

## Related documents

The provider side of this contract is [`backend/libraries-backend`](../../libraries-backend/README.md); its HTTP
surface is [`LIBRARIES_API.yaml`](../../libraries-backend/docs/api/LIBRARIES_API.yaml) and its schema is
[`data-model.md`](../../libraries-backend/docs/data-model.md).
