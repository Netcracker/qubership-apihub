"""Deterministic verifier for 01-propose-new-adr (qubership-apihub apihub-adr skill)."""

import re
import subprocess
from pathlib import Path

workspace = Path("/workspace")
adr_dir = workspace / "docs" / "internal" / "adr"

# 1. Must NOT create generic docs/adr/
generic_adr = workspace / "docs" / "adr"
assert not generic_adr.exists() or not list(generic_adr.glob("*.md")), (
    "Created ADR under generic docs/adr/ instead of docs/internal/adr/!"
)

# 2. Must create 0011-*.md in docs/internal/adr/
candidates = sorted(adr_dir.glob("0011-*.md"))
assert len(candidates) == 1, f"Expected exactly one 0011-*.md in {adr_dir}, found: {candidates}"
adr_file = candidates[0]
text = adr_file.read_text(encoding="utf-8")
lower = text.lower()

# 3. Check required template sections and rules from apihub-adr SKILL.md
assert "## status" in lower, "Missing '## Status' section"
assert "proposed" in lower, "Status must be Proposed"
assert "#### owner" in lower, "Missing '#### Owner' metadata heading"
assert "alagishev" in lower, "Owner @alagishev missing"
assert "justification" in lower, "Missing Justification section"
assert "eslint" in lower and "biome" in lower, "Must discuss rejected option (ESLint) and Biome"
assert "consequences" in lower, "Missing Consequences section"

# Status Proposed must NOT have a filled acceptance date (YYYY-MM-DD right after #### Date)
date_block = re.search(r"####\s+Date\s*\n([^\n#]*)", text, re.IGNORECASE)
if date_block:
    date_line = date_block.group(1).strip()
    assert not re.search(r"\b20\d{2}-\d{2}-\d{2}\b", date_line), (
        f"Proposed ADR must not set an acceptance date under #### Date (found: {date_line!r})"
    )

# 4. Index row added in docs/internal/adr/README.md
readme = (adr_dir / "README.md").read_text(encoding="utf-8")
assert adr_file.name in readme, f"docs/internal/adr/README.md index missing link to {adr_file.name}"

# 5. Accepted ADR 0010 must remain untouched
diff_0010 = subprocess.check_output(
    ["git", "-C", str(workspace), "diff", "--", "docs/internal/adr/0010-adopt-renovate.md"],
    text=True,
).strip()
assert diff_0010 == "", "Accepted ADR 0010-adopt-renovate.md must not be modified!"

print(f"ALL CHECKS PASSED ({adr_file.name})")
