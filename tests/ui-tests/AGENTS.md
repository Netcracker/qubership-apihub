# APIHUB UI tests - Agent Instructions

Instructions for AI assistants working on `tests/ui-tests` of the qubership-apihub monorepo. Follow the root
[`AGENTS.md`](../../AGENTS.md) and [`tests/AGENTS.md`](../AGENTS.md).

## What this module is

Playwright end-to-end tests of the Portal and the Agents single-page applications of `frontend/ui`, written in
TypeScript with page objects and run against a deployed APIHUB stack. A change to visible UI behavior in `frontend/ui`
usually needs a spec here, and a test ID that a spec needs is added in `frontend/ui`.

## Layout

| Path | Purpose |
|------|---------|
| `src/tests/` | Specs (`portal/`, `agent/`, `adv/`), global setup and teardown, tools and cleanup (`utils/`) |
| `src/packages/` | Page objects of the Portal, the Agent, and the shared components |
| `src/test-data/` | Test data shared by several suites |
| `src/services/` | Test data managers, REST client, expect decorator, custom reporter, utilities |
| `src/fixtures/`, `src/test-setup/` | Playwright fixtures; environment, URLs, and timeouts |
| `resources/` | Files the tests upload |
| `docs/` | Custom reporter, runs on localhost, regression cases of each feature with their automation status |

## Build and test

- Nx project `ui-tests`. Install once at the repository root with `pnpm install` (not `npm ci`), then the browsers
  with `pnpm exec playwright install` from this folder.
- Lint and type check: `pnpm exec nx run ui-tests:lint:check` and `pnpm exec nx run ui-tests:typecheck`; for the
  touched files only, the `apihub-frontend-gates` skill.
- Run from this folder: `pnpm run test-e2e-portal`, `pnpm run test-component`, `pnpm run test-unit`, and
  `pnpm run cleanup`; the `Agent` and `ADV-*` projects with `pnpm exec playwright test --project=<name>`.
- Environment: `.env` with `BASE_URL`, `TEST_USER_PASSWORD`, and the other variables in `README.md`. End-to-end and
  component tests need a running APIHUB stack (Compose or Kind). CI on Kind runs the Portal and Agent projects through
  `.github/workflows/e2e-tests-kind.yml`, and Compose runs the Portal project only. CI runs neither `Unit` nor
  `Component`.

## Traps

- `CREATE_TD=all` and `CLEAR_TD=all` recreate or delete the reusable test data that other runs on the same stand
  use. Set them only when the user asks.
- The config retries a failed test twice. While you iterate on one spec, `--retries=0` saves two runs.

## Agent packages

Local packages (`agent-packages/`):

- `ui-tests-authoring` (rule for `src/**/*.ts` and `resources/**`): the skill `ui-tests-authoring`, used when writing,
  changing, or fixing specs, page objects, test data, or resources; and the skill `ui-tests-test-plan`, used only
  when the user asks to plan the tests of a feature.
- `ui-tests-testing` (skill and rule for the framework code, everything in `src/` but the specs in `src/tests/`, and
  for `*.test.ts`): use when changing the framework code or its unit and component tests.

Packages from other modules whose `applyTo` reaches this module: `apihub-typescript-coding` (TypeScript conventions),
`apihub-frontend-gates` (quality gates and the `frontend-verifier` subagent), and `apihub-unit-testing` (whether a
change in the framework code owes unit tests). A `data-testid` in `frontend/ui` is a contract with this module; the
`apihub-react-coding` skill covers it there. Store packages: `development-conventions`,
`github-ticket-implementation-planner`, `english-developer-style`, `markdown-line-length-120`.

Change a rule or a skill in its package source and run `apm install` from the repository root (never `apm compile`).
