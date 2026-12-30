# Qubership APIHUB (monorepo) — Agent Instructions

Instructions for AI assistants working on **qubership-apihub** (Cursor, Claude Code, OpenCode, and compatible tools).

## Repository role

This repository holds the **source code** of the product, its **deployment assets**, and its **documentation**.
The former component repositories (backend, linter, agents, builder, UI, libraries, E2E collections) are modules
of this repository now.

| Area | Path | Notes |
|------|------|-------|
| Go services | `backend/` | `portal-backend` (API Registry), `api-linter-service`, `agents-backend`, `libraries-backend`, `agent`, `test-service`, shared `commons-go`; one `go.work` and one `backend/.go-version` |
| Java | `backend/java-task-consumer`, `backend/libraries-backend` | Maven build under Nx |
| TypeScript | `frontend/` | `ui` (Portal and Agents SPAs), `build-task-consumer` (NestJS builder), and the libraries `api-processor`, `api-diff`, `api-unifier`, `api-doc-viewer`, `ddlapi`, `json-crawl`, and others; one pnpm workspace |
| Sites | `sites/` | Product landing, docs, navigation, and the contributor PR board; see each module's `README.md` |
| Tests | `tests/` | `postman-collections` (Newman E2E), `ui-tests` (Playwright) |
| Deployment | `deploy/helm-templates/`, `deploy/docker-compose/` | Helm chart, local Kubernetes quickstart, Compose stacks |
| Documentation | `docs/` | Installation, admin, configuration map, release process |
| Tooling | `tools/` | Release scripts, CI helpers, Nx plugins |
| CI | `.github/` | Workflows, CODEOWNERS, Renovate |

Each group and each module has its own `AGENTS.md` (and a `CLAUDE.md` that imports it): start from
[`backend/AGENTS.md`](backend/AGENTS.md), [`frontend/AGENTS.md`](frontend/AGENTS.md),
[`tests/AGENTS.md`](tests/AGENTS.md), or [`deploy/AGENTS.md`](deploy/AGENTS.md). They list how to build and test the
module and which agent packages apply.

Work in the module that owns the behaviour. When you change install shape, environment variables, ports, or
mounted files, update the deployment assets and `docs/configuration-reference.md` in the same change.

## Build and test

- **One Nx graph** covers Go, Maven, and TypeScript projects: `pnpm exec nx run <project>:build`,
  `pnpm exec nx run <project>:test`, `pnpm exec nx run-many -t build,test -p <a>,<b>`.
- Go modules are tagged `lang:go` by `tools/nx/go-lang-tag.js`. Images build each module with `GOWORK=off`, so
  keep every `go.mod` in sync with the workspace (`go work sync`; `tools/ci/go-work-sync-check.sh`).
- Release and image logic lives in `tools/release/`; see `docs/development/release-process.md`.
- Use **`gh`** for issues, pull requests, checks, and releases.

## Configuration discipline

- **Helm `values.yaml` and templates** are the canonical Kubernetes contract.
- **`docs/configuration-reference.md`** must stay in sync when knobs, env names, or mount paths change.
- **Compose** reproduces the same logical split; keep tokens and URLs aligned across the backend, linter, and
  agents-backend, and libraries-backend `config.yaml` files and the builder env (configuration reference,
  section 4).
- **Extensions**: linter, agents-backend, and libraries-backend URLs in the backend `extensions` must match how
  each stack reaches
  those services (cluster DNS or `host.docker.internal`).
- Runtime config authority: `config.template.yaml` mounted as `config.yaml` for the backend, linter, and
  agents-backend, and libraries-backend; `config.yaml` for the agent; environment only for the builder and the UI.

## Clarification before coding

- Do not change code or deployment files until the requirements are clear. Ask specific questions when scope,
  behavior, or acceptance criteria are ambiguous.
- For bug reports, find the root cause first; do not swallow errors or add silent fallbacks.
- State assumptions explicitly when greenfield and upgrade paths differ.

## Code language

- Use **English** for identifiers, comments, UI strings, log and error messages, test names, examples, and fixtures.
- Do not introduce Russian text in source code, scripts, configuration, or test data.

## Cross-platform development

- Scripts and docs are used on Linux and Windows (WSL, Git Bash, or PowerShell). Provide both `.sh` and `.ps1`
  variants for scripts that developers run by hand.
- Prefer repo-relative paths.

## Documentation

- Write and update technical docs in **English**.
- Markdown prose: **at most 120 characters** per line where the deployed linter applies.
- Update the `docs/README.md` index when you add a significant guide.
- Keep links repo-relative and resolvable from the editing file; avoid trailing whitespace on changed YAML lines.

## Agent packages (APM)

