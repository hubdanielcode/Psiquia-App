# Rule 05 - Clean Architecture

Before completing any of these tasks, check the entire implementation against every applicable restriction below.

## When This Rule Applies

This rule is always active. It applies to any task that creates or modifies a Server Action (`src/actions`), a Route Handler (`src/app/api`), a page or layout that reads data (`src/app`), a service in `src/lib/services`, a pure rule module in `src/lib` (`clinic-utils.ts`, `billing.ts`, `directory-utils.ts`, and similar), or any file that adds business logic in any layer, even when the task does not explicitly mention architecture.

Names used in this rule (`src/lib/services`, `requireUserId`, `ActionResult`) are illustrative. When the project already has an equivalent, use the existing implementation. Never create a second structure in parallel, and never rename existing code just to match these examples.

This project deliberately avoids overcomplicated architecture and unnecessary abstractions (see the `add-crud-feature` skill). This rule does not ask for repositories, generic CRUD helpers, dependency injection, or one service per entity. A service exists only when there is a business rule to protect, as defined in Restriction 1.

## What This Rule Protects

Business rules that live in entry points get duplicated, drift apart, and become impossible to test or audit. This rule protects the codebase against four problems:

- **Scattered rules:** the same rule implemented in several places, each slightly different (Pro gating, schedule availability, commission status, receipt numbering).
- **Fat entry points:** actions, routes, and pages that authenticate, calculate, query, call providers, and respond all at once, which makes every change risky.
- **Public surface by accident:** every export of a `"use server"` file is a Server Action, reachable by a direct request, so helpers placed there inherit that exposure.
- **Untestable logic:** decisions buried in Prisma and provider calls, in a project whose tests run without a database or network.

### Layer Map

| Layer             | Lives in                                                                                                         | Responsibility                                                                                                           |
| ----------------- | ---------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| Client components | `src/components`                                                                                                 | Presentation and interaction. Import only pure modules, never `node:*` modules, directly or indirectly.                  |
| Pure rules        | `src/lib/*-utils.ts`, `billing.ts`, `confirmation-status.ts`, `whatsapp-video.ts`, `validations.ts`              | Deterministic decisions and formatting. No Prisma, no `node:*`, no `process.env`, safe for the browser, tested.          |
| Services          | `src/lib/services`                                                                                               | Orchestration with Prisma and external providers (Stripe, Meta, Google, Gemini, Resend). Server-only. Receives `userId`. |
| Entry points      | `src/actions`, `src/app/api`, pages and layouts in `src/app`                                                     | Session, rate limit, Zod validation, call the service, map the result, `revalidatePath`.                                 |
| Infrastructure    | `src/lib/prisma.ts`, `rate-limit.ts`, `friendly-errors.ts`, `date-utils.ts`, `src/auth.ts`, `src/auth.config.ts` | Shared singletons and cross-cutting helpers.                                                                             |

Dependencies point in one direction: entry points call services, services call pure rules and infrastructure, and client components call only pure rules. A service never imports an entry point or a component. A pure rule never imports Prisma or a service.

## Relationship With Other Rules

This rule complements Rules 01 to 04 and does not restate them:

- Authentication, Zod validation, `userId` from the session, ownership in the query, and rate limiting stay mandatory under Rule 01. An entry point that delegates to a service never skips them.
- `src/lib/services` is the folder that Rule 02 already audits. Every service follows Rule 02: async and awaited, timeouts on external calls, no queries inside loops.
- Rule 01, Restriction 2 requires `import "server-only";` in server-only modules, and services are server-only. The `server-only` package is not a dependency yet, and existing tests import Route Handlers directly under `tsx --test` (`api-routes.test.ts`, `stripe-webhook.test.ts`), so the first service that adds it must also adjust whatever the `test` script needs and confirm that `npm test` still passes. Never drop the import to make a test pass.
- Rule 03 governs how services read configuration and secrets. Rule 04 governs sessions and cookies, and a service never touches either.

Architecture must never be bent to ship a feature faster.

## Non-Negotiable Restrictions

### 1. Business Rules Live in Pure Modules or Services, Never in Entry Points

