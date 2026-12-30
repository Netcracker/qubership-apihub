# DI-Portal-PKGVER-027 Operation Migration Tracking

**Design Item ID**: DI-Portal-PKGVER-027  
**Design Item Name**: Operation Migration Tracking  
**Related Design Items**:

- [DI-Portal-PKGVER-014: List of Deprecated Operations](di-portal-pkgver-014-list-of-deprecated-operations.md)
- [DI-Portal-PKGVER-002: Revision History](di-portal-pkgver-002-revision-history.md)

**Related API**:

- Get operations that can be tracked (GET /api/v1/packages/{packageId}/versions/{version}/tracking/candidates)
- Create operation tracking records (POST /api/v1/packages/{packageId}/versions/{version}/tracking)
- Update an operation tracking record (PATCH /api/v1/packages/{packageId}/versions/{version}/tracking/{trackingId})
- Delete an operation tracking record (DELETE /api/v1/packages/{packageId}/versions/{version}/tracking/{trackingId})
- Get operation tracking records of a package (GET /api/v1/packages/{packageId}/operations-tracking)
- Get package version content (GET /api/v3/packages/{packageId}/versions/{version}), for the number of records
- Get the path along which an operation moved (GET /api/v1/packages/{packageId}/versions/{version}/tracking/path)

**Revision History:**

| Date | Description |
| ---- | ----------- |
| 2026-12-21 | Initial version |
| 2026-12-25 | Counters moved to the version summary; one package-level list with `direction`; `showTracked` in candidates |

***

## Description

When a REST operation is deprecated or removed, its consumers need to know where it moved or why it was removed.
Operation migration tracking lets a package owner record this for each such operation: the target operation in the
same or another package, a comment, or both. Owners of the target package see the records that point to their
versions.

Only REST operations are supported.

## Start point

1. User opens APIHUB Portal → package → version page.
2. User clicks **Migrations (N)** in the version toolbar, where N is the sum of `outgoingCount` and `incomingCount`
   from the version summary.
3. The page has two tabs:
   - **Migrated From**: records in which the version is the source.
   - **Migrated To**: records in which the version is the target.

## Data model

A record links one operation of a source version revision to one operation of a target version, or to no operation
when the source operation has no replacement.

| Column | Description |
| ------ | ----------- |
| `id` | Record ID. Copies in later revisions of the same source version keep it; a copy in a new version gets a new one. |
| `source_package_id`, `source_version`, `source_revision`, `source_operation_id` | Source operation and the revision that the record belongs to. |
| `source_title`, `source_method`, `source_path` | Source operation as saved, shown when the operation no longer exists. |
| `target_package_id`, `target_version`, `target_revision`, `target_operation_id` | Target operation. All `null` when there is no replacement. |
| `target_title`, `target_method`, `target_path` | Target operation as saved. |
| `comment` | Why the operation moved or was removed, up to 1000 characters. |
| `created_at`, `created_by`, `last_modified_at`, `last_modified_by` | Author and time. Copies keep the values. |

Constraints:

- One record per source operation in a revision: unique `(source_package_id, source_version, source_revision,
  source_operation_id)`.
- A record has a target, a comment, or both.
- The target is not the source operation itself.
- Records are deleted together with the source package.

## Records belong to revisions

- A record is created, updated, and deleted only in the latest revision of the source version. Records of earlier
  revisions are history and are read-only.
- When a revision is published, the backend copies records to it in the same transaction:
  - from the previous revision of the same version;
  - for the first revision of a version, from the latest revision of its previous version.
- A record is copied only if its source operation is deprecated in the new revision or removed compared to the previous
  version. A record whose source operation is no longer deprecated stays in the earlier revisions only.
- A copy is skipped if the source and the target would be the same operation.
- Copying is skipped for a migration build, as for operation groups.

## Visibility

Records are not hidden from a user who has no access to the package on the other side: the list, the counters, and the
path return them in full. Creating or updating a record requires access to the target package.

## Endpoints

The paths of candidates, create, update, delete, and path start with
`/api/v1/packages/{packageId}/versions/{version}/tracking`. The `version` parameter accepts `<version>@<revision>`;
without a revision, the latest one is used. The list of records is at the package level, and the counters are in the
version summary.

### Candidates: GET `…/candidates`

Prepares the **Add** form.

