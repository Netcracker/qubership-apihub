# Libraries backend data model

The service owns a PostgreSQL database separate from the Portal database. Portal package IDs and user IDs
are cross-service references. The [initial migration](../resources/migrations/1_init.up.sql) creates the
catalog, library and dashboard tables, and shared build queue.

## Installation and rollback

Use an empty database for the initial schema. Development databases created with an earlier unreleased
schema need to be recreated. Back up any data you need to keep first.

The [down migration](../resources/migrations/1_init.down.sql) drops all application tables and their data.
It leaves the migration tracking tables in place.

## Registries

`authHeaders` never lands in the database. A registry row is a pointer; credentials live in the service's
config/secret store, keyed by `registry.id`.

```sql
CREATE TABLE IF NOT EXISTS registry (
    id         character varying NOT NULL,
    type       character varying NOT NULL, -- 'artifactory' | 'nexus'
    base_url   character varying NOT NULL,
    name       character varying,
    created_at timestamp without time zone NOT NULL,
    created_by character varying NOT NULL,
    deleted_at timestamp without time zone,
    deleted_by character varying,
    CONSTRAINT pk_registry PRIMARY KEY (id)
);
```

## Repositories

A repository groups libraries within one registry — for example a distinct Maven repository, a Go module host
path, or an npm registry scope. `repository` is the primary key itself; there is no separate surrogate ID. This
means repository names are unique across all registries, not just within one. If the same repository name needs to
exist under two different registries, this table needs a composite key instead.

```sql
CREATE TABLE IF NOT EXISTS repository (
    repository  character varying NOT NULL,
    registry_id character varying NOT NULL,
    CONSTRAINT pk_repository PRIMARY KEY (repository),
    CONSTRAINT fk_repository_registry FOREIGN KEY (registry_id) REFERENCES registry(id)
        ON DELETE CASCADE ON UPDATE CASCADE
);
```

## Catalog

`catalog.id` is the primary key for both kinds. The service joins the Portal parent package ID and alias
with a dot to form this immutable ID. The API calls it `catalogItemId`, `libraryId`, or `dashboardId`
depending on the resource. Soft deletion keeps the ID reserved.

| Columns | Library | Dashboard |
|---|---|---|
| `kind` | `library` | `dashboard` |
| `id`, `name`, `alias`, `parent_package_id`, `default_role` | Required | Required |
| `created_by`, `created_at` | Required | Required |
| `description`, `deleted_by`, `deleted_at` | Optional | Optional |
| `language`, `repository`, `coordinates`, `coordinates_key` | Required | NULL |

The `catalog_kind_fields` constraint enforces the two shapes. The partial unique index on
`(repository, coordinates_key)` prevents duplicate active libraries and frees the coordinates on deletion.
The repository references `repository.repository`. The shape of the JSONB coordinates depends on the
language. The service computes a normalized key such as `groupId:artifactId` when creating a library.

The following tables reference `catalog.id` through `catalog_item_id`.

| Table | Contents |
|---|---|
| `catalog_item_favorite` | One row per user and item |
| `catalog_item_member_role` | One array of Portal role IDs per item and user, with creation and update metadata |
| `catalog_item_search` | GIN-indexed search vector for the name, alias, description, and coordinates key |
| `activity` | Event type, parameters, date, and the principal's identity at the time of the event |
| `build` | Queue and build history for imports and dashboard publications |

See [authorization](authorization.md) for role inheritance and API key scope.

## Library versions

Mirrors `published_version`, minus `revision` — a library version is not republished under the same version
string, so there is no need for a revision counter. `labels` is an array; `metadata` is a free-form JSONB bag.

```sql
CREATE TABLE IF NOT EXISTS library_version (
    library_id       character varying NOT NULL,
    version          character varying NOT NULL,
    previous_version character varying,
    status           character varying NOT NULL, -- 'draft' | 'release'
    labels           character varying[],
    metadata         jsonb,
    created_at       timestamp without time zone NOT NULL,
    created_by       character varying NOT NULL,
    class_count           integer NOT NULL DEFAULT 0, -- class totals by kind, set when the inventory is imported
    interface_count       integer NOT NULL DEFAULT 0,
    enum_count            integer NOT NULL DEFAULT 0,
    annotation_type_count integer NOT NULL DEFAULT 0,
    record_count          integer NOT NULL DEFAULT 0,
    deleted_at       timestamp without time zone,
    deleted_by       character varying,
    CONSTRAINT pk_library_version PRIMARY KEY (library_id, version),
    CONSTRAINT fk_library_version_library FOREIGN KEY (library_id) REFERENCES catalog(id)
        ON DELETE CASCADE ON UPDATE CASCADE
);
```

