# PR board test stack

## Status

Proposed

<!-- markdownlint-disable MD001 -->

#### Date

#### Owner

@alagishev

#### Participants and approvers

APIHUB maintainers

#### Related ADRs

[0003](./0003-pnpm-nx-go-workspace-and-maven.md): the shared build graph.

<!-- markdownlint-enable MD001 -->

## Context

The PR board is an internal contributor tool: a static React page bundled by Vite that displays GitHub pull requests.
Testing covers pure classification, parsing, and URL logic; React components and hooks; layout; and screenshots.
Node.js 24 runs erasable `.ts` sources directly but cannot load `.tsx` components.
Browser tests use fictional GitHub fixtures and a fixed mock clock.

## Decision

We will use Node's built-in test runner for pure TypeScript logic, with type checks for browser and Node code.
The coverage gate in [package.json](../../../sites/pr-board/package.json) requires combined coverage of at least
95% of lines, 90% of branches, and 90% of functions in the `src/**/*.ts` modules loaded by unit tests.
We will use jsdom for unit tests that need DOM APIs but no layout: Markdown sanitizing and the Escape-key stack.

We will use Playwright with Chromium for browser flows and screenshots against a separate mock Vite server.
We will keep Linux screenshot baselines produced in the pinned Playwright container.
The container tag will follow the exact `@playwright/test` version, as implemented in
[linuxChecks.ts](../../../sites/pr-board/scripts/linuxChecks.ts).

We will run type checks, lint, unit coverage, and the build in CI.
Browser and screenshot tests will stay local and run before a pull request that changes the UI.

### Justification

- Jest is available in the workspace catalog and used by `api-diff` and `api-unifier` with `ts-jest`.
  Using it here would add runner and transform configuration for `.ts` tests that Node.js 24 already executes.
- Vitest would add another test runner and a Vite transformation pipeline for pure logic tests.
  Node's runner executes those sources directly.
- React Testing Library with jsdom would require transforming `.tsx` and would not test browser layout.
  Playwright covers component and hook behavior together with sticky headers, popovers, and screenshots.
- Cypress would add a separate browser testing stack.
  Playwright already provides the browser flows, screenshot assertions, and pinned container used by this module.
- Per-platform screenshot baselines would add image sets to regenerate and review for font and rendering differences.
  One Linux container keeps the browser and rendering environment consistent across contributor machines.
- Running browser tests in CI would slow down every pull request that touches this internal tool.
  The suite runs serially against a global mock scenario, and screenshots need a container with a temporary
  dependency install.

## Consequences

- Pure logic tests run directly under Node, and CI enforces their coverage thresholds without a TypeScript transform.
- React components and hook behavior are outside the coverage gate and depend on local browser tests.
- CI does not catch a UI regression in browser flows or screenshots; contributors must run these checks locally.
- Visual changes require regenerating and reviewing Linux baselines.
  Screenshot tests need Docker, Podman, or `wslc` (WSL containers), the matching Playwright container, and
  dependencies in a temporary workspace.
- Browser tests run one at a time because the mock server stores the selected scenario globally.
  This limits parallel execution and requires contributors to wait for the local suite before requesting review.
