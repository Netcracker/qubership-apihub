---
description: Skill trigger for the unit and component tests of the UI test framework in tests/ui-tests.
applyTo: "tests/ui-tests/src/{services,fixtures,test-setup,test-data,packages}/**/*.ts,tests/ui-tests/src/**/*.test.ts"
---

When changing the framework code of `tests/ui-tests/src/` (everything but the specs in `src/tests/`), or writing or
changing a `*.unit.test.ts` or `*.component.test.ts` there, apply the `ui-tests-testing` skill.
