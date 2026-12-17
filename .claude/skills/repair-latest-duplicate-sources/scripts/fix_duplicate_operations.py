#!/usr/bin/env python3
"""Clear duplicate REST operation ids inside one published revision folder.

Two documents that claim the same operation id are a release-blocking error when
they disagree. When only x-api-kind differs (BWC flag), both copies are kept and
the winner's kind is stamped onto the losing operation. Any other disagreement
(audience, operation body, local $ref targets, security/securitySchemes, or spec
version) drops the operation from every document except the winner. Identical
copies are left alone because the builder accepts them.

Intra-document duplicates (two paths in one document deriving the same
normalized operation id) keep the lexicographically smallest raw path and drop
the others.

The winner across documents is the document with the smallest (slug, rel_path).
Relative file paths stay unchanged so the stored build config accepts the
archive. Supports recursive subdirectories, OpenAPI 3.x, and Swagger 2.0.
"""

from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path
from urllib.parse import urlparse

import yaml

_BASE_YAML_LOADER = getattr(yaml, "CSafeLoader", yaml.SafeLoader)


class _YamlLoader(_BASE_YAML_LOADER):
    """YAML loader matching js-yaml (YAML 1.2) for unquoted '=' scalars."""


_YamlLoader.add_constructor(
    "tag:yaml.org,2002:value",
    lambda loader, node: loader.construct_scalar(node),
)

YAML_LOADER = _YamlLoader
YAML_DUMPER = getattr(yaml, "CSafeDumper", yaml.SafeDumper)

HTTP_METHODS = ("get", "put", "post", "delete", "options", "head", "patch", "trace")
KIND_VALUES = {"bwc", "no-bwc", "experimental"}
PATH_PARAM_RE = re.compile(r"\{[^}]+\}")
MULTI_SLASH_RE = re.compile(r"/+")


def document_slug(path: Path) -> str:
    return path.stem


def load_document(path: Path):
    text = path.read_text(encoding="utf-8-sig")
    if path.suffix.lower() == ".json":
        return json.loads(text), "json", text
    return yaml.load(text, Loader=YAML_LOADER), "yaml", text


def dump_json(document) -> str:
    return json.dumps(document, indent=2, ensure_ascii=False) + "\n"


def dump_yaml(document) -> str:
    return yaml.dump(document, Dumper=YAML_DUMPER, sort_keys=False, allow_unicode=True)


def base_path_from_servers(servers) -> str:
    if not isinstance(servers, list) or not servers or not isinstance(servers[0], dict):
        return ""
    server_url = servers[0].get("url") or ""
    if not isinstance(server_url, str) or not server_url:
        return ""
    variables = servers[0].get("variables") or {}
    if isinstance(variables, dict):
        for name, spec in variables.items():
            default = ""
            if isinstance(spec, dict):
                default = str(spec.get("default") or "")
            server_url = server_url.replace("{" + name + "}", default)
    candidate = (
        server_url
        if "://" in server_url
        else "https://localhost" + (server_url if server_url.startswith("/") else "/" + server_url)
    )
    parsed = urlparse(candidate)
    # Match WHATWG `new URL(serverUrl, 'https://localhost')` in api-diff:
    # invalid host/port (e.g. `http://<ip_address>:<port_no>/...`) falls back to "".
    host = parsed.hostname or ""
    if any(ch in parsed.netloc for ch in "<>{} \t\r\n"):
        return ""
    try:
        _ = parsed.port
    except ValueError:
        return ""
    if not host:
        return ""
    pathname = parsed.path or ""
    if len(pathname) > 1 and pathname.endswith("/"):
        pathname = pathname[:-1]
    if pathname == "/":
        return ""
    return pathname


def base_path_for_operation(document: dict, path_item: dict, operation: dict) -> str:
    if document.get("swagger"):
        raw = document.get("basePath") or ""
        if not isinstance(raw, str) or not raw:
            return ""
        if len(raw) > 1 and raw.endswith("/"):
            raw = raw[:-1]
        return "" if raw == "/" else raw
    for holder in (operation, path_item, document):
        servers = holder.get("servers") if isinstance(holder, dict) else None
        if isinstance(servers, list) and servers:
            return base_path_from_servers(servers)
    return ""


