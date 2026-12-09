# APIHub Linter Service — Agent Instructions

Instructions for AI assistants working on **qubership-api-linter-service** (Cursor, Claude Code, and compatible tools).

This microservice lints API specifications (OpenAPI / AsyncAPI) for the APIHUB platform, stores results in PostgreSQL, exposes REST endpoints for validation summaries and scoring, and reacts to version-publication events from the main backend via Olric.

## Clarification before coding

- Do **not** generate or modify code until the task requirements are clear.
- Ask targeted questions when scope, behavior, acceptance criteria, or API contract is ambiguous.
- For GitHub ticket work, use the project skill `github-ticket-implementation-planner` before implementation.
- If you must assume something, state assumptions explicitly and keep changes minimal until confirmed.

## Error handling: fail fast, fix root cause (not symptoms)

Applies to **bug fixes and new features**.

### Bug fixes

- **Find and fix the root cause** — trace the failure (logs, stack, task pipeline, APIHUB client response, linter subprocess output). Do not mask symptoms.
- **Forbidden as a “fix”** unless the user explicitly requests a temporary workaround and documents it:
  - Swallowing errors (`_ = err`, ignored `err`, empty result after failed DB/API/subprocess calls).
  - Silent fallbacks when linting, scoring, or task processing failed (pretend success, skip persistence, return cached stale data without indication).
  - Broad `recover()` or generic handlers that hide the real failure.

### New code and refactors

- **Propagate errors** from repositories and services; map to HTTP at the controller boundary.
- Use **`exception.CustomError`** for client-facing API errors (see **API errors** below). Use plain `error` for internal layers when the controller already translates failures.
- **Fail fast** on fatal startup wiring (`log.Fatalf` / `panic` patterns already used in `main.go` for migration failure, missing Spectral binary, auth setup, etc.).
- **Log errors** at ERROR for unrecoverable failures; DEBUG for expected client errors passed through `RespondWithCustomError`.
- Background workers (`DocTaskProcessor`, `VersionTaskProcessor`, `ScoringTaskProcessor`) must mark tasks failed in DB and log the cause — do not leave tasks stuck in an ambiguous state without logging.

### Before submitting a bug-fix diff

Briefly state: **root cause**, **why the change fixes it**, and confirm you did **not** add swallow-and-continue logic.

## Libraries and dependencies

- Do **not** reimplement functionality available in established libraries already used here (gorilla/mux, go-pg, logrus, resty, OpenAI SDK, Spectral CLI integration patterns).
- Prefer existing executors (`SpectralExecutor`, `AiOasExecutor`) and repository patterns over ad-hoc DB or HTTP code.
- Justify any **new** Go module dependency briefly.

## GitHub CLI

- Use **`gh`** for issues, pull requests, checks, and releases.
- If `gh` is missing or not authenticated, tell the user — do not scrape GitHub HTML.

## Cross-platform development (Windows + Linux)

- Team uses **Linux** and **Windows (often with WSL)**.
- Go module and runnable binary live at the component root; run `go test` / `go build` from there unless the task says otherwise.
- Spectral/Vacuum bundled binaries exist under `resources/spectral/` and `resources/vacuum/` per OS — respect platform paths when touching executor code.
- Prefer repo-relative paths like `controller/...`.

## Related modules

This service is a module of the **qubership-apihub** monorepo. The neighbors are in the same tree:

| Module | Relationship |
|--------|----------------|
| `backend/portal-backend` | Runtime dependency — fetches packages, versions, documents, and auth via `client/apihub.go` using `technicalParameters.apihub.url` and `technicalParameters.apihub.accessToken` from `config.yaml`. REST contract changes there may require linter client or behaviour updates. The portal reaches this service through its `extensions` config. |
| `frontend/ui` | Consumes linter REST endpoints for validation summaries in the portal SPA. It does not call the scoring endpoints; their consumer is an external process. |
| `backend/commons-go` | Shared library (`api-spec-exposer`). Keep `go.mod` in step with the workspace (`go work sync`). |
| `deploy/helm-templates/`, `deploy/docker-compose/` | Deployment of this service; update them and `docs/configuration-reference.md` when config or ports change. |

When a change affects REST contracts or integration behaviour, update the neighbor in the same change.

## Repository layout

| Area | Location |
|------|----------|
| Entry point / route registration | `main.go` |
| HTTP controllers | `controller/` |
| Business logic | `service/` |
| Data access | `repository/` |
| DB entities | `entity/` |
| API DTOs / enums (`Linter`, `ApiType`, …) | `view/` |
| API error codes | `exception/errors.go` |
| APIHUB HTTP client | `client/apihub.go` |
| Auth middleware | `security/` |
| SQL migrations | `resources/migrations/` |
| Default Spectral/Vacuum rules | `resources/spectral/`, `.../vacuum/` |
| OpenAPI specs (this service) | `docs/api/linter_service_api.yaml`, `docs/api/admin_api.yaml` |
| Architecture notes | `docs/arch_proposal/` |

