---
name: ui-tests-authoring
description: "Writes and reviews the Playwright UI tests of APIHUB in tests/ui-tests: where specs, page objects, test data, and resources go, test IDs and annotations, test.step, assertions, test data and its cleanup, retry safety, and how to run and debug a spec. Use when adding, changing, or fixing a spec, a page object, test data, a fixture, or a resource file in tests/ui-tests, including a failing or flaky UI test."
---

# Playwright UI tests

`tests/ui-tests/.eslintrc.json` comes first, then this skill. The specs and page objects of the module mix current and
legacy patterns, so where the code next to the change differs from this skill, follow the skill; do not rewrite the
legacy code in a change that does not need it. Before you add or change a class under `src/packages/`, read
[pom.md](pom.md) in this skill's directory.

## Where things go

| What                | Portal                                                        | Agent                                 |
| ------------------- | ------------------------------------------------------------- | ------------------------------------- |
| Spec                | `src/tests/portal/<nn>-<area>/<n.n>-<feature>.spec.ts`        | `src/tests/agent/<nn>-<name>.spec.ts` |
| New spec of a fixed bug | `src/tests/portal/99-bugs/<issue>-<slug>/<slug>.spec.ts`, when no spec of a feature fits | the spec of the feature |
| Shared test data    | `src/test-data/portal/<category>.ts`                          | `src/test-data/agent/<category>.ts`   |
| Resource files      | `resources/portal/<category>/`                                | `resources/agent/`                    |
| Page objects        | `src/packages/portal/pages/<Page>/<Component>/<Component>.ts` | `src/packages/agent/pages/`           |

- File names: PascalCase for a page object, kebab-case for specs, test data, and helpers.
- Keep constants, data, and helpers in the spec. A large suite moves its helpers to a colocated `<suite>.support.ts`
  and its data to `<suite>.test-data.ts`; data moves to `src/test-data/` only when another suite reuses it. Most
  specs still import their data from `src/test-data/`: a new test there reuses the shared entities its spec already
  uses and declares its own data in the spec.
- Shared code lives in `src/services/` (`utils`, `test-data-manager`, `rest`, `expect-decorator`); look there before
  you write a helper. Read a required environment variable with `requireEnv()` from `@test-setup`, and add it to the
  table of variables in the module's `README.md`.
- Import through the aliases `@fixtures`, `@portal/*`, `@agent/*`, `@shared/*`, `@services/*`, `@test-data`, and
  `@test-setup`. Take `test` from `@fixtures`, and `expect`, `expectFile`, and `expectText` from
  `@services/expect-decorator`: they write readable steps into the report.
- A Portal spec, and every helper it imports, stays off `@agent/pages` and the `@test-data/agent` barrel. The barrel
  calls `requireEnv('AGENT_TEST_CLOUD')` at import, so a Portal run fails in its setup. Import the module you need,
  such as `@test-data/agent/packages`, and keep Agent navigation and assertions in `src/tests/agent/`.

## Test of a fixed bug

Search the specs for tests that already perform the user action that shows the bug (by the page object calls of that
action), and read them with their data. Then weigh a new test against an extension of one of them:

- A new test is isolated and checks only the bug. It is expensive only when it has to create entities, published
  versions most of all; repeated UI steps are cheap. Look for shared data first. Data that another test changes or
  leaves behind is not shared data, and a test that changes data needs its own (`Retry safety`).
- An extension can break the existing test: a new check that fails turns it red for another reason, and hides every
  check after it.

Write a new test when it needs no new entity. When it needs one, extend an existing test only if all of this holds:

- the test already performs the action on data that shows the bug;
- the new steps fit after all its checks, and only open the place that shows the result and assert it;
- its title, ID, annotations, steps, and checks stay as they are;
- the extended test passes a retry without adding a publication to the run. Moving a version that only this test uses
  from the setup into the test adds none.

Otherwise write the new test with the fewest entities that show the bug. Put it in the spec of the feature, or in a new
spec when none fits.

Link the issue of an extension in a comment above the new steps, not in a `URL` annotation: the report keeps one link
per test, and `URL` would replace the `Test Case` link. The comment only marks the bug; the step titles and
the assertions say what is checked:

```ts
// Covers the bug: https://github.com/Netcracker/qubership-apihub/issues/<issue>
```

## Spec structure

`src/tests/portal/00-serial/15-api-quality/` is a complete suite to copy: the spec, its `*.support.ts` modules, test
data created in hooks, and `usedResources`. Its hooks publish with `publishVersion`; new code uses
`publishVersionIfMissing`, as `Retry safety` says.

- Reach a feature through the UI in the test of its entry point, and with `goto()` or `gotoVersion()` in the others.

- When the feature has a file in `tests/ui-tests/docs/regression/`, change it in the same change as the tests: a new
  test gets a case with its ID and `Automation: automated`, a `manual` case that you automate becomes `automated`,
  and a skipped test gets `skipped` with the reason.
