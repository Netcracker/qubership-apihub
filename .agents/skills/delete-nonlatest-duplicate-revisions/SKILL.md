---
name: delete-nonlatest-duplicate-revisions
description: >-
  Generate one SQL script per non-latest APIHub revision whose documents share
  a duplicate operation id, deleting that revision and every older revision of
  the same version. Use when the user pastes a free-form list of problematic
  revisions (package id, version, revision) and wants the old ones removed,
  including duplicate operationId, BWC conflicts, or a failed operations
  migration. Do not use this skill for the latest revision of a version.
---

# Delete non-latest revisions with duplicate operation ids

The input is a free-form list of problematic revisions. Each entry has a package
id, a version, and a revision. The failure is the same on every row: two
documents in that revision claim one operation id and disagree, usually on the
BWC flag (`x-api-kind`).

A revision that is not the latest one of its version is removed. The latest
revision is never deleted. Hand that row to `repair-latest-duplicate-sources`.

## What each script deletes

One SQL file per non-latest revision. The file deletes that revision and every
older revision of the same package version (`revision <= N`), and it refuses to
run when `N` is the latest revision. Running the file for the highest listed
revision of a version also removes the older ones, so the smaller files are
safe to run as well.

The script does not invent a narrower delete. It does not soft-delete. It does
not delete a whole version while its latest revision remains.

## Do not run the SQL

Write the scripts, show the folder, and stop. The reviewer reads each file and
runs them. Do not execute `psql -f` on these files yourself.

## Steps

1. Save the user's list as a text file. Keep the original wording.
2. The database is Postgres on localhost through a port-forward. Require
   `PGHOST`, `PGPORT`, `PGDATABASE`, `PGUSER`, and `PGPASSWORD`. Do not print
   the password. If a variable is missing, ask for it.
3. From this skill's `scripts` directory, run:

```bash
python render_delete_sql.py --input <list.txt> --output <folder>
```

4. Read `skipped-latest.txt`. Those revisions are the latest of their version.
   Tell the user they belong to `repair-latest-duplicate-sources`.
5. Tell the user to review every `*.sql` file. The first statement is the
   `SELECT` of the rows that will disappear.
6. Give this command, run from the output folder, after the review. It uses the
   same `PG*` variables and stops on the first error.

```powershell
powershell -File .\run-all.ps1
```

```bash
sh ./run-all.sh
```

## What the SQL touches

`published_version` is deleted for the chosen revisions. Operations, documents,
source rows, and validation cascade from it. Comparison rows are deleted first,
including rows that use one of these revisions as the previous side. Search
tables and `migrated_version_changes` do not cascade, so the script deletes
them by name. A row in `published_sources_archives` is deleted only when no
remaining revision still uses its checksum. Build history rows are left in
place.
