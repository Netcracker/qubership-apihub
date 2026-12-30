# Operations migration guide

## Contents

- [Overview](#overview)
  - [Architecture overview](#architecture-overview)
  - [Storage notes](#storage-notes)
  - [So what are the types of migration?](#so-what-are-the-types-of-migration)
  - [Operations migration](#operations-migration)
- [How to start and get status](#how-to-start-and-get-status)
  - [Migration API](#migration-api)
- [Stages](#stages)
  - [Order of builds](#order-of-builds)
  - [Description for each stage](#description-for-each-stage)
- [Run migration E2E process](#run-migration-e2e-process)
- [Analysis](#analysis)
  - [Analysis with an AI agent](#analysis-with-an-ai-agent)
  - [Errors](#errors)
  - [Suspicious builds](#suspicious-builds)
  - [Useful queries](#useful-queries)
  - [Performance analysis](#performance-analysis)

# Overview

When you hear "migration", you probably expect some data move or a DB schema update. In APIHUB this word has one more
meaning, and most of this page is about it.

To describe the migration, we need to go through the APIHUB architecture and data model first.

## Architecture overview

### Why APIHUB is unique

APIHUB works differently from most API tools. This is great in some areas, but it also costs us a lot.

Usually API tools work with specification files. A specification is stored as a file, and the rendering engine extracts
operations from it at runtime.

In APIHUB almost any interface is a set of operations. During publication, a specification file (OpenAPI, AsyncAPI,
GraphQL) turns into a set of operations with all related data, like parameters and data schemas. Each operation is a
separate entity in the database. Lists, search, groups, and changelogs show operations, not files.

We came up with operations to solve two problems: rendering of big specifications and proper comparison.

Advantages:

- Better comparison. We match operations by ID, not by file. If you move an operation to another file, it's still the
  same operation, not a deleted one and a new one.
- Better read performance for big specifications: to show one operation, we don't need to read the whole file.
- You can select some operations of an existing specification and build a new one from them (transformation).
- You can use operation data for analysis. We do it in the security check.

Disadvantages:

- Publication is complex. We can't just store some files: `api-processor` has to process them, and then the backend has
  to store a lot of data. All of this takes time, CPU, and memory, and it also loads the DB and the network.
- If we fix a bug in `api-processor` or add a new feature, we need to rebuild all existing content.
- We store more data. See [Storage notes](#storage-notes).

### Specification processing

To get operations and comparisons from a specification, we need to process it. We call this process a `build`. The
library that does it is [`api-processor`](../../../frontend/api-processor/), and it's written in TypeScript.

`api-processor` runs in two places:

- in the browser, as a part of the UI. When a user publishes files or compares two versions in the Portal, the build
  usually runs here, so the server has less work to do.
- in a separate microservice, [`build-task-consumer`](../../../frontend/build-task-consumer/). We also call it a
  builder. All migration builds run here.

Architecture notes:

- `api-processor` is the core module. Almost all logic that depends on the specification type is there, and in its
  libraries ([`api-diff`](../../../frontend/api-diff/), [`api-unifier`](../../../frontend/api-unifier/), and others).
- The backend stores all the types, but it doesn't parse specifications. It takes ready data from the build result.

The backend has a queue of builds, and `build-task-consumer` takes tasks from it. A browser runs only the builds of its
own user. You can read more in [API build process description](../../../docs/architecture/build-process.md).

### Data components

This is what we get from the source specifications. We call it derived data. The picture shows only the main parts:

![Data components of a published version](images/migration-data-components.svg)

Everything inside "build result" is made by `api-processor`. To find the changes, it also needs the previous version.
The backend stores the original files and makes the search indexes.

Internal documents are technical data for the UI, not files for users. `api-processor` prepares an object with the whole
specification and serializes it to text. When a user opens an operation, the UI loads this text, turns it back into an
object, and takes the operation from it. Comparisons have internal documents too: two specifications merged into one
object, with the changes inside.

We can generate the build result again from the stored sources. This is exactly what the migration does. If an old
version has no stored sources, we use its published files.

Search indexes are different. We don't store the search text that they are made from, so we can't just recalculate them.
We can update them only after a new build, because the build gives us the text again.

#### Bundled specifications

OpenAPI and AsyncAPI specifications can have external references (references that point to another file), and APIHUB
supports them too.

Bundling turns a set of source files with external references into one file that doesn't need any other files. It's a
part of the build. All the next steps work with the bundled file. We don't bundle GraphQL, DDL, and MCP files.

#### Operations

An operation is stored as a small specification with only one operation and everything it uses, like parameters and
data schemas. So one source file turns into many operation files during the build. You can view and compare each
operation separately in the APIHUB UI.

For AsyncAPI, an APIHUB operation is a combination of three things: a channel, an operation, and a message. So an
AsyncAPI operation with two messages becomes two APIHUB operations.

For GraphQL we don't store a small specification for each operation, for performance reasons. We store only the metadata
of each operation. This is why we added internal documents: one internal document has the whole schema, and the UI takes
any operation from it.

DDL and MCP files have no operations. We split them into other entities: tables for DDL, and tools, resources, and
prompts for MCP. On this page we call them DDL entities and MCP entities.

#### Comparisons

A comparison is a set of changes between two versions. **When we compare two versions, we compare two sets of
operations** (or two sets of tables for DDL). It doesn't matter which file an operation is in.

To find the changes, `api-processor` takes the full specifications of both versions and compares them operation by
operation. We don't compare MCP entities.

Two types of builds make the comparisons that we store:

- `build` compares the version with its previous version, if the previous version is set and not deleted. This
  comparison is the changelog of the version.
- `changelog` is a pure comparison of two versions. It has no source files, and there are no documents or operations in
  the result.

#### Search text

Each operation has a text that we use for search. Usually it's just the operation data. GraphQL operations have no
data, so `api-processor` prepares a separate text for them. The backend adds the title and the metadata of the
operation to this text and builds the search index from it. DDL and MCP entities have search texts too.

We don't keep this final text. We store only the index and a hash of the text, and only for the latest revision of a
version.

## Storage notes

### Almost nothing is really deleted

All published versions are stored as revisions (sub-versions). Users can't change the content of a version. They have
to publish a new revision instead.

When you delete a version or a package, it's a soft delete: we only mark the data as deleted, and it still takes space.
Cleanup jobs remove it from the DB much later, after 2 years by default.

### Storage overheads

We store:

- original files (as is)
- result files (bundled specifications and other published files)
- operations, DDL entities, and MCP entities
- changes
- internal documents
- search indexes
- sources and results of recent builds
- metadata for all items above

### Storage optimizations

Big binary data, like operation data and source archives, is stored as `| hash | data |`, where the hash is the primary
key. So if the data is exactly the same, byte for byte, we store it only once. For example, if the data of an operation
is the same in ten versions, there is only one copy of it.

It works for documents too, but only inside one package and only for files with the same path and name.

There are also cleanup jobs. They mark old revisions as deleted (only drafts by default). They also delete old
comparisons, the data of old builds, data that nobody uses, and data that was marked as deleted long ago. See
[Data maintenance](../../../docs/administration/data-maintenance.md).

## So what are the types of migration?

We have two main types of migration on the backend:

- **Schema migration** updates the DB schema to the version that the backend needs: adds new tables, columns, and so on.
  Sometimes it changes the data too. It runs automatically when the backend starts. The SQL files are in
  [`resources/migrations`](../resources/migrations/). If something can't be done in SQL, we do it in Go code. It runs in
  the background after the SQL files, and we call it a soft migration.
- **Operations migration** processes almost all derived data in the DB again with the new `api-processor`. A system
  administrator starts it manually.

## Operations migration

We didn't expect operations migration to be a routine. When we introduced operations, we thought we would run it only
once. Then we thought we would need it rarely. Now we run it after almost every upgrade.

There are two main reasons to run it:

- The new `api-processor` can give a different result for the same specification: we fixed a bug, added a new field, or
  changed the severity of some change. Old versions don't get it until we build them again.
- Two versions can be compared only if the current `api-processor` built both of them. Otherwise we could show a change
  that is not in the API at all. So if one of the versions was built by another `api-processor`, the build fails.

So after an upgrade with a new `api-processor`, there are two things that users can't do until you run the
migration:

- Publish a version if its previous version was built with the old `api-processor`.
- Make a new comparison if at least one of the two versions was built with the old `api-processor`.

While a full migration is running, this check is less strict. See
[`rebuild_relaxed_builds`](#stage-rebuild_relaxed_builds).

You also need a migration after you
[replace the sources of a version](../../../docs/administration/modify-published-sources.md). It can be a small one:
this version, the whole chain of its previous versions, and the versions that depend on it. See
[Start migration](#start-migration).

### How it works

In short, we publish all existing versions again, but with the new `api-processor`. New revisions are not created: the
new data replaces the old data of the same revision.

For each version:

1. The backend takes the stored sources (or the published files, if there are no sources) and puts a build into the
   queue.
2. `build-task-consumer` takes this build, runs `api-processor`, and sends the result back.
3. The backend compares the result with the data in the DB and saves the differences. A build with differences is called
   a [suspicious build](#suspicious-builds).
4. The backend replaces the old data with the new one.

These things stay the same: the revision number, publication date, author, status, labels, source files, and sharing
settings of documents.

Manual operation groups stay too. But if an operation from a group is not in the new build, it's removed from the group.

Users don't get notifications about these publications, and you won't see them in the activity history.

If the linter is installed, it checks these versions again and updates their scores, but it doesn't use AI. Versions
that users publish go first in its queue.

The migration runs as a background job on the backend and goes through several [stages](#stages). Users can work with
APIHUB while it's running, but it can be slower than usual. In a full migration, user builds also have to wait for a
part of the [`cleanup_before`](#stage-cleanup_before) stage.

### Why does it take so long?

As you can see, we generate almost all derived data again. We go through all these steps for every revision that is not
deleted, and there can be tens of thousands of them.

Also, we can't build everything at once. One `build-task-consumer` replica runs only one build at a time. You can add
more replicas, but the backend and the DB must be able to handle this load. And a version has to wait until its previous
version is ready, no matter how many replicas you have.

Migration is the heaviest load for the system. It works almost like a load test.

### Existing optimizations

#### Build priority

Migration builds have the lowest priority (`-100`), so a free builder always takes user builds first. But we don't stop
a migration build that is already running, so a user build may have to wait a bit.

#### Insert optimization

We insert big data (documents, operation data, source archives) only if it's not in the DB yet. But we write the
metadata of operations and all the comparisons again every time.

The same goes for search. We update the search index only if a search text is new or has changed, and only for the
latest revision of a version.

# How to start and get status

Check this before you start a full migration:

- **Backend CPU and memory.** The defaults in the Helm chart are only for a sandbox. For production, use the values
  from [Hardware sizing](../../../docs/installation-guide.md#hardware-sizing).
- **Free space.** The migration stores the sources and the result of every build. If you use S3, the results go there.
  It also makes a full copy of the comparison tables. And if the new build gives different data for an operation, we
  save it as a new row and don't delete the old one. For some time the DB has both rows, until the
  [cleanup job](../../../docs/administration/data-maintenance.md#unreferenced-data-cleanup) deletes the old one.
- **Builders.** `build-task-consumer` runs all the builds, so make sure it's up. With more replicas the migration is
  usually faster, but the load on the backend and the DB is higher.
- **Cleanup jobs.** They don't start while the migration is running. But if a job is already running, the migration
  doesn't stop it, so wait until it ends.
- **Backup.** You can't roll a migration back. Back up the DB, and also the S3 bucket if you use S3.

## Migration API

You need the `System administrator` role to call these endpoints. An API key with this role works too. All the endpoints
are in [`Admin API.yaml`](api/Admin%20API.yaml).

| Endpoint | What it does |
|----------|--------------|
| `POST /api/internal/migrate/operations` | [Starts a migration](#start-migration) |
| `GET /api/internal/migrate/operations/{migrationId}` | [Returns the status and the report](#get-migration-status) |
| `GET /api/internal/migrate/operations/{migrationId}/suspiciousBuilds` | [Returns suspicious builds](#suspicious-builds) |
| `GET /api/internal/migrate/operations/{migrationId}/perf` | [Returns the performance report](#performance-analysis) |
| `POST /api/internal/migrate/operations/cancel` | [Cancels the running migration](#stages-cancelling-and-cancelled) |

### Start migration

**POST** `/api/internal/migrate/operations`

Request body:

```json
{
  "packageIds": ["ACME.ORDERS", "ACME.SALES.*"],
  "versions": ["2025.2", "2025.3", "2025.4"],
  "rebuildChangelogOnly": false,
  "skipValidation": false
}
```

| Field | Description |
|-------|-------------|
| `packageIds` | Migrate only these packages and dashboards. To take everything in a workspace or a group, add `.*` to its ID. Without `.*` the ID of a group matches nothing. |
| `versions` | Migrate only these versions, with all their revisions. You can send `2025.4@2`, but the revision is ignored. |
| `rebuildChangelogOnly` | Rebuild only comparisons. See [`comparisons_only`](#stage-comparisons_only). |
| `skipValidation` | Don't compare the new data with the old one. You won't get any suspicious builds. |

All fields are optional. To migrate everything, send `{}`.

Response (`201 Created`):

```json
{
  "id": "550e8400-e29b-41d4-a716-446655440000"
}
```

Notes:

- If `packageIds` and `versions` are both empty, it's a **full migration**: we take all packages and all versions.
  Otherwise it's a **partial migration**. If you set both, a version has to match both.
- Only one migration can run at a time. If there is another one, you get `409` with the code `7500`.
- The list of packages for `ACME.SALES.*` is made once, at the start. If someone creates a new package in this group
  later, the migration won't take it. If there is nothing in the group, you get `400`.

Be careful with previous versions in a partial migration. A version is rebuilt only if its previous version was rebuilt
in the same migration. For example, `2025.4` has the previous version `2025.3`. If you migrate only `2025.4`, nothing
happens, and you will see this version in the report with the reason `previous version not migrated`. So add the whole
chain of previous versions to the request, even if some of them are in other packages. The same goes for dashboards: add
all the versions that the dashboard refers to.

### Get migration status

**GET** `/api/internal/migrate/operations/{migrationId}`

Query parameters:

- `includeBuildSamples` (boolean): add one sample build to each item of `migrationChanges`

Response for a completed full migration:

```json
{
  "status": "complete",
  "startedAt": "2026-03-02T08:15:04.511Z",
  "finishedAt": "2026-03-03T19:42:10.127Z",
  "elapsedTime": "35h27m5.616s",
  "successBuildsCount": 41234,
  "errorBuildsCount": 1,
  "suspiciousBuildsCount": 201,
  "notMigratedVersionsCount": 2,
  "notMigratedComparisonsCount": 2,
  "stages": [
    {
      "stage": "starting",
      "elapsedTime": "2m11.4s",
      "timePercent": 0
    },
    {
      "stage": "cleanup_before",
      "elapsedTime": "14m3.9s",
      "timePercent": 0
    },
    {
      "stage": "independent_versions_last",
      "elapsedTime": "6h12m40.2s",
      "timePercent": 17,
      "buildsCount": 9120
    },
    {
      "stage": "dependent_versions_last",
      "elapsedTime": "11h5m18.6s",
      "timePercent": 31,
      "buildsCount": 14870
    },
    {
      "stage": "independent_versions_old",
      "elapsedTime": "2h48m27.3s",
      "timePercent": 7,
      "buildsCount": 3940
    },
    {
      "stage": "dependent_versions_old",
      "elapsedTime": "9h31m52.7s",
      "timePercent": 26,
      "buildsCount": 10655
    },
    {
      "stage": "rebuild_relaxed_builds",
      "elapsedTime": "3m15.8s",
      "timePercent": 0,
      "buildsCount": 12
    },
    {
      "stage": "dashboard_versions",
      "elapsedTime": "1h42m9.4s",
      "timePercent": 4,
      "buildsCount": 1180
    },
    {
      "stage": "comparisons_other",
      "elapsedTime": "2h36m44.1s",
      "timePercent": 7,
      "buildsCount": 1458
    },
    {
      "stage": "ts_recalculate",
      "elapsedTime": "1h2m50.9s",
      "timePercent": 2
    },
    {
      "stage": "post_check",
      "elapsedTime": "7m27.3s",
      "timePercent": 0
    }
  ],
  "errorBuilds": [
    {
      "packageId": "ACME.PAYMENTS",
      "version": "2025.3",
      "revision": 1,
      "error": "Error: socket hang up",
      "buildId": "7af4b165-30fc-4af1-bc88-306656acbfd5",
      "buildType": "build",
      "previousVersion": "2025.2"
    }
  ],
  "migrationChanges": [
    {
      "changedField": "operation.DataHash",
      "affectedBuildsCount": 201
    },
    {
      "changedField": "operation_data.NotFound",
      "affectedBuildsCount": 201
    },
    {
      "changedField": "operation_data.Unexpected",
      "affectedBuildsCount": 201
    }
  ],
  "postCheckResult": {
    "notMigratedVersions": [
      {
        "packageId": "ACME.PAYMENTS",
        "version": "2025.3",
        "revision": 1,
        "previousVersion": "2025.2",
        "previousVersionPackageId": "",
        "reason": "version build failed"
      },
      {
        "packageId": "ACME.PAYMENTS",
        "version": "2025.4",
        "revision": 1,
        "previousVersion": "2025.3",
        "previousVersionPackageId": "",
        "reason": "previous version not migrated"
      }
    ],
    "notMigratedComparisons": [
      {
        "packageId": "ACME.PAYMENTS",
        "version": "2025.3",
        "revision": 1,
        "previousPackageId": "ACME.PAYMENTS",
        "previousVersion": "2025.2",
        "previousRevision": 1,
        "reason": "version not migrated"
      },
      {
        "packageId": "ACME.PAYMENTS",
        "version": "2025.4",
        "revision": 1,
        "previousPackageId": "ACME.PAYMENTS",
        "previousVersion": "2025.3",
        "previousRevision": 1,
        "reason": "previous version not migrated"
      }
    ]
  }
}
```

In this example, the build of `2025.3` failed. So `2025.4` was not rebuilt either, because `2025.3` is its previous
version. The comparisons of these two versions also stayed as they were.

| Field | Description |
|-------|-------------|
| `status` | `running`, `complete`, `failed`, `cancelling`, or `cancelled` |
| `errorDetails` | Why the migration failed. Only for the `failed` status. |
| `successBuildsCount`, `errorBuildsCount` | How many builds are completed and how many failed |
| `suspiciousBuildsCount` | How many builds gave a different result |
| `stages` | Stages that have already started. For the current stage, `timePercent` is `-1`, and there is no `buildsCount` yet. |
| `errorBuilds` | Failed builds with the error text |
| `migrationChanges` | What has changed and in how many builds. One build can be counted in several items. |
| `postCheckResult` | What was not migrated and why. It appears only after the [`post_check`](#stage-post_check) stage, and only if this stage found something. |

If a counter is zero or a list is empty, the field is not in the response. The lists inside `postCheckResult` are an
exception: an empty list is shown as `[]`.

### Postman collection

There is a ready-to-use Postman collection:
[`docs/data_migration/Migration.postman_collection.json`](data_migration/Migration.postman_collection.json).

Environment variables:

- `SERVER_HOST`: base URL of the APIHUB server, for example `https://apihub.example.com`
- `PAT`: personal access token of a system administrator
- `migration_id`: ID of the migration. The "start migration" request sets it for you. If you started the migration in
  another way, set it yourself.

Please check the body of the "start migration" request before you send it. By default it starts a full migration.

# Stages

## Order of builds

We build the latest revisions first, because users mostly work with them. Then we build the old ones. In both groups the
order is the same:

1. **Independent versions first.** These are versions without a previous version, so we can build them right away.
2. **Then dependent versions.** A version waits until its previous version is built.

Dashboards go after all the packages, because a dashboard waits for all versions it refers to. Their latest and old
revisions are built in the same stage.

So when we build a changelog, the previous version is usually already migrated.

| Stage | What it does |
|-------|--------------|
| [`starting`](#stage-starting) | Prepares for the migration: creates temporary tables |
| [`cleanup_before`](#stage-cleanup_before) | Frees space in the DB |
| [`independent_versions_last`](#stage-independent_versions_last) | Builds latest revisions of independent versions |
| [`dependent_versions_last`](#stage-dependent_versions_last) | Builds latest revisions of dependent versions |
| [`independent_versions_old`](#stage-independent_versions_old) | Builds old revisions of independent versions |
| [`dependent_versions_old`](#stage-dependent_versions_old) | Builds old revisions of dependent versions |
| [`rebuild_relaxed_builds`](#stage-rebuild_relaxed_builds) | Rebuilds versions that users published during the migration, if the previous version was not migrated yet at that moment. Also rebuilds comparisons that users made during the migration with versions that were not migrated yet. |
| [`dashboard_versions`](#stage-dashboard_versions) | Builds dashboards |
| [`comparisons_other`](#stage-comparisons_other) | Rebuilds comparisons that the earlier stages didn't rebuild: comparisons of any two versions that users made in the UI, and comparisons with an old revision of the previous version |
| [`ts_recalculate`](#stage-ts_recalculate) | Updates search indexes |
| [`post_check`](#stage-post_check) | Checks the result of the migration |
| [`done`](#stage-done) | Finishes the migration: deletes the temporary tables and sets the `complete` status |

With `rebuildChangelogOnly=true` the flow is much shorter:

```text
starting -> comparisons_only -> post_check -> done
```

## Description for each stage

The code is in [`migration/stages`](../migration/stages/). [`FSM.go`](../migration/stages/FSM.go) runs the stages one by
one.

All stages with builds work the same way. The stage finds versions (or comparisons) that are ready to be built, creates
builds for them, and waits until all of them are finished.

A few things to know:

- If a build fails, the migration goes on. But versions that depend on the failed one usually won't be built.
- If a version or its changelog has errors, we don't build versions that have it as the previous version. We don't
  rebuild comparisons where it's the previous version either. We can't trust changes that are calculated from a version
  with errors.
- If a stage itself fails, the whole migration gets the `failed` status. For example, it happens when we wait for the
  builds too long. The limit is 30 minutes multiplied by the number of builds we're waiting for.
- You can't continue a failed migration, only start a new one, and it builds everything again. Versions and comparisons
  that were built before the failure keep the new data. The search indexes are updated only at the end, in
  [`ts_recalculate`](#stage-ts_recalculate).
- If the backend restarts, the migration continues from the stage where it stopped. The backend updates the migration in
  the DB every 30 seconds. If there are no updates for 2 minutes, another backend instance (or the same pod after a
  restart) takes the migration. It can happen 3 times. After that the migration gets the `failed` status.

---

### Stage: `starting`

**Purpose:** prepare for the migration.

**Actions:**

- Creates temporary tables in the `migration` schema. The migration ID is a part of the table name.
  - `version_comparison_<id>`, `operation_comparison_<id>`, and `ddl_comparison_<id>` are copies of the comparison
    tables. We need them to find [suspicious builds](#suspicious-builds): the original rows can be changed by another
    build at any moment. In a partial migration we copy only the comparisons we need.
  - `fts_operation_search_text_tmp_<id>`, `fts_mcp_search_text_tmp_<id>`, and `fts_ddl_search_text_tmp_<id>` are for
    search texts. They are empty at the start.
- Creates indexes on the copies.

After a restart, the old DB session can still hold locks on these tables, so the stage waits until they are free. To
change the time limit, use `technicalParameters.migrationLockMaxWaitMinutes` (30 minutes by default).

**Next stage:** `cleanup_before`, or `comparisons_only` if `rebuildChangelogOnly=true`.

---

### Stage: `cleanup_before`

**Purpose:** free some space in the DB before a full migration. In a partial migration this stage does nothing.

**Actions:**

- Deletes the data of all previous migration builds: sources and results. If you use S3, the results are deleted from
  there.
- Runs `VACUUM FULL` on `build_src`, and also on `build_result` if you don't use S3. The tables are locked at this
  moment, so user builds have to wait until it ends. If the tables are big, it can take a while.
- Deletes the results of the deprecated export of operation groups (`transformed_content_data`). The results of the
  current export stay.
- Resets `pg_stat_statements` at the end, so the queries that ran before this moment are not there.

**Next stage:** `independent_versions_last`.

---

### Stage: `independent_versions_last`

**Purpose:** rebuild the latest revisions of independent versions.

**Actions:**

- Finds all latest revisions without a previous version. Dashboards are not included, they have their own stage.
- Creates a build for each of them.
- Waits for all the builds.

**Next stage:** `dependent_versions_last`.

---

### Stage: `dependent_versions_last`

**Purpose:** rebuild the latest revisions of dependent versions.

**Actions:** this stage works in rounds, because versions form chains. For example, `2025.4` depends on `2025.3`, and
`2025.3` depends on `2025.2`. In each round the stage:

- Finds latest revisions that are not built yet and whose previous version is already built.
- Creates a build for each of them.
- Waits for all the builds.

The next round takes the versions that depend on the ones we have just built. When there is nothing left to take, the
stage ends.

**Next stage:** `independent_versions_old`.

---

### Stage: `independent_versions_old`

**Purpose:** rebuild old (not latest) revisions of independent versions.

**Actions:** the same as in [`independent_versions_last`](#stage-independent_versions_last), but for old revisions.

**Why a separate stage:** we want the latest revisions to be ready first, because:

1. Users mostly work with them.
2. Changelogs are calculated against the latest revision of the previous version.
3. If the migration fails after that, the latest revisions of packages are already updated.

**Next stage:** `dependent_versions_old`.

---

### Stage: `dependent_versions_old`

**Purpose:** rebuild old revisions of dependent versions.

**Actions:** the same as in [`dependent_versions_last`](#stage-dependent_versions_last), also in rounds, but for old
revisions.

**Next stage:** `rebuild_relaxed_builds`.

---

### Stage: `rebuild_relaxed_builds`

**Purpose:** during the migration, users can publish a version whose previous version is not migrated yet. They can also
compare versions that are not migrated yet. This stage rebuilds such versions and comparisons.

In the middle of a migration some versions are already rebuilt and some are not. If a user publishes a new version and
its previous version is not rebuilt yet, the build should fail, because the `api-processor` versions are different. We
don't want to block users for the whole migration, so we relax this check. While a full migration is running,
`GET /api/v1/system/info` returns `migrationInProgress: true`, and builders compare only the major version of
`api-processor`. If the major version is different, the build still fails. If the migration takes more than 7 days, the
check becomes strict again.

The changelog of such a version can be wrong, so we mark the version: its metadata gets
`previous_version_builder_version` with the version of the old `api-processor`.

When a user compares two published versions, we mark the comparison. If the previous version is not rebuilt yet, it's
the same mark. If the current version is not rebuilt yet, it's `current_version_builder_version`. There can be both
marks.

In a partial migration the check is strict as usual.

**Actions:**

- Rebuilds versions with this mark, including dashboards.
- Rebuilds comparisons with these marks.

The marks can also be left from an earlier migration, for example from a cancelled one. This stage takes them too.

**Next stage:** `dashboard_versions`.

---

### Stage: `dashboard_versions`

**Purpose:** rebuild dashboards.

A dashboard has no files, only references to versions of packages and other dashboards. So we build dashboards after all
the packages.

**Actions:** this stage works in rounds too, because a dashboard can depend on another dashboard. The other dashboard
can be one of its references or its previous version. In each round the stage takes dashboards that are not built yet,
if:

- all the versions they refer to are already built in this migration
- the previous version is already built in this migration and has no errors (or there is no previous version)
- the dashboard is a draft, or there are no errors in the versions it refers to and in their changelogs. We can't
  publish a release dashboard that refers to a version with errors, unless the reference is excluded.

**Next stage:** `comparisons_other`.

---

### Stage: `comparisons_other`

**Purpose:** rebuild comparisons that the earlier stages didn't rebuild. When we rebuild a version, its changelog is
rebuilt too. But there are also other comparisons in the DB:

- comparisons of any two versions that users made in the UI
- comparisons with an old revision of the previous version. For example, `2025.4` was compared with `2025.3@1`, and then
  someone published `2025.3@2`. When we rebuild `2025.4`, we compare it with the latest revision, `2025.3@2`. The
  comparison with `2025.3@1` is still in the DB, so we rebuild it here.

**Actions:**

- Finds comparisons that were not rebuilt in this migration. Both versions have to be already rebuilt, and the previous
  version must not have errors.
- Creates a build with the `changelog` type for each of them. There are no rounds here, because all these versions are
  ready.
- Waits for all the builds.

**Next stage:** `ts_recalculate`.

---

### Stage: `comparisons_only`

**Purpose:** rebuild only comparisons, if you started the migration with `rebuildChangelogOnly=true`. It's useful when
only the comparison logic has changed in the new `api-processor`. It's faster than a normal migration, because versions
are not rebuilt. But this also means that they keep the old `api-processor` version, so users still can't publish on top
of them. For that you need a migration that rebuilds versions.

**Actions:** the same as in [`comparisons_other`](#stage-comparisons_other), but the versions don't have to be rebuilt
first.

If you set `packageIds` or `versions`, the `api-processor` check is strict: both versions have to be built by the
current `api-processor`, otherwise the build fails. If you don't set them, only the major version has to be the same.

**Next stage:** `post_check`.

---

### Stage: `ts_recalculate`

**Purpose:** update search indexes.

Migration builds don't add anything to the search index. They put new and changed search texts into the temporary
tables, and this stage processes all of them at once.

**Actions:**

- Reads search texts of operations, MCP entities, and DDL entities from the temporary tables.
- Updates the `fts_*` tables in the `public` and `global_search` schemas.

There are no builds in this stage. The time depends on how many texts are new or have changed.

**Next stage:** `post_check`.

---

### Stage: `post_check`

**Purpose:** check the result of the migration and report what was not migrated.

**Actions:**

- Finds versions and comparisons that were not rebuilt in this migration. A partial migration checks only what is in the
  request, and with `rebuildChangelogOnly=true` only comparisons are checked. If a user published something during the
  migration with the new `api-processor`, it's not in the list.
- Saves them with a reason. You can see them in `postCheckResult` in the
  [migration status](#get-migration-status).

This stage only makes a report. The migration doesn't fail if the list is not empty.

| Reason | What it means | What to do |
|--------|---------------|------------|
| `previous version has errors` | The previous version or its changelog has errors | [Replace the sources](../../../docs/administration/modify-published-sources.md) of the previous version, or publish a fixed revision of it. For comparisons only the first way works, because a comparison is tied to one revision. |
| `release dashboard references a version with errors` | This release dashboard refers to a version, and the version or its changelog has errors. We can't publish such a dashboard. | [Replace the sources](../../../docs/administration/modify-published-sources.md) of the version with errors. Or publish the dashboard again: with a fixed version, or without the version with errors. |
| `previous version not migrated` | The previous version was not rebuilt: its build failed or was skipped, or it's not in the request | Find the first version in the chain that was not migrated and check its reason. If it's not in the report, add it to the request. |
| `referenced version not migrated` | Only for dashboards. The dashboard refers to a version that was not rebuilt: the build of that version failed or was skipped, or the version is not in the request. | Check all the versions that the dashboard refers to. Look for them in `notMigratedVersions` and `errorBuilds`, and fix the problem you find there. If a version is not in the request, add it. |
| `version not migrated` | Only for comparisons. The previous version was rebuilt, but the version we compare with it was not. | Look for this version in `notMigratedVersions` and check its reason |
| `version build failed` | We tried to rebuild this version, but the build failed | Find this version in `errorBuilds` and check the error text. See [Errors](#errors). |
| `changelog build failed` | We tried to rebuild this comparison, but the build failed | Find the build of this comparison in `errorBuilds` (its `buildType` is `changelog`) and check the error text. See [Errors](#errors). |
| `unknown` | The version or comparison was not rebuilt, but none of the reasons above fits | Check all builds of this version in the DB. There is a query for it in [Useful queries](#useful-queries). |

If there are several reasons, you see only the first one from this table.

One failed version can block a long chain of versions after it, so always start from the first one.

**Next stage:** `done`.

---

### Stage: `done`

**Purpose:** finish the migration.

**Actions:**

- Deletes the temporary tables.
- Sets the `complete` status.

`complete` means that all the stages are finished, but some builds may have failed. Always check `errorBuildsCount` and
`postCheckResult`.

---

### Stages: `cancelling` and `cancelled`

**Purpose:** stop the migration when an administrator asks for it with
`POST /api/internal/migrate/operations/cancel`. You don't need to send a body or a migration ID.

**Actions:**

- Stops the current stage. It can take a minute or so, because the migration checks its status every 30 seconds.
- Finds all builds of this migration that are waiting or running, and marks them as failed with the `cancelled` error.
- Deletes the temporary tables.
- Sets the `cancelled` status.

Versions and comparisons that are already rebuilt keep the new data. You can't continue a cancelled migration. A new one
starts from the beginning and builds everything in its request again.

# Run migration E2E process

1. **Make a backup** before the upgrade.
2. **Upgrade APIHUB.** The schema migration runs automatically at startup.
3. **Check instance stats.** Call `GET /api/v2/admin/system/stats` and save the response. You will see how many
   packages, revisions, operations, and comparisons you have, and how much space the tables of the `public` schema take.
4. **Run the migration** and save its ID. Go through [the checklist](#how-to-start-and-get-status) first.
5. **Check the status and wait** until it's `complete`, `failed`, or `cancelled`. You can also find the progress in the
   backend log: `Migration <id> stage <stage> round <n>: finished builds: <done> / <total>.`
6. **Save the final [status response](#get-migration-status)** as a JSON file and put it in some file storage. You will
   need it to compare this migration with the next one.
7. **Check instance stats again.** The number of packages and revisions should be the same, if users didn't create,
   publish, or delete anything, and no cleanup job ran in between. Look at how much the tables have grown.
8. **Check errors.** See [Errors](#errors). An [AI agent](#analysis-with-an-ai-agent) can help you with this step and
   the next one.
9. **Check suspicious builds.** See [Suspicious builds](#suspicious-builds).
10. **Fix the problems** and run a partial migration for the packages from `errorBuilds` and `postCheckResult`. Add
    everything they depend on: previous versions, and for dashboards, all the versions they refer to.

# Analysis

We analyze the migration result to validate the changes made in `api-processor`. The goal is to separate expected
changes from unexpected ones, and to find the root cause of the unexpected ones.

First, read the release notes of `api-processor` and its libraries (`api-diff`, `api-unifier`, and others), and find out
what has changed since the last migration.

Then compare the final status with the one from the previous migration. The numbers depend on the request, so compare a
full migration only with another full one:

- `elapsedTime`: if it's much longer, something may be wrong with the performance.
- `successBuildsCount`: usually changes a bit, because users publish new versions and cleanup jobs delete old ones.
- `errorBuildsCount`: if there are new errors, find out why.
- `suspiciousBuildsCount` and `migrationChanges`: do they match the release notes?

## Analysis with an AI agent

An AI agent can do a big part of the analysis for you. We have a skill for it:
[`analyze-migration`](../../../agent-packages/analyze-migration/.apm/skills/analyze-migration/SKILL.md). Use it when the
migration is finished. It has two modes:

| Mode | When to use it | What you get |
|------|----------------|--------------|
| Full migration comparison | After a full migration, if you have a previous one on the same APIHUB instance to compare with | The difference between the two migrations: stages, counters, errors, and code changes. The cause of each failed build. A verdict for each category of suspicious builds: the agent checks up to five builds in each. |
| Error builds only | Many builds failed, and you only need to know why. You don't need a previous migration. | The cause of each failed build, as a Markdown report and an Excel file |

How to run it:

1. Install Go, Git, GitHub CLI (`gh`), `psql`, and Python 3. On Windows you can use PowerShell instead of Python. Then
   log in to GitHub with `gh auth login`.
2. In the `.claude/skills/analyze-migration/` folder, copy `.env.after.example` to `.env.after`. Fill in the APIHUB URL,
   an API key with the `System administrator` role, and the migration ID.
3. In the same file, fill in the DB connection. The agent reads the messages of failed builds from the DB. Use an
   account that can only read data.
4. For the full comparison, also fill in the ID of the previous migration and the branch of the new APIHUB version. Then
   copy `.env.before.example` to `.env.before` and fill in the branch of the old version.
5. Open the repository in your AI agent, for example in Claude Code, and run `/analyze-migration`. The agent will ask
   you which mode you need.
6. In the full comparison, the agent first shows you the code changes and waits. Check them and tell it to continue.
7. Take the reports from `.claude/skills/analyze-migration/migration-reports/`.

Git ignores the `.env` files and the reports. Don't send keys and passwords to the agent in the chat, keep them only in
the `.env` files.

The skill only reads data. It doesn't start or cancel migrations, restart builds, or change anything in the DB. If it
can't find the cause, you will see `insufficient data` in the report. Check these builds yourself, the sections below
describe how to do it.

## Errors

If the status is `failed`, start with `errorDetails`.

Then go to `errorBuilds`. There can be a lot of them, so split them into groups by the error text. Analyze each group
separately: write a short description, add two or three samples, and decide on a specific action. Compare the groups
with the previous migration too.

For example, these two errors are in the same group, `Cannot publish version in release status`. Only the number of
errors and the document names are different:

```json
[
  {
    "packageId": "ACME.ORDERS",
    "version": "15",
    "revision": 1,
    "error": "Error: Cannot publish version in release status: 2 critical errors in following documents: orders. You can publish version in draft status for troubleshooting",
    "buildId": "c6bbc4f7-5840-47b8-8042-0fc5f2480ff0",
    "buildType": "build",
    "previousVersion": "14"
  },
  {
    "packageId": "ACME.BILLING",
    "version": "a.3",
    "revision": 16,
    "error": "Error: Cannot publish version in release status: 5 critical errors in following documents: bills. You can publish version in draft status for troubleshooting",
    "buildId": "762d164a-8950-44fb-a438-1ab5ceddb491",
    "buildType": "build",
    "previousVersion": "a.2"
  }
]
```

And this one is in a different group:

```json
{
  "packageId": "ACME.CATALOG",
  "version": "2024.4-Dev",
  "revision": 9,
  "error": "Error: socket hang up",
  "buildId": "7c655688-ede7-4c26-b0ae-680b81c77f43",
  "buildType": "build"
}
```

If the error text is not enough, call `GET /api/v2/packages/{packageId}/publish/{buildId}/notifications`. It returns the
messages that `api-processor` reported before the build failed, up to 100 per page. The list is empty for dashboards and
for builds that failed for another reason, for example if the backend rejected the result. The messages are kept for 30
days.

### Data errors

Usually something is wrong with the data of the version. If you run the migration again, you will most likely get the
same error.

| Error text | What happened | What to do |
|------------|---------------|------------|
| `Cannot publish version in release status: ...` | The new `api-processor` found errors in a release version or in its changelog. If there is only one error, you see its text instead, for example `Cannot parse file ...`. | Check the messages of the build. If the specification is really broken, [replace the sources](../../../docs/administration/modify-published-sources.md), or ask the owner to publish a fixed revision (the old one will still fail next time). If the specification is fine, pass the build ID and the sources to the `api-processor` team. |
| `Version ... cannot be published because it contains errors and is the previous version of: ...` | The version or its changelog has errors now, and other versions depend on it | The backend rejected this build, so there are no messages. Download the result with `GET /api/v2/admin/builds/{buildId}/result` and look at `notifications.json` and `comparison-notifications.json`. If the specification is really broken, [replace the sources](../../../docs/administration/modify-published-sources.md), or ask the owner to publish a fixed revision (the old one will still fail next time). If the specification is fine, pass the build ID and the sources to the `api-processor` team. |
| `Cannot build a dashboard changelog: the comparison of ... has errors` | We compare each version in the dashboard with the version of the same package in the previous dashboard. One of these comparisons has errors. | Fix the version from the error text first. Then migrate the dashboard again, together with all the versions it refers to. |
| `Failed to publish build package` | The backend couldn't save the result. For example, the build returned a different set of files or references. | Look for the reason in the backend log. If it's `migration result validation failed: ...`, check the sources and the build config of the version. |

### Internal errors

Most likely the data is fine, but something went wrong in the system.

| Error text | What happened | What to do |
|------------|---------------|------------|
| `Restart count exceeded limit. Details: ...` | We tried to run this build 3 times, and the builder didn't finish it. Maybe it ran out of memory. | Check the logs and memory of `build-task-consumer`. Also check that the backend was up at that time. |
| `socket hang up`, timeouts, and other connection errors | Problems with the network, or the backend was overloaded | Run a partial migration for these versions, the versions they depend on, and the versions that were skipped because of them (see `postCheckResult`) |
| `Expected api-processor version: ..., got ...` or `Expected api-processor major version: ..., got ...` | One of the two versions was built by another `api-processor` | Find this version in `errorBuilds` or `postCheckResult` and fix it first. With `rebuildChangelogOnly=true` versions are not rebuilt, so run a normal migration for them. |
| Other errors from `api-processor` | Usually the new `api-processor` can't process this version | Run a partial migration first. If the error is the same, pass the build ID and the sources to the `api-processor` team. |

## Suspicious builds

A suspicious build is a successful build with a result that is different from the data we had before. It's not an error.
Often a different result is exactly what we want. But we need to check that all the differences are expected.

You can see what kinds of changes we found in `migrationChanges` in the [migration status](#get-migration-status). Each
item is a category: a table and what has changed in it. For example:

- `operation.DataHash`: the content of an operation has changed
- `operation.NotFound`: there was an operation in the DB, but it's not in the new build
- `operation.Unexpected`: there is an operation in the new build that was not in the DB
- `version_comparison.rest`: the summary of REST changes between two versions is different

To get the builds of one category, call:

**GET** `/api/internal/migrate/operations/{migrationId}/suspiciousBuilds?changedField=operation.DataHash`

Query parameters:

- `changedField`: the category. If you don't set it, you get builds of all categories.
- `limit`: page size, 100 by default, 5000 at most
- `page`: page number, starts from 0

Response for `limit=1`:

```json
[
  {
    "packageId": "ACME.ORDERS",
    "version": "2025.4",
    "revision": 3,
    "buildId": "0f9d2c1e-6a41-4d4f-9b58-2d1c4f1f7a10",
    "buildType": "build",
    "previousVersion": "2025.3",
    "changes": {
      "operation": {
        "api-v1-orders-get": {
          "DataHash": {
            "old": "5d41402abc4b2a765d41402abc4b2a76",
            "new": "7d793037a07601867d793037a0760186"
          }
        }
      },
      "operation_data": {
        "5d41402abc4b2a765d41402abc4b2a76": "operation data not found in build archive",
        "7d793037a07601867d793037a0760186": "unexpected operation data (not found in database)"
      }
    }
  }
]
```

Here the content of `api-v1-orders-get` has changed. In `operation_data` you can see the same change, but as hashes: the
old hash is gone, and a new one appeared.

How to analyze a category:

1. Start with the category that has the most builds.
2. Check if there is something about it in the release notes of `api-processor` and its libraries.
3. Open two or three builds and look at the real data. For example, compare the operation in the UI with the same
   operation on another instance that is not migrated yet, or with the source file.
4. If the change is expected, write down why. If it's not, find the root cause. If you can't find it, pass the samples
   to the `api-processor` team.

The main categories (there are more, for example for DDL and MCP entities):

| Category | What usually happened |
|----------|-----------------------|
| `operation.DataHash`, `operation_data.NotFound`, `operation_data.Unexpected` | The content of operations has changed. These three usually come together. |
| `operation.NotFound`, `operation.Unexpected` | We found a different set of operations, or operation IDs are different now. Check it carefully: we must not lose operations. |
| `operation.Metadata`, `operation.Title`, `operation.Models`, `operation.CustomTags`, `operation.DeprecatedInfo` | This field is calculated in a different way |
| `operation_comparison.Changes`, `operation_comparison.ChangesSummary`, `version_comparison.<apiType>` | We found different changes, or something in a change is different: its severity, description, or path |
| `operation_comparison.NotFound`, `operation_comparison.Unexpected` | An operation had changes before and has no changes now, or the opposite |
| `version_comparison.Unexpected` | There was no such comparison in the DB before. See the example below. |
| `fts_operation_search_text.*` | The search text has changed. Usually it comes with changes in operations. |
| `published_version_revision_content.*`, `published_data.NotFound`, `published_data.Unexpected` | The bundled files, their metadata, or the lists of operations in them have changed |
| `version_internal_document.*`, `comparison_internal_document.*` | Internal documents have changed. Usually it comes with changes in operations or comparisons. |
| `published_version.HasErrors`, `version_comparison.HasErrors` | There are new errors, or the old errors are gone |
| `published_version.Metadata` | Service data of the version has changed. For example, it had a mark that the [`rebuild_relaxed_builds`](#stage-rebuild_relaxed_builds) stage looks for, and now the mark is gone. |
| `published_sources.*` | The source archive is different. It shouldn't change during the migration, so check it carefully. It's fine only if the version had no stored archive: we make one from the published files. |

The reason is not always in `api-processor`. For example, you published `2025.4`, and after that someone published a new
revision of its previous version, `2025.3`. The migration compares `2025.4` with this new revision. It can be a new
comparison for the DB, so you will see `version_comparison.Unexpected` and `operation_comparison.Unexpected`. This is
fine.

## Useful queries

These tables are the most useful for analysis:

| Table | What is there |
|-------|---------------|
| `migration_run` | All migrations: status, stage, request parameters, time of each stage, post-check result, error |
| `migrated_version_changes` | Suspicious builds and what has changed in them |
| `migration_changes` | Categories of changes and the number of builds in each |
| `build` | All builds. Migration builds have `created_by = 'db migration'`, and the migration ID and stage are in `metadata`. |

Last migrations:

```sql
select id, status, stage, started_at, updated_at, finished_at, retry_count, error_details
from migration_run
order by started_at desc
limit 10;
```

Builds by stage and status:

```sql
select metadata->>'migration_stage' as stage, metadata->>'build_type' as build_type, status, count(*)
from build
where metadata->>'migration_id' = '<migration_id>'
group by 1, 2, 3
order by 1, 2, 3;
```

Builds that are not finished yet. It's useful when the migration seems to be stuck:

```sql
select build_id, package_id, version, status, restart_count, started_at, last_active
from build
where metadata->>'migration_id' = '<migration_id>'
  and status in ('none', 'running')
order by last_active;
```

Errors grouped by the first 45 characters of the text:

```sql
select left(details, 45) as error, count(*)
from build
where metadata->>'migration_id' = '<migration_id>'
  and status = 'error'
group by 1
order by 2 desc;
```

Categories of suspicious builds. If there is only one package in a category, most likely there is something special in
this package:

```sql
select change, count(distinct package_id) as packages, count(*) as builds
from migrated_version_changes, unnest(unique_changes) as change
where migration_id = '<migration_id>'
group by 1
order by 3 desc;
```

Suspicious builds where some old operations are missing. They can be really lost, or they just have new IDs now:

```sql
select package_id, version, revision, build_id, changes->'operation' as operation_changes
from migrated_version_changes
where migration_id = '<migration_id>'
  and 'operation.NotFound' = any(unique_changes)
limit 50;
```

All builds of one version, to find out why it was or wasn't migrated. If there are no builds, look for the reason in
`postCheckResult`:

```sql
select build_id, version, status, details, metadata->>'migration_stage' as stage,
       metadata->>'build_type' as build_type, started_at, last_active
from build
where metadata->>'migration_id' = '<migration_id>'
  and package_id = '<package_id>'
  and split_part(version, '@', 1) = '<version>';
```

How many revisions each version of `api-processor` has built. After a full migration almost all of them should be on the
new version:

```sql
select pv.metadata->>'builder_version' as builder_version, count(*)
from published_version pv
join package_group pkg on pkg.id = pv.package_id
where pv.deleted_at is null
  and pkg.deleted_at is null
group by 1
order by 2 desc;
```

Versions that were published with the relaxed check and are not rebuilt yet (see
[`rebuild_relaxed_builds`](#stage-rebuild_relaxed_builds)). After a full migration this list should be almost empty:

```sql
select package_id, version, revision, metadata->>'previous_version_builder_version' as previous_built_by
from published_version
where deleted_at is null
  and metadata ? 'previous_version_builder_version';
```

## Performance analysis

Start with `stages` in the [migration status](#get-migration-status). `timePercent` shows which stage took the most
time. Usually these are the stages that build versions. If `starting` or `cleanup_before` is slow, look at the DB. If
you use S3, look at it too, because `cleanup_before` deletes files from there. If `ts_recalculate` is slow, either there
are a lot of new and changed search texts, or the DB is slow.

Then get the performance report:

**GET** `/api/internal/migrate/operations/{migrationId}/perf`

Query parameters:

- `stage`: show only one stage, for example `dependent_versions_last`
- `includeHourPackageData` (boolean): for each hour, also show how many builds each package had

In the response you will find:

- `stages`: when each stage started and ended, and how many builds it had
- `buildPerHour`: how many builds finished in each hour, including failed ones. Hours without builds are not in the
  list. If the number drops or some hours are missing in the middle of a stage with builds, find out what happened at
  that time. At the end of `dependent_versions_last` and `dashboard_versions` it's normal to have a small number,
  because there are only a few builds in the last rounds.
- `slowBuilds` and `slowComparisons`: builds that took 30 seconds or more. If there are a lot of them, the report
  doesn't show all of them. To see the rest, use the query for the slowest builds below with a bigger `limit`. Compare
  the slow builds with the ones from the previous migration. If a build became much slower on the same data, check the
  performance of `api-processor`. The reason can also be the backend, the DB, or the network, because the builder loads
  data from the backend during the build.

To find slow DB queries, use `pg_stat_statements`. It's a PostgreSQL extension, so check that it's enabled in your DB. A
full migration resets it at the end of [`cleanup_before`](#stage-cleanup_before). So you will see everything that ran in
the DB after that, including user queries, but not the queries of the first two stages.

The slowest builds. `duration` doesn't include the time that the backend needs to save the result to the DB:

```sql
select build_id, package_id, version, metadata->>'build_type' as build_type,
       last_active - started_at as duration, restart_count
from build
where metadata->>'migration_id' = '<migration_id>'
  and status = 'complete'
order by duration desc nulls last
limit 50;
```

Builds that were restarted. If there are a lot of them, check the logs and memory of `build-task-consumer`. Also check
if the backend was down or restarted at that time:

```sql
select restart_count, count(*)
from build
where metadata->>'migration_id' = '<migration_id>'
  and restart_count > 0
group by 1
order by 1;
```