- A decision with no I/O lives in a pure module, following the existing pattern (`clinic-utils.ts`, `directory-utils.ts`, `billing.ts`, `booking-utils.ts`).
- Orchestration that reads or writes Prisma, or calls an external provider, lives in `src/lib/services`.
- In this project, these are business rules: the Free plan limit and Pro gating; session package credit debit; availability and conflict checks; recurrence series creation; the acquisition lead and commission lifecycle (`BOOKED`, `COMPLETED`, `INVOICED`, `PAID`, `NO_SHOW_WAIVED`); the financial summary; WhatsApp reminder eligibility and reply handling; Google Calendar two-way sync; Copilot prompt building, model failover, and proposed action sanitizing; Stripe subscription sync; account export assembly; receipt eligibility.
- These are not business rules and stay in the action: validate, `findFirst` with `id` and `userId`, write, `revalidatePath`, for a single entity (the `add-crud-feature` template). Never wrap plain CRUD in a service for symmetry.
- A service has a single responsibility and a descriptive file name by domain (for example, appointments, acquisition leads, billing plan, WhatsApp reminders). When a service for the domain already exists, extend it. Never create a parallel one.
- When a pure rule already exists, use it. Never re-implement a rule that a pure module exports.

**Correct example:** an action creating an appointment validates the input, loads the session `userId`, calls the appointments service, and maps the result to `ActionResult`. The plan limit, availability, conflict, and package credit decisions exist only in pure modules and the service.

**Incorrect example:** the same action checks the plan, loads the schedule, builds the conflict list, debits the package, creates the lead, and pushes to Google Calendar inline. The next caller (the Copilot, the public booking, the Google import) has to copy that sequence.

### 2. Entry Points Only Authenticate, Validate, Delegate, and Respond

- Entry points are Server Actions, Route Handlers, and Server Component pages and layouts.
- An entry point does, in this order (Rule 01, Restriction 8): verify the session through `auth()`, apply the rate limit when the operation is sensitive or public, validate with Zod, call the service with the `userId` derived from the session, translate the result into `ActionResult` or `NextResponse`, and call `revalidatePath` (actions only).
- An entry point never decides, calculates, branches on business state, writes to more than one table, loops over records calling a provider, builds a provider prompt or payload, assembles an export, or hardcodes a status transition.
- Webhooks and crons follow the same shape after signature or `CRON_SECRET` verification: parse, delegate, respond. `src/app/api/cron/whatsapp-reminders/route.ts` is the model.
- Pages and layouts never import `@/lib/prisma` in new code. They read through a service.
- Error handling in an entry point translates the outcome into a response and logs under Rule 01, Restriction 13. Nothing more.
- A service never imports from `@/actions`, including the `ActionResult` type that lives in `src/actions/auth.ts` today. Types shared between layers live in a types-only module outside `src/actions`, or in the service itself.

**Correct example:** the WhatsApp webhook route verifies `X-Hub-Signature-256`, parses the payload, calls one service that matches replies and applies status transitions, and returns the counters.

**Incorrect example:** the same route finds the matching reminder log, writes the inbound log, decides the confirmation status, and updates the appointment itself.

### 3. Every Export of a `"use server"` File Is a Public Endpoint

- Next.js treats each exported function of a `"use server"` file as a Server Action reachable by a direct request. Dead-code elimination is not access control.
- Files in `src/actions` export only functions designed to be called from the browser, and each one performs its own session check.
- A function that receives a client-controllable identifier such as `userId`, a read used only by Server Components, a counter, or a serializer belongs in a service or in `src/lib`, never in `src/actions` (Rule 01, Restriction 8).
- A public operation by design (public booking, directory search) still needs its own protections under Rule 01, Restriction 12, and is declared as public in its entry point, not exported by accident.

### 4. Repeated Logic Is Centralized in One Place

- Before writing any rule, query shape, or mapping, search the project for an existing one and reuse it.
- Logic needed in more than one place lives in a single pure module or service with a descriptive name, and every consumer imports it. Nobody reimplements it locally.
- In this project, these are shared and each has one home: Pro gating and the Free limit; loading the schedule configuration and blocked slots with the `DEFAULT_SCHEDULE_CONFIG` fallback; serializing an appointment into `AppointmentDTO`; the lead commission and status transitions; the receipt number; the financial summary; the application base URL.
- Configuration helpers do not live inside a provider module (see Legacy Patterns, `getAppBaseUrl`).
- Pure where possible, so the rule can be tested in isolation.

**Correct example:** one function loads the schedule guard, and the appointments service, the Copilot, the public booking, and the Google sync all call it.

**Incorrect example:** each of those four callers maps `workingDays` and blocked slots on its own, and one of them already forgot the fallback.