1. Takes the latest revision of the source version; the revision in `version` is ignored.
2. Collects REST operations that are deprecated in that revision, and operations removed compared to the previous
   version according to the changelog. For removed operations, the title, method, and path come from the previous
   version.
3. Excludes operations that already have a record in the latest revision. With `showTracked=true`, keeps them and
   returns `trackingId` for each, so the Portal can show which operations are already tracked.
4. For each operation, looks for a match in the latest revision of `targetVersion` of `targetPackageId`:
   the same method and normalized path with exactly one result, otherwise the same `operationId`, otherwise `null`.
5. Returns the whole list without pagination; the Portal searches in it.

Limitation: an operation that was added and removed between revisions of one version is not in the changelog, so it is
not a candidate.

### Create: POST `…/tracking`

1. Checks that `version` addresses the latest revision, otherwise 409.
2. Checks every item: the source operation is a candidate, the item has a target or a comment, and the target operation
   exists in `targetRevision` of the target version. `targetPackageId`, `targetVersion`, and `targetRevision` are
   required when any item has a target.
3. Creates all records in one transaction, or none if any item fails. From 1 to 100 items per request.

### Update: PATCH `…/tracking/{trackingId}`

1. Checks that `version` addresses the latest revision, otherwise 409.
2. Changes only the fields present in the body. `target: null` removes the target; the record then needs a comment.
3. Checks the new target as in POST and updates `last_modified_at` and `last_modified_by`.

### Delete: DELETE `…/tracking/{trackingId}`

Deletes the record from the latest revision. Copies in earlier revisions stay.

### Counters: version summary

GET /api/v3/packages/{packageId}/versions/{version}?includeSummary=true returns `operationTracking`:

- `outgoingCount`: records of the addressed revision of the version as the source, the latest one by default;
- `incomingCount`: records that point to the version, from the latest revision of each source version, as in the
  default **Migrated To** list.

### List: GET `/api/v1/packages/{packageId}/operations-tracking?direction=from|to`

One list for both tabs:

- `direction=from`: records in which the package is the source. **Migrated From** sends `sourceVersion=<version>`.
- `direction=to`: records in which the package is the target. **Migrated To** sends `targetVersion=<version>`.

By default, only records from the latest revision of each source version are returned. `showInactive=true` adds
records that are missing from the latest revision of their source version, once each, from the last revision that
contains them.

Filters: text, `sourcePackageId` and `sourceVersion`, `targetPackageId` and `targetVersion`, `deprecated` (of the
operation on the side of the package in the path), last modification dates. The package id of the side of the package
in the path is not accepted: `sourcePackageId` only with `direction=to`, `targetPackageId` only with `direction=from`.
Sorted by `lastModifiedAt`, paginated.

The response carries `sourceVersions` and `targetVersions` for the filter controls, regardless of the applied filters.
Each is a list of packages, and each package has the list of its versions that occur in the records, with the number of
records per version. With `direction=from`, `sourceVersions` holds the package in the path only; with `direction=to`,
`targetVersions` does.

`canManage` is `true` only with `direction=from` and for a user who can manage the package. Records returned because of
`showInactive` are read-only.

### Path: GET `…/path?operationId=…`

Returns the records linked to the operation in both directions. Two records are linked when the target of one is equal
to the source of the other: package, version, revision, and operation.

- Forward: the record of the operation, then the record of its target, and so on. Forward links do not branch.
- Backward: the records whose target is the operation, then the records whose target is their source, and so on.
  Backward links can branch.
- The traversal stops at a record that is already in the result and sets `cycle: true`.

The Portal builds the graph from the returned records.

## Errors

| HTTP | Code | When |
| ---- | ---- | ---- |
| 400 | `APIHUB-OT-4001` | The source operation is neither deprecated nor removed. |
| 400 | `APIHUB-OT-4002` | The target operation is not a REST operation of the target revision. |
| 400 | `APIHUB-OT-4003` | An item has neither a target nor a comment. |
| 400 | `APIHUB-OT-4004` | A target operation is given without the target package, version, or revision. |
| 400 | `APIHUB-OT-4005` | The target is the source operation. |
| 403 | — | The user cannot manage the source version or has no access to the target package. |
| 404 | `APIHUB-OT-3001` | The latest revision has no record with this ID. |
| 409 | `APIHUB-OT-4091` | The source operation already has a record in the latest revision. |
| 409 | `APIHUB-OT-4092` | The request addresses an earlier revision. |
