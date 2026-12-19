---
name: add-unit-test
description: >-
  Writes unit tests for psiquia using Vitest (test, test.each, expect, vi). Use when adding tests for a new utility, Zod schema, date helper, entry-point contract, or bug fix, or when updating existing tests.
---

# Add Unit Test (psiquia)

## Why it matters

psiquia runs tests with Vitest (`vitest run`). Do not install Jest, Mocha, or Chai, and do not place tests where the `include` pattern of `vitest.config.ts` does not match (otherwise `npm test` won't pick them up). Rule 08 defines the cycle (red, green, refactor) and the minimum case set. This skill is the procedure.

## Setup (only if the project has no Vitest yet)

1. `npm i -D vitest @vitest/coverage-v8`.
2. Set the `test` script to `vitest run` and add `test:coverage` as `vitest run --coverage`. `npm test` never runs coverage.
3. Create `vitest.config.ts` with `environment: "node"`, an `include` pattern that covers every folder that holds tests, the `@` alias used by the app, and `setupFiles: ["./vitest.setup.ts"]`.
4. Create `vitest.setup.ts` with the default Prisma mock, so no test needs a database.

## Steps

1. Check the existing files in `src/lib/__tests__/`. Extend a test file if one already covers the module. Otherwise create `<module>.test.ts` next to the others.
2. Write the test first and watch it fail on an assertion about behavior (Rule 08, Restriction 1). Only then write the code.
3. Copy [unit.test.ts.template](./assets/unit.test.ts.template) as the starting point.
4. Import `test`, `expect`, `vi`, and the lifecycle hooks you use from `"vitest"`. Import the target module with relative paths (for example `../validations`, `../date-utils`).
5. Use `test` and `test.each`, without `describe`. Name every test in English, starting with `should`. The first value of each `test.each` row is its description (`_description`).
6. Cover at least three cases per function or schema, plus its failure path:
   - Happy path (valid input and exact expected output, written by hand).
   - Boundary values (min/max lengths, `08:00` and `20:00`, leap years).
   - Invalid or rejected input (empty strings, out-of-range values, malformed input).
   - Failure: assert the returned failure value, or `toThrow(...)` with the kind of error (Rule 08, Restriction 5).
7. For an entry point (Server Action, Route Handler), keep Prisma mocked by `vitest.setup`, mock only what is missing with `vi.mock`, read mocks as `as unknown as Mock`, and set the default success mocks in `beforeEach`. Assert the returned value and, on every failure, `not.toHaveBeenCalled()` on the database or the transaction. A business rule found inside the entry point is extracted into a pure module first (Rule 05).
8. For date or timezone logic, follow the `utc3-dates` skill and pass an explicit `now`. If the code must read the clock, use `vi.useFakeTimers()` with `vi.setSystemTime()` and restore with `vi.useRealTimers()` in `afterEach`.
9. For environment values, use `vi.stubEnv` and restore with `vi.unstubAllEnvs()` in `afterEach`.

## Verify

- Run `npm test`. All tests (existing and new) must pass, and the new ones must have failed first.
- Run `npm run typecheck`. It must exit 0.
- If the task changed a business function, run `npm run test:coverage` when the script exists and report the result (Rule 08, Restriction 3).

## Don't

- Never install Jest, Mocha, Chai, or a second mocking library.
- Never use Vitest globals or `describe`. Import from `"vitest"` and use `test` and `test.each`.
- Never hit a live database or network from unit tests.
- Never use a real secret, CPF, phone number, e-mail, or patient data. Use obviously fake values.
- Never delete, `test.skip`, `test.only`, or loosen a test to get green (Rule 08, Restriction 10).
- Never put test files where the `include` pattern of `vitest.config.ts` does not match.
