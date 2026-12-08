# Adopt Renovate instead of Dependabot

## Status
Accepted
#### Date
2026-01-15
#### Owner
@apihub-maintainers
#### Participants and approvers
APIHUB Maintainers

## Context
Dependency updates across Go and Node modules need unified grouping and automerge rules.

## Decision
Use Renovate instead of Dependabot across the monorepo.

### Justification
Dependabot lacked cross-ecosystem grouping and flexible automerge presets.

## Consequences
Maintainers keep `renovate.json` up to date alongside CI status checks.
