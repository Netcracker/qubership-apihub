---
name: delete-nonlatest-duplicate-revisions
description: >-
  Generate one SQL script per APIHub package version with non-latest revisions
  whose documents share a duplicate operation id, deleting up to the highest
  listed non-latest revision and every older revision of that version. Use when
  the user pastes a free-form list or Markdown table of problematic revisions
  (package id, version, revision) and wants the old ones removed, including
  duplicate operationId, BWC conflicts, or a failed operations migration. Do
  not use this skill for the latest revision of a version.
---

# Delete non-latest revisions with duplicate operation ids

The input is a free-form list or Markdown table of problematic revisions. Each
entry has a package id, a version (numeric or non-numeric such as `v2026.3.0`),
and a revision. The failure is the same on every row: documents in that
revision claim one operation id and disagree (for example on `x-api-kind`,
`x-api-audience`, operation body, or referenced schemas).

Revisions older than the latest live revision of their version are removed. The
latest live revision is never deleted. Hand that row to
`repair-latest-duplicate-sources`. Versions whose revisions are already all
soft-deleted (`deleted_at IS NOT NULL`) are skipped automatically because
operations migration ignores them.

## What each script deletes

One SQL file per `(package_id, version)` that has at least one non-latest live
problematic revision. Multiple listed non-latest revisions of the same version
are collapsed into one script targeting the highest listed non-latest revision
`N`. The script deletes `N` and every older live revision of that version
(`revision <= N` and `revision < latest`), and refuses to run when `N` is the
latest live revision.

The script does not invent a narrower delete, does not soft-delete, and does
not delete a version's latest live revision.

## Do not run the SQL

Write the scripts, show the folder and summary reports, and stop. The reviewer
reads the files (including the preview `SELECT` statements) and runs them. Do
not execute `psql -f` on these files yourself.

## Steps

1. Save the user's list as a text file. Keep the original wording or table.
2. Require `PGHOST`, `PGPORT`, `PGDATABASE`, `PGUSER`, and `PGPASSWORD`. Do not
   print the password. If a variable is missing, ask for it.
3. From this skill's `scripts` directory, run:

```bash
python render_delete_sql.py --input <list.txt> --output <folder>
```

4. Read `skipped-latest.txt`, `skipped-deleted.txt`, and `skipped-missing.txt`:
   - `skipped-latest.txt`: latest live revisions; hand these to
     `repair-latest-duplicate-sources`.
   - `skipped-deleted.txt`: versions with no live revisions (`deleted_at` set
     on every revision); no action is required for operations migration.
   - `skipped-missing.txt`: package/versions not found in `published_version`.
5. Tell the user to review every `*.sql` file. The top `SELECT` statements list
   both the revisions that will be deleted and any dashboard references in
   `published_version_reference` pointing to those revisions.
6. Give this command, run from the output folder, after review. It uses the
   same `PG*` variables and stops on the first error.

```powershell
powershell -File .\run-all.ps1
```

```bash
sh ./run-all.sh
```

## What the SQL touches

Each script runs in a transaction (`BEGIN ... COMMIT`) and deletes every child
table explicitly before deleting `published_version`, so cleanup is complete
regardless of whether `ON DELETE CASCADE` foreign keys are present:

- Comparison rows and children (`comparison_internal_document`,
  `operation_comparison`, `ddl_comparison`, `version_comparison_notification`,
  `version_comparison`) where a dropped revision is on either side.
- Operations, groups, DDL, MCP, and search tables (`transformed_content_data`,
  `grouped_operation`, `operation_group`, `operation`, `grouped_ddl_table`,
  `ddl_table_group`, `ddl_tables`, `mcp_entities`,
  `public.fts_*_search_text`, `global_search.fts_*_search_text`,
  `migrated_version_changes`).
- Version content, validation, notifications, internal documents, references
  (both owned by and pointing to dropped revisions), and `published_sources`.
- `published_version` for the chosen revisions.
- `published_sources_archives` rows only when no remaining `published_sources`
  row still references their checksum.

Build history rows (`build`, `build_src`, `build_result`) are left in place.
