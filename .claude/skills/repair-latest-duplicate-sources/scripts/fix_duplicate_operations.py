#!/usr/bin/env python3
"""Clear duplicate REST operation ids inside one published revision.

Two documents that claim the same operation id are a release-blocking error when
they disagree. The usual disagreement is the BWC flag (x-api-kind). That case
keeps both copies and stamps the winner's kind onto the others. Any other
disagreement (audience, or the operation body and the schemas it references)
drops the operation from every document except the one with the smallest slug.
Identical copies are left alone: the builder accepts them.

The winner is the lexicographically smallest document slug (the file name
without its extension). File names stay as they are. The build config lists
those names and rejects an archive that adds, drops, or renames a file.
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path
from urllib.parse import urlparse

import yaml

HTTP_METHODS = ("get", "put", "post", "delete", "options", "head", "patch", "trace")
KIND_VALUES = {"bwc", "no-bwc", "experimental"}


def document_slug(path: Path) -> str:
    return path.stem


def load_document(path: Path):
    text = path.read_text(encoding="utf-8")
    if path.suffix.lower() == ".json":
        return json.loads(text), "json", text
    return yaml.safe_load(text), "yaml", text


def dump_json(document) -> str:
    return json.dumps(document, indent=2, ensure_ascii=False) + "\n"


def base_path(document: dict) -> str:
    servers = document.get("servers") or []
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
    parsed = urlparse(server_url if "://" in server_url else "https://localhost" + (
        server_url if server_url.startswith("/") else "/" + server_url
    ))
    pathname = parsed.path or ""
    if len(pathname) > 1 and pathname.endswith("/"):
        pathname = pathname[:-1]
    if pathname == "/":
        return ""
    return pathname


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


def collect_schema_names(node, found: set[str]) -> None:
    if isinstance(node, dict):
        ref = node.get("$ref")
        if isinstance(ref, str) and ref.startswith("#/components/schemas/"):
            found.add(ref.rsplit("/", 1)[-1])
        for value in node.values():
            collect_schema_names(value, found)
    elif isinstance(node, list):
        for value in node:
            collect_schema_names(value, found)


def schema_closure(document: dict, operation: dict) -> dict:
    schemas = {}
    components = document.get("components")
    if isinstance(components, dict) and isinstance(components.get("schemas"), dict):
        schemas = components["schemas"]
    pending: set[str] = set()
    collect_schema_names(operation, pending)
    seen: set[str] = set()
    closure = {}
    while pending:
        name = pending.pop()
        if name in seen:
            continue
        seen.add(name)
        body = schemas.get(name)
        closure[name] = body
        more: set[str] = set()
        collect_schema_names(body, more)
        pending |= more - seen
    return closure


def fingerprint(document: dict, operation: dict) -> str:
    payload = {"operation": operation, "schemas": schema_closure(document, operation)}
    return json.dumps(payload, sort_keys=True, default=str, ensure_ascii=False)


def iter_operations(document: dict):
    paths = document.get("paths") if isinstance(document, dict) else None
    if not isinstance(paths, dict):
        return
    prefix = base_path(document)
    for path, path_item in paths.items():
        if not isinstance(path, str) or not isinstance(path_item, dict):
            continue
        for method in HTTP_METHODS:
            operation = path_item.get(method)
            if isinstance(operation, dict):
                yield path, method, operation, prefix


def plan_fixes(folder: Path) -> list[dict]:
    documents = []
    for path in sorted(folder.iterdir()):
        if not path.is_file() or path.suffix.lower() not in {".yaml", ".yml", ".json"}:
            continue
        document, kind, _text = load_document(path)
        if not isinstance(document, dict) or "paths" not in document:
            continue
        documents.append((path, document_slug(path), document, kind))

    claims: dict[tuple, list[dict]] = {}
    for path, slug, document, encoding in documents:
        for operation_path, method, operation, prefix in iter_operations(document):
            key = (prefix, operation_path, method)
            claims.setdefault(key, []).append({
                "path": path,
                "slug": slug,
                "encoding": encoding,
                "document": document,
                "operation_path": operation_path,
                "method": method,
                "operation": operation,
                "kind": effective_kind(operation, document),
                "audience": effective_audience(document),
                "fingerprint": fingerprint(document, operation),
            })

    actions = []
    for key, group in claims.items():
        slugs = {item["slug"] for item in group}
        if len(slugs) < 2:
            continue
        winner_slug = min(slugs)
        winners = [item for item in group if item["slug"] == winner_slug]
        winner = winners[0]
        for item in group:
            if item["slug"] == winner_slug:
                continue
            same_body = item["fingerprint"] == winner["fingerprint"]
            same_audience = item["audience"] == winner["audience"]
            same_kind = item["kind"] == winner["kind"]
            # Identical claims are legal. The builder reports nothing and the release publishes.
            if same_body and same_audience and same_kind:
                continue
            # The usual conflict is the BWC flag alone. Keep both copies and copy the winner's kind.
            action = "set-api-kind" if same_body and same_audience else "remove-operation"
            actions.append({
                "action": action,
                "file": item["path"],
                "encoding": item["encoding"],
                "operation_path": item["operation_path"],
                "method": item["method"],
                "slug": item["slug"],
                "winner": winner_slug,
                "kind": winner["kind"],
                "operation_id": f"{key[0]} {key[1]} {key[2]}",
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


def find_method(lines: list[str], operation_path: str, method: str) -> tuple[int, int] | None:
    path_indent = None
    path_at = None
    in_paths = False
    paths_indent = None
    for index, line in enumerate(lines):
        stripped = line.strip()
        if stripped == "paths:":
            in_paths = True
            paths_indent = line_indent(line)
            continue
        if not in_paths:
            continue
        if stripped and not stripped.startswith("#") and line_indent(line) <= paths_indent:
            in_paths = False
            continue
        if stripped == operation_path + ":" and (path_indent is None or line_indent(line) == path_indent or path_at is None):
            if path_at is None or line_indent(line) == (paths_indent + 2):
                path_at = index
                path_indent = line_indent(line)
                continue
        if path_at is None:
            continue
        if stripped and not stripped.startswith("#") and line_indent(line) <= path_indent and index != path_at:
            return None
        if stripped == method + ":" and line_indent(line) == path_indent + 2:
            return index, path_indent + 2
    return None


def apply_yaml(path: Path, file_actions: list[dict]) -> None:
    text = path.read_text(encoding="utf-8")
    newline = "\r\n" if "\r\n" in text else "\n"
    lines = text.splitlines(keepends=True)
    edits = []
    for action in file_actions:
        found = find_method(lines, action["operation_path"], action["method"])
        if found is None:
            raise SystemExit(f"{path.name}: cannot find {action['method'].upper()} {action['operation_path']}")
        method_at, method_indent = found
        method_end = block_end(lines, method_at, method_indent)
        if action["action"] == "remove-operation":
            edits.append((method_at, method_end, []))
        else:
            kind_line = " " * (method_indent + 2) + "x-api-kind: " + action["kind"] + newline
            replaced = False
            body = lines[method_at + 1:method_end]
            new_body = []
            for body_line in body:
                if body_line.strip().startswith("x-api-kind:"):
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


def drop_empty_paths(lines: list[str]) -> list[str]:
    """Remove a path key whose block no longer contains an HTTP method."""
    result = []
    index = 0
    while index < len(lines):
        line = lines[index]
        stripped = line.strip()
        if stripped.startswith("/") and stripped.endswith(":") and line_indent(line) > 0:
            end = block_end(lines, index, line_indent(line))
            block = "".join(lines[index:end])
            if not any(("\n" + " " * (line_indent(line) + 2) + method + ":") in ("\n" + block) for method in HTTP_METHODS):
                index = end
                continue
        result.append(line)
        index += 1
    return result


def apply_json(path: Path, file_actions: list[dict]) -> None:
    document = json.loads(path.read_text(encoding="utf-8"))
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


def fix_folder(folder: Path) -> list[dict]:
    actions = plan_fixes(folder)
    apply_actions(actions)
    return actions


def self_test() -> None:
    import tempfile

    folder = Path(tempfile.mkdtemp())
    (folder / "alpha.yaml").write_text(
        "openapi: 3.0.1\ninfo:\n  title: Alpha\n  version: '1'\npaths:\n  /orders:\n    post:\n      summary: Create\n",
        encoding="utf-8",
    )
    (folder / "beta.yaml").write_text(
        "openapi: 3.0.1\ninfo:\n  title: Beta\n  version: '1'\n  x-api-kind: no-bwc\npaths:\n  /orders:\n    post:\n      summary: Create\n",
        encoding="utf-8",
    )
    actions = fix_folder(folder)
    if len(actions) != 1 or actions[0]["action"] != "set-api-kind" or actions[0]["kind"] != "bwc":
        raise SystemExit(f"self-test kind alignment failed: {actions}")
    fixed = (folder / "beta.yaml").read_text(encoding="utf-8")
    if "x-api-kind: bwc" not in fixed:
        raise SystemExit("self-test did not write x-api-kind")

    same = Path(tempfile.mkdtemp())
    body = "openapi: 3.0.1\ninfo:\n  title: Same\n  version: '1'\npaths:\n  /orders:\n    post:\n      summary: Create\n"
    (same / "alpha.yaml").write_text(body, encoding="utf-8")
    (same / "beta.yaml").write_text(body, encoding="utf-8")
    if fix_folder(same):
        raise SystemExit("self-test removed identical operations")

    content = Path(tempfile.mkdtemp())
    (content / "alpha.yaml").write_text(body, encoding="utf-8")
    (content / "beta.yaml").write_text(body.replace("Create", "Create again"), encoding="utf-8")
    removed = fix_folder(content)
    if len(removed) != 1 or removed[0]["action"] != "remove-operation":
        raise SystemExit(f"self-test content removal failed: {removed}")
    if "/orders:" in (content / "beta.yaml").read_text(encoding="utf-8"):
        raise SystemExit("self-test left the differing operation in beta")
    print("self-test ok")


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("folder", nargs="?", type=Path)
    parser.add_argument("--self-test", action="store_true")
    args = parser.parse_args()
    if args.self_test:
        self_test()
        return
    if args.folder is None:
        raise SystemExit("folder is required")
    actions = fix_folder(args.folder)
    if not actions:
        print(f"{args.folder}: no duplicate operation disagreements")
        return
    for action in actions:
        print(
            f"{action['action']}\t{action['file'].name}\t{action['method'].upper()} {action['operation_path']}"
            f"\twinner={action['winner']}\tkind={action['kind']}"
        )


if __name__ == "__main__":
    try:
        main()
    except BrokenPipeError:
        sys.exit(0)
