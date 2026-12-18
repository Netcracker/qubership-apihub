# Java Task Consumer — Design

Status: approved skeleton (plain Java stack, 2026-08-28).

## Goals

Productize Java API analysis as an APIHUB worker microservice, reusing logic from
`qubership-java-diff-service` (PoC, unchanged) via incremental copy into `jdiff-engine`.

## Non-goals (v1)

- Backend implementation (contract spec only)
- HTML/CSV/XLSX renderers (JSON `report.json` only)
- MCP / CLI surfaces

## Stack decision

**Plain Java worker** (not Quarkus): long-running poll loop; dominant cost is japicmp/jdeps/Maven, not HTTP.
Smaller baseline memory than a framework; consistent with PoC `jdiff-core`.

## Components

```text
java-task-consumer/
  WorkerMain          — bootstrap, shutdown hook
  TaskPoller          — scheduled poll (one build at a time per instance)
  BuildOrchestrator   — heartbeat + dispatch + result ZIP
  BuildExecutor       — maps buildType → jdiff-engine pipeline
  RegistryClient      — backend HTTP (java.net.http)
  HealthServer        — GET /live (com.sun.net.httpserver)

jdiff-engine/
  pipeline.*          — ApiReport, ApiDiff, UpgradeImpact, Dashboard
  resolve.JarSource   — GavJarSource | DockerImageJarSource (daemonless OCI registry pull, /app)
  japicmp / jdeps     — subprocess runners (from PoC)
  model.*             — DiffReport for library builds, DashboardReport for dashboard publications
```

## Backend contract

Provider is **libraries-backend**. Executable Pact: [pact-libraries-backend.md](pact-libraries-backend.md).
Mirrors `build-task-consumer` with a **separate Java task queue**:

| Call | Endpoint | Notes |
|------|----------|-------|
| Poll | `GET /api/v1/java-builders/{builderId}/tasks?version=…&capabilities=publish-dashboard` | `api-key` header; sysadmin; `204` or ZIP |
| Status | `POST /api/v1/java-builders/{builderId}/status` | multipart: `status`, `buildId`, `data` or `errors` |

### `config.json`

```json
{
  "buildId": "uuid",
  "libraryId": "my-library",
  "buildType": "import | java-api-report | java-api-diff | java-upgrade-impact",
  "metadata": { }
}
```

A [dashboard task](backend-api.md#publish-dashboard) uses `buildType: "publish-dashboard"` and `dashboardId`.
The backend sends pinned service pairs, library inventories, and cached comparisons. The worker parses submitted
jdeps output and calls japicmp only for missing library comparisons.

#### `java-api-report` metadata

```json
{ "groupId": "com.example", "artifactId": "lib", "version": "1.0.0" }
```

#### `java-api-diff` metadata

```json
{
  "groupId": "com.example",
  "artifactId": "lib",
  "oldVersion": "1.0.0",
  "newVersion": "2.0.0"
}
```

#### `java-upgrade-impact` metadata

```json
{
  "subject": { "type": "gav", "groupId": "...", "artifactId": "...", "version": "..." },
  "upgrades": [
    { "groupId": "org.foo", "artifactId": "bar", "version": "2.0.0" }
  ]
}
```

`subject.type = docker` pulls the application JAR from `/app` (Quarkus: `/app/app/*.jar`, not
`quarkus-run.jar`). Library versions come from `pom.properties` in the image; Maven supplies the
old and new JARs of the requested upgrades, not the subject's POM.

### Result

The result ZIP holds `report.json` and, for an `import` build with a `previousVersion`, `diff.json`.
A dashboard publication returns a `DashboardReport` that links each filtered comparison to the service pair ID.
See [backend-api.md](backend-api.md#result-zip).

## Deployment

- **Docker**: `ghcr.io/netcracker/qubership-java-base:21-alpine-*` (Corretto JDK 21), UID 10001, japicmp 0.26.1 at `/opt/jdiff/japicmp.jar`
- **Helm**: `helm/java-task-consumer/` (standalone chart; integrate into `qubership-apihub` umbrella later).
  Optional `registryAuth` mounts Docker `config.json` for private subject image registries.
- **Compose**: `docker-compose.yml` + `java-task-consumer.env`

## Scaling

Stateless replicas; each generates its own `builderId` (or `JAVA_BUILDER_ID` env). Backend assigns at most one
task per successful poll (same semantics as existing builders).

## Security

- `api-key` authentication (file mount in K8s)
- Non-root container, read-only root FS, `WORK_DIR` on writable tmp
- No inbound APIs except `/live`