### 5. Services Are Server-Only, Session-Free, and Ownership-Safe

- A service never calls `auth()`, never reads cookies or headers, never calls `revalidatePath` or `redirect`, and never imports `@/actions` or a component. The entry point owns all of those.
- A service receives the `userId` verified by the entry point and enforces ownership directly in every query (Rule 01, Restriction 10). Never `findUnique` by `id` alone. Use explicit `select` for any read that feeds a client (Rule 01, Restriction 3).
- A service returns a typed result. Expected business refusals (plan limit reached, slot unavailable, Pro required) return a result with the PT-BR message. Unexpected failures propagate to the entry point, which logs and returns a friendly message.
- A service includes `import "server-only";` (Rule 01, Restriction 2), subject to the note in Relationship With Other Rules.

### 6. Business Rules Are Tested Through Their Pure Core

- Tests run with `node:test` and `tsx`, live only in `src/lib/__tests__/*.test.ts`, import with relative paths, and never touch a database or the network. Never install Jest, Vitest, or a mocking framework (`add-unit-test` skill).
- Therefore, every new or moved business decision is written as a pure function and tested there, and the service is a thin Prisma and provider wrapper around it, following `clinic-utils` and `directory-utils`.
- A business rule without a test of its pure core is incomplete.
- Moving logic into a service never changes behavior. The existing tests for that logic keep passing, with imports updated in the same task.

## Existing Patterns to Follow

- Pure rule modules with tests: `clinic-utils.ts`, `directory-utils.ts`, `billing.ts`, `booking-utils.ts`, `assistant-utils.ts`.
- A thin entry point: `src/app/api/cron/whatsapp-reminders/route.ts` verifies the secret, calls `dispatchDueWhatsAppReminders`, and responds. `runWhatsAppRemindersNowAction` delegates to the same function.
- Browser-safe extraction when a client component needs a rule: `confirmation-status.ts` and `whatsapp-video.ts` exist because `whatsapp-cloud.ts` imports `node:crypto`, and client components must never import `node:*` modules, directly or indirectly.

## Legacy Patterns Not To Copy

Parts of the existing code predate this rule. When a task touches one of these files, move the touched logic into a service in the same task when it is in scope, or report it. Never copy these patterns into new code, and never treat them as precedent.

- `src/lib/services` does not exist yet, although Rule 02 already refers to it. Orchestration modules sit flat in `src/lib`: `stripe.ts` (`syncSubscriptionFromStripe`), `whatsapp-dispatcher.ts`, and `google-calendar-sync.ts`. Move them when a task substantially changes them, updating imports in actions, routes, and `src/lib/__tests__`.
- `src/actions/appointments.ts` holds the lead lifecycle (`syncAcquisitionLeadPaymentStatus`, `handleAcquisitionLeadsOnAppointmentDelete`), the schedule loading (`loadUserScheduleGuard`), the package credit debit, the recurrence series creation, and the conflict checks. The pure `resolveLeadStatusOnAppointmentDelete` in `directory-utils.ts` exists and is tested, but the action does not use it and hardcodes the same rule in an `updateMany`.
- The commission lifecycle is split across three files: lead creation in `booking.ts` (`createPublicBookingAction`), status transitions in `appointments.ts`, and aggregation in `directory.ts` (`getMarketingDashboardForCurrentUser`).
- `src/actions/assistant.ts` (`askAssistantCopilotAction`) loads the context, builds the Gemini system instruction, runs the model failover loop, and parses and sanitizes the reply, all inside the action.
- `src/actions/billing.ts` (`createCheckoutSessionAction`) decides between portal and checkout, creates the Stripe customer, and persists it, inside the action. `getBillingSummaryForUserId(userId)` is exported from a `"use server"` file (Restriction 3).
- `src/actions/booking.ts` (`createPublicBookingAction`) matches the patient, re-verifies the slot, creates the appointment, creates the lead with commission, and pushes to Google Calendar in one action. `getPublicBookingPageData` and `recordPublicProfileView` are exported from the same `"use server"` file and are called only by a Server Component page. `getPublicDirectoryProfessionals` in `directory.ts` is in the same situation.
- The schedule configuration and blocked slot mapping, with the `DEFAULT_SCHEDULE_CONFIG` fallback, is repeated in six places: `appointments.ts`, `assistant.ts`, `schedule.ts`, `booking.ts` (twice), and `google-calendar-sync.ts`.
- Pro gating (`prisma.subscription.findUnique` followed by `isProSubscription`) is repeated in 20 calls across 13 files, in actions, routes, and `lib`.
- `AppointmentDTO` serialization is private in `appointments.ts`, and `patients.ts` (`getPatientHistoryAction`) re-implements the same mapping inline and imports the DTO type from another action file.
- The receipt number rule (`id.slice(0, 8).toUpperCase()`) is duplicated in `fiscal.ts` and in `src/app/api/receipts/[appointmentId]/route.ts`. The route also holds the receipt eligibility rules (Pro, paid, priced) and the file name slug.
- `src/app/api/webhooks/whatsapp/route.ts` matches replies to reminders, writes the inbound log, and applies the confirmation status transition. The same transition, including `confirmedAt`, is repeated in `updateAppointmentConfirmationStatusAction` in `integrations.ts`.
- `src/app/api/cron/google-sync/route.ts` loops over integrations, filters Pro, and runs the sync per account inside the route.
- `src/app/api/export/account/route.ts` runs six queries, decrypts the notes, and assembles the payload inside the route. Only the formatters live in `account-export.ts`.
- `src/app/api/integrations/google/callback/route.ts` checks scopes, encrypts tokens, creates or updates the integration, and runs the first sync inside the route.
- `src/app/(main)/layout.tsx` and `src/app/(main)/dashboard/page.tsx` import `@/lib/prisma` directly.
- `getAppBaseUrl` lives in `src/lib/stripe.ts` and is imported by nine files, including `google-calendar.ts`, which makes unrelated modules depend on the Stripe module.
- `ActionResult` is defined in `src/actions/auth.ts` and imported by the other actions, so a shared type lives inside a `"use server"` file.