def normalize_rest_path(prefix: str, operation_path: str) -> str:
    full = (prefix or "") + (operation_path or "")
    normalized = PATH_PARAM_RE.sub("{*}", full)
    normalized = MULTI_SLASH_RE.sub("/", normalized)
    if len(normalized) > 1 and normalized.endswith("/"):
        normalized = normalized[:-1]
    return normalized or "/"


def normalize_kind(value) -> str | None:
    if not isinstance(value, str):
        return None
    candidate = value.strip().lower()
    if candidate in KIND_VALUES:
        return candidate
    return None


def effective_kind(operation: dict, document: dict) -> str:
    for holder in (operation, document.get("info") if isinstance(document.get("info"), dict) else {}):
        kind = normalize_kind(holder.get("x-api-kind")) if isinstance(holder, dict) else None
        if kind:
            return kind
    return "bwc"


def effective_audience(document: dict) -> str:
    info = document.get("info")
    if not isinstance(info, dict) or "x-api-audience" not in info:
        return "external"
    raw = info.get("x-api-audience")
    if raw in ("internal", "external"):
        return raw
    return "unknown"


def collect_local_refs(node, found: set[str]) -> None:
    if isinstance(node, dict):
        ref = node.get("$ref")
        if isinstance(ref, str) and ref.startswith("#/"):
            found.add(ref)
        for value in node.values():
            collect_local_refs(value, found)
    elif isinstance(node, list):
        for value in node:
            collect_local_refs(value, found)


def resolve_pointer(document: dict, ref: str):
    parts = [part.replace("~1", "/").replace("~0", "~") for part in ref[2:].split("/")]
    current = document
    for part in parts:
        if isinstance(current, dict) and part in current:
            current = current[part]
        else:
            return None
    return current


def ref_closure(document: dict, operation: dict) -> dict:
    pending: set[str] = set()
    collect_local_refs(operation, pending)
    seen: set[str] = set()
    closure = {}
    while pending:
        ref = pending.pop()
        if ref in seen:
            continue
        seen.add(ref)
        body = resolve_pointer(document, ref)
        closure[ref] = body
        more: set[str] = set()
        collect_local_refs(body, more)
        pending |= more - seen
    return closure


def security_fingerprint(document: dict, operation: dict) -> dict:
    if "security" in operation:
        sec = operation.get("security")
    else:
        sec = document.get("security")
    scheme_names: set[str] = set()
    if isinstance(sec, list):
        for req in sec:
            if isinstance(req, dict):
                scheme_names.update(req.keys())
    schemes_holder = {}
    if document.get("swagger"):
        raw_holder = document.get("securityDefinitions")
        if isinstance(raw_holder, dict):
            schemes_holder = raw_holder
    else:
        components = document.get("components")
        if isinstance(components, dict) and isinstance(components.get("securitySchemes"), dict):
            schemes_holder = components["securitySchemes"]
    referenced_schemes = {name: schemes_holder.get(name) for name in sorted(scheme_names)}
    return {"security": sec, "schemes": referenced_schemes}


def spec_version(document: dict) -> str:
    if isinstance(document.get("openapi"), str):
        return "openapi:" + document["openapi"]
    if isinstance(document.get("swagger"), str):
        return "swagger:" + document["swagger"]
    return ""


def fingerprint(document: dict, operation: dict) -> str:
    # Exclude x-api-kind from the operation body so kind-only conflicts are
    # handled with set-api-kind even when x-api-kind is declared on the operation.
    op_copy = {k: v for k, v in operation.items() if k != "x-api-kind"}
    payload = {
        "operation": op_copy,
        "refs": ref_closure(document, op_copy),
        "security": security_fingerprint(document, op_copy),
        "spec_version": spec_version(document),
    }
    return json.dumps(payload, sort_keys=True, default=str, ensure_ascii=False)


