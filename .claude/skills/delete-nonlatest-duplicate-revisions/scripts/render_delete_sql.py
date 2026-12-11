#!/usr/bin/env python3
"""Write one reviewed SQL script per non-latest problematic revision.

Each script deletes that revision and every older revision of the same package
version. The latest revision is never in the delete set. A revision that is
already the latest is listed in skipped-latest.txt and gets no script.
"""

from __future__ import annotations

import argparse
import os
import re
import subprocess
import sys
from pathlib import Path

REVISION = re.compile(
    r"([A-Za-z][A-Za-z0-9._-]*)"
    r"(?:\s*[,:]?\s*version)?"
    r"\s*[,:]?\s*"
    r"(\d+(?:\.\d+)*)"
    r"(?:@|\s*[,:]?\s*(?:revision|rev)\s+)"
    r"(\d+)\b",
    re.IGNORECASE,
)

EXPLICIT_DELETES = (
    "version_comparison",
    "public.fts_operation_search_text",
    "public.fts_ddl_search_text",
    "public.fts_mcp_search_text",
    "public.ddl_tables",
    "public.mcp_entities",
    "public.migrated_version_changes",
    "global_search.fts_operation_search_text",
    "global_search.fts_ddl_search_text",
    "global_search.fts_mcp_search_text",
)


def psql(sql: str) -> str:
    result = subprocess.run(
        ["psql", "-X", "-q", "-v", "ON_ERROR_STOP=1", "-At"],
        input=sql,
        text=True,
        capture_output=True,
        check=False,
    )
    if result.returncode != 0:
        message = (result.stderr or result.stdout or "psql failed").strip()
        raise SystemExit(message)
    return result.stdout.strip()


def quote(value: str) -> str:
    return "'" + value.replace("'", "''") + "'"


def parse_revisions(text: str) -> list[tuple[str, str, int]]:
    found: list[tuple[str, str, int]] = []
    seen: set[tuple[str, str, int]] = set()
    for match in REVISION.finditer(text):
        package_id = match.group(1)
        if package_id.lower() in {"version", "revision", "rev", "package"}:
            continue
        item = (package_id, match.group(2), int(match.group(3)))
        if item not in seen:
            seen.add(item)
            found.append(item)
    if not found:
        raise SystemExit("no package/version/revision entries found in the input")
    return found


def latest_revision(package_id: str, version: str) -> int:
    sql = f"""
SELECT COALESCE(max(revision), 0)
FROM published_version
WHERE package_id = {quote(package_id)}
  AND version = {quote(version)}
  AND deleted_at IS NULL;
"""
    return int(psql(sql) or "0")


def delete_using(table: str) -> str:
    if table == "version_comparison":
        return """
DELETE FROM version_comparison AS target
USING drop_revisions AS drop_revision
WHERE (target.package_id = drop_revision.package_id
       AND target.version = drop_revision.version
       AND target.revision = drop_revision.revision)
   OR (target.previous_package_id = drop_revision.package_id
       AND target.previous_version = drop_revision.version
       AND target.previous_revision = drop_revision.revision);
"""
    revision_expr = "drop_revision.revision"
    # migrated_version_changes.revision is text. Every other table stores an integer.
    if table == "public.migrated_version_changes":
        revision_expr = "drop_revision.revision::text"
    return f"""
DELETE FROM {table} AS target
USING drop_revisions AS drop_revision
WHERE target.package_id = drop_revision.package_id
  AND target.version = drop_revision.version
  AND target.revision = {revision_expr};
"""


