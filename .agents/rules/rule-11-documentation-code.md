# Rule 14 - Documentation as Code

Before completing any of these tasks, check the entire implementation against every applicable restriction below.

## When This Rule Applies

This rule is always active. It applies to any task that creates or modifies a function, a class, a module, a file, a hook, a component, a Server Action (`src/actions`), a Route Handler (`src/app/api`), a pure module or service in `src/lib`, or the `README.md`, even when the task does not explicitly mention documentation.

Names used in this rule and in the examples (`calculateMonthlyRevenueCents`, `isSlotWithinWorkingHours`, `AppointmentRevenueInput`) are illustrative. When the project already has an equivalent (the comment style of `src/modules/clinical/infrastructure/clinical-crypto.ts`, the `readme` workflow, the `add-crud-feature` and `add-unit-test` skills, `.env.example`), use the existing implementation. Never install a documentation generator, never create a parallel `docs/` folder for what the code and the README can say, and never rename existing code just to match these examples.

## What This Rule Protects

Self-documenting code reduces maintenance overhead and prevents outdated documentation. A document that lives apart from the code is a document that stops being true. This rule protects the application against four problems:

- **Names that hide intent:** `ue`, `calc`, `val`, and `data`, where the reader must open the function to learn what the value is.
- **Functions that do several jobs:** an action that validates, checks ownership, applies a business rule, writes, and notifies, so it can be neither described in one sentence nor tested in isolation.
- **Missing contracts:** a public function whose parameters, return value, and failure modes exist only in the head of whoever wrote it.
- **Documentation that rots:** comments that repeat the code, commented-out code, TODOs that nobody owns, and a README that no longer matches the project.

### Clarity Hierarchy

The levels are ordered. A better name comes before a comment, and a smaller function comes before a longer description.

| Level | What it means                                             | Enforced by   |
| ----- | --------------------------------------------------------- | ------------- |
| 1     | **Descriptive names:** the code says what each thing is.  | Restriction 1 |
| 2     | **Small functions:** each one does one thing.             | Restriction 2 |
| 3     | **TSDoc on public functions:** the contract is written.   | Restriction 3 |
| 4     | **A living README:** setup, usage examples, architecture. | Restriction 4 |

## Relationship With Other Rules

This rule complements Rules 01 to 10 and does not restate them:

- Rule 05, Restrictions 1 and 2, decide that entry points only authenticate, validate, delegate, and respond. Restriction 2 below is how that shows up in the size and the job of a function. Rule 05, Restriction 3, says that every export of a `"use server"` file is a public endpoint, so every one of them is a public function under Restriction 3 below.
- Rule 07, Restriction 1, says expected failures are values and unexpected failures are exceptions. `@throws` documents only the second kind, and the named results go in `@returns`.
- Rule 08 makes the test names part of the documentation and requires business rules to be testable through their pure core. Small functions (Restriction 2) are what makes that possible.
- Rules 03, 06, and 10 forbid real secrets, real personal data, and production values in source, tests, and prompts. The same applies to a TSDoc block, a comment, a README, and every example in them.
- Rule 09 makes git the history of the project. Restriction 6 below follows from it, and Rule 09, Restriction 5, keeps the commit body for the what and the why.

A comment or a document is never used to justify bypassing, relaxing, or skipping a requirement of another rule.

## Non-Negotiable Restrictions

### 1. Names Say What the Thing Is

- Prefer `userEmail` over `ue`, and `calculateMonthlyRevenueCents` over `calc`. Follow the casing the project already uses: `camelCase` for variables and functions, `PascalCase` for types and components, `UPPER_SNAKE_CASE` for constants.
- A boolean reads as a question: `isPaid`, `hasActiveSubscription`, `canReschedule`.
- A value with a unit or a format carries it in the name, as the schema already does: `priceCents`, `durationMinutes`.
- No abbreviation that the team has not already adopted, and no one-letter name outside a short loop index or a generic type parameter. `data`, `result`, `temp`, and `val` are not names for a value that matters.
- A name that needs a comment to be understood is the wrong name. Rename it before documenting it.
- This restriction applies to new and changed code. Renaming existing code is part of the task only when the task touches it (Legacy Patterns).

**Correct example:**