## Domain model (read before changing lint flow)

### Validation pipeline

1. **Trigger** — POST validation, bulk validation, or Olric `"version-published"` event (`PublishEventListener`).
   A trigger only queues the validation process. It must not reset the stored results: until the process starts, the
   summary and the score keep showing the previous validation. This is part of the REST contract of the validation
   operation.
2. **Validation process** — `service/validation_process_worker.go` starts the validation processes. A query that
   claims a version lint or scoring task must require its validation process to be in `processing`, so that the lint
   result and the score of a revision come from one validation process.
3. **Version task** — `VersionTaskProcessor` loads documents from APIHUB, creates per-document lint tasks per enabled
   linter/ruleset. A new lint write must be refused, as the existing ones are, when its executor no longer owns the
   task: otherwise an executor that lost the task to another executor, or that writes after its version lint task
   has ended, overwrites a newer result. A refused write must not increment `restart_count`.
4. **Document task** — `DocTaskProcessor` worker pool downloads raw spec, runs Spectral and/or AI linter, caches by content hash + ruleset, persists results.
5. **Scoring** — `ScoringTaskProcessor` (`service/scoring_task_processor.go`) calculates the score. The scoring
   contract is in `docs/api/linter_service_api.yaml`.

   Code that ends a scoring task together with its score must write the same value to `status` of the task and to
   `process_details.processStatus` of the score, because the validation process takes its status from its tasks.

   A new score write must be refused, as the existing ones are, when the task was claimed again while the attempt
   was running, or when the score belongs to another validation process: otherwise the attempt overwrites the score
   of a newer attempt or a newer validation. The same executor can claim the task again after its lease expired.
   A refused write must not increment `restart_count`.

   Code that increments `restart_count` without writing `ScoringAttemptErrors`, as a claim of a task whose lease
   expired does, must set `last_attempt_errors` to `NULL`; otherwise `failScoringTask` copies the error of an earlier
   attempt to a check.

6. **Delayed retry** — `service/retry_validation_processor.go` retries a failed validation process.

   Code that ends a lint or scoring task in `error` must set `error_kind` to `retriable` or `not_retriable`: the retry
   decides from `error_kind` alone whether to retry the process and which tasks to run again.

   A transaction that moves a validation process to `processing` must lock the process row, then the `version_score`
   row, then take the processing slot of the revision; another order can deadlock with the start or the retry of a
   process.

   A failure of an optional linter must not fail the process or make it `not_retriable`, and a retry must not run the
   failed optional linter again.

### Errors and retries

The error kind of a task decides whether its validation is retried, and it comes from the error that failed the task.

- **Where the kind is decided.** The code that calls APIHUB, the database, the file system, a linter process, or the
  AI provider turns the failure into an `*exception.CustomError` and sets `Retriable`. Only that code knows whether
  the cause is temporary. The layers above wrap the error with `%w` and do not decide the kind again: `ClassifyError`
  (`service/error_classifier.go`) reads `Retriable` from the chain, and it counts a plain error as `not_retriable`,
  except `context.DeadlineExceeded`. Formatting the cause with `%s` or `err.Error()` drops `Retriable`, and the
  validation is not retried.
- **When an error is retriable.** `Retriable` is `true` when the same request can succeed later with the same
  version, documents, ruleset, and configuration: the dependency is unavailable, overloaded, or timed out, or the
  host is out of a resource. It is `false` when the same input fails again: an invalid document or response, a TLS or
  authentication failure, a refused redirect, or a defect of the service. When the cause cannot be told, use `false`:
  a missed retry leaves a failed validation that a user can run again, and a wrong retry repeats a failure.
- **How to recognize a cause.** Recognize the cause by its type or code: `errors.Is`, `errors.As`, an HTTP status, a
  SQLSTATE, or an errno. Do not match the error text; the go-pg pool errors are the only exception, because their
  types are internal to go-pg. Add one test case for each new cause.
- **When to add an error code.** Add a code to `exception/errors.go` only for a new kind of failure. The code does
  not depend on the kind: one code covers both, because the kind is in `Retriable`.

### Linter engines

| Engine | Code | API types | Notes |
|--------|------|-----------|-------|
| Spectral | `view.SpectralLinter` | OpenAPI 2.0/3.0/3.1, AsyncAPI 3.0 | Subprocess via `linters.spectral.binPath`; concurrency via `linters.spectral.workers` |
| AI linter | `view.AiLinter` | OpenAPI 2.0/3.0/3.1 only | Opt-in via `linters.ai.enabled`; provider selected via `linters.ai.provider` (`openai` default, or `litellm`); connection settings live under `linters.ai.openAI` |

Registration lives in `service/linter_config.go`; selection in `service/linter_selector.go`; execution branch in `service/doc_task_processor.go`.

### Adding a new linter engine

