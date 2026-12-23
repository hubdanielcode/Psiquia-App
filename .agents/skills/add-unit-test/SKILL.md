---
name: add-unit-test
description: >-
  Writes unit tests for psiquia with node:test via tsx. Use when adding tests for a utility, Zod schema, date helper or bug fix.
---

# Add Unit Test (psiquia)

Follow `.agents/rules/rule-08-test-first.md`. Never install Vitest, Jest, Mocha or Chai.

1. Extend the file in `src/lib/__tests__/` that already covers the module, or create `<module>.test.ts` there.
2. Start from [unit.test.ts.template](./assets/unit.test.ts.template). Use relative imports.
3. Write the test first and watch it fail.
4. Cover happy path, boundaries, invalid input and failure.
5. Run `npm test` and `npm run typecheck`.