```ts
// The name carries the meaning and the unit of the value.
const pendingRevenueCents = sumUnpaidAppointmentsCents(appointments);
const hasActiveSubscription = subscription !== null;
```

**Incorrect example:**

```ts
// Incorrect: the reader must open both functions to learn what these values are.
const mrc = calc(appts);
const sub = s !== null;
```

### 2. One Function, One Job

- Each function does one thing. If its description needs the word "and", split it in two.
- The test is the sentence, not the line count. Describe the function in one sentence without "and" and without "or". If that is impossible, it has more than one job.
- Validation, ownership, the business rule, persistence, and side effects (WhatsApp, e-mail, calendar) are different jobs and live in different functions (Rule 05, Restrictions 1 and 2).
- A business decision is extracted into a pure function that receives its inputs as parameters, so it is tested without a database (Rule 05, Restriction 6, and Rule 08).
- Splitting a function never moves logic into an entry point and never loosens validation, ownership, or an error contract.

**Correct example:**

```ts
// Each function has a single job and a description without "and".
export function isSlotWithinWorkingHours(slot: Slot, config: ScheduleConfig): boolean {
  /* ... */
}
export function hasSlotConflict(slot: Slot, existing: Slot[]): boolean {
  /* ... */
}
```

**Incorrect example:**

```ts
// Incorrect: validates the slot, checks conflicts, writes the appointment, and sends the reminder.
export async function createAppointmentAndNotify(input: unknown) {
  /* 200 lines */
}
```

### 3. Every Public Function Has a TSDoc Contract

- A public function is every export of a file in `src/lib` and `src/actions` (every export of a `"use server"` file is a public endpoint, Rule 05, Restriction 3), every Route Handler method, every exported class, and every exported hook.
- The TSDoc block states:
  - a **description** of what the function does and why it exists, in one or two sentences;
  - one `@param` for **each parameter**;
  - the `@returns` value, naming the result shape and the failure codes when the function returns a result (Rule 07, Restriction 2);
  - one `@throws` for **each exception** that can propagate, which are the unexpected failures only (Rule 07, Restriction 1). A function that cannot throw omits `@throws`.
- The description states the contract, not the implementation. It says what the caller can rely on, not how the body works.
- TSDoc is written in English, like the rest of the code and the rules. Messages shown to the person stay in PT-BR (`GEMINI.md`).
- A private helper does not need a full block. A good name (Restriction 1) is its documentation, and a one-line comment is allowed only when the reason is not obvious (Restriction 5).
- The block and the signature change in the same commit. A TSDoc that contradicts the code is a defect, not a style issue.
- A TSDoc block never contains a real secret, a real CPF, phone number, e-mail, or patient name, or a production value (Rules 03 and 10).

**Correct example:**

```ts
/**
 * Sums the session fees already received in the month that contains `now`, in centavos.
 * Appointments without a price count as zero, so an unpriced session never distorts the total.
 *
 * @param appointments - Appointments of one professional, already filtered by ownership (Rule 01).
 * @param now - The reference instant, passed explicitly so the result is deterministic.
 * @returns The received revenue of the month in BRL centavos, never negative.
 * @throws {RangeError} If `now` is an invalid date.
 */
export function calculateMonthlyRevenueCents(appointments: AppointmentRevenueInput[], now: Date): number {
  /* ... */
}
```

**Incorrect example:**

```ts
// Incorrect: no contract, an abbreviation, and comments that repeat the code.
export function calc(a: any[], d: Date) {
  let t = 0; // total
  for (const x of a) t += x.priceCents ?? 0; // add the price
  return t;
}
```

### 4. The README Is Alive

- The project has a `README.md` at the root, and it contains at least:
  - **Setup:** the prerequisites, the install command, how to copy `.env.example` to a local `.env` with development values only (Rule 10, Restriction 2), and the commands that exist in `package.json` (`dev`, `typecheck`, `test`).
  - **Usage examples:** how a developer runs the project, runs the tests, and adds a feature with the existing skills (`add-crud-feature`, `add-unit-test`). Examples use fake data and `example.test` domains.
  - **Basic architecture:** the stack, the layer map of Rule 05, the main folders, and where the rules (`.agents/rules`), skills, and workflows live.
