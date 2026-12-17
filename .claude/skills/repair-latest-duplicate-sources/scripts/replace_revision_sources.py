#!/usr/bin/env python3
"""Replace the source archive of one or more latest published revisions.

Two transport modes are supported:
- http (preferred, default when --url or APIHUB_URL is set): uses the APIHub
  Admin HTTP API (the same endpoints as apihub-bulk-src-fix). Validates the
  repacked ZIP against buildConfig, inserts a new blob by SHA-512 checksum
  (in Postgres or MinIO), points only this revision at it, and writes
  sources_update_tracking. Supports api-key or X-Personal-Access-Token.
- db (--mode db): reads and writes directly through psql using PGHOST, PGPORT,
  PGDATABASE, PGUSER, PGPASSWORD. Inserts a new blob only when absent, updates
  only this revision, and writes sources_update_tracking.

All file paths inside the ZIP (including nested directories) are preserved.
Original archives are kept in <work-dir>/original/ for rollback.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import urllib.error
import urllib.parse
import urllib.request
import uuid
import zipfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from fix_duplicate_operations import fix_folder

PERFORMED_BY = "duplicate-operation-repair"
ID_LINE = re.compile(r"^\s*([A-Za-z][A-Za-z0-9._-]*)\s+([^\s@]+)@(\d+)\b")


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


def safe_label(package_id: str, version: str, revision: int) -> str:
    raw = f"{package_id}-{version}@{revision}"
    return re.sub(r"[^A-Za-z0-9._@-]+", "_", raw)


def list_relative_files(root: Path) -> list[str]:
    return sorted(
        path.relative_to(root).as_posix()
        for path in root.rglob("*")
        if path.is_file()
    )


def extract_with_map(archive_path: Path, extracted: Path) -> dict[str, str]:
    """Extract archive_path into extracted and return {disk_rel_posix: original_zip_name}.

    On Windows, zipfile.extract() replaces characters illegal in NTFS paths
    (such as ':') with '_'. Recording each original entry name lets repack()
    restore exact archive paths so ValidatePublishSources accepts the ZIP.
    """
    disk_to_zip: dict[str, str] = {}
    with zipfile.ZipFile(archive_path) as archive:
        for info in archive.infolist():
            if info.is_dir():
                continue
            target_path = Path(archive.extract(info, extracted))
            disk_rel = target_path.relative_to(extracted).as_posix()
            if disk_rel in disk_to_zip and disk_to_zip[disk_rel] != info.filename:
                raise SystemExit(
                    f"{archive_path.name}: filesystem path collision for "
                    f"{disk_to_zip[disk_rel]!r} and {info.filename!r}"
                )
            disk_to_zip[disk_rel] = info.filename
    return disk_to_zip


def repack(source_dir: Path, destination: Path, disk_to_zip: dict[str, str] | None = None) -> None:
    files = sorted(
        (path for path in source_dir.rglob("*") if path.is_file()),
        key=lambda item: item.relative_to(source_dir).as_posix(),
    )
    with zipfile.ZipFile(destination, "w", compression=zipfile.ZIP_DEFLATED) as archive:
        for path in files:
            disk_rel = path.relative_to(source_dir).as_posix()
            arcname = disk_to_zip.get(disk_rel, disk_rel) if disk_to_zip else disk_rel
            archive.write(path, arcname=arcname)


def parse_ids_file(path: Path) -> list[tuple[str, str, int]]:
    items: list[tuple[str, str, int]] = []
    seen: set[tuple[str, str, int]] = set()
    for line_no, line in enumerate(path.read_text(encoding="utf-8-sig").splitlines(), start=1):
        stripped = line.strip()
        if not stripped or stripped.startswith("#"):
            continue
        match = ID_LINE.match(stripped)
        if not match:
            raise SystemExit(f"{path}:{line_no}: expected '<packageId> <version>@<revision>', got: {stripped}")
        item = (match.group(1), match.group(2), int(match.group(3)))
        if item not in seen:
            seen.add(item)
            items.append(item)
    if not items:
        raise SystemExit(f"{path}: no revisions found")
    return items


class HttpClient:
    def __init__(self, base_url: str, *, api_key: str | None = None, pat: str | None = None) -> None:
        self.base_url = base_url.rstrip("/")
        self.headers: dict[str, str] = {}
        if api_key:
            self.headers["api-key"] = api_key
        elif pat:
            self.headers["X-Personal-Access-Token"] = pat
        else:
            raise SystemExit("HTTP mode requires --api-key (APIHUB_API_KEY) or --pat (APIHUB_PAT)")

    def _request(self, method: str, path: str, body: bytes | None = None, extra_headers: dict[str, str] | None = None) -> bytes:
        headers = dict(self.headers)
        if extra_headers:
            headers.update(extra_headers)
        req = urllib.request.Request(self.base_url + path, data=body, headers=headers, method=method)
        try:
            with urllib.request.urlopen(req, timeout=300) as resp:
                return resp.read()
        except urllib.error.HTTPError as exc:
            detail = exc.read().decode("utf-8", errors="replace")
            raise SystemExit(f"{method} {path}: HTTP {exc.code}: {detail}") from exc
        except urllib.error.URLError as exc:
            raise SystemExit(f"{method} {path}: {exc.reason}") from exc

    def fetch_archive(self, package_id: str, version: str, revision: int) -> tuple[str, bytes, int]:
        pkg_enc = urllib.parse.quote(package_id, safe="")
        ver_enc = urllib.parse.quote(version, safe="")
        meta_bytes = self._request("GET", f"/api/v3/packages/{pkg_enc}/versions/{ver_enc}")
        meta = json.loads(meta_bytes.decode("utf-8"))
        latest_ver = str(meta.get("version") or "")
        if "@" not in latest_ver:
            raise SystemExit(f"{package_id} {version}: unexpected version payload: {latest_ver}")
        latest = int(latest_ver.rsplit("@", 1)[1])
        if revision != latest:
            raise SystemExit(
                f"{package_id} {version}@{revision} is not the latest revision ({latest}). "
                "Use delete-nonlatest-duplicate-revisions for it."
            )
        ver_rev_enc = urllib.parse.quote(f"{version}@{revision}", safe="")
        payload = self._request(
            "GET",
            f"/api/v2/packages/{pkg_enc}/versions/{ver_rev_enc}/sources",
            extra_headers={"Accept": "application/octet-stream"},
        )
        old_checksum = hashlib.sha512(payload).hexdigest()
        return old_checksum, payload, latest

    def write_back(self, package_id: str, version: str, revision: int, _old_checksum: str, _new_checksum: str, payload: bytes) -> None:
        pkg_enc = urllib.parse.quote(package_id, safe="")
        ver_rev_enc = urllib.parse.quote(f"{version}@{revision}", safe="")
        self._request(
            "PUT",
            f"/api/v2/admin/packages/{pkg_enc}/versions/{ver_rev_enc}/sources",
            body=payload,
            extra_headers={"Content-Type": "application/zip"},
        )


class DbClient:
    def __init__(self) -> None:
        for name in ("PGHOST", "PGPORT", "PGDATABASE", "PGUSER", "PGPASSWORD"):
            if not os.environ.get(name):
                raise SystemExit(f"{name} is not set")

    def fetch_archive(self, package_id: str, version: str, revision: int) -> tuple[str, bytes, int]:
        sql = f"""