- Title: `P-<AREA>-<n> <behavior>` in the Portal, `A-<AREA>-<n> <behavior>` in the Agent, without brackets: a
  bracket is a character class in `--grep`. Older titles in brackets are legacy. The ID is unique in its project. A
  new regression test adds `-BUG-<issue>` to the ID (`A-SNP-5-BUG-837`), or is `P-BUG-<issue>` under `99-bugs/`. A
  test on a mocked response adds `-M`, and the variants of one case add `-YAML` or `-JSON`.
- Annotations: `` { type: 'Test Case', description: `${TICKET_BASE_URL}TestCase-<id>` } `` links the test case, with
  `TICKET_BASE_URL` from `@test-setup`; never write the host of the ticket system. `{ type: 'URL', description:
  <issue URL> }` links a fixed bug from its new test. `type: 'Issue'` is only for a test that is skipped or
  failing because of an open bug: the custom reporter counts a passed test with it as affected.
- Tags: `@smoke` for Critical and Major cases. CI skips `@flaky` and `@specific` (a test that needs a specially
  prepared stand); `@cleanup` belongs to the `Cleanup` project.
- Declare everything inside the `test.describe` that uses it, and what nested suites share in their parent. Order:
  constants; `TestFile`s; messages and tooltips; expected counts; `Group`, `Package`, and `Version` entities; mock
  data; `let` state; helpers under the comments `// Helper functions - Actions` and `- Assertions`; hooks; nested
  suites and tests.
- `ui-testing/no-browser-commands-in-tests` forbids `page` calls in a spec, such as `page.route()` or
  `page.waitForResponse()`. Put such helpers in the suite's `*.support.ts`, which disables the rule in its first line
  (`aq-summary.support.ts`), or move the call into a page object.
- Helpers are `const` arrow functions with explicit return types. A step that repeats more than twice becomes a
  helper, and the helper's step name stays generic (`Switch to test document`).
- Chain to the component you use instead of destructuring every level:
  `const { restApi } = portalPage.versionPackagePage.overviewTab.summaryTab.body`.

## `test.step`

- Wrap a call when the step name adds purpose (`Open dialog to verify its title`), or to group several actions or
  several assertions. A single call whose step name only repeats it stays unwrapped.
- Keep actions and assertions in separate steps; only a top-level step of a long test mixes them.
- A step name says what is checked, not the expected literal: `Verify ruleset displays correct info`, not
  `Verify Status chip shows Active`. A variable in the name is fine: `` `Verify ${rulesetName} is displayed` ``.

## Assertions

- Take every expected UI text from the code in `frontend/ui` that renders it, and keep it in a `MSG_` or `TIP_`
  constant, or in a function of its dynamic part. Reuse the display constants of `@portal/entities`
  (`LintRulesetStatuses`) before you define one, and apply the transformations the UI code applies, such as lodash
  `capitalize`. A regex such as `/success/i` proves nothing specific.
- With `toBeHidden()`, also assert an element that is always on that page, such as its title or a tab; otherwise a
  page that failed to load passes. After a dialog closes, check the page under it.
- Assert the most specific element that proves the state. Skip a child when its parent already proves it; a static
  title needs `toBeVisible()`, not its text.
- Use `expect.soft` for a group of independent checks, and `toBeEmpty()` instead of `toHaveText('')`.
- Tooltips: hover the element, then assert on the page-level `tooltip` (`portalPage.tooltip`), without a tooltip
  locator of your own. A disabled element takes no pointer events: hover it with `{ force: true }`.
- Icons: `toHaveIcon(<constant from @shared/entities>)` on the cell or button that holds the SVG, and
  `toHaveIconClass()` with a `CLASS_CODICON_*` constant of `@shared/components/custom/views/RawView` for a Monaco
  codicon. Do not skip an icon check.
- After a click that scrolls the page, assert `toBeInViewport()`.
- Dates: `formatDateToUI()` from `@services/utils` (dayjs, `DD MMM, YYYY`), computed once per suite and compared with
  `toHaveText` on the whole text.
- A copied URL: one `toContain` with the full path and its IDs, built the way the UI code builds it.
- A download: check the name and the content with `expectFile`, and keep the expected content in the `testMeta` of
  the `TestFile`.
- Search: part of a word, a longer part, clear, two words, another letter case, no match, with a count after each.

## Test data

- Fixtures: `apihubTDM` (`apihubTdmLongTimeout` for slow calls), `lintRulesetTdm`, `usersTDM`, `agentTDM`, and
  `restApihub`; the logged-in pages `sysadminPage` and `user1Page`.