## Mandatory Clean Architecture Audit

Before completing any task that creates or modifies a Server Action, a Route Handler, a page or layout that reads data, a service, a pure rule module, or business logic in any layer, audit the entire affected implementation. The audits of Rules 01 to 04 still apply.

### Required Verification Checklist

1. Identify every file the task creates or modifies and the layer each one belongs to.
2. Verify that every business rule lives in a pure module or in `src/lib/services`, and in no Server Action, Route Handler, page, layout, or component.
3. Verify that every entry point only verifies the session, applies the rate limit, validates with Zod, calls a service, maps the result, and calls `revalidatePath`, with no decision, calculation, multi-table write, or provider payload building.
4. Verify that no new page or layout imports `@/lib/prisma`.
5. Verify that plain single-entity CRUD was not wrapped in a service without a business rule.
6. Verify that every service is server-only, never calls `auth()`, cookies, headers, `revalidatePath`, or `@/actions`, receives `userId`, enforces ownership in every query, and uses explicit `select` for client-bound reads.
7. Verify that every export of each touched `"use server"` file is meant to be called from the browser, performs its own session check, and receives no client-controllable `userId`.
8. Verify that the project was searched for an existing rule or mapping before writing a new one, and that no logic was duplicated (Pro gating, schedule loading, appointment serialization, commission status, receipt number, base URL).
9. Verify that pure decisions sit in modules without Prisma, `node:*`, or `process.env`, and that client components import only those modules.
10. Verify that every legacy pattern the task touched was moved to a service or reported, and that none was copied.
11. Verify that Rules 01, 02, 03, and 04 protections were not weakened by moving logic between layers.
12. Verify that `npm run typecheck` and `npm test` pass, and that each new or moved rule has a test of its pure core in `src/lib/__tests__/*.test.ts` using `node:test`, without a database, network, or new test framework.

### Audit Reporting Requirements

- Report misplaced logic and duplicated rules discovered during implementation, and fix them before declaring the task complete when they are in scope.
- If a requirement cannot be verified (for example, the effect of adding `server-only` on the route tests), state what remains unverified and why.
- Never claim an implementation is clean merely because it compiles or passes basic tests.
- Never silently skip a requirement of this rule.
- Never mark an audit as successful when any applicable mandatory requirement remains unresolved.

## Final Clean Architecture Principle

A rule that exists in one place can be fixed in one place. Every decision you leave in an action, every query you copy, every helper you export from a `"use server"` file, and every service you bypass is a future bug that will be fixed in only half of its copies.

Keep entry points thin, rules in one home, services free of sessions, and every business decision testable without a database.

**Never sacrifice architecture for speed or convenience.**
