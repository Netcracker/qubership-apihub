---
name: ui-tests-testing
description: "Tests the UI test framework of tests/ui-tests itself: unit tests (*.unit.test.ts, Playwright project Unit) of its services, fixtures, test setup, test data classes, and page object utilities, and component tests (*.component.test.ts, project Component) that check page object utilities on a running Portal. Use when changing the framework code of tests/ui-tests/src/ (everything but the specs in src/tests/), or when writing or changing a *.unit.test.ts or *.component.test.ts file in tests/ui-tests."
---

# Tests of the UI test framework

These tests check the framework, not the product: the services (the custom reporter, the utilities, the item
getter), the fixtures, the test setup, the test data classes (the names that the teardown deletes by), and the base
components. Whether a change owes a test, and how few are enough, is the `apihub-unit-testing` skill; this one gives
the files and the tools. The UI specs of the product are the `ui-tests-authoring` skill.

## Which kind

|                    | Unit                                                                                         | Component                                          |
| ------------------ | -------------------------------------------------------------------------------------------- | -------------------------------------------------- |
| File               | `<module>.unit.test.ts` next to the module                                                   | `<module>.component.test.ts` next to the module    |
| Playwright project | `Unit`, no retries                                                                           | `Component`, no retries, runs after `Apihub-Setup` |
| Checks             | a function or class without a browser: formatting, parsing, the reporter's counts and output | a page object utility against the real Portal      |
| Needs              | no stand                                                                                     | a running stand and `.env`, as the Portal specs do |

Write a unit test first. A component test is for behavior that only the real DOM shows, such as how
`createItemGetter` filters table rows; a mock `Locator` cannot show it.

## Unit tests

- Import `test` and `expect` from `@playwright/test`. `@fixtures` and `@services/expect-decorator` are for tests that
  drive a page.
- Import the module under test by its relative path (`./dates`), not through a barrel such as `@services/utils`. Keep
  a pure module free of `@test-setup`: it parses `BASE_URL` at import and throws when it is unset. The reporter
  modules import it, so their tests need `BASE_URL` in `.env`.
- Name the `describe` after the unit (`'formatDateToUI unit tests'`) and each test after its behavior. Check several
  inputs of one behavior with `expect.soft`, and generate tests from an array of cases when the cases differ only in
  data.
- Pin what depends on the machine: set `process.env.TZ = 'UTC'` in `beforeAll` for dates, and write files into a
  folder from `mkdtempSync(join(tmpdir(), '<prefix>-'))` that the test removes.
- Fake a `Locator` with a small class that implements `Partial<Locator>`, as `item-getter.unit.test.ts` does. Build
  reporter inputs with `createMockTestCase`, `createMockTestResult`, and `runReporterLifecycle` from
  `custom-reporter.test-helpers.ts`, and extend those helpers instead of writing another set.

## Component tests

- Write them like a Portal spec: `test` from `@fixtures`, `expect` from `@services/expect-decorator`, a logged-in page
  such as `sysadminPage`, and test data from `apihubTDM`.
- Create reusable `_R` groups and packages under `IMM_GR` in `beforeAll` with `createPackage`; `Apihub-Setup` creates
  `IMM_GR`, and `createPackage` skips a package that exists.
- Build the component under test in the test with an inline config, and assert each way of calling it.

## Run

From `tests/ui-tests`; a run prints the reporters of the config, so add `--reporter=line` for a short output:

```bash
pnpm exec playwright test --project=Unit --reporter=line <file>
pnpm exec playwright test --project=Component --reporter=line <file>
```

`pnpm exec nx run ui-tests:test-unit` runs all unit tests. CI runs neither project, and the `apihub-frontend-gates`
skill does not run them either, so run the tests of the module you changed before you report the change as done.
