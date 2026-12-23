# Rule 08 - Test First

Always active for new features, business functions, entry points, bug fixes and behavior changes.

The runner is `node:test` via `tsx` (`npm test`), with `node:assert/strict`. Never install Vitest, Jest, Mocha or Chai. See `docs/adr/003-testing-strategy.md`.

## Restrictions

### 1. Red first
Write the test before the code and watch it fail on a behavior assertion, not on an import or syntax error. For a bug, reproduce it in a test first.

### 2. Green is the minimum
Implement only what the tests require. Refactor only while green, without changing tests.

### 3. Minimum case set
Every business function covers: happy path, boundaries, invalid input and failure. Critical modules (encryption, billing, document validation, payments and receipts) cover every branch. There is no coverage script yet, so report the cases covered.

### 4. Edge cases
Test `null`, `undefined`, empty values and numeric limits, plus UTC-3 dates with explicit `now`, working hours, BRL cents, CPF, E.164 and PT-BR accents.

### 5. Failure paths
Assert the named failure, not just any error. Route Handler tests assert status and body shape, without leaking internals.

### 6. Deterministic and isolated
No database, network, real secrets or personal data. Pass the clock and random values as arguments. Restore `process.env` in `finally`.

### 7. Where tests live
`src/lib/__tests__/*.test.ts`, with relative imports, named after the module. Test business rules through their pure core.

### 8. Behavior, not implementation
Assert results and observable effects. Write expected values by hand. Names are in English and start with `should`.

### 9. Security constraints
Test that write schemas reject protected fields (`userId`, `role`, `sessionVersion`). State what was verified only by review.

### 10. Never weaken a test
No `skip`, `only`, deletion or looser assertion to get green.

### 11. Declared exceptions
Only copy, styling, documentation and logic-free configuration may skip test-first, and the task says so.

### 12. Other rules
Testing never justifies weakening any other rule.

## Before finishing
Run `npm run typecheck` and `npm test`, and report which tests failed first and which pass now.