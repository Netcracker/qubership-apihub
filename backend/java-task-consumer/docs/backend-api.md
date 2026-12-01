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
GET /api/v1/java-builders/{builderId}/tasks?version={workerVersion}
```

| Query | Required | Meaning |
|-------|----------|---------|
| `version` | yes | `java-task-consumer` release version (JAR `Implementation-Version`) |

| Response | Meaning |
|----------|---------|
| `204 No Content` | No free tasks |
| `200 OK` | Task assigned; body is `application/zip` |

**Task ZIP** must contain `config.json` at the archive root.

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

Success response: `204 No Content`.

## `config.json` schema

```json
{
  "buildId": "string",
  "libraryId": "string",
  "buildType": "import | java-api-report | java-api-diff | java-upgrade-impact",
  "metadata": { }
}
```

libraries-backend queues only `import` builds. The other types remain for the debug harness and for callers
that need one pipeline on its own.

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

Each entry is canonical `DiffReport` JSON from jdiff-engine.

| Entry | Present |
|-------|---------|
| `report.json` | Always. For `import` it is the API report of `version`; for the other types, their single report. |
| `diff.json` | For `import` with `previousVersion` only: the diff from `previousVersion` to `version`. |

libraries-backend rejects an `import` result that lacks `diff.json` while `previousVersion` is set, or carries it
while `previousVersion` is not, and fails the build.

## Worker identity

Each JTC instance generates a `builderId` (UUID) on startup, or reads `JAVA_BUILDER_ID`.
Backend must bind a polled task to that `builderId` and validate it on status posts.

## Related documents

The provider side of this contract is [`backend/libraries-backend`](../../libraries-backend/README.md); its HTTP
surface is [`LIBRARIES_API.yaml`](../../libraries-backend/docs/api/LIBRARIES_API.yaml) and its schema is
[`data-model.md`](../../libraries-backend/docs/data-model.md).

## Suggested backend entities

- Separate queue table or `build_type = java` discriminator on existing build tasks
- Store the result ZIP in the build result table on `complete`
- Expose the build status to callers, as `GET /api/v1/builds/{buildId}/status` does