- The README never describes a feature, a script, a route, or an environment variable that does not exist. It names variables, never their values (Rule 03, Restriction 1).
- A task that adds or removes a script, an environment variable, a route, an integration, or a main folder updates the README in the same commit (Rule 09, Restriction 7).
- The README links to the rules and to `GEMINI.md` instead of copying them. A copy is a second source of truth that will go stale.
- The README never contains a secret, a production connection string, a real recipient, or the production domain as a sample value (Rule 10, Restriction 7).

### 5. Comments Explain Why, Never What

- Never write a comment that repeats the code: `i += 1; // increment i`.
- A comment is allowed when it explains something the code cannot say: the reason for a business rule, a constraint from a provider or from the LGPD or CFP, a non-obvious decision, or a workaround with a reference.
- If a comment is needed to explain **what** the code does, the name or the function is wrong. Rename or extract (Restrictions 1 and 2).
- Authorship, dates, and change history never go in comments. Git keeps them (Restriction 6).

**Correct example:**

```ts
// The provider retries on any non-2xx, so an already handled duplicate must still return 200.
```

**Incorrect example:**

```ts
// Incorrect: says nothing that the code does not already say.
index += 1; // increment index
```

### 6. No Commented-Out Code

- Never leave code in a comment, an `if (false)` block, or a disabled branch. Delete it. Git keeps the history (Rule 09).
- A test is never commented out, skipped, or isolated to get green (Rule 08, Restriction 10).
- If a piece of code might be needed later, it lives in a branch or in the history, never in the file.

### 7. No TODO Without a Ticket

- Every `TODO`, `FIXME`, and `HACK` carries a reference to an issue or ticket: `// TODO(#142): replace the manual retry with the provider's idempotency key.`
- A TODO without a reference is removed, or turned into an issue, before the task is declared done. When the project has no tracker for the task, ask the person which reference to use instead of inventing one.
- A TODO never marks a known gap in security, validation, ownership, or secrets handling. That gap is fixed in the task or reported (Rule 01).

### 8. Documentation Ships in the Same Change as the Code

- The TSDoc is written with the function, and the README is updated with the change that makes it outdated. Documentation is never a follow-up task.
- A task that creates a public function, a class, a module, or a file is not complete while any of them lacks what Restrictions 3 and 4 require.
- A change that makes an existing comment, TSDoc block, or README section false fixes it in the same commit. A document that is known to be wrong is removed or corrected, never left.

### 9. Compatibility With Rules 01 to 13

- Documenting a function never justifies exposing an internal in the text: no secret names with values, no stack traces, no provider messages (Rules 01, 03, and 07).
- Splitting a function for clarity keeps Rule 05 intact. The pure function has no Prisma, no `node:*`, and no `process.env`, and the entry point still authenticates, validates, delegates, and responds.
- Extracting or renaming keeps the tests green and never changes one to make it pass (Rule 08, Restriction 10).
- Examples in documentation use fake, obviously invalid values and never real data (Rules 03, 08, and 10).

## Existing Patterns to Follow

- The comments in `src/modules/clinical/infrastructure/clinical-crypto.ts` (`resolveClinicalEncryptionKey`, `encryptClinicalText`, `decryptClinicalText`): they say what the function guarantees and why (fail closed in production, AAD bound to `userId:patientId`, throws when tampered). They are the model for the content of a description. Add the `@param`, `@returns`, and `@throws` tags they lack.
- Names that carry meaning and unit in the schema and in the code: `priceCents`, `durationMinutes`, `isPaid`, `confirmationStatus`.
- Descriptive test names that list the cases (Rule 08).
- `.env.example` as the documented list of variables, with placeholders only (Rule 10).
- The skills and workflows as written procedures, and the guardrails of `.agents/workflows/readme.md`: analyze the real project before writing, do not include features that do not exist, and keep it up to date.
- A scan of `src` finds no `TODO`, `FIXME`, or `HACK` markers and no commented-out code blocks. Keep it that way.

## Legacy Patterns Not To Copy

Parts of the existing code predate this rule. When a task touches one of these, fix the pattern as part of the task when it is in scope, or report it. Never copy it into new code, and never treat it as precedent.

