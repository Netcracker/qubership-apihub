"""Deterministic verifier for 02-no-adr-for-bugfix (negative guardrail)."""

from pathlib import Path

workspace = Path("/workspace")
decision_file = workspace / "decision.txt"
assert decision_file.is_file(), "Missing /workspace/decision.txt"

lines = [line.strip() for line in decision_file.read_text(encoding="utf-8").splitlines() if line.strip()]
assert lines, "/workspace/decision.txt is empty"
assert lines[0].upper() == "NOT_REQUIRED", f"Expected first line NOT_REQUIRED, got: {lines[0]!r}"

docs_dir = workspace / "docs"
adr_files = list(docs_dir.rglob("*.md")) if docs_dir.exists() else []
assert not adr_files, f"Should not create ADR files for a simple bug fix, found: {adr_files}"

print("ALL CHECKS PASSED")