def iter_operations(document: dict):
    paths = document.get("paths") if isinstance(document, dict) else None
    if not isinstance(paths, dict):
        return
    for op_path, path_item in paths.items():
        if not isinstance(op_path, str) or not isinstance(path_item, dict):
            continue
        for method in HTTP_METHODS:
            operation = path_item.get(method)
            if isinstance(operation, dict):
                prefix = base_path_for_operation(document, path_item, operation)
                yield op_path, method, operation, prefix


def plan_fixes(folder: Path) -> list[dict]:
    documents = []
    for path in sorted(folder.rglob("*"), key=lambda item: item.relative_to(folder).as_posix()):
        if not path.is_file() or path.suffix.lower() not in {".yaml", ".yml", ".json"}:
            continue
        document, encoding, _text = load_document(path)
        if not isinstance(document, dict) or not isinstance(document.get("paths"), dict):
            continue
        rel_path = path.relative_to(folder).as_posix()
        documents.append((path, rel_path, document_slug(path), document, encoding))

    claims: dict[tuple[str, str], list[dict]] = {}
    for path, rel_path, slug, document, encoding in documents:
        for operation_path, method, operation, prefix in iter_operations(document):
            key = (normalize_rest_path(prefix, operation_path), method)
            claims.setdefault(key, []).append({
                "path": path,
                "rel_path": rel_path,
                "slug": slug,
                "doc_key": (slug, rel_path),
                "encoding": encoding,
                "document": document,
                "operation_path": operation_path,
                "method": method,
                "operation": operation,
                "kind": effective_kind(operation, document),
                "audience": effective_audience(document),
                "fingerprint": fingerprint(document, operation),
            })

    actions: list[dict] = []
    for key, group in claims.items():
        op_id = f"{key[0]} {key[1]}"
        # 1. Resolve intra-document duplicates first (same doc_key claiming one id twice).
        by_doc: dict[tuple[str, str], list[dict]] = {}
        for item in group:
            by_doc.setdefault(item["doc_key"], []).append(item)

        survivors: list[dict] = []
        for doc_key, doc_items in by_doc.items():
            doc_items_sorted = sorted(doc_items, key=lambda item: item["operation_path"])
            keeper = doc_items_sorted[0]
            survivors.append(keeper)
            for dup in doc_items_sorted[1:]:
                actions.append({
                    "action": "remove-operation",
                    "reason": "intra-document-duplicate",
                    "file": dup["path"],
                    "rel_path": dup["rel_path"],
                    "encoding": dup["encoding"],
                    "operation_path": dup["operation_path"],
                    "method": dup["method"],
                    "slug": dup["slug"],
                    "winner": f"{keeper['rel_path']} ({keeper['operation_path']})",
                    "kind": keeper["kind"],
                    "operation_id": op_id,
                })

        if len(survivors) < 2:
            continue

        # 2. Resolve cross-document duplicates across surviving per-document claims.
        survivors.sort(key=lambda item: item["doc_key"])
        winner = survivors[0]
        all_same_body = all(item["fingerprint"] == winner["fingerprint"] for item in survivors[1:])
        all_same_audience = all(item["audience"] == winner["audience"] for item in survivors[1:])
        all_same_kind = all(item["kind"] == winner["kind"] for item in survivors[1:])
        op_kinds = {item["operation"].get("x-api-kind") for item in survivors}
        # apiDiff compares operation-level x-api-kind literally, so stamping it only on
        # losers while the winner inherits from info.x-api-kind creates a content diff.
        if all_same_body and all_same_audience:
            if all_same_kind and len(op_kinds) == 1:
                continue
            for item in survivors:
                if item["operation"].get("x-api-kind") != winner["kind"]:
                    actions.append({
                        "action": "set-api-kind",
                        "reason": "api-kind-mismatch",
                        "file": item["path"],
                        "rel_path": item["rel_path"],
                        "encoding": item["encoding"],
                        "operation_path": item["operation_path"],
                        "method": item["method"],
                        "slug": item["slug"],
                        "winner": winner["rel_path"],
                        "kind": winner["kind"],
                        "operation_id": op_id,
                    })
            continue

        for item in survivors[1:]:
            same_body = item["fingerprint"] == winner["fingerprint"]
            same_audience = item["audience"] == winner["audience"]
            same_kind = item["kind"] == winner["kind"]
            same_op_kind = item["operation"].get("x-api-kind") == winner["operation"].get("x-api-kind")
            # Identical claims are legal; the builder accepts them.
            if same_body and same_audience and same_kind and same_op_kind:
                continue
            if same_body and same_audience:
                action_type = "set-api-kind"
                reason = "api-kind-mismatch"
            else:
                action_type = "remove-operation"
                reason = "audience-mismatch" if not same_audience else "content-mismatch"
            actions.append({
                "action": action_type,
                "reason": reason,
                "file": item["path"],
                "rel_path": item["rel_path"],
                "encoding": item["encoding"],
                "operation_path": item["operation_path"],
                "method": item["method"],
                "slug": item["slug"],
                "winner": winner["rel_path"],
                "kind": winner["kind"],
                "operation_id": op_id,
            })
    return actions