- A constant of an entity starts with its type: `FILE_`, `MSG_`, `TIP_`, `RUL_`, `G_`, `PKG_`, `V_`, `WSP_`, `DSH_`,
  `A_WS_`, or `A_GR_`. A created entity ends with `_N` or `_R`:
  - `_N` is created in each run and deleted by `apihub-teardown.ts` unless `CLEAR_TD=skip`. Its alias and name carry
    `TEST_ID_N`: `` alias: `${ALIAS_PREFIX}P2-${process.env.TEST_ID_N}` `` with
    `{ testPrefix: true, testId: 'non-reusable' }`.
  - `_R` lives across runs, carries `TEST_ID_R`, and is deleted only with `CLEAR_TD=all`.
  - Put a suite's `_N` groups and packages under `VAR_GR` and its `_R` ones under `IMM_GR` (`@test-data/portal`). A
    child's package ID starts with its parent's, so it carries the parent's test ID and the teardown deletes it.
  - Any other name a test creates, a negative test included, is `` `${ALIAS_PREFIX}-<Name>-${testIdN}` ``: the
    teardown deletes by the `QS%-<testId>%` mask.
- The teardown deletes packages and versions (`deleteTestEntities`), so a suite does not delete them in `afterAll`.
  Restore what a suite changes globally, such as the active ruleset, in one `afterAll` of the outermost `describe`,
  next to `const testIdN = process.env.TEST_ID_N!`.
- A version is a `Version` object from `@test-data/props`, passed as is to `publishVersion` and `gotoVersion`.
- Create data in `beforeAll`, and set the state a test relies on through the TDM before the test opens the page, such
  as activating the ruleset it checks. A hook that publishes starts with `test.setTimeout(HOOK_PUBLISH_TIMEOUT)`.
- Mock a backend state the stand does not have, such as a disabled linter, with `page.route()`: fetch the real
  response and change it, for example drop `api-linter` from `extensions` of `**/api/v2/system/configuration`. Do not
  skip the test instead. The mock lives in the suite's `*.support.ts`, as `Spec structure` says.

## Retry safety

Playwright retries a failed test twice in a new worker and runs its `beforeAll` hooks again; the tests that have not
run yet also run the hook again, with retry 0.

- `createPackage` returns when the package exists. Publish the data that tests only read with
  `publishVersionIfMissing`: publishing an existing version again adds a revision. Create other entities, such as
  rulesets, only when none with the same name and API type exists.
- Create the data a test changes, or whose revisions it checks, in the test itself, with the retry index before the
  test ID: `` `${ALIAS_PREFIX}-Quality-Tab-${test.info().retry + 1}-${testIdN}` ``. In a `beforeAll`, the retry index
  is not unique.

## Resources in the report

Register the files that decide a test's result with `registerVersionFiles` or `registerRulesetFiles` from `@fixtures`
on the `usedResources` fixture; the report attaches them when the test fails. Register what the whole `describe` uses
in `beforeEach`, and remove `usedResources` from a test that adds nothing to it. A test on mocked responses registers
nothing.

## Run and debug a spec

Run from `tests/ui-tests` against a running stand configured in `.env` (`BASE_URL`, `TEST_USER_PASSWORD`, and for the
Agent `AGENT_TEST_CLOUD`):

```bash
pnpm exec playwright test <spec path> --project=Portal --reporter=line
```

- The setup projects run first and publish the shared data, which takes minutes on a fresh stand.
- Run headless; add `--headed` only when the user watches the browser.
- A failed test leaves `error-context.md` in its folder under `temp/test-results/`: the error, the test source, and a
  snapshot of the page. Read it first. Record a trace (`--trace=on`, then `pnpm exec playwright show-trace <zip>`)
  only when the snapshot does not explain the failure.
- When a test that used to pass fails, look for a changed test ID or text in the recent commits of the React
  components it covers (`git log -- frontend/ui/<path>`).
- Fix the cause. A spec waits with an auto-waiting assertion of `@services/expect-decorator`, never with
  `waitForTimeout`. A wait that no assertion covers, such as for the clipboard, belongs in the page object, with
  `expect.poll` of `@playwright/test` inside its step (`pom.md`). Add a missing method to the page object instead of
  working around it. The fixed waits after typing into a search (`SEARCH_TIMEOUT` in the global search specs) are
  legacy: assert the result, and where a stale list can match before the search request returns, wait for its
  response in the page object.
- After fixing a flaky test, run it with `--repeat-each=3`. To check retry safety, call
  `forceRetryForTesting(test.info())` from `@services/utils/debug` at the end of every test of the spec, run it, and
  remove the calls.
- Lint and type-check with the `apihub-frontend-gates` skill.

## Pitfalls

- An object literal that mixes shorthand and `key: value` fails `object-shorthand: consistent`: assign the value to a
  local variable and use shorthand for every key.
- Pass each path segment to `path.join` separately: `path.join(ROOT_RESOURCES, 'portal', 'api-quality')`.
- Create a data constant, a resource file, or a page object method before the spec imports it.
- No gate reports an unused import, variable, or fixture argument: remove them yourself.
- A list filtered by the text of a row that also holds chips or badges matches nothing exactly: filter by the child,
  as `navigateToParent` in [pom.md](pom.md) shows.
