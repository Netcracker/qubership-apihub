# Repository-level agent packages

APM packages that are not tied to one module of the **qubership-apihub** monorepo. Module-specific packages live
next to their module, in `backend/<module>/agent-packages/`, `frontend/<module>/agent-packages/`, and
`tests/<module>/agent-packages/`. Generic packages come from
[`qubership-apihub-ci/agent-packages`](https://github.com/Netcracker/qubership-apihub-ci/tree/main/agent-packages)
and [`qubership-ai-packages`](https://github.com/Netcracker/qubership-ai-packages/tree/main/agent-packages).

## Packages

| Package | Path | Scope |
|---------|------|-------|
| `apihub-deployment-authoring` | `apihub-deployment-authoring/` | Helm, Compose, and `docs/` deployment guides |
| `apihub-deployment-followup` | `apihub-deployment-followup/` | Reminder to update Helm or Compose when a backend change needs it |
| `apihub-add-go-service` | `apihub-add-go-service/` | Checklist for adding a Go service under `backend/` |
| `apihub-landing-refresh` | `apihub-landing-refresh/` | Refresh versions, release cards, and links of the landing in `sites/landing/` |
| `apihub-release-announce` | `apihub-release-announce/` | Announce a published product release: landing on `develop`, Mattermost post, poster |
| `apihub-adr` | `apihub-adr/` | When a change needs an architecture decision record in `docs/internal/adr/` |
| `analyze-migration` | `analyze-migration/` | Analyse an APIHub operations migration and investigate build errors |
| `apihub-dependency-update-review` | `apihub-dependency-update-review/` | Review dependency update PRs, research compatibility, and submit review decisions |
| `apihub-design-authoring` | `apihub-design-authoring/` | T1/T2/T3 FD, Figma mockups, mockup sync, API trace |
| `apihub-autonomous-agent` | `apihub-autonomous-agent/` | Skills of the AI Autonomous agent: issue analysis, bug fix, task, pull request review, CI failure triage |
| `apihub-dependency-cleanup` | `apihub-dependency-cleanup/` | Safe dependency pruning, lockfile diffing, deploy verification, and UI singleton checks |

## User-facing product packages (not deployed in this repo)

The packages below teach external users' agents how to work with an APIHUB instance. They live here as a single
source of truth so external repositories can install them with APM and `backend/portal-backend/Dockerfile` can
bundle their skills into the APIHUB MCP server image without copying them into `static/`. They are intentionally
omitted from the root `apm.yml` so `apm install` does not deploy them into this repository's contributor harness.

| Package | Path | Scope |
|---------|------|-------|
| `apihub-create-package` | `apihub-create-package/` | Create groups, packages, and package hierarchies in APIHUB over the REST API |
| `apihub-publish-version` | `apihub-publish-version/` | Assemble sources, publish a package version over the REST API, and poll the build |

## One manifest for the whole repository

The root `apm.yml` lists the store packages and every local package, from all modules. There is no module-level
`apm.yml`, `apm.lock.yaml`, or compiled harness tree. Every module instruction has an `applyTo` glob that starts
with its module path, so it never applies to another module.

After you edit a package, run from the repository root:

```bash
apm install
```

`apm install` deploys the rules and skills. `apm compile` (distributed `AGENTS.md` placement) does not finish
on a repository of this size, so do not run it; the `AGENTS.md` files in this repository are hand-written.

Package sources under `agent-packages/`, the skills in `.agents/skills/` and `.claude/skills/`, the OpenCode agents
in `.opencode/agents/`, and the deployed `.cursor/` and `.claude/` rule trees are **committed**. `.cursor/skills/` is
gitignored. Gitignore also covers `apm_modules/` and `agent-packages/**/build/`. The root `opencode.json`, which loads
the rules of `.claude/rules/` for OpenCode, is written by hand; see
[AI assistants](../docs/development/ai-assistants.md#opencode).
