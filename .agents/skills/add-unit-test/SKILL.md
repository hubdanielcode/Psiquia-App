---
name: add-unit-test
description: >-
  Writes unit tests for psiquia using Node's built-in test runner (node:test,
  node:assert/strict) executed via tsx. Use when adding tests for a new utility,
  Zod schema, date helper, or bug fix, or when updating tests in src/lib/__tests__/.
---

# Add Unit Test (psiquia)

## Why it matters

psiquia runs tests with `tsx --test src/lib/__tests__/*.test.ts` using Node's built-in `node:test` and `node:assert/strict`. Do not install Jest or Vitest, and do not place tests outside `src/lib/__tests__/*.test.ts` (otherwise `npm test` won't pick them up).

## Steps

1. Check existing files in `src/lib/__tests__/` — extend an existing test file if one already covers the module; otherwise create `src/lib/__tests__/<module>.test.ts`.
2. Copy [unit.test.ts.template](./assets/unit.test.ts.template) as the starting point.
3. Import from the target module using relative paths (e.g., `../validations`, `../date-utils`) so `tsx --test` resolves cleanly without extra config.
4. Cover at least three cases per function or schema:
   - Happy path (valid input and exact normalized output).
   - Boundary values (min/max lengths, `08:00` and `20:00`, leap years).
   - Invalid / rejection cases (empty strings, out-of-range values, malformed input).
5. If testing date or timezone logic, follow the `utc3-dates` skill and pass explicit `now` dates instead of relying on system time.

## Verify

- Run `npm test` — all tests (existing and new) must pass.
- Run `npm run typecheck` — must exit 0.

## Don't

- Never install Jest, Vitest, Mocha, or Chai.
- Never use `describe`/`expect` globals — use `test` from `node:test` and `assert` from `node:assert/strict`.
- Never hit a live database or network from unit tests.
- Never put test files outside `src/lib/__tests__/*.test.ts` unless you also update the `"test"` script in `package.json`.
