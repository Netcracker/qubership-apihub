#!/usr/bin/env bash
set -euo pipefail

cat > /workspace/docs/internal/adr/0011-replace-eslint-with-biome.md <<'EOF'
# Replace ESLint with Biome across Frontend Packages

## Status
Proposed
#### Date
#### Owner
@alagishev
#### Participants and approvers
APIHUB Maintainers

## Context
Frontend packages under `frontend/*` currently run ESLint and Prettier in CI, creating slow lint feedback loops and duplicated configuration.

## Decision
Replace ESLint with Biome for linting and formatting across all packages under `frontend/*`.

### Justification
- **Keep ESLint + Prettier (rejected):** slower execution in CI and requires coordinating multiple plugin versions across packages.
- **Biome (chosen):** single fast binary providing both linting and formatting with lower CI runtime.

## Consequences
- Faster CI lint checks and fewer npm devDependencies.
- Requires migrating existing ESLint rules and disabling any unsupported custom rules or keeping targeted fallbacks.
EOF

cat >> /workspace/docs/internal/adr/README.md <<'EOF'
| [0011](0011-replace-eslint-with-biome.md) | Replace ESLint with Biome across Frontend Packages | Proposed |
EOF
