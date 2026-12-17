#!/usr/bin/env python3
"""Write one reviewed SQL script per package version with non-latest problematic revisions.

Multiple non-latest revisions of the same package version are collapsed into one
script targeting the highest listed non-latest revision N, deleting revision <= N
(and always revision < latest). The latest live revision is never in the delete
set and is recorded in skipped-latest.txt. Versions whose revisions are all
soft-deleted are recorded in skipped-deleted.txt.
"""

from __future__ import annotations

import argparse
import os
import re
import subprocess
import sys
from collections import defaultdict
from pathlib import Path

# Free-form line pattern:
#   <package_id> [version] <version>[@<rev> | revision <rev> | rev <rev>]
# Supports numeric and non-numeric version names (e.g. 2024.4, v2026.3.0, Bechtle20240523).
REVISION_FREEFORM = re.compile(
    r"(?<![A-Za-z0-9._-])"
    r"([A-Za-z][A-Za-z0-9._-]*)"
    r"(?:\s*[,:]?\s*version)?"
    r"\s*[,:\s]\s*"
    r"([A-Za-z0-9][A-Za-z0-9._+-]*)"
    r"(?:@|\s*[,:]?\s*(?:revision|rev)\s+)"
    r"(\d+)\b",
    re.IGNORECASE,
)

# Markdown table row pattern:
#   | <package_id> | <version> | <rev or rev1, rev2, ...> | ...
MD_TABLE_ROW = re.compile(
    r"^\s*\|\s*([A-Za-z][A-Za-z0-9._-]*)\s*\|\s*([^|\s][^|]*?)\s*\|\s*(\d+(?:\s*,\s*\d+)*)\s*\|"
)

SKIP_TOKENS = {"version", "revision", "rev", "package", "package_id", "latest", "status"}