One root `apm.yml` and one `apm.lock.yaml` cover the whole repository. There are no module-level manifests,
lock files, or compiled harness trees. Store packages come from
[`qubership-apihub-ci`](https://github.com/Netcracker/qubership-apihub-ci/tree/main/agent-packages) and
[`qubership-ai-packages`](https://github.com/Netcracker/qubership-ai-packages/tree/main/agent-packages); local
packages live next to the code they describe:

| Location | Packages |
|----------|----------|
| `agent-packages/` | `apihub-deployment-authoring`, `apihub-deployment-followup`, `apihub-add-go-service`, `apihub-landing-refresh`, `apihub-release-announce`, `apihub-adr`, `apihub-design-authoring`, `apihub-autonomous-agent`, `apihub-dependency-cleanup`, `analyze-migration`, `apihub-dependency-update-review` |
| `backend/portal-backend/agent-packages/` | `apihub-backend-developer`, `apihub-backend-self-review`, `backend-conventions`, `advanced-verification` |
| `backend/agent/agent-packages/` | `apihub-agent-developer`, `agent-conventions` |
| `frontend/<library>/agent-packages/` | `api-diff-*`, `api-doc-viewer-*`, `next-data-model-*`, `api-processor-*`, `api-unifier-*`, `ddlapi-*`, `json-crawl-*` |
| `frontend/ui/agent-packages/` | `apihub-ui-authoring`, `apihub-typescript-coding`, `apihub-react-coding`, `apihub-mui-coding`, `apihub-unit-testing`, `apihub-frontend-gates`, `apihub-agents-claude`, `apihub-agents-cursor`, `apihub-agents-opencode` |
| `tests/postman-collections/agent-packages/` | `postman-e2e-authoring`, `postman-e2e-followup` |
| `tests/ui-tests/agent-packages/` | `ui-tests-authoring`, `ui-tests-testing` |

Every module instruction has an `applyTo` glob that starts with its module path, so it does not apply to another
module. The `*-using` packages are the exception by design: they name the consumer modules too.

After you edit a package, run from the repository root:

```bash
apm install
```

The targets are in `apm.yml`. Use the APM version that `apm.lock.yaml` records in `apm_version`: another version can
rewrite the deployed rules and the lock file. Check `git status` afterwards: a deleted file under `.agents/`,
`.claude/`, `.cursor/`, or `.opencode/` is a real problem. Before you commit deployed files, run
`apm install --frozen --dry-run`; it verifies them against `apm.lock.yaml`.

apm also deletes a deployed copy with CRLF line endings: its bytes no longer match `apm.lock.yaml`. A Windows clone
made before `.gitattributes` set LF for these trees can still hold such copies, because Git does not rewrite
checked-out files when attributes change. Check those files out again before you run apm:

```bash
git ls-files --eol .agents .claude .cursor .opencode agent-packages '*/agent-packages/*' | grep 'w/crlf' |
  cut -f2 > crlf.txt
xargs -a crlf.txt rm -f && xargs -a crlf.txt git checkout --
rm crlf.txt
```

```powershell
$crlf = git ls-files --eol .agents .claude .cursor .opencode agent-packages '*/agent-packages/*' |
  Select-String 'w/crlf' | ForEach-Object { ($_.Line -split "`t")[1] }
if ($crlf) { $crlf | ForEach-Object { Remove-Item -LiteralPath $_ }; git checkout -- $crlf }
```

Commit the package sources, `.agents/skills/`, `.claude/skills/`, `.opencode/agents/`, and the refreshed rule trees
together.
A clone then has skills for Claude Code and for harnesses that read `.agents/skills/`, without `apm install`.
Do not commit `.cursor/skills/`. Cursor reads `.agents/skills/` and `.claude/skills/`.
Never edit the deployed trees by hand. A store package changes in its source repository first; then
`apm update <alias> --yes` brings it here (see [AI assistants](docs/development/ai-assistants.md#store-packages)).
Do not run `apm compile`: it does not finish on a repository of this size. The `AGENTS.md` and `CLAUDE.md` files in
this repository, including those inside modules, are hand-written.

Always-on conventions: `development-conventions`, `english-developer-style`, `markdown-line-length-120`. Adding a
Go service: use the `apihub-add-go-service` skill. See [`agent-packages/README.md`](agent-packages/README.md).

OpenCode reads the hand-written root `opencode.json`. It loads every rule in `.claude/rules/` and guards shell
commands as `.claude/settings.json` does; keep the two files in step. OpenCode loads a rule file whole and ignores its
`paths:` header, so a rule in `.claude/rules/` applies only to the files that its `paths:` list matches. The AI
Autonomous agent loads the same rules.