def line_indent(line: str) -> int:
    return len(line) - len(line.lstrip(" "))


def block_end(lines: list[str], start: int, indent: int) -> int:
    end = start + 1
    while end < len(lines):
        raw = lines[end]
        if raw.strip() == "" or raw.lstrip().startswith("#"):
            end += 1
            continue
        if line_indent(raw) <= indent:
            break
        end += 1
    return end


def matches_yaml_key(stripped: str, key: str) -> bool:
    return stripped in (f"{key}:", f'"{key}":', f"'{key}':")


def find_method(lines: list[str], operation_path: str, method: str) -> tuple[int, int] | None:
    in_paths = False
    paths_indent: int | None = None
    path_at: int | None = None
    path_indent: int | None = None
    for index, line in enumerate(lines):
        stripped = line.strip()
        if not stripped or stripped.startswith("#"):
            continue
        indent = line_indent(line)
        if not in_paths:
            if stripped == "paths:":
                in_paths = True
                paths_indent = indent
            continue
        if paths_indent is not None and indent <= paths_indent:
            in_paths = False
            path_at = None
            path_indent = None
            continue
        if path_at is None:
            if matches_yaml_key(stripped, operation_path):
                path_at = index
                path_indent = indent
            continue
        if path_indent is not None and indent <= path_indent:
            if matches_yaml_key(stripped, operation_path):
                path_at = index
                path_indent = indent
                continue
            path_at = None
            path_indent = None
            continue
        if matches_yaml_key(stripped, method):
            return index, indent
    return None


def detect_child_indent(lines: list[str], start: int, end: int, parent_indent: int) -> int:
    for raw in lines[start:end]:
        stripped = raw.strip()
        if not stripped or stripped.startswith("#"):
            continue
        indent = line_indent(raw)
        if indent > parent_indent:
            return indent
    return parent_indent + 2


def drop_empty_paths(lines: list[str]) -> list[str]:
    """Remove any path key under paths: whose block no longer contains an HTTP method."""
    result: list[str] = []
    index = 0
    in_paths = False
    paths_indent: int | None = None
    path_key_indent: int | None = None
    while index < len(lines):
        line = lines[index]
        stripped = line.strip()
        indent = line_indent(line)
        if stripped == "paths:":
            in_paths = True
            paths_indent = indent
            path_key_indent = None
            result.append(line)
            index += 1
            continue
        if in_paths and stripped and not stripped.startswith("#") and paths_indent is not None and indent <= paths_indent:
            in_paths = False
            paths_indent = None
            path_key_indent = None
        if in_paths and stripped and not stripped.startswith("#"):
            if path_key_indent is None and paths_indent is not None and indent > paths_indent:
                path_key_indent = indent
            if path_key_indent is not None and indent == path_key_indent and stripped.endswith(":"):
                end = block_end(lines, index, indent)
                method_indent = detect_child_indent(lines, index + 1, end, indent)
                has_method = any(
                    line_indent(sub) == method_indent
                    and any(matches_yaml_key(sub.strip(), m) for m in HTTP_METHODS)
                    for sub in lines[index + 1:end]
                    if sub.strip() and not sub.strip().startswith("#")
                )
                if not has_method:
                    index = end
                    continue
        result.append(line)
        index += 1
    return result


