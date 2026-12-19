# Rule 08 - Test First

Before completing any of these tasks, check the entire implementation against every applicable restriction below.

## When This Rule Applies

This rule is always active. It applies to any task that adds a feature, a Route Handler, a Server Action, or a business function, and to any bug fix or behavior change in existing code, even when the task does not explicitly mention tests.

Names used in this rule and in the examples (`calculatePackageCredits`, `buildInput`) are illustrative. When the project already has an equivalent (the `add-unit-test` skill and its template, the `vitest.setup` file with its default mocks, the existing builders and pure modules), use the existing implementation. The test runner is Vitest. Never install Jest, Mocha, or Chai, and never create a second test structure in parallel.

## What This Rule Protects

The goal is to guarantee that the code meets the defined requirements and does not merely look like it works. A feature that was demonstrated once is not a feature that was specified. This rule protects the application against four problems:

- **Code that only looks right:** an implementation written first and then covered by tests that were shaped to pass, so they prove nothing.
- **Untested edges:** the empty list, the `null`, the zero, the `08:00` boundary, and the failure path, which are exactly where a clinic's schedule, fees, and reminders break.
- **Silent regressions:** a change in a pricing, availability, or confirmation rule that no test notices until a professional does.
- **Rules that cannot be tested:** business logic buried in an action or a route, where the project's runner cannot reach it.

### The Cycle

| Step         | What happens                                                             | Evidence that must exist                                         |
| ------------ | ------------------------------------------------------------------------ | ---------------------------------------------------------------- |
| **Red**      | Write the tests that define the expected behavior. They MUST fail first. | The failing test names and the assertion that failed.            |
| **Green**    | Implement the minimum code needed for the tests to pass.                 | `npm test` passing, with the previously failing tests now green. |
| **Refactor** | Improve the structure while the tests stay green.                        | `npm test` and `npm run typecheck` passing after the refactor.   |

## Relationship With Other Rules

This rule complements Rules 01 to 07 and does not restate them:

- Rule 05, Restriction 6 requires business rules to be tested through their pure core. This rule decides **when** that test is written (first) and **what** it must contain (the minimum case set).
- Rule 07, Restriction 11 requires error paths to be tested. Restriction 5 below applies it to every function that can fail.
- Rule 03, Restriction 10 forbids real secrets and personal data in tests. Restriction 6 below applies it.
- Rule 01, Restriction 14 requires explicit allowlists of mutable fields. Restriction 9 below turns that into a test.
- `GEMINI.md` requires `npm run typecheck` and `npm test` to pass before a task is declared done. This rule defines what those tests must cover.

A test is never skipped, weakened, or deleted to make another rule easier to satisfy.

## Non-Negotiable Restrictions

### 1. Red First: A Failing Test Comes Before Any Production Code

- Write the tests that define the expected behavior before writing the implementation. They must fail first.
- If the function does not exist yet, create only its signature (an empty body or a `throw`) so the test can import it. The test must then fail on an **assertion about behavior**, not on a missing export, a typo, or a syntax error. A red that fails for the wrong reason proves nothing.
- Run `npm test` and confirm which tests fail and why before moving on. Report them (Audit Reporting Requirements).
- A test that passes the first time it runs, before any implementation exists, tests nothing new. Fix the test or the claim.
- For a bug fix, write the test that reproduces the bug first, watch it fail, then fix the code. The test stays as the regression guard.

**Correct example:**

```ts
import { expect, test } from "vitest";

// 1. RED: the test defines the behavior and fails on the assertion.
test("should debit one credit per session and never go below zero", () => {
  expect(calculatePackageCredits({ remaining: 3, sessions: 1 })).toBe(2);
  expect(calculatePackageCredits({ remaining: 0, sessions: 1 })).toBe(0);
});

// 2. GREEN: only now the minimum implementation is written.
export function calculatePackageCredits({ remaining, sessions }: { remaining: number; sessions: number }) {
  return Math.max(0, remaining - sessions);
}
```

**Incorrect example:**

```ts
// Incorrect: the implementation came first, and the test was written to match it.
// It passed on the first run, so it never proved that it can fail.
```

