---
name: repair-latest-duplicate-sources
description: >-
  Fix duplicate REST operation ids in the source archive of the latest revision
  of an APIHub package version and upload or write that archive back. Use when
  the user pastes a list of problematic latest revisions (package id, version,
  revision), including BWC (x-api-kind) conflicts, audience conflicts, body or
  schema disagreements, securitySchemes diffs, or intra-document duplicates. Do
  not use this skill to delete a revision.
---

# Repair the latest revision's sources

The input is a list of problematic latest revisions (for example
`skipped-latest.txt` from `delete-nonlatest-duplicate-revisions`, or an ids
file with `<packageId> <version>@<revision>` lines). Documents in the revision
claim the same operation id and disagree.

Only the latest live revision of a version is repaired here. Older revisions
are deleted by `delete-nonlatest-duplicate-revisions`. This skill does not
create a new revision.

## Transport: Admin HTTP API (preferred) vs direct Postgres

The preferred path uses the APIHub Admin HTTP API — the same endpoints used by
`apihub-bulk-src-fix` in `qubership-apihub-aux-tools`:

- `GET /api/v3/packages/{packageId}/versions/{version}` to confirm latest.
- `GET /api/v2/packages/{packageId}/versions/{version}@{revision}/sources` to
  download the original ZIP.
- `PUT /api/v2/admin/packages/{packageId}/versions/{version}@{revision}/sources`
  to validate the fixed ZIP against `buildConfig` (`ValidatePublishSources`),
  store a new blob under its new SHA-512 checksum (in Postgres or MinIO), point
  only this revision at the new checksum, and record `sources_update_tracking`.
  Other revisions sharing the old checksum are untouched.

Both `api-key` and `X-Personal-Access-Token` headers are supported (sysadmin
privileges required).

You can either:

1. Run `replace_revision_sources.py --url <baseUrl>` end-to-end (single
   revision or `--ids <file>`), **or**
2. Use `apihub-bulk-src-fix download`, run
   `fix_duplicate_operations.py --batch <output>/extracted`, review the diff,
   and run `apihub-bulk-src-fix upload`.

When the HTTP Admin API cannot be used (offline maintenance or missing PK on
`published_sources_archives`), pass `--mode db` to `replace_revision_sources.py`
with `PGHOST`, `PGPORT`, `PGDATABASE`, `PGUSER`, and `PGPASSWORD` set. It
inserts a new blob only when absent, updates only the target revision, and
writes `sources_update_tracking`.

## How a disagreement is fixed

Operations are grouped by normalized REST operation id (effective `basePath`
from Swagger 2.0 `basePath` or OpenAPI 3 `servers` on operation/path/document,
plus path with `{param}` normalized to `{*}`, plus HTTP method).

- **Intra-document duplicates** (two paths in one file deriving the same id):
  keep the lexicographically smallest raw path and remove the others.
- **Cross-document duplicates**: the winner is the document with the smallest
  `(slug, relative_path)`. Identical copies (same body, local `$ref` closure,
  effective `security` and referenced `securitySchemes`, spec version,
  `x-api-audience`, and `x-api-kind`) are left as they are.
  - Only `x-api-kind` differs: keep both copies and set `x-api-kind` on the
    other documents' operation to the winner's kind (`set-api-kind`).
  - Anything else differs (operation body, local `$ref` targets, `security`,
    `securitySchemes`, spec version, or `x-api-audience`): remove the operation
    from every document except the winner (`remove-operation`).

All file paths inside the ZIP (including nested directories) are preserved so
the stored build config accepts the archive.

## Steps

1. Prepare the list of latest revisions (for example `skipped-latest.txt` from
   `delete-nonlatest-duplicate-revisions`).
2. Preview first with `--dry-run` (from this skill's `scripts` directory). Do
   not print API keys, PATs, or passwords.

```bash
# HTTP Admin API mode (set APIHUB_URL and APIHUB_API_KEY or APIHUB_PAT)
python replace_revision_sources.py --ids skipped-latest.txt --work-dir <folder> --dry-run

# Or single revision
python replace_revision_sources.py \
  --package <packageId> --version <version> --revision <revision> \
  --work-dir <folder> --dry-run
```

3. Review the printed edits (`set-api-kind` and `remove-operation`).
4. Run without `--dry-run` to apply (or use `apihub-bulk-src-fix download`,
   `python fix_duplicate_operations.py --batch <output>/extracted`, then
   `apihub-bulk-src-fix upload`). Originals remain in `<work-dir>/original/`
   for rollback.
5. Report all updated revisions and checksum transitions to the user. Derived
   operations remain from the previous build until a targeted operations
   migration runs (`POST /api/internal/migrate/operations` with `packageIds`).
   Do not start that migration unless the user asks.
