---
name: ui-tests-test-plan
description: "Plans the Playwright UI tests of a feature in tests/ui-tests before they are written: analyzes the ticket and the React code, writes the test cases and the test data they need into tests/ui-tests/docs/regression/<feature>.md, and designs the test data setup and the page objects. Use only when the user asks to analyze a feature for UI tests, to plan or design its tests, or to write its test cases."
---

# Plan the UI tests of a feature

Plan in three steps, in order. Only the test cases are committed. The analysis and the design are notes for the user
and for the session that writes the tests: the specs and page objects replace them, so a copy in the repository would
only go stale.

Ask the user for the ticket or the description when you have neither.

## 1. Analyze the feature

Read the ticket and its links, the specs, page objects, and regression cases that already cover the feature, and its
React components in `frontend/ui`. In the components, find:

- the hierarchy from the main view to its sub-components, dialogs, and popups. Follow each event handler that opens a
  popup to the popup's own component and read its content;
- every `data-testid`, and each interactive element without one;
- the conditions that show or hide an element (`linterEnabled`, permissions);
- the exact texts of titles, messages, and tooltips, and the transformations applied to them;
- the endpoints the `/api` hooks call, and the types and enums of their data.

Report to the user what the feature does, its components with their test IDs and the missing ones, its rules, and its
endpoints.

## 2. Write the test cases

Write the cases into `tests/ui-tests/docs/regression/<feature>.md`, one file per feature, or add them to the file the
feature already has. `docs/regression/api-quality-tab.md` shows the format.

- Cover the happy path, validation and error states, boundary and empty states, and permissions.
- Give each case a unique ID in the form of the module (`P-<AREA>-<n>`) and a priority: Critical, Major, Normal, or
  Low. The ID is also the start of the title of the test that automates the case. A case whose state only a mocked
  response gives ends with `-M`.
- Mark a new case `manual`; the change that automates it turns it into `automated`.
- Describe behavior in general terms ("a document with errors", "the message about the issue"); file names and
  literal messages belong to the spec and to the Test data section.
- The Test data section holds what a tester has to know to prepare the data: the entities and their states, how to
  reach a state (N records of activation history need N+1 activations), product limits that affect setup or cleanup
  (an active ruleset cannot be deleted), the resource files and what each one contains, and the states that only a
  mocked response gives. Names of constants, hooks, retries, and cleanup code stay in the spec.

```markdown
# <Feature>

The automated cases run in [`<spec file>`](../../src/tests/<path>.spec.ts). The **Automation** line of each case says
whether its test runs, is skipped, or does not exist yet (`manual`).

## Test data

- <entity, its state, and how to reach it>

## Test Suite: <Suite>

### <ID> <Title>

- **Priority:** Critical | Major | Normal | Low
- **Automation:** manual | automated | skipped until [issue #<n>](url) is fixed | skipped: <reason>
- **Prerequisites:** <state before the test>

| Step        | ER          |
| ----------- | ----------- |
| 1. <action> | 1. <result> |
```

## 3. Design the test data setup and the page objects

Give the design to the user in the session, not in a file:

- test data setup: each entity with its lifetime (`_N` or `_R`) and the hook that creates it, and whether a test only
  reads it or creates it with the retry index, as the `ui-tests-authoring` skill describes;
- page objects: the tree from the parent page to its tabs, components, and dialogs, with the file path and the base
  class of each, and the `data-testid` values to add in `frontend/ui`. Reuse existing components and follow `pom.md`,
  which sits next to the `SKILL.md` of the `ui-tests-authoring` skill. The tree does not have to mirror the React
  components; it needs stable locators.

Then stop, and give the user the path of the case file and the design to review. Writing the specs, the page objects,
and the test IDs is the `ui-tests-authoring` skill.