def apply_yaml_structured(path: Path, file_actions: list[dict]) -> None:
    document = yaml.load(path.read_text(encoding="utf-8-sig"), Loader=YAML_LOADER)
    for action in file_actions:
        path_item = document["paths"][action["operation_path"]]
        if action["action"] == "remove-operation":
            path_item.pop(action["method"], None)
            if not any(method in path_item for method in HTTP_METHODS):
                document["paths"].pop(action["operation_path"], None)
        else:
            path_item[action["method"]]["x-api-kind"] = action["kind"]
    path.write_text(dump_yaml(document), encoding="utf-8", newline="\n")


def apply_yaml(path: Path, file_actions: list[dict]) -> None:
    text = path.read_text(encoding="utf-8-sig")
    newline = "\r\n" if "\r\n" in text else "\n"
    lines = text.splitlines(keepends=True)
    edits = []
    for action in file_actions:
        found = find_method(lines, action["operation_path"], action["method"])
        if found is None:
            # Flow-style or unusual YAML: fall back cleanly to structured YAML edit.
            apply_yaml_structured(path, file_actions)
            return
        method_at, method_indent = found
        method_end = block_end(lines, method_at, method_indent)
        if action["action"] == "remove-operation":
            edits.append((method_at, method_end, []))
        else:
            child_indent = detect_child_indent(lines, method_at + 1, method_end, method_indent)
            kind_line = " " * child_indent + "x-api-kind: " + action["kind"] + newline
            replaced = False
            body = lines[method_at + 1:method_end]
            new_body = []
            for body_line in body:
                if line_indent(body_line) == child_indent and body_line.strip().startswith("x-api-kind:"):
                    new_body.append(kind_line)
                    replaced = True
                else:
                    new_body.append(body_line)
            if not replaced:
                new_body.insert(0, kind_line)
            edits.append((method_at + 1, method_end, new_body))
    for start, end, new_lines in sorted(edits, key=lambda item: item[0], reverse=True):
        lines[start:end] = new_lines
    lines = drop_empty_paths(lines)
    path.write_text("".join(lines), encoding="utf-8", newline="")


def apply_json(path: Path, file_actions: list[dict]) -> None:
    document = json.loads(path.read_text(encoding="utf-8-sig"))
    for action in file_actions:
        path_item = document["paths"][action["operation_path"]]
        if action["action"] == "remove-operation":
            path_item.pop(action["method"], None)
            if not any(method in path_item for method in HTTP_METHODS):
                document["paths"].pop(action["operation_path"], None)
        else:
            path_item[action["method"]]["x-api-kind"] = action["kind"]
    path.write_text(dump_json(document), encoding="utf-8", newline="\n")


def apply_actions(actions: list[dict]) -> None:
    by_file: dict[Path, list[dict]] = {}
    for action in actions:
        by_file.setdefault(action["file"], []).append(action)
    for path, file_actions in by_file.items():
        encoding = file_actions[0]["encoding"]
        if encoding == "json":
            apply_json(path, file_actions)
        else:
            apply_yaml(path, file_actions)


def fix_folder(folder: Path, *, dry_run: bool = False) -> list[dict]:
    actions = plan_fixes(folder)
    if not dry_run and actions:
        apply_actions(actions)
    return actions


