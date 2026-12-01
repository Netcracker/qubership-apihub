# UI test agent packages

Local APM packages for `tests/ui-tests` of the qubership-apihub monorepo. They are listed in the root `apm.yml` and
deployed with `apm install` from the repository root.

| Package              | Contents                                                                                                                                                                                                                                                   | Applies to                                                              |
| -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| `ui-tests-authoring` | Skill `ui-tests-authoring` (specs, page objects in `pom.md`, test data, retry safety, running a spec, regression cases) and the user-invoked skill `ui-tests-test-plan` (feature analysis, cases in `docs/regression/`, data setup and page object design) | `src/**/*.ts`, `resources/**`                                           |
| `ui-tests-testing`   | Unit and component tests of the framework code: files, projects, fakes, and commands                                                                                                                                                                       | `src/{services,fixtures,test-setup,test-data,packages}/**`, `*.test.ts` |

The skills hold the conventions of the module: there is no separate coding guide. Do not run `apm compile`; the
`AGENTS.md` files are hand-written.