## Library content — classes and methods

Parsed build output, normalised down to classes and their nested methods, so the UI can filter and diff at that
granularity. This mirrors the `operation`/`operation_data` split already in `portal-backend`: a normalised row per
class or method for filtering, plus a content-addressed `data_hash` row holding the full parsed body. The hash lets
an unchanged class or method across two versions share one storage row instead of duplicating it.

```sql
CREATE TABLE IF NOT EXISTS library_class_data (
    data_hash    character varying NOT NULL,
    data         bytea NOT NULL, -- full parsed class: superclass, interfaces, annotations, fields, javadoc
    search_scope jsonb,
    CONSTRAINT pk_library_class_data PRIMARY KEY (data_hash)
);

CREATE TABLE IF NOT EXISTS library_class (
    library_id     character varying NOT NULL,
    version        character varying NOT NULL,
    class_id       character varying NOT NULL, -- stable id across versions, e.g. qualified name
    data_hash      character varying NOT NULL,
    kind           character varying NOT NULL, -- 'class' | 'interface' | 'enum' | 'annotation' | 'record'
    qualified_name character varying NOT NULL,
    package_name   character varying,
    modifiers      character varying[],
    deprecated     boolean NOT NULL DEFAULT false,
    method_count      integer NOT NULL DEFAULT 0, -- constructors excluded; counters are set at import
    constructor_count integer NOT NULL DEFAULT 0,
    field_count       integer NOT NULL DEFAULT 0,
    CONSTRAINT pk_library_class PRIMARY KEY (library_id, version, class_id),
    CONSTRAINT fk_library_class_version FOREIGN KEY (library_id, version)
        REFERENCES library_version(library_id, version) ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT fk_library_class_data FOREIGN KEY (data_hash) REFERENCES library_class_data(data_hash)
        ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE IF NOT EXISTS library_method_data (
    data_hash character varying NOT NULL,
    data      bytea NOT NULL, -- parameters, return type, thrown exceptions, annotations, javadoc
    CONSTRAINT pk_library_method_data PRIMARY KEY (data_hash)
);

CREATE TABLE IF NOT EXISTS library_method (
    library_id character varying NOT NULL,
    version    character varying NOT NULL,
    class_id   character varying NOT NULL,
    method_id  character varying NOT NULL, -- stable id, e.g. erased signature (name + param types)
    data_hash  character varying NOT NULL,
    name       character varying NOT NULL,
    signature  character varying NOT NULL, -- display signature
    modifiers  character varying[],
    deprecated boolean NOT NULL DEFAULT false,
    CONSTRAINT pk_library_method PRIMARY KEY (library_id, version, class_id, method_id),
    CONSTRAINT fk_library_method_class FOREIGN KEY (library_id, version, class_id)
        REFERENCES library_class(library_id, version, class_id) ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT fk_library_method_data FOREIGN KEY (data_hash) REFERENCES library_method_data(data_hash)
        ON DELETE CASCADE ON UPDATE CASCADE
);
```

## Version comparison and changes

`library_version_comparison` is the comparison job record, a direct mirror of `version_comparison`.
`library_version_changes` holds the individual diff entries that job produces, scoped to a class and, optionally,
one of its methods. `severity` reuses the breaking / non-breaking / annotation vocabulary `api-diff` already uses
elsewhere in this repository, so the UI and tooling stay consistent.

A change stores the kind of its class as well as its id, because the diff entry of a member names the kind of
the member (`METHOD`, `FIELD`) in its element type, not that of the class. The kind comes from the `classKind`
field of the report, which jdiff fills on every entry, so a stored comparison is self-contained.

```sql
CREATE TABLE IF NOT EXISTS library_version_comparison (
    library_id          character varying NOT NULL,
    version              character varying NOT NULL,
    previous_library_id  character varying NOT NULL,
    previous_version     character varying NOT NULL,
    comparison_id        character varying NOT NULL,
    change_counts        jsonb, -- counts per change_type/severity; all zero when there are no changes
    open_count           bigint NOT NULL,
    last_active          timestamp without time zone NOT NULL,
    no_content           boolean NOT NULL,
    builder_version      character varying,
    CONSTRAINT pk_library_version_comparison PRIMARY KEY
        (library_id, version, previous_library_id, previous_version),
    CONSTRAINT uq_library_version_comparison_id UNIQUE (comparison_id)
);

CREATE TABLE IF NOT EXISTS library_version_changes (
    comparison_id character varying NOT NULL,
    change_id     character varying NOT NULL,
    class_id      character varying NOT NULL,
    kind          character varying NOT NULL, -- 'class' | 'interface' | 'enum' | 'annotation'
    method_id     character varying, -- null for a class-level change
    change_type   character varying NOT NULL, -- 'added' | 'removed' | 'changed' | 'deprecated'
    severity      character varying NOT NULL, -- 'breaking' | 'non-breaking' | 'annotation'
    description   text,
    details       jsonb, -- raw japicmp/jdeps entry: old/new signature, etc.
    CONSTRAINT pk_library_version_changes PRIMARY KEY (comparison_id, change_id),
    CONSTRAINT fk_library_version_changes_comparison FOREIGN KEY (comparison_id)
        REFERENCES library_version_comparison(comparison_id) ON DELETE CASCADE ON UPDATE CASCADE
);
```