### 2. Green Is the Minimum, and Refactor Happens Only on Green

- Implement the minimum code that makes the tests pass. Behavior that no test requires is not added.
- Do not introduce an abstraction, a service, or a generic helper in the green step. A service exists only when there is a business rule to protect (Rule 05, Restriction 1).
- Refactor only while every test is green. Run `npm test` after each meaningful step, and `npm run typecheck` before finishing.
- A refactor never changes a test. If a test must change, the behavior changed, and that is a new red step.

### 3. Every Business Function Gets the Minimum Case Set

- A **business function** is any function that decides something the product promises: fees and package credits, availability and conflicts, plan gating, commission status, reminder eligibility, confirmation status, receipt rules, date and working-hour logic, and every Zod schema that guards a write.
- Each business function has at least these cases: a happy path with the exact expected output, boundary values, invalid input, and a failure path (Restriction 5).
- Business functions reach at least **80% coverage** of their lines and branches. The cases above are the requirement, and the percentage is the floor that confirms them. Reaching 80% with weak assertions does not satisfy this rule.
- **Critical modules reach 100% of their branches.** These are the modules where a wrong result costs a professional or a patient directly: encryption of clinical records (`clinical-crypto.ts`), billing and plan gating (`billing.ts`), document validation (`isValidCPF` and its helpers in `clinic-utils.ts`), and money that leaves the system as a payment or a receipt (`pix-brcode.ts`, `fiscal-utils.ts`). A branch that cannot or should not be covered is listed in the report with the reason (for example, a defensive `default:` that is unreachable by construction). Silence about an uncovered branch is a violation.
- A new module that encrypts or decrypts data, validates a legal document, calculates a charge, or produces a payment or receipt value joins this list in the same task.
- Coverage is measured with `vitest run --coverage`, using the `@vitest/coverage-v8` provider, with the 80% floor and the 100% per-file thresholds of critical modules declared in `vitest.config.ts`. It runs as its own script (`test:coverage`) and never changes the behavior of `npm test`. Until that script exists, the task reports the cases covered for each function it created or changed.

### 4. Edge Cases Are Mandatory, Including the Project's Own

Every function that accepts input is tested with the edge cases that apply to its types:

- `null` and `undefined` where the type allows them.
- An empty array, an empty string, and a whitespace-only string.
- Numeric limits: `0`, a negative number, the maximum, `NaN`, and a non-integer where an integer is required.

The domain adds its own edges, and they are tested whenever the function touches them:

- **Dates and time:** UTC-3, `DD/MM/YY`, explicit `now`, and day and month rollovers, following the `utc3-dates` skill. Never rely on the system clock.
- **Working hours:** `08:00` and `20:00` (the defaults), the `06:00` to `22:00` range, and the `30`, `45`, `50`, and `60` minute durations.
- **Money:** BRL as non-negative integer centavos, `0`, and rounding.
- **Brazilian formats:** CPF Modulo-11 (valid, invalid, repeated digits), WhatsApp E.164 (`55` + DDD + 8 or 9 digits), and PT-BR text with accents.
- **Leap years** and holidays where availability depends on them.

**Correct example:**

```ts
test.each([
  ["accents", "Dra. João Pérez", "dra-joao-perez"],
  ["an empty string", "", null],
  ["whitespace only", "   ", null],
  ["a length below the 3 character bound", "ab", null],
  ["a length above the 50 character bound", "a".repeat(51), null],
])("should normalize the booking slug for %s", (_description, input, expected) => {
  expect(normalizeBookingSlug(input)).toBe(expected);
});
```

### 5. Failure Paths Are Tested

- Every function that can fail has at least one test of its failure.
- Expected failures are values (Rule 07, Restriction 1), so the test asserts the returned failure: `success: false`, the message, the field errors, or the discriminated result.
- Unexpected failures are exceptions, so the test asserts them with `expect(() => ...).toThrow(...)` or `await expect(...).rejects.toThrow(...)`, checking the kind of error and not only that something threw.
- A Route Handler test covers each error branch for its **status and the shape of its body**, including that the body does not leak a variable name, a provider message, or an identifier.
- A failure test never accepts "any error". It names the failure it expects.

