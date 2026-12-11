#!/usr/bin/env python3
"""Replace the source archive of one latest published revision in Postgres.

The archive bytes are shared by checksum. This script inserts a new blob and
points only this revision at it. Older revisions that still use the old
checksum keep that blob.

Connection comes from the standard libpq environment: PGHOST, PGPORT,
PGDATABASE, PGUSER, PGPASSWORD. The local database is reached through a
port-forward. The password is never printed.
"""

from __future__ import annotations

import argparse
import hashlib
import os
import shutil
import subprocess
import sys
import tempfile
import uuid
import zipfile
from pathlib import Path

from fix_duplicate_operations import fix_folder

PERFORMED_BY = "duplicate-operation-repair"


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
    return result.stdout


def psql_file(path: Path) -> None:
    result = subprocess.run(
        ["psql", "-X", "-q", "-v", "ON_ERROR_STOP=1", "-f", str(path)],
        text=True,
        capture_output=True,
        check=False,
    )
    if result.returncode != 0:
        message = (result.stderr or result.stdout or "psql failed").strip()
        raise SystemExit(message)


def quote(value: str) -> str:
    return "'" + value.replace("'", "''") + "'"


def fetch_archive(package_id: str, version: str, revision: int) -> tuple[str, bytes, int]:
    sql = f"""
SELECT COALESCE(max(revision), 0)
FROM published_version
WHERE package_id = {quote(package_id)}
  AND version = {quote(version)}
  AND deleted_at IS NULL;
"""
    latest = int(psql(sql).strip() or "0")
    if latest == 0:
        raise SystemExit(f"{package_id} {version} has no published revision")
    if revision != latest:
        raise SystemExit(
            f"{package_id} {version}@{revision} is not the latest revision ({latest}). "
            "Use delete-nonlatest-duplicate-revisions for it."
        )
    sql = f"""
SELECT ps.archive_checksum || ' ' || encode(psa.data, 'hex')
FROM published_sources ps
JOIN published_sources_archives psa ON psa.checksum = ps.archive_checksum
WHERE ps.package_id = {quote(package_id)}
  AND ps.version = {quote(version)}
  AND ps.revision = {revision};
"""
    row = psql(sql).strip()
    if not row or " " not in row:
        raise SystemExit(f"no source archive for {package_id} {version}@{revision}")
    checksum, hex_data = row.split(" ", 1)
    return checksum, bytes.fromhex(hex_data), latest


def repack(source_dir: Path, destination: Path) -> None:
    files = [path for path in source_dir.iterdir() if path.is_file()]
    with zipfile.ZipFile(destination, "w", compression=zipfile.ZIP_DEFLATED) as archive:
        for path in sorted(files, key=lambda item: item.name):
            archive.write(path, arcname=path.name)


def write_back(package_id: str, version: str, revision: int, old_checksum: str, new_checksum: str, payload: bytes) -> None:
    tracking_id = str(uuid.uuid4())
    hex_data = payload.hex()
    sql = f"""
BEGIN;
INSERT INTO published_sources_archives (checksum, data)
VALUES ({quote(new_checksum)}, decode({quote(hex_data)}, 'hex'))
ON CONFLICT (checksum) DO NOTHING;
UPDATE published_sources
SET archive_checksum = {quote(new_checksum)}
WHERE package_id = {quote(package_id)}
  AND version = {quote(version)}
  AND revision = {revision}
  AND archive_checksum = {quote(old_checksum)};
INSERT INTO sources_update_tracking (
    id, package_id, version, revision, old_checksum, new_checksum, performed_by, performed_at
)
SELECT {quote(tracking_id)}, {quote(package_id)}, {quote(version)}, {revision},
       {quote(old_checksum)}, {quote(new_checksum)}, {quote(PERFORMED_BY)}, now()
WHERE EXISTS (
    SELECT 1 FROM published_sources
    WHERE package_id = {quote(package_id)}
      AND version = {quote(version)}
      AND revision = {revision}
      AND archive_checksum = {quote(new_checksum)}
);
COMMIT;
"""
    with tempfile.NamedTemporaryFile("w", suffix=".sql", delete=False, encoding="utf-8", newline="\n") as handle:
        handle.write(sql)
        sql_path = Path(handle.name)
    try:
        psql_file(sql_path)
    finally:
        sql_path.unlink(missing_ok=True)


def replace_one(package_id: str, version: str, revision: int, work_dir: Path) -> None:
    old_checksum, payload, latest = fetch_archive(package_id, version, revision)
    label = f"{package_id}-{version}@{revision}"
    extracted = work_dir / "extracted" / label
    if extracted.exists():
        shutil.rmtree(extracted)
    extracted.mkdir(parents=True)
    archive_path = work_dir / "original" / f"{label}.zip"
    archive_path.parent.mkdir(parents=True, exist_ok=True)
    archive_path.write_bytes(payload)
    with zipfile.ZipFile(archive_path) as archive:
        archive.extractall(extracted)
    before = sorted(path.name for path in extracted.iterdir() if path.is_file())
    actions = fix_folder(extracted)
    after = sorted(path.name for path in extracted.iterdir() if path.is_file())
    if before != after:
        raise SystemExit(f"{label}: the fixer changed the file list ({before} -> {after})")
    fixed_zip = work_dir / "fixed" / f"{label}.zip"
    fixed_zip.parent.mkdir(parents=True, exist_ok=True)
    repack(extracted, fixed_zip)
    new_payload = fixed_zip.read_bytes()
    new_checksum = hashlib.sha512(new_payload).hexdigest()
    if not actions:
        print(f"{label}: no source change (latest revision {latest})")
        return
    if new_checksum == old_checksum:
        print(f"{label}: archive bytes unchanged")
        return
    write_back(package_id, version, revision, old_checksum, new_checksum, new_payload)
    print(f"{label}: replaced archive {old_checksum[:12]} -> {new_checksum[:12]} ({len(actions)} edit(s))")
    for action in actions:
        print(f"  {action['action']} {action['file'].name} {action['method'].upper()} {action['operation_path']}")


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--package", required=True)
    parser.add_argument("--version", required=True)
    parser.add_argument("--revision", required=True, type=int)
    parser.add_argument("--work-dir", type=Path, default=Path("duplicate-operation-repairs") / "sources")
    args = parser.parse_args()
    for name in ("PGHOST", "PGPORT", "PGDATABASE", "PGUSER", "PGPASSWORD"):
        if not os.environ.get(name):
            raise SystemExit(f"{name} is not set")
    replace_one(args.package, args.version, args.revision, args.work_dir)


if __name__ == "__main__":
    main()
