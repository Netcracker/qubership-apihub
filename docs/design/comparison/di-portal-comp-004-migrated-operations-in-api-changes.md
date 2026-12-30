# DI-Portal-COMP-004 Migrated Operations in API Changes

**Design Item ID**: DI-Portal-COMP-004  
**Design Item Name**: Migrated Operations in API Changes  
**Related Design Items**:

- [DI-Portal-COMP-003: API Changes](di-portal-comp-003-api-changes.md)
- [DI-Portal-PKGVER-027: Operation Migration Tracking](../package-version/di-portal-pkgver-027-operation-migration-tracking.md)

**Related API**:

- Get list of changed operations (GET /api/v4/packages/{packageId}/versions/{version}/{apiType}/changes)
- Get changes summary (GET /api/v2/packages/{packageId}/versions/{version}/changes/summary)

**Revision History:**

| Date | Description |
| ---- | ----------- |
| 2026-12-22 | Initial version |

***

## Description

A comparison of two versions, including two distant ones, lists every removed REST operation as a breaking change, or
as a semi-breaking change when the operation was deprecated before the removal. Some of these operations moved to
another operation, in the same or another package, and an operation migration tracking record (DI-Portal-PKGVER-027)
says where. This design marks such changes in the API changes view, so a user sees where the operation moved, and
lets the user hide them.

The severity of a change does not change. A removed operation stays breaking or semi-breaking, because its consumers
still have to switch to the new operation. The change gets a `migration` mark with the target operation and the comment.

## Start point

1. User opens APIHUB Portal → package or dashboard → version → **API Changes** tab, or compares two versions with
   **Compare** → **Versions** (DI-Portal-COMP-003).
2. The Portal starts the comparison with POST /api/v2/compare. The backend returns the stored comparison of the pair,
   or the builder calculates and stores it.
3. The Portal reads the changes and the summary from the stored comparison.

## Behavior

### Where the mark is added

The builder calculates a comparison once and stores it; tracking records change at any time. The mark is therefore
added when the backend reads a comparison, in the changes and summary endpoints. The builder and the stored
comparisons do not change, and a new or edited record affects every comparison, including those calculated earlier.

### Which changes get a mark

A change gets a mark if all of the following hold:

- it is a REST change whose operation exists in the previous version only, that is, a removed operation;
- its severity is breaking or semi-breaking;
- a tracking record exists for this operation (see [Matching a record](#matching-a-record)).

| Record | Mark | Counted as migrated | Hidden by `hideMigrated` |
| ------ | ---- | ------------------- | ------------------------ |
| Target and comment, or target only | `migration` with the target and the comment | Yes | Yes |
| Comment only | `migration` with the comment, `target: null` | No | No |
| No record | none | No | No |

### Matching a record

The two compared versions can be far apart, and the record is in neither of them. It is in the version where the
operation was deprecated or removed, and propagation (DI-Portal-PKGVER-027) copies it to later versions with
`state: removed`.

For a removed operation, the backend takes the latest record whose source is the package and the operation of the
previous version side. For a dashboard, the package is the referenced package that the change belongs to. Only
records from versions published no later than the current version of the comparison are considered.

## API

All changes are additive. A client that does not send the new parameter gets the same lists and counters as before.

### GET /api/v4/packages/{packageId}/versions/{version}/{apiType}/changes

- Each item of `operations` gets an optional `migration` object:
  `{ trackingId, target: { packageId, version, revision, operationId, title, method, path } | null, comment }`.
- New query parameter `hideMigrated` (boolean, default `false`). With `true`, changes whose record has a target are
  left out of the list and of the pagination.
- `severity` and the other filters work as before.

### GET /api/v2/packages/{packageId}/versions/{version}/changes/summary

- Each item of `operationTypes` gets `numberOfMigratedOperations`, with `breaking` and `semi-breaking` counts of the
  operations that have a record with a target. For a dashboard, the field is in each item of `refs`.
- `numberOfImpactedOperations` and `changesSummary` stay as they are, so a check such as "breaking must be 0" keeps
  working.

### Export

The export of changes to Excel adds the target and the comment of the mark, using the same matching as the list.

## UI

- A marked change shows **Moved to** with the target package, version, and operation, and a link to the target
  operation. A change with a comment only shows the comment.
- The changes summary shows the migrated count next to the breaking and semi-breaking counts, for example
  "Breaking 12 (5 migrated)".
- The **Hide migrated** toggle sends `hideMigrated=true`. It is on by default.

## Performance

A dashboard can reference thousands of packages, so the backend must not handle the comparisons one by one.

1. **One query per request.** The backend joins the removed operations of all comparisons in the request with the
   tracking records in one SQL query (`comparison_id IN (…)`), with no query per package or per operation.
2. **Only removed operations.** The join is limited to removed REST operations with breaking or semi-breaking
   severity, a small part of a changelog.
3. **Filter before pagination.** `hideMigrated` is applied in the same SQL query, before `LIMIT` and `OFFSET`, so the
   pages are full and the total is correct.
4. **Index.** A new index `operation_tracking (source_package_id, source_operation_id)` serves the lookup by package
   and operation without a version.
5. **Summary.** `numberOfMigratedOperations` is calculated at read time. If a large dashboard makes it slow, cache it
   by comparison ID and drop the cache when a record of a package of that comparison changes.

## Open questions

1. **Moves inside one dashboard.** When the dashboard contains both packages, the removal in the source and the
   addition in the target can be shown as one move. This needs a pairing rule for the added operation.
2. **Comparison of non-adjacent versions.** If the operation was moved, then the target was also removed, the mark
   shows the first target only. The path endpoint of DI-Portal-PKGVER-027 shows the rest.