### 6. Tests Are Deterministic and Isolated

- Tests use Vitest and import what they need from `"vitest"` (`test`, `expect`, `vi`, `beforeEach`, `afterEach`, `type Mock`). No globals, and no other runner or assertion library.
- Write tests with `test` and `test.each`, without `describe`. A `test.each` table takes a description as its first value (`_description`), so each row reads as its own case.
- Never hit a live database or a network from a test. Prisma is mocked once in `vitest.setup`, and a test mocks explicitly only what the setup does not provide (for example session validation, through `vi.mock`). Read mocks through a typed cast (`as unknown as Mock`).
- A mock never replaces a business rule. Move the rule into a pure module and test that first (Restriction 7). The Prisma mock exists to prove the entry point's contract: what it returns and whether persistence was reached.
- Build inputs with helpers that accept overrides (`buildValidSession`, `buildInput`) and keep data constants at the top of the file. `beforeEach` sets the default success mocks, so each test only changes what it is about.
- Never use a real secret, a real CPF, a real phone number, a real e-mail, or real patient data. Use obviously fake values (`sk_test_unit_only`, a generated valid CPF that belongs to nobody) (Rule 03, Restriction 10).
- Pass `now` and any other clock or random input as an argument. If the code under test reads the clock itself, fix it with `vi.useFakeTimers()` and `vi.setSystemTime()`, and restore it with `vi.useRealTimers()` in `afterEach`. A test never depends on the current date, on `Math.random`, or on another test having run before it.
- A test that changes `process.env` uses `vi.stubEnv` and restores it with `vi.unstubAllEnvs()` in `afterEach`.
- Vitest and its built-in `vi` are the only test tooling. Do not add another test framework, assertion library, or mocking library. The coverage provider of Restriction 3 is the only addition.

### 7. Test Where the Runner Looks, Through the Pure Core

- The `test` script runs `vitest run`, and the `include` pattern in `vitest.config.ts` decides which files are tests. A test placed where that pattern does not match never runs, so it is not a test.
- Name the file after the module it covers (`billing.test.ts` for `billing.ts`) and keep it in the folder the project already uses for tests. Extend the existing file when one covers the module. Never name a file after a project phase.
- A business rule lives in a pure module or a service (Rule 05, Restriction 1). If a task finds the rule inside an action, a route, or a page, it extracts the pure rule first, writes the red test against it, and then makes the entry point delegate.
- Entry points stay thin, so their tests cover the contract and not the rule: an invalid session, invalid input, a missing record, and an unexpected error each return the expected failure, and the database or transaction was not called (`expect(...).not.toHaveBeenCalled()`). A Route Handler is called directly with a `Request` for its authentication, signature, and status branches. A middleware or proxy is tested through a small helper that builds the request (`callProxy(path, hasSession)`) and returns the response, the redirect URL, and whether the request passed through.

### 8. Tests Assert Behavior, Not Implementation

- Assert outputs, returned results, statuses, and observable effects. That includes whether a boundary (the database, a provider) was or was not called. Never assert that a private helper was called, or how many times.
- Every test contains an assertion that can fail. A test with no assertion, or one that asserts only that no error was thrown, does not count.
- One behavior per test, with a name in English that starts with `should` and states the behavior and its cases (`should reject a booking slug below 3 characters`).
- Never copy the production formula into the test to compute the expected value. Write the expected value by hand.

### 9. Security and Rule Constraints Are Tested Where They Are Pure

- A Zod schema that guards a write is tested to reject the protected fields it must never accept (`userId`, `role`, `sessionVersion`, ownership and relationship fields) and to reject unknown keys where the schema strips or forbids them (Rule 01, Restriction 14).
- The password policy, token generators, and hashing parameters are tested through their pure helpers (Rule 06).
- Error translation, stored error codes, and route statuses are tested as Rule 07, Restriction 11 requires.
- A rule that depends on the database itself (RLS, the real query) cannot be tested through a mock. The arguments of the mocked call may be asserted (for example, that the `where` filter contains the owner), but the rule is verified by the audit checklists of Rules 01 and 05, and the task states that it was verified by review and not by a test.