1. Add `Linter` constant in `view/linter.go`.
2. Register in `linter_config.go` `loadInternalConfigs()` (API types, workers, enable flag).
3. Implement executor (mirror `spectral_executor.go` or `ai_oas_executor.go`).
4. Wire into `doc_task_processor.go` `processDocTask()`.
5. Extend validation summary/detail mapping in `service/validation.go` if output shape differs.
6. Update OpenAPI under `docs/api/` if new REST surface is exposed.

### Adding a new API type

1. Add `ApiType` in `view/document.go`.
2. Attach to relevant linter configs in `linter_config.go`.
3. Add or extend Spectral rules under `resources/spectral/rules/` when applicable.

## Go coding conventions (summary)

Detailed rules apply via deployed `.cursor/rules/` and `.claude/rules/` (from APM). Key points for **this** repo:

- **No magic numbers** — named constants; brief comment if a literal is unavoidable.
- **HTTP status codes** — use `net/http` constants, not raw integers.
- **Repeated strings** — extract to constants (especially error codes/messages).
- **Comments** — only for non-obvious logic; do not map types to HTTP routes in comments.
- **Entity → view converters** without dependencies: `Make{Name}View` in `entity/` next to the struct.
- **Wiring in `main.go`** — follow existing order: repositories → services → background processors → controllers → routes. Use `log.Fatalf` for fatal init errors consistent with surrounding code.
- **API errors** — client-facing codes and messages as constants in `exception/errors.go`, returned via `exception.CustomError` with `Status`, `Code`, `Message`, optional `Params` (placeholders like `$id`, `$param`), and `Debug` for internal detail. Reuse existing codes (`EntityNotFound`, `LintNotSupported`, `InvalidParameterValue`, …) before inventing new ones.

## REST API and OpenAPI

- Follow **API-first**: update `docs/api/linter_service_api.yaml` (and `admin_api.yaml` if admin endpoints change) when REST contract changes.
- Add new behaviour to the current versions: **v3** for the validation summary, **v2** for the document details.
  Do not extend deprecated handlers unless fixing a bug.
- Service exposes its own specs via api-spec-exposer from `technicalParameters.apiSpecDirectory`; if it is empty, the service uses `<technicalParameters.basePath>/api` (see `main.go` discovery block).
- Avoid breaking public API changes without explicit product approval.

## Database migrations

- Files: `resources/migrations/`.
- Use the next unused numeric prefix; **no duplicate numbers**.
- Provide paired `.up.sql` and `.down.sql` when rollback is required.
- Migrations run at startup via `DBMigrationService` before the main server accepts traffic.

## Rulesets and bundled linter config

- Custom rulesets: uploaded via REST (`POST /api/v1/rulesets`), stored in DB, activated per API type.
- Default Spectral rules: `resources/spectral/rules/rules.yaml` (extends `spectral:oas` recommended).
- Changing default rules affects all deployments — treat as product-visible behaviour.

## CI linters (super-linter / link checker)

PRs run **super-linter** (see the root `.github/workflows/super-linter.yaml`) and **lychee** on Markdown. While writing:

- **Go:** tabs in `*.go`; tabs inside raw string literals for nested indentation.
- **Markdown:** prose lines ≤ **400** characters; one H1 per file.
- **OpenAPI YAML:** no trailing whitespace on changed lines; match existing indentation.
- **Links:** repo-relative paths must resolve from the editing file.

Full checklist: `.cursor/rules/ci-super-linter.mdc` after `apm install`.

## SQL performance

- For non-trivial repository SQL: consider indexes, join cardinality, N+1 patterns, and unbounded result sets (task queues, result aggregation).

## Testing and verification

- Nx project `api-linter-service` (tag `lang:go`): `pnpm exec nx run api-linter-service:build` and
  `pnpm exec nx run api-linter-service:test` from the repository root. Or `go build ./...` and `go test ./...` from
  this directory (the module is in `go.work`; the image builds with `GOWORK=off`).
- For lint executor changes, consider unit tests with fixture specs; integration tests may require Spectral binary and DB.
- After REST changes, sanity-check OpenAPI parity with registered routes in `main.go`.

## Completion

- After substantive changes, propose **one** concise conventional-commit message.
- For an independent review, invoke `apihub-go-self-review` in a **new chat** or with a **different model**.

## Agent packages

One root `apm.yml` covers the repository; deploy with `apm install`
from the root (never `apm compile`). This module has no local package; only store packages apply:

- `apihub-go-developer` (skill and rule): use for any Go change here.
- `apihub-go-self-review` (skill): independent review of a finished diff, in a new chat.
- `go-conventions` (rules): comments, constants and HTTP codes, error handling, API-first OpenAPI (`docs/api/`,
  `controller/`), migrations (`resources/migrations/`), SQL performance (`repository/`).
- `apihub-deployment-authoring` (skill, root): use when a change needs Helm, Compose, or config reference updates.
- `github-ticket-implementation-planner`, `development-conventions`: planning from a ticket; always-on rules.

The store globs (`**/*.go`) also match the other Go modules; the portal-backend rules do not apply here.