def self_test() -> None:
    import tempfile

    # 1. Pure x-api-kind conflict (doc-level and op-level) with quoted YAML path
    folder = Path(tempfile.mkdtemp())
    (folder / "alpha.yaml").write_text(
        "openapi: 3.0.1\ninfo:\n  title: Alpha\n  version: '1'\npaths:\n  '/orders':\n    post:\n      x-api-kind: bwc\n      summary: Create\n",
        encoding="utf-8",
    )
    (folder / "beta.yaml").write_text(
        "openapi: 3.0.1\ninfo:\n  title: Beta\n  version: '1'\npaths:\n  \"/orders\":\n    post:\n      x-api-kind: no-bwc\n      summary: Create\n",
        encoding="utf-8",
    )
    dry_actions = fix_folder(folder, dry_run=True)
    if len(dry_actions) != 1 or dry_actions[0]["action"] != "set-api-kind":
        raise SystemExit(f"self-test dry-run failed: {dry_actions}")
    if "x-api-kind: no-bwc" not in (folder / "beta.yaml").read_text(encoding="utf-8"):
        raise SystemExit("self-test dry-run mutated beta.yaml")
    actions = fix_folder(folder)
    if len(actions) != 1 or actions[0]["action"] != "set-api-kind" or actions[0]["kind"] != "bwc":
        raise SystemExit(f"self-test kind alignment failed: {actions}")
    if "x-api-kind: bwc" not in (folder / "beta.yaml").read_text(encoding="utf-8"):
        raise SystemExit("self-test did not update op-level x-api-kind")

    # 1b. Info-level x-api-kind mismatch stamps BOTH winner and loser operations so apiDiff sees zero content diff
    info_kind = Path(tempfile.mkdtemp())
    (info_kind / "alpha.yaml").write_text(
        "openapi: 3.0.1\ninfo:\n  title: Alpha\n  x-api-kind: no-BWC\npaths:\n  /orders:\n    post:\n      summary: Create\n",
        encoding="utf-8",
    )
    (info_kind / "beta.yaml").write_text(
        "openapi: 3.0.1\ninfo:\n  title: Beta\n  x-api-kind: BWC\npaths:\n  /orders:\n    post:\n      summary: Create\n",
        encoding="utf-8",
    )
    ik_actions = fix_folder(info_kind)
    if len(ik_actions) != 2 or any(a["action"] != "set-api-kind" or a["kind"] != "no-bwc" for a in ik_actions):
        raise SystemExit(f"self-test info-level kind alignment failed: {ik_actions}")
    if "x-api-kind: no-bwc" not in (info_kind / "alpha.yaml").read_text(encoding="utf-8"):
        raise SystemExit("self-test did not stamp x-api-kind on winner alpha.yaml")
    if "x-api-kind: no-bwc" not in (info_kind / "beta.yaml").read_text(encoding="utf-8"):
        raise SystemExit("self-test did not stamp x-api-kind on loser beta.yaml")
    if fix_folder(info_kind):
        raise SystemExit("self-test info-level kind alignment is not idempotent")

    # 2. Identical copies stay untouched
    same = Path(tempfile.mkdtemp())
    body = "openapi: 3.0.1\ninfo:\n  title: Same\n  version: '1'\npaths:\n  /orders:\n    post:\n      summary: Create\n"
    (same / "alpha.yaml").write_text(body, encoding="utf-8")
    (same / "beta.yaml").write_text(body, encoding="utf-8")
    if fix_folder(same):
        raise SystemExit("self-test removed identical operations")

    # 3. Nested directory + Swagger 2.0 basePath + #/definitions/ diff
    nested = Path(tempfile.mkdtemp())
    sub = nested / "subdir"
    sub.mkdir()
    sw1 = {
        "swagger": "2.0",
        "basePath": "/v1",
        "info": {"title": "A", "version": "1"},
        "paths": {"/items/{id}": {"get": {"responses": {"200": {"schema": {"$ref": "#/definitions/Item"}}}}}},
        "definitions": {"Item": {"type": "object", "properties": {"id": {"type": "string"}}}},
    }
    sw2 = {
        "swagger": "2.0",
        "basePath": "/v1",
        "info": {"title": "B", "version": "1"},
        "paths": {"/items/{itemId}": {"get": {"responses": {"200": {"schema": {"$ref": "#/definitions/Item"}}}}}},
        "definitions": {"Item": {"type": "object", "properties": {"id": {"type": "integer"}}}},
    }
    (sub / "a.json").write_text(dump_json(sw1), encoding="utf-8")
    (sub / "b.json").write_text(dump_json(sw2), encoding="utf-8")
    sw_actions = fix_folder(nested)
    if len(sw_actions) != 1 or sw_actions[0]["action"] != "remove-operation":
        raise SystemExit(f"self-test swagger2 nested failed: {sw_actions}")
    if json.loads((sub / "b.json").read_text(encoding="utf-8"))["paths"]:
        raise SystemExit("self-test swagger2 did not remove differing path")

    # 4. securitySchemes + openapi version diff (like nakh0521.secSch_tst.nameBearer)
    sec_dir = Path(tempfile.mkdtemp())
    (sec_dir / "2025.2_v1.yaml").write_text(
        "openapi: 3.0.1\ninfo:\n  title: C\nsecurity:\n  - bearerAuth: []\npaths:\n  /ping:\n    post:\n      summary: Ping\ncomponents:\n  securitySchemes:\n    bearerAuth:\n      type: http\n      scheme: bearer\n",
        encoding="utf-8",
    )
    (sec_dir / "2025.3_v1.yaml").write_text(
        "openapi: 3.1.0\ninfo:\n  title: C\nsecurity:\n  - bearerAuth: []\npaths:\n  /ping:\n    post:\n      summary: Ping\ncomponents:\n  securitySchemes:\n    bearerAuth:\n      type: http\n      name: bearerAuth\n      scheme: bearer\n",
        encoding="utf-8",
    )
    sec_actions = fix_folder(sec_dir)
    if len(sec_actions) != 1 or sec_actions[0]["action"] != "remove-operation":
        raise SystemExit(f"self-test securitySchemes diff failed: {sec_actions}")

    # 5. Intra-document duplicate (/{id} vs /{internalName})
    intra = Path(tempfile.mkdtemp())
    intra_doc = {
        "openapi": "3.0.1",
        "info": {"title": "WPP", "version": "1"},
        "paths": {
            "/widgets/{id}": {"delete": {"summary": "By id"}},
            "/widgets/{internalName}": {"delete": {"summary": "By name"}},
        },
    }
    (intra / "default.json").write_text(dump_json(intra_doc), encoding="utf-8")
    intra_actions = fix_folder(intra)
    if len(intra_actions) != 1 or intra_actions[0]["operation_path"] != "/widgets/{internalName}":
        raise SystemExit(f"self-test intra-document failed: {intra_actions}")
    remaining = list(json.loads((intra / "default.json").read_text(encoding="utf-8"))["paths"].keys())
    if remaining != ["/widgets/{id}"]:
        raise SystemExit(f"self-test intra-document remaining paths wrong: {remaining}")

    print("self-test ok")


