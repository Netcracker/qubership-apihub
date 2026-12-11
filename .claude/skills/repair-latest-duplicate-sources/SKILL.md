---
name: repair-latest-duplicate-sources
description: >-
  Fix duplicate operation ids in the source archive of the latest revision of
  an APIHub package version and write that archive back to Postgres. Use when
  the user pastes a free-form list of problematic revisions (package id,
  version, revision) and the revision is the latest one, including BWC
  (x-api-kind) conflicts and other duplicate operationId disagreements. Do not
  use this skill to delete a revision.
---

# Repair the latest revision's sources in Postgres

The input is a free-form list of problematic revisions. Each entry has a package
id, a version, and a revision. Documents in the revision share an operation id
and disagree. The usual disagreement is the BWC flag (`x-api-kind`).

Only the latest revision of a version can be repaired here. An older revision
is deleted by `delete-nonlatest-duplicate-revisions`. This skill does not
create a new revision and does not call the admin sources API.

`apihub-bulk-src-fix` in qubership-apihub-aux-tools downloads and uploads
sources through HTTP. Do not use it for this repair. The archive blob is shared
by checksum across revisions, and an in-place overwrite would change revisions
this skill did not mean to touch. The script inserts a new blob and points only
this revision at it.

## How a disagreement is fixed

The winner is the document whose file name, without the extension, is
lexicographically smallest. Identical copies are left as they are.

- The bodies and the audience match, and only `x-api-kind` differs: keep both
  copies and set `x-api-kind` on the other documents' operation to the winner's
  kind. That is the BWC case.
- Anything else differs (the operation body, the schemas it references, or
  `x-api-audience`): remove that operation from every document except the
  winner. File names stay the same, because the stored build config rejects an
  archive whose file list changed.

## Steps

1. Save the user's list. Keep package id, version, and revision for every row
   that is the latest revision of its version. Confirm latest with
   `max(revision)` from `published_version` where `deleted_at` is null, or let
   the script refuse a non-latest row.
2. Require `PGHOST`, `PGPORT`, `PGDATABASE`, `PGUSER`, and `PGPASSWORD` for the
   port-forwarded database. Do not print the password.
3. Run one command per revision, from this skill's `scripts` directory. Do not
   batch them into one process. Use a separate work directory if several
   revisions of one version are repaired, which they are not: only the latest
   is repaired.

```bash
python replace_revision_sources.py --package <packageId> --version <version> --revision <revision> --work-dir <folder>
```

4. The script prints each edit (`set-api-kind` or `remove-operation`) and the
   old and new checksum prefixes. A revision with no disagreement is left
   unchanged.
5. Report that list to the user. Derived operations are still the previous
   build until an operations migration runs. Say so. Do not start that
   migration unless the user asks.