A dashboard publication can populate additional exact version pairs in these tables. It leaves
`library_version.previous_version` unchanged, so the default comparison still uses the configured predecessor.
The service stores field changes with their class and includes the member signature in `details`.

## Dashboard revisions

`dashboard_version` uses the primary key `(dashboard_id, version, revision)`. The dashboard ID references
`catalog.id`. A successful publication assigns the next positive revision of the bare version name.
Soft-deleted revisions retain their numbers. Reads by bare version select the highest active revision.
The version list selects that revision before filtering by status. The catalog displays the most recently
published release among those latest revisions.

Each revision records its status, labels, creator, build ID, optional raw jdeps report, and optional predecessor
as an exact version such as `1.0@2`. The `dependencies` array holds the distinct catalog IDs in the target
and predecessor graphs for access checks. The revision is immutable except for status, labels, and soft deletion.

- `dashboard_reference` stores the submitted order, catalog item ID, and exact referenced version for each
  direct dependency. Its primary key permits a single reference per item within a revision.
- `dashboard_class_usage` stores each matched class and its consuming class names. A null jdeps report means
  all linked classes are eligible. A report with no matches has no usage rows and selects zero classes.
- The inventory query follows pinned children, groups all paths to a service revision, and joins its direct
  library versions to `library_class`. Class details reuse the library inventory.

## Dashboard comparisons

The backend pairs references by catalog ID within each service. It groups identical pairs of dashboard ID,
source revision, and target revision reached through different paths. Distinct services contribute separately.
A child's configured predecessor can differ from the source pinned by its parent.

| Table | Contents |
|---|---|
| `dashboard_version_comparison` | One aggregate per target revision with a predecessor, including comparisons with zero changes |
| `dashboard_comparison_reference` | Per-pair library versions, counts, and all dashboard paths to that service |
| `dashboard_version_changes` | Filtered API changes keyed by comparison, service pair, library, and change ID, with consuming classes |

The index on service ID and exact revision pair supports reuse of a child's direct results. The service
rebuilds paths for each parent. A change to a used class includes its member changes. Upgrades and removals
use source usage, and additions use target usage. Parent jdeps applies only to the parent's direct libraries.

## Build queue

The [worker contract](../../java-task-consumer/docs/backend-api.md) specifies polling, capability negotiation,
heartbeats, and result ZIPs. A queued row has status `none`. Workers claim eligible rows using
`FOR NO KEY UPDATE SKIP LOCKED`. The same transaction sets the status to `running`, assigns `builder_id`,
and sets `last_active`. The queue retries timed-out builds up to the configured restart limit. Heartbeats,
status updates, and result commits verify the builder ID, restart count, and running status at write time.
`build_result` stores the completed build's ZIP.

Publication stores the resolved inputs in `build.metadata`, including exact references, service pairs, and
any cached changes. The partial unique index on the dashboard ID and bare version allows one queued or running
publication per version. Deletion locks the catalog row and checks published references and pending builds.
On completion, the service locks the build and verifies worker ownership. One transaction writes the revision,
usage, references, comparison rows, any missing full library diffs, the result, and the completed status.
A failed transaction leaves the revision number available for a retry.

## Search and activity

Catalog items, classes, and methods have separate GIN indexes in `catalog_item_search`,
`library_class_search`, and `library_method_search`. Indexing and querying share the `simple` configuration
and the normalization in [repository/common.go](../repository/common.go). It splits dotted and hyphenated
identifiers into searchable terms. Class and method search retain their library-specific keys.

The per-item activity index uses `(catalog_item_id, date, id)`. The global index uses `(date, id)`.
Both feeds apply read permissions before pagination and keep events for soft-deleted items.
Successful imports and publications record the requester as the actor.