SELECT COALESCE(max(revision), 0)
FROM published_version
WHERE package_id = {quote(package_id)}
  AND version = {quote(version)}
  AND deleted_at IS NULL;
"""
        latest = int(psql(sql).strip() or "0")
        if latest == 0:
            raise SystemExit(f"{package_id} {version} has no live published revision")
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
            raise SystemExit(f"no source archive in Postgres for {package_id} {version}@{revision}")
        checksum, hex_data = row.split(" ", 1)
        return checksum, bytes.fromhex(hex_data), latest

    def write_back(self, package_id: str, version: str, revision: int, old_checksum: str, new_checksum: str, payload: bytes) -> None:
        tracking_id = str(uuid.uuid4())
        hex_data = payload.hex()
        # Use WHERE NOT EXISTS rather than ON CONFLICT so writes succeed even on
        # databases where a unique index on published_sources_archives(checksum) is absent.
        sql = f"""
BEGIN;
INSERT INTO published_sources_archives (checksum, data)
SELECT {quote(new_checksum)}, decode({quote(hex_data)}, 'hex')
WHERE NOT EXISTS (
    SELECT 1 FROM published_sources_archives WHERE checksum = {quote(new_checksum)}
);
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


def replace_one(
    client: HttpClient | DbClient,
    package_id: str,
    version: str,
    revision: int,
    work_dir: Path,
    *,
    dry_run: bool = False,
) -> int:
    old_checksum, payload, latest = client.fetch_archive(package_id, version, revision)
    label = safe_label(package_id, version, revision)
    extracted = work_dir / "extracted" / label
    if extracted.exists():
        shutil.rmtree(extracted)
    extracted.mkdir(parents=True)
    archive_path = work_dir / "original" / f"{label}.zip"
    archive_path.parent.mkdir(parents=True, exist_ok=True)
    archive_path.write_bytes(payload)
    disk_to_zip = extract_with_map(archive_path, extracted)
    before = list_relative_files(extracted)
    actions = fix_folder(extracted, dry_run=dry_run)
    if not actions:
        print(f"{label}: no source change (latest revision {latest})")
        return 0
    if dry_run:
        print(f"[dry-run] {label}: would apply {len(actions)} edit(s) (latest revision {latest})")
        for action in actions:
            print(
                f"  {action['action']} ({action['reason']}) {action['rel_path']} "
                f"{action['method'].upper()} {action['operation_path']}"
            )
        return len(actions)
    after = list_relative_files(extracted)
    if before != after:
        raise SystemExit(f"{label}: the fixer changed the file list ({before} -> {after})")
    fixed_zip = work_dir / "fixed" / f"{label}.zip"
    fixed_zip.parent.mkdir(parents=True, exist_ok=True)
    repack(extracted, fixed_zip, disk_to_zip)
    new_payload = fixed_zip.read_bytes()
    new_checksum = hashlib.sha512(new_payload).hexdigest()
    if new_checksum == old_checksum:
        print(f"{label}: archive bytes unchanged")
        return 0
    client.write_back(package_id, version, revision, old_checksum, new_checksum, new_payload)
    print(f"{label}: replaced archive {old_checksum[:12]} -> {new_checksum[:12]} ({len(actions)} edit(s))")
    for action in actions:
        print(
            f"  {action['action']} ({action['reason']}) {action['rel_path']} "
            f"{action['method'].upper()} {action['operation_path']}"
        )
    return len(actions)


