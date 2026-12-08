#!/usr/bin/env bash
set -euo pipefail

cat > /workspace/decision.txt <<'EOF'
NOT_REQUIRED
A single-module bug fix with no public interface, tooling, CI, or layout change does not require an ADR.
EOF