### 10. Never Weaken a Test to Get Green

- Never delete, skip (`test.skip`), or isolate (`test.only`) a test, and never loosen an assertion, to make `npm test` pass. A committed `test.only` silently disables every other test in the file.
- A pre-existing failing test is a finding. Fix the cause, or report it with the evidence. A test is removed only when the behavior it protected was removed on purpose, and the task says so.
- Never change production behavior and the test that guards it in the same step without a red step in between.
- Never claim a task is done because the new tests pass while an old one fails.

### 11. Exceptions Are Declared, Never Silent

- A change that cannot be driven by a test is stated as such, with the reason, instead of silently skipping this rule. These are the only accepted cases: copy and wording, styling and layout, documentation, and configuration with no logic.
- A change in an exception category that also changes logic is not an exception. The logic part follows this rule.
- "It is hard to test" is not an exception. It is a signal that the rule is in the wrong layer (Restriction 7).

### 12. Compatibility With Rules 01 to 07

- Writing tests first never justifies weakening authentication, validation, ownership, rate limiting, or an error contract to make a test simpler.
- Test fixtures never include real secrets or personal data, even when a task is "only a test" (Rule 03, Restriction 10).
- Moving logic into a pure module to make it testable keeps Rule 05 intact: the pure module has no Prisma, no `node:*`, and no `process.env`.

## Existing Patterns to Follow

- The `add-unit-test` skill and its template, kept in sync with this rule: Vitest, `test`, `expect`, `vi`, relative imports, and at least three cases per function.
- The `vitest.setup` file with the default Prisma mock, and `vi.mock` with `as unknown as Mock` for anything else.
- Builders with overrides, data constants at the top of the file, and a `beforeEach` that sets the default success mocks.
- `test.each` tables with a description as the first value, and test names that start with `should` and state the cases.
- Failure tests that assert the returned failure and `not.toHaveBeenCalled()` on the database or the transaction.
- The `callProxy(path, hasSession)` helper for middleware and proxy tests.
- Pure rule modules with tests: `clinic-utils.ts`, `directory-utils.ts`, `billing.ts`, `booking-utils.ts`, `assistant-utils.ts`, `validations.ts`, `date-utils.ts`.
- Route Handlers tested by calling `GET` and `POST` with a `Request`, and `vi.stubEnv` to set the environment (`api-routes.test.ts`).
- A signed webhook request built with `Stripe.webhooks.generateTestHeaderString` and a fake key (`stripe-webhook.test.ts`).
- Explicit `now` for date logic, as the `utc3-dates` skill requires.
- The `pre-commit-check` skill as the deterministic gate: secrets, typecheck, and `npm test`.

## Legacy Patterns Not To Copy

Parts of the existing code and tooling predate this rule. When a task touches one of these, fix the pattern as part of the task when it is in scope, or report it. Never copy it into new code, and never treat it as precedent.

- The suite runs on `node:test` and `node:assert/strict` through `tsx --test`. `package.json` has no Vitest, no `vitest.config.ts`, and no setup file, and the `add-unit-test` skill and its template still describe `node:test`. Migrating the suite is a project-level task and is reported, not started silently inside another task. No file mixes both runners (Restrictions 6 and 7).
- `package.json` has no coverage script and no threshold, so neither the 80% floor nor the 100% target for critical modules can be measured today (Restriction 3). The tests of `clinical-crypto.ts`, `pix-brcode.ts`, and `fiscal-utils.ts` sit inside phase-named files, so it is hard to tell which branches they leave uncovered.
- No test file references `confirmation-status.ts`, `google-calendar-sync.ts`, or `whatsapp-dispatcher.ts`. The reminder eligibility, the confirmation transition, and the sync rules have no tests of their own (Restrictions 3 and 7).
- No test imports anything from `src/actions`, so the logic that still sits inside actions, such as the lead lifecycle, the conflict checks, and the package credit debit in `appointments.ts`, has no test. Extract the pure rule when a task touches it (Rule 05, Legacy Patterns), and cover the action's failure branches through the Prisma mock (Restriction 7).
- Test files are named by project phase and mix modules: `phase2.test.ts`, `phase3-integrations.test.ts`, and `differentiators-and-hardening.test.ts` (Restriction 7).
- The environment helper is written twice, as `withEnv` in `api-routes.test.ts` and as `withWebhookEnv` in `stripe-webhook.test.ts`. Under Vitest, both are replaced by `vi.stubEnv` and `vi.unstubAllEnvs()` (Rule 05, Restriction 4, and Restriction 6).
- The gate is manual. There is no CI workflow and no git hook in the project, and `pre-commit-check.ps1` is a PowerShell script, so nothing forces `npm test` to run before a commit.
- The `test` script's glob matches a single directory, so a test file placed in a nested folder is silently never executed. The `include` pattern of `vitest.config.ts` must cover every folder that holds tests (Restriction 7).