def self_test() -> None:
    tmp = Path(tempfile.mkdtemp())
    try:
        src = tmp / "src"
        (src / "sub" / "v1").mkdir(parents=True)
        (src / "root.yaml").write_text("a: 1\n", encoding="utf-8")
        (src / "sub" / "v1" / "spec.json").write_text("{}\n", encoding="utf-8")
        zpath = tmp / "out.zip"
        repack(src, zpath)
        with zipfile.ZipFile(zpath) as zf:
            names = sorted(zf.namelist())
        if names != ["root.yaml", "sub/v1/spec.json"]:
            raise SystemExit(f"self-test repack nested paths failed: {names}")

        ids_file = tmp / "ids.txt"
        ids_file.write_text(
            "# comment\n"
            "ADTL.ADTL-BSS.AE 2024.4@2 latest=2\n"
            "NC.NRM.CNECA.eca v2026.3.0@6\n",
            encoding="utf-8",
        )
        parsed = parse_ids_file(ids_file)
        if parsed != [("ADTL.ADTL-BSS.AE", "2024.4", 2), ("NC.NRM.CNECA.eca", "v2026.3.0", 6)]:
            raise SystemExit(f"self-test parse_ids_file failed: {parsed}")
        print("self-test ok")
    finally:
        shutil.rmtree(tmp, ignore_errors=True)


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--package", help="Single package id")
    parser.add_argument("--version", help="Single version (without @revision)")
    parser.add_argument("--revision", type=int, help="Single revision number")
    parser.add_argument("--ids", type=Path, help="File with '<packageId> <version>@<revision>' lines (e.g. skipped-latest.txt)")
    parser.add_argument("--mode", choices=("auto", "http", "db"), default="auto")
    parser.add_argument("--url", default=os.environ.get("APIHUB_URL"), help="APIHub base URL (or APIHUB_URL env)")
    parser.add_argument("--api-key", default=os.environ.get("APIHUB_API_KEY"), help="APIHub api-key header (or APIHUB_API_KEY env)")
    parser.add_argument("--pat", default=os.environ.get("APIHUB_PAT"), help="APIHub X-Personal-Access-Token (or APIHUB_PAT env)")
    parser.add_argument("--work-dir", type=Path, default=Path("duplicate-operation-repairs") / "sources")
    parser.add_argument("--dry-run", action="store_true", help="Download and plan edits without writing back")
    parser.add_argument("--self-test", action="store_true")
    args = parser.parse_args()

    if args.self_test:
        self_test()
        return

    targets: list[tuple[str, str, int]]
    if args.ids is not None:
        targets = parse_ids_file(args.ids)
    elif args.package and args.version and args.revision is not None:
        targets = [(args.package, args.version, args.revision)]
    else:
        raise SystemExit("provide either --ids <file> or --package, --version, and --revision")

    mode = args.mode
    if mode == "auto":
        mode = "http" if args.url else "db"

    client: HttpClient | DbClient
    if mode == "http":
        if not args.url:
            raise SystemExit("HTTP mode requires --url or APIHUB_URL")
        client = HttpClient(args.url, api_key=args.api_key, pat=args.pat)
    else:
        client = DbClient()

    total_edits = 0
    for package_id, version, revision in targets:
        total_edits += replace_one(client, package_id, version, revision, args.work_dir, dry_run=args.dry_run)
    print(f"done: targets={len(targets)} total_edits={total_edits} mode={mode} dry_run={args.dry_run}")


if __name__ == "__main__":
    try:
        main()
    except BrokenPipeError:
        sys.exit(0)