def render_script(package_id: str, version: str, revision: int, latest: int) -> str:
    pkg = quote(package_id)
    ver = quote(version)
    deletes = "\n".join(delete_using(table) for table in EXPLICIT_DELETES)
    return f"""-- Delete {package_id} {version}@{revision} and every older revision of that version.
-- Latest revision of this version is {latest}. This script refuses to delete it.
-- Review the SELECT, then run the file. Cascaded children of published_version
-- (operations, documents, sources rows, validation) go away with that delete.
-- Comparison rows are removed first, including rows that use one of these
-- revisions as the previous side. Search rows and migration bookkeeping do
-- not cascade, so they are deleted by name. A source blob is removed only
-- when no remaining revision still points at its checksum.

SELECT package_id, version, revision, status
FROM published_version
WHERE package_id = {pkg}
  AND version = {ver}
  AND deleted_at IS NULL
  AND revision <= {revision}
  AND revision < {latest}
ORDER BY revision;

BEGIN;

DO $$
DECLARE
    latest_revision integer;
BEGIN
    SELECT max(revision) INTO latest_revision
    FROM published_version
    WHERE package_id = {pkg}
      AND version = {ver}
      AND deleted_at IS NULL;
    IF latest_revision IS NULL THEN
        RAISE EXCEPTION 'version %/% was not found', {pkg}, {ver};
    END IF;
    IF {revision} >= latest_revision THEN
        RAISE EXCEPTION 'revision % of %/% is the latest (%); refusing to delete',
            {revision}, {pkg}, {ver}, latest_revision;
    END IF;
END $$;

CREATE TEMP TABLE drop_revisions ON COMMIT DROP AS
SELECT package_id, version, revision
FROM published_version
WHERE package_id = {pkg}
  AND version = {ver}
  AND deleted_at IS NULL
  AND revision <= {revision}
  AND revision < (
      SELECT max(revision)
      FROM published_version
      WHERE package_id = {pkg}
        AND version = {ver}
        AND deleted_at IS NULL
  );

{deletes}

DELETE FROM published_version_reference AS target
USING drop_revisions AS drop_revision
WHERE (target.reference_id = drop_revision.package_id
       AND target.reference_version = drop_revision.version
       AND target.reference_revision = drop_revision.revision)
   OR (target.parent_reference_id = drop_revision.package_id
       AND target.parent_reference_version = drop_revision.version
       AND target.parent_reference_revision = drop_revision.revision);

CREATE TEMP TABLE drop_checksums ON COMMIT DROP AS
SELECT DISTINCT published_sources.archive_checksum AS checksum
FROM published_sources
JOIN drop_revisions AS drop_revision
  ON published_sources.package_id = drop_revision.package_id
 AND published_sources.version = drop_revision.version
 AND published_sources.revision = drop_revision.revision
WHERE published_sources.archive_checksum IS NOT NULL
  AND published_sources.archive_checksum <> '';

DELETE FROM published_version AS target
USING drop_revisions AS drop_revision
WHERE target.package_id = drop_revision.package_id
  AND target.version = drop_revision.version
  AND target.revision = drop_revision.revision;

DELETE FROM published_sources_archives AS target
USING drop_checksums AS drop_checksum
WHERE target.checksum = drop_checksum.checksum
  AND NOT EXISTS (
      SELECT 1
      FROM published_sources
      WHERE published_sources.archive_checksum = target.checksum
  );

COMMIT;
"""


def safe_name(package_id: str, version: str, revision: int) -> str:
    package = package_id.replace(".", "_")
    version_name = version.replace(".", "_")
    return f"{package}__{version_name}__r{revision:04d}.sql"


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--input", required=True, type=Path, help="Free-form list of problematic revisions")
    parser.add_argument("--output", type=Path, default=Path("duplicate-operation-repairs") / "delete")
    args = parser.parse_args()
    for name in ("PGHOST", "PGPORT", "PGDATABASE", "PGUSER", "PGPASSWORD"):
        if not os.environ.get(name):
            raise SystemExit(f"{name} is not set")
    revisions = parse_revisions(args.input.read_text(encoding="utf-8"))
    args.output.mkdir(parents=True, exist_ok=True)
    skipped = []
    written = []
    for package_id, version, revision in revisions:
        latest = latest_revision(package_id, version)
        if latest == 0:
            raise SystemExit(f"{package_id} {version} has no published revision")
        if revision >= latest:
            skipped.append(f"{package_id} {version}@{revision} latest={latest}")
            continue
        script = render_script(package_id, version, revision, latest)
        path = args.output / safe_name(package_id, version, revision)
        path.write_text(script, encoding="utf-8", newline="\n")
        written.append(path.name)
        print(f"wrote {path.name}  deletes revision<={revision}, latest={latest}")
    (args.output / "skipped-latest.txt").write_text(
        ("\n".join(skipped) + ("\n" if skipped else "")),
        encoding="utf-8",
        newline="\n",
    )
    run_ps1 = """$ErrorActionPreference = 'Stop'
Get-ChildItem -File -Filter *.sql | Sort-Object Name | ForEach-Object {
    Write-Host $_.Name
    psql -v ON_ERROR_STOP=1 -f $_.FullName
    if ($LASTEXITCODE -ne 0) { throw "psql failed on $($_.Name)" }
}
"""
    run_sh = """#!/bin/sh
set -eu
for script in $(find . -maxdepth 1 -name '*.sql' | sort); do
    echo "$script"
    psql -v ON_ERROR_STOP=1 -f "$script"
done
"""
    (args.output / "run-all.ps1").write_text(run_ps1, encoding="utf-8", newline="\n")
    (args.output / "run-all.sh").write_text(run_sh, encoding="utf-8", newline="\n")
    print(f"scripts={len(written)} skipped_latest={len(skipped)} dir={args.output}")


if __name__ == "__main__":
    try:
        main()
    except BrokenPipeError:
        sys.exit(0)
