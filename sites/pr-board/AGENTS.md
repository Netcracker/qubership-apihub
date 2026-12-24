# APIHUB PR board

Standalone React and Vite contributor tool, registered as the Nx project `pr-board`.
Read [the module README](README.md) before changing behavior.
Follow the [test stack ADR](../../docs/internal/adr/0011-pr-board-test-stack.md).

- Format with dprint and the root `.dprint.jsonc`; lint with ESLint and the ui-based `.eslintrc.json`
  (`pnpm --dir sites/pr-board run lint:fix`). The `test` target also runs lint.
- Run commands from the monorepo root: `pnpm exec nx run pr-board:<target>`.
- Targets: `dev` (fictional fixtures), `dev:live` (personal-token GitHub access), `build`, `test`, and `test:e2e`.
- `test` runs types, lint, and unit coverage; keep `node:test` tests as `*.test.ts` under `test/` (ADR 0011).
  Browser specs use kebab-case in `e2e/`, Chromium, and a separate mock server.
- Browser and screenshot tests are local tools; run them before a pull request that changes the UI.
- Run `screenshot-test` or `regenerate-screenshots` in the pinned Linux container; inspect changed Linux baselines.
- Set `DOCKER_BINARY` to `docker`, `podman`, or `wslc` to override the container engine (Podman on Windows, Docker
  elsewhere).
- Keep official repository presets in `src/defaults.ts` and detection defaults in `src/model/areas.ts`.
- `src/buildDefaults.ts` validates optional team overrides. Keep build variables in the Nx build inputs.
- Put pure classification, parsing, and URL logic in `src/model/` or `src/board/`, with matching unit tests.
  Use camelCase for other non-component `.ts` files and PascalCase for `.tsx` component files.
- `dev/` is the dev-server mock layer (Node Vite middleware and DEV panel); its files use kebab-case.
  It corresponds to Express mocks in `frontend/ui/packages/<spa>/server/`, not MSW `src/mocks/`.
- Use fictional repositories and people for mock data. Configuration tests may check the official presets.
- Personal tokens stay in browser storage and go only to GitHub. Builds require no credential or PR snapshot.
- The root Pages workflow publishes `dist/`; this module has no standalone deployment workflow or release group.