EXPLICIT_PV_DELETES = (
    "public.fts_operation_search_text",
    "public.fts_ddl_search_text",
    "public.fts_mcp_search_text",
    "public.ddl_tables",
    "public.mcp_entities",
    "public.migrated_version_changes",
    "global_search.fts_operation_search_text",
    "global_search.fts_ddl_search_text",
    "global_search.fts_mcp_search_text",
    "public.published_version_revision_content",
    "public.published_version_validation",
    "public.version_internal_document",
    "public.published_version_notification",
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

    def add(package_id: str, version: str, revision: int) -> None:
        if package_id.lower() in SKIP_TOKENS or version.lower() in SKIP_TOKENS:
            return
        item = (package_id, version, revision)
        if item not in seen:
            seen.add(item)
            found.append(item)

    for line in text.splitlines():
        table_match = MD_TABLE_ROW.match(line)
        if table_match:
            pkg = table_match.group(1).strip()
            ver = table_match.group(2).strip()
            revs_raw = table_match.group(3)
            for rev_str in revs_raw.split(","):
                rev_str = rev_str.strip()
                if rev_str.isdigit():
                    add(pkg, ver, int(rev_str))
            continue

        for match in REVISION_FREEFORM.finditer(line):
            add(match.group(1), match.group(2), int(match.group(3)))

    if not found:
        raise SystemExit("no package/version/revision entries found in the input")
    return found


def revision_bounds(package_id: str, version: str) -> tuple[int, int]:
    """Return (latest_live_revision, latest_any_revision)."""
    sql = f"""
SELECT COALESCE(max(revision) FILTER (WHERE deleted_at IS NULL), 0)
       || '|' || COALESCE(max(revision), 0)
FROM published_version
WHERE package_id = {quote(package_id)}
  AND version = {quote(version)};
"""
    raw = psql(sql)
    if not raw or "|" not in raw:
        return 0, 0
    live_str, any_str = raw.split("|", 1)
    return int(live_str or "0"), int(any_str or "0")


def delete_using_pv(table: str) -> str:
    revision_expr = "drop_revision.revision"
    # migrated_version_changes.revision is text. Every other table stores an integer.
    if table == "public.migrated_version_changes":
        revision_expr = "drop_revision.revision::text"
    return f"""DELETE FROM {table} AS target
USING drop_revisions AS drop_revision
WHERE target.package_id = drop_revision.package_id
  AND target.version = drop_revision.version
  AND target.revision = {revision_expr};"""


def render_script(
    package_id: str,
    version: str,
    cutoff_revision: int,
    latest: int,
    collapsed_revisions: list[int],
) -> str:
    pkg = quote(package_id)
    ver = quote(version)
    listed = ", ".join(str(r) for r in sorted(collapsed_revisions))
    explicit_pv_blocks = "\n\n".join(delete_using_pv(table) for table in EXPLICIT_PV_DELETES)
    return f"""-- Delete {package_id} {version} revisions <= {cutoff_revision} (strictly below latest {latest}).
-- Input non-latest revisions covered by this script: {listed}
-- Review both SELECT previews before running this file.
-- Every dependent table is deleted explicitly in child-before-parent order so
-- cleanup is complete even if ON DELETE CASCADE foreign keys are absent.
-- A source archive blob is removed only when no remaining published_sources
-- row still points at its checksum. Build history rows are left in place.

-- Preview 1: published_version rows to delete
SELECT package_id, version, revision, status
FROM published_version
WHERE package_id = {pkg}
  AND version = {ver}
  AND deleted_at IS NULL
  AND revision <= {cutoff_revision}
  AND revision < {latest}
ORDER BY revision;

-- Preview 2: live dashboard/package references pointing to revisions being deleted
SELECT r.package_id AS referring_package_id,
       r.version AS referring_version,
       r.revision AS referring_revision,
       r.reference_id,
       r.reference_version,
       r.reference_revision
FROM published_version_reference AS r
JOIN published_version AS owner_pv
  ON owner_pv.package_id = r.package_id
 AND owner_pv.version = r.version
 AND owner_pv.revision = r.revision
WHERE owner_pv.deleted_at IS NULL
  AND (
      (r.reference_id = {pkg} AND r.reference_version = {ver}
       AND r.reference_revision <= {cutoff_revision} AND r.reference_revision < {latest})
   OR (r.parent_reference_id = {pkg} AND r.parent_reference_version = {ver}
       AND r.parent_reference_revision <= {cutoff_revision} AND r.parent_reference_revision < {latest})
  )
ORDER BY r.package_id, r.version, r.revision;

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
        RAISE EXCEPTION 'live version %/% was not found', {pkg}, {ver};
    END IF;
    IF {cutoff_revision} >= latest_revision THEN
        RAISE EXCEPTION 'revision % of %/% is the latest (%); refusing to delete',
            {cutoff_revision}, {pkg}, {ver}, latest_revision;
    END IF;
END $$;

CREATE TEMP TABLE drop_revisions ON COMMIT DROP AS
SELECT package_id, version, revision
FROM published_version
WHERE package_id = {pkg}
  AND version = {ver}
  AND deleted_at IS NULL
  AND revision <= {cutoff_revision}
  AND revision < (
      SELECT max(revision)
      FROM published_version
      WHERE package_id = {pkg}
        AND version = {ver}
        AND deleted_at IS NULL
  );

-- 1. Comparison rows (both current and previous sides) and all comparison children
CREATE TEMP TABLE drop_comparisons ON COMMIT DROP AS
SELECT DISTINCT vc.comparison_id,
       vc.package_id, vc.version, vc.revision,
       vc.previous_package_id, vc.previous_version, vc.previous_revision
FROM public.version_comparison AS vc
JOIN drop_revisions AS dr
  ON (vc.package_id = dr.package_id AND vc.version = dr.version AND vc.revision = dr.revision)
  OR (vc.previous_package_id = dr.package_id AND vc.previous_version = dr.version AND vc.previous_revision = dr.revision);

DELETE FROM public.comparison_internal_document AS target
USING drop_comparisons AS dc
WHERE target.package_id = dc.package_id
  AND target.version = dc.version
  AND target.revision = dc.revision
  AND target.previous_package_id = dc.previous_package_id
  AND target.previous_version = dc.previous_version
  AND target.previous_revision = dc.previous_revision;

DELETE FROM public.operation_comparison AS target
USING drop_comparisons AS dc
WHERE target.comparison_id = dc.comparison_id;

DELETE FROM public.ddl_comparison AS target
USING drop_comparisons AS dc
WHERE target.comparison_id = dc.comparison_id;

DELETE FROM public.version_comparison_notification AS target
USING drop_comparisons AS dc
WHERE target.comparison_id = dc.comparison_id;

DELETE FROM public.version_comparison AS target
USING drop_comparisons AS dc
WHERE target.comparison_id = dc.comparison_id;

-- 2. Operation groups, grouped operations, transformed content, and operations
CREATE TEMP TABLE drop_operation_groups ON COMMIT DROP AS
SELECT DISTINCT og.group_id
FROM public.operation_group AS og
JOIN drop_revisions AS dr
  ON og.package_id = dr.package_id
 AND og.version = dr.version
 AND og.revision = dr.revision;

DELETE FROM public.transformed_content_data AS target
WHERE target.group_id IN (SELECT group_id FROM drop_operation_groups)
   OR EXISTS (
       SELECT 1 FROM drop_revisions AS dr
       WHERE target.package_id = dr.package_id
         AND target.version = dr.version
         AND target.revision = dr.revision
   );

DELETE FROM public.grouped_operation AS target
WHERE target.group_id IN (SELECT group_id FROM drop_operation_groups)
   OR EXISTS (
       SELECT 1 FROM drop_revisions AS dr
       WHERE target.package_id = dr.package_id
         AND target.version = dr.version
         AND target.revision = dr.revision
   );

DELETE FROM public.operation_group AS target
USING drop_revisions AS dr
WHERE target.package_id = dr.package_id
  AND target.version = dr.version
  AND target.revision = dr.revision;

DELETE FROM public.operation AS target
USING drop_revisions AS dr
WHERE target.package_id = dr.package_id
  AND target.version = dr.version
  AND target.revision = dr.revision;

-- 3. DDL table groups and grouped DDL tables
CREATE TEMP TABLE drop_ddl_table_groups ON COMMIT DROP AS
SELECT DISTINCT dg.group_id
FROM public.ddl_table_group AS dg
JOIN drop_revisions AS dr
  ON dg.package_id = dr.package_id
 AND dg.version = dr.version
 AND dg.revision = dr.revision;

DELETE FROM public.grouped_ddl_table AS target
WHERE target.group_id IN (SELECT group_id FROM drop_ddl_table_groups)
   OR EXISTS (
       SELECT 1 FROM drop_revisions AS dr
       WHERE target.package_id = dr.package_id
         AND target.version = dr.version
         AND target.revision = dr.revision
   );

DELETE FROM public.ddl_table_group AS target
USING drop_revisions AS dr
WHERE target.package_id = dr.package_id
  AND target.version = dr.version
  AND target.revision = dr.revision;

-- 4. Search indexes, DDL/MCP entities, version content, validation, notifications, migration tracking
{explicit_pv_blocks}

-- 5. References (both owned by and pointing to dropped revisions)
DELETE FROM public.published_version_reference AS target
USING drop_revisions AS dr
WHERE (target.package_id = dr.package_id
       AND target.version = dr.version
       AND target.revision = dr.revision)
   OR (target.reference_id = dr.package_id
       AND target.reference_version = dr.version
       AND target.reference_revision = dr.revision)
   OR (target.parent_reference_id = dr.package_id
       AND target.parent_reference_version = dr.version
       AND target.parent_reference_revision = dr.revision);

-- 6. Source links, published_version, and orphaned archive blobs
CREATE TEMP TABLE drop_checksums ON COMMIT DROP AS
SELECT DISTINCT ps.archive_checksum AS checksum
FROM public.published_sources AS ps
JOIN drop_revisions AS dr
  ON ps.package_id = dr.package_id
 AND ps.version = dr.version
 AND ps.revision = dr.revision
WHERE ps.archive_checksum IS NOT NULL
  AND ps.archive_checksum <> '';

DELETE FROM public.published_sources AS target
USING drop_revisions AS dr
WHERE target.package_id = dr.package_id
  AND target.version = dr.version
  AND target.revision = dr.revision;

DELETE FROM public.published_version AS target
USING drop_revisions AS dr
WHERE target.package_id = dr.package_id
  AND target.version = dr.version
  AND target.revision = dr.revision;

DELETE FROM public.published_sources_archives AS target
USING drop_checksums AS dc
WHERE target.checksum = dc.checksum
  AND NOT EXISTS (
      SELECT 1
      FROM public.published_sources AS ps
      WHERE ps.archive_checksum = target.checksum
  );

COMMIT;
"""


def safe_name(package_id: str, version: str, revision: int) -> str:
    package = re.sub(r"[^A-Za-z0-9_-]+", "_", package_id).strip("_")
    version_name = re.sub(r"[^A-Za-z0-9_-]+", "_", version).strip("_")
    return f"{package}__{version_name}__r{revision:04d}.sql"


def self_test() -> None:
    sample = """
| Package | Version | Revisions in errors.md | Latest rev (csv) |
| --- | --- | --- | --- |
| NC.NRM.CNECA.eca | v2026.3.0 | 2, 3, 4, 5, 6 | 6 |
| NC.NRM.CNECA.eca | v2026.4.0 | 2 | 3 |
| Bechtle.NC.DMP.CM.CM | Bechtle20240523 | 1 | 1 |
ADTL.ADTL-BSS.AE 2024.4@1
ADTL.ADTL-BSS.AE, version 2024.4, revision 2
NC.ATP.DATASETS version 1.3.28 rev 2
"""
    parsed = parse_revisions(sample)
    expected = {
        ("NC.NRM.CNECA.eca", "v2026.3.0", 2),
        ("NC.NRM.CNECA.eca", "v2026.3.0", 3),
        ("NC.NRM.CNECA.eca", "v2026.3.0", 4),
        ("NC.NRM.CNECA.eca", "v2026.3.0", 5),
        ("NC.NRM.CNECA.eca", "v2026.3.0", 6),
        ("NC.NRM.CNECA.eca", "v2026.4.0", 2),
        ("Bechtle.NC.DMP.CM.CM", "Bechtle20240523", 1),
        ("ADTL.ADTL-BSS.AE", "2024.4", 1),
        ("ADTL.ADTL-BSS.AE", "2024.4", 2),
        ("NC.ATP.DATASETS", "1.3.28", 2),
    }
    if set(parsed) != expected:
        raise SystemExit(f"self-test parse mismatch: got {set(parsed)}, expected {expected}")

    sql = render_script("NC.NRM.CNECA.eca", "v2026.3.0", 5, 6, [2, 3, 4, 5])
    required_fragments = [
        "DELETE FROM public.comparison_internal_document",
        "DELETE FROM public.operation_comparison",
        "DELETE FROM public.ddl_comparison",
        "DELETE FROM public.version_comparison_notification",
        "DELETE FROM public.version_comparison",
        "DELETE FROM public.transformed_content_data",
        "DELETE FROM public.grouped_operation",
        "DELETE FROM public.operation_group",
        "DELETE FROM public.operation",
        "DELETE FROM public.grouped_ddl_table",
        "DELETE FROM public.ddl_table_group",
        "DELETE FROM public.published_sources",
        "DELETE FROM public.published_version",
        "DELETE FROM public.published_sources_archives",
        "drop_revision.revision::text",
    ]
    for fragment in required_fragments:
        if fragment not in sql:
            raise SystemExit(f"self-test missing SQL fragment: {fragment}")

    fname = safe_name("NC.NRM.CNECA.eca", "v2026.3.0", 5)
    if fname != "NC_NRM_CNECA_eca__v2026_3_0__r0005.sql":
        raise SystemExit(f"self-test bad filename: {fname}")

    print("self-test ok")


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--input", type=Path, help="Free-form list or Markdown table of problematic revisions")
    parser.add_argument("--output", type=Path, default=Path("duplicate-operation-repairs") / "delete")
    parser.add_argument("--self-test", action="store_true")
    args = parser.parse_args()
    if args.self_test:
        self_test()
        return
    if args.input is None:
        raise SystemExit("--input is required")
    for name in ("PGHOST", "PGPORT", "PGDATABASE", "PGUSER", "PGPASSWORD"):
        if not os.environ.get(name):
            raise SystemExit(f"{name} is not set")

    revisions = parse_revisions(args.input.read_text(encoding="utf-8-sig"))
    by_version: dict[tuple[str, str], list[int]] = defaultdict(list)
    for package_id, version, revision in revisions:
        by_version[(package_id, version)].append(revision)

    args.output.mkdir(parents=True, exist_ok=True)
    skipped_latest: list[str] = []
    skipped_deleted: list[str] = []
    skipped_missing: list[str] = []
    written: list[str] = []

    for (package_id, version), rev_list in by_version.items():
        latest_live, latest_any = revision_bounds(package_id, version)
        if latest_any == 0:
            for rev in sorted(set(rev_list)):
                skipped_missing.append(f"{package_id} {version}@{rev}")
            continue
        if latest_live == 0:
            for rev in sorted(set(rev_list)):
                skipped_deleted.append(f"{package_id} {version}@{rev} max_deleted={latest_any}")
            continue

        non_latest: list[int] = []
        for rev in sorted(set(rev_list)):
            if rev >= latest_live:
                skipped_latest.append(f"{package_id} {version}@{rev} latest={latest_live}")
            else:
                non_latest.append(rev)

        if not non_latest:
            continue

        cutoff = max(non_latest)
        script = render_script(package_id, version, cutoff, latest_live, non_latest)
        path = args.output / safe_name(package_id, version, cutoff)
        path.write_text(script, encoding="utf-8", newline="\n")
        written.append(path.name)
        print(
            f"wrote {path.name}  deletes revision<={cutoff} "
            f"(from {len(non_latest)} listed rev(s)), latest={latest_live}"
        )

    for filename, lines in (
        ("skipped-latest.txt", skipped_latest),
        ("skipped-deleted.txt", skipped_deleted),
        ("skipped-missing.txt", skipped_missing),
    ):
        (args.output / filename).write_text(
            ("\n".join(lines) + ("\n" if lines else "")),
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
    print(
        f"scripts={len(written)} skipped_latest={len(skipped_latest)} "
        f"skipped_deleted={len(skipped_deleted)} skipped_missing={len(skipped_missing)} "
        f"dir={args.output}"
    )


if __name__ == "__main__":
    try:
        main()
    except BrokenPipeError:
        sys.exit(0)