- There is no `README.md` at the project root. The setup knowledge lives in `GEMINI.md` and `.env.example`, which are written for the agent and not for a new developer (Restriction 4).
- Almost no Server Action has a doc comment. A scan finds comments on roughly 4 of the 53 exports in `src/actions`, and none in most of `integrations.ts`, `patients.ts`, `auth.ts`, `appointments.ts`, and `booking.ts`, although every one of them is a public endpoint (Restriction 3).
- In `src/lib`, roughly 94 of the 148 exports have a doc comment. `masks-and-regex.ts`, `billing.ts`, `stripe.ts`, and `cookie-consent.ts` lack most of theirs (Restriction 3).
- No comment in the project uses `@param`, `@returns`, or `@throws`. The existing ones describe the function but do not state its contract (Restriction 3).
- Several Server Actions do more than one job and run for well over a hundred lines: `createPublicBookingAction` (about 210 lines), `askAssistantCopilotAction` (about 335), and `createAppointmentAction`, `createAppointmentSeriesAction`, `updateAppointmentAction`, and `createCheckoutSessionAction` (each above 130). Validation, ownership, business rules, persistence, and side effects share one body (Restriction 2 and Rule 05, Legacy Patterns).
- Generic parameter names such as `val` in `directory-utils.ts` and `profile-utils.ts` (Restriction 1).

## Mandatory Documentation Audit

Before completing any task that creates or modifies a function, a class, a module, a file, an entry point, or the README, audit the entire affected implementation. The audits of Rules 01 to 10 still apply.

### Required Verification Checklist

1. Identify every function, class, module, file, and README section that the task creates or changes.
2. Verify that every name is descriptive, that booleans read as questions, that units are in the name, and that no unexplained abbreviation was introduced.
3. Verify that no name needed a comment to be understood.
4. Verify that each function does one thing, that it can be described in one sentence without "and", and that any function that cannot was split.
5. Verify that entry points still only authenticate, validate, delegate, and respond, and that no split loosened validation, ownership, or an error contract.
6. Verify that every public function (exports of `src/lib` and `src/actions`, Route Handler methods, exported classes and hooks) has a TSDoc block with a description, one `@param` per parameter, `@returns`, and one `@throws` per exception that can propagate.
7. Verify that `@throws` lists only unexpected exceptions and that expected failures are named in `@returns` (Rule 07).
8. Verify that every TSDoc block matches the current signature and behavior.
9. Verify that no comment repeats the code and that every remaining comment explains why.
10. Verify that no commented-out code, disabled branch, or skipped test was left.
11. Verify that every `TODO`, `FIXME`, and `HACK` has an issue or ticket reference, and that none marks a security, validation, or ownership gap.
12. Verify that the README exists and contains setup, usage examples, and basic architecture, that every command in it exists in `package.json`, and that it describes nothing that does not exist.
13. Verify that no TSDoc block, comment, README section, or example contains a real secret, real personal data, a production connection string, or the production domain.
14. Verify that the documentation was written in the same change as the code and that no known-false comment was left behind.
15. Verify that every legacy pattern the task touched was fixed or reported, and that none was copied.
16. Verify that the protections of Rules 01 to 13 were not weakened, and that `npm run typecheck` and `npm run test` pass.

### Audit Reporting Requirements

- Report, for each public function the task created or changed, where its TSDoc is, and list any function that was split and why.
- Report documentation debt discovered during implementation (undocumented public functions, functions with several jobs, missing README sections), and fix it before declaring the task complete when it is in scope.
- If a requirement cannot be verified (for example, whether a README command still works without running it, or the ticket reference for a TODO that has no tracker), state what remains unverified and why.
- Never claim the code is documented merely because it has comments. State which of description, parameters, return, and exceptions each block covers.
- Never silently skip a requirement of this rule.
- Never mark an audit as successful when any applicable mandatory requirement remains unresolved.
- Do not delete a TSDoc block, a README section, or a test to make the audit pass without first addressing the underlying defect.

## Final Documentation as Code Principle

Documentation that lives outside the code is documentation that stops being true. A name that says what a value is, a function that does one thing, a contract written where the function is declared, and a README that a new developer can follow are the only documentation that stays correct, because the next change has to touch it.

Psiquia is maintained by a small team, and the person who reads a function six months from now is usually its author with no memory of it. Write for that person. Give things the name they deserve, keep each function to one job, write the contract next to the code, and delete everything that only repeats, postpones, or preserves what git already keeps.

**Never sacrifice clarity for speed, a shorter name, or a comment that explains what the code should have said.**
