---
name: apihub-dependency-cleanup
description: >-
  Audit, remove, move, or deduplicate dependencies across the qubership-apihub monorepo safely: use package-aware
  auditors instead of ad-hoc regex scans, check peerDependencies and runtime vs. type-only imports, prune dead scripts
  and docs, verify pnpm-lock.yaml with tools/lockfile-diff.js, test pnpm deploy --prod and bundled UI singletons, and
  avoid symptom workarounds. Use when cleaning up unused or redundant dependencies in package.json, pom.xml, or go.mod.
---

# Dependency cleanup (qubership-apihub)

Follow this procedure whenever you audit, prune, move, or deduplicate dependencies across the monorepo.

## 1. Audit with package-aware tools

Use real dependency graph tools (`knip`, `depcheck`, `mvn dependency:analyze`, `go mod tidy`) instead of ad-hoc
substring regex scripts.

- If a canonical audit tool fails in a restricted sandbox (for example, Maven `.m2` lock permissions or network
  isolation), rerun it outside the sandbox instead of silently downgrading to a regex scanner.
- Check `dependencies`, `devDependencies`, `peerDependencies`, and `optionalDependencies` on both leaf packages and
  wrapper manifests (such as `frontend/ui/package.json` and `frontend/api-doc-viewer/package.json`).
- Distinguish type-only imports (`import type`) from runtime value imports (such as TypeScript `enum` or constant
  imports like `OpenAPIV3.HttpMethods`). Any runtime import in a library belongs in `dependencies`, never
  `devDependencies`.
- Exclude documentation and agent-package prose (`docs/`, `agent-packages/`, `.agents/`, `.claude/`, `.cursor/`,
  `.opencode/`) when checking whether code references a dependency.

## 2. Remove dead scripts, configs, and docs together

When you remove a build, lint, or dev tool (such as `webpack` or `nodemon`), search the module and repository for
references to it:

- Delete or update dead `package.json` scripts and unused config files.
- Update module `AGENTS.md`, `README.md`, and CI workflows that still mention the removed tool or script.

## 3. Keep `pnpm-lock.yaml` strictly scoped

Dependency cleanup must not introduce unrelated upgrades or transitive churn.

- Start lockfile regeneration from the target base branch (for example, `origin/develop`) if the working lockfile has
  drifted.
- Inspect the lockfile delta before committing:

```bash
node tools/lockfile-diff.js origin/develop
```

- Expect zero unintended package additions or version bumps. Investigate every unexpected addition before proceeding.

## 4. Verify real runtime trees and bundles

Build success alone does not prove dependency correctness under pnpm strict resolution or bundler deduplication.

- **Production deployment check:** When changing dependencies of libraries used by deployed services (such as
  `api-processor` consumed by `build-task-consumer`), run `pnpm --filter <service> deploy --prod <temp-dir>` and
  verify that importing the built modules from `<temp-dir>` succeeds without `devDependencies`.
- **UI singleton check:** When changing React, MUI, or Emotion dependencies in `frontend/ui`, inspect actual Vite
  build `moduleIds` rather than counting strings in minified output. Confirm both a single bundled copy and the exact
  intended version (for example, `@emotion/react` and `@emotion/styled` at `11.10.6`).
- **Workspace build and tests:** Run `pnpm run build` (and `pnpm -r build` when touching workspace root or wrapper
  manifests) plus unit tests for affected packages.

## 5. Fix root causes, never patch symptoms

Never mask a build, test, or dependency conflict with a workaround.

- Do not exclude broken packages via root `--filter` flags, add temporary version pins, or silence checks to make CI
  pass.
- When evaluating candidate fixes, test each option against the real build, lockfile diff, and bundle output before
  recommending one.

## 6. Self-review before pushing

- Run the `apihub-pr-review` skill on the full branch diff.
- Follow `docs/development/workflow.md` for commit and PR titles: omit a single-module scope when the PR spans multiple
  areas or root files.
- Check PR template boxes honestly; do not mark documentation as updated when no documentation changed.