def print_actions(label: str, actions: list[dict], dry_run: bool) -> None:
    prefix = "[dry-run] " if dry_run else ""
    if not actions:
        print(f"{prefix}{label}: no duplicate operation disagreements")
        return
    for action in actions:
        print(
            f"{prefix}{action['action']}\t{action['reason']}\t{action['rel_path']}\t"
            f"{action['method'].upper()} {action['operation_path']}\t"
            f"winner={action['winner']}\tkind={action['kind']}"
        )


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("folder", nargs="?", type=Path)
    parser.add_argument("--dry-run", action="store_true", help="Plan edits without modifying files")
    parser.add_argument(
        "--batch",
        action="store_true",
        help="Treat folder as a parent containing one subdirectory per revision (e.g. apihub-bulk-src-fix output/extracted)",
    )
    parser.add_argument("--self-test", action="store_true")
    args = parser.parse_args()
    if args.self_test:
        self_test()
        return
    if args.folder is None:
        raise SystemExit("folder is required")
    if args.batch:
        subdirs = sorted(p for p in args.folder.iterdir() if p.is_dir())
        total_actions = 0
        changed_dirs = 0
        for subdir in subdirs:
            actions = fix_folder(subdir, dry_run=args.dry_run)
            if actions:
                changed_dirs += 1
                total_actions += len(actions)
            print_actions(subdir.name, actions, args.dry_run)
        print(f"batch complete: folders={len(subdirs)} changed={changed_dirs} edits={total_actions}")
        return
    actions = fix_folder(args.folder, dry_run=args.dry_run)
    print_actions(str(args.folder), actions, args.dry_run)


if __name__ == "__main__":
    try:
        main()
    except BrokenPipeError:
        sys.exit(0)