## Mandatory Test First Audit

Before completing any task that adds a feature, an endpoint, a business function, a bug fix, or a behavior change, audit the entire affected implementation. The audits of Rules 01 to 07 still apply.

### Required Verification Checklist

1. Identify every business function the task creates or changes, and the test file that covers each one.
2. Verify that the tests were written before the implementation, and that each failed first on a behavior assertion and not on an import, typo, or syntax error.
3. Verify that the implementation is the minimum that makes the tests pass, with no behavior that a test does not require.
4. Verify that every refactor happened with the tests green, and that no test was changed during a refactor.
5. Verify that every business function has a happy path, boundary values, invalid input, and a failure path (Restrictions 3 and 5).
6. Verify the mandatory edge cases that apply: `null` and `undefined`, empty array, empty and whitespace strings, numeric limits, and the project's own (UTC-3 with explicit `now`, working hours, centavos, CPF, E.164, accents).
7. Verify, with the coverage script, that coverage of each business function is at least 80%, that critical modules (Restriction 3) reach 100% of their branches or list each uncovered branch with its reason, and that the cases covered are reported when coverage cannot be measured.
8. Verify that failure tests assert a named failure, and that Route Handler tests assert the status and the body shape without leaks.
9. Verify that tests are deterministic and isolated: no database, no network, no real secrets or personal data, explicit `now`, and the environment restored with `vi.unstubAllEnvs()`.
10. Verify that tests are matched by the `include` pattern of `vitest.config.ts`, are named after the module they cover, and use `test` and `test.each` with explicit imports from `vitest` and names that start with `should`.
11. Verify that logic found in an entry point was extracted into a pure module before it was tested.
12. Verify that every test has an assertion that can fail and asserts behavior, not implementation.
13. Verify that Zod schemas that guard writes are tested to reject protected fields.
14. Verify that no test was skipped, isolated with `test.only`, deleted, or loosened to get green.
15. Verify that any change without a test-first cycle is declared with its reason and falls in an accepted exception category.
16. Verify that every legacy pattern the task touched was fixed or reported, and that none was copied.
17. Verify that `npm run typecheck` and `npm test` pass.

### Audit Reporting Requirements

- Report, for each business function, the tests that failed first and why, and the tests that now pass.
- If a requirement cannot be verified (for example, coverage without a coverage script, or a rule that depends on the database), state what remains unverified and why.
- Never claim a task is done merely because the tests pass. State that they failed first.
- Never silently skip a requirement of this rule.
- Never mark an audit as successful when any applicable mandatory requirement remains unresolved.
- Do not weaken, skip, or delete a test to make the suite pass without first addressing the underlying defect.

## Final Test First Principle

A test written after the code is a description of what the code happens to do. A test written before it is a promise about what the code must do. Psiquia handles a professional's schedule, fees, and reminders, and every rule that nobody wrote a failing test for is a rule that the next change can break without anyone noticing.

Red first, then the minimum, then a cleaner shape with the tests still green. The edges, the empty values, and the failure paths are not extras: they are where the product is actually used.

**Never sacrifice tests for convenience, implementation speed, or a green build that proves nothing.**
