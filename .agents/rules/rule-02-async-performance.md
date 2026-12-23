# Rule 02 - Async Performance

Before completing any of these tasks, check the entire implementation against every applicable restriction below.

## When This Rule Applies

This rule is always active. It applies to any task that creates or modifies files inside `src/app/api` or `src/modules/<domain>/application`, and to any other code that calls the database or an external provider: Server Actions in `src/actions`, pages and layouts that read data, and the flat orchestration modules in `src/lib` (`stripe.ts`, `whatsapp-cloud.ts`, `whatsapp-dispatcher.ts`, `google-calendar.ts`, `google-calendar-sync.ts`, `email.ts`, `assistant-copilot.ts`), even when the task does not explicitly mention performance.

Names used in this rule and in the examples (`db`, `enqueueJob`, `callModel`) are illustrative. When the project already has an equivalent (for example `prisma` from `src/shared/database/prisma.ts`, `getStripe()` from `src/modules/billing/infrastructure/stripe.ts`, `sendMetaWhatsAppMessage` from `src/modules/integrations/infrastructure/whatsapp-cloud.ts`, or an existing queue client), use the existing implementation. Never create duplicate wrappers, and never rename existing code just to match these examples.

This rule establishes mandatory performance boundaries for the request lifecycle:

- Next.js API routes, Server Actions, and service modules
- TypeScript
- Prisma ORM (Prisma 7 with the `pg` driver adapter)
- External APIs: AI providers (Gemini today, Anthropic or OpenAI if ever added), Stripe, Meta WhatsApp Cloud API, Google OAuth and Calendar, and Resend
- Standalone Celery workers

Performance must never be improved by weakening the restrictions in Rule 01. If an implementation conflicts with this rule, fix the implementation rather than bypassing the restriction.

## What This Rule Protects

A Next.js request on a serverless platform has a hard time budget, a limited number of database connections, and no guarantee that work started after the response will finish. This rule protects the application against four problems:

- **Hung and blocked requests:** an external call with no timeout, or a synchronous API on the event loop, turns one slow provider into a stalled application for every user.
- **Unbounded fan-out:** loops that query or call a provider once per row, and lists with no limit, make a request cost grow with the user's data instead of staying constant.
- **Lost or duplicated work:** floating promises that die with the response, retries of operations with side effects (a second WhatsApp message, a second charge), and jobs that are not idempotent.
- **Wasted resources:** a new client per request, full-table reads, and heavy work executed where a worker belongs.

### Provider Map

| Provider                    | Used by                                                            | Timeout and retry policy today                                                              |
| --------------------------- | ------------------------------------------------------------------ | ------------------------------------------------------------------------------------------- |
| Database (Prisma, Supabase) | Every layer, through the singleton in `src/shared/database/prisma.ts`          | Shared pool (`max: 10`). Transactions must stay short (Restriction 11).                     |
| Gemini                      | `askAssistantCopilotAction` in `src/actions/assistant.ts`          | `timeout_ms: 15_000`, no SDK retries, bounded model failover between the configured models. |
| Stripe                      | `src/modules/billing/infrastructure/stripe.ts`, `src/actions/billing.ts`, the Stripe webhook  | No explicit timeout or retry setting yet (see Legacy Patterns).                             |
| Meta WhatsApp Cloud API     | `src/modules/integrations/infrastructure/whatsapp-cloud.ts`, `src/modules/integrations/application/whatsapp-dispatcher.application.ts`      | `AbortSignal.timeout(12_000)`. Messages are never retried automatically (Restriction 6).    |
| Google OAuth and Calendar   | `src/modules/integrations/application/google-calendar-sync.application.ts`, the OAuth routes, the sync cron | `AbortSignal.timeout(8_000 to 15_000)` per call.                                            |
| Resend                      | `src/shared/notifications/email.ts`                                                 | `AbortSignal.timeout(10_000)`.                                                              |

## Relationship With Other Rules

This rule complements Rules 01, 03, 04, 05, and 06 and does not restate them:

- Rule 01 stays mandatory in every optimized path. Authentication, validation, ownership in the query, and rate limiting (Restriction 12) are never removed for speed.
- Rule 03, Restriction 10 decides what the logs of a failed async call may contain. The example in Restriction 13 below follows it: safe fields only, never a raw error object.
- Rule 04 explains why the middleware runs on the Edge runtime and never queries Prisma. Anything that needs the database runs on the Node side.
- Rule 05 decides where the code lives. `src/modules/<domain>/application` is the folder this rule already audits, and entry points stay thin: they delegate to a service, which owns the awaiting, the timeouts, and the batching.
- Rule 06 requires the asynchronous `bcryptjs` API. Restriction 3 below forbids the synchronous variants.

Performance must never be bought with security, ownership checks, or generic error messages.

## Non-Negotiable Restrictions

### 1. Every External Communication Is Async and Awaited

- Every communication with the database or external APIs (see the Provider Map) must be performed through an `async` function.
- Every call to these resources must be awaited with `await` before its result is used or returned.
- Never use synchronous variants of I/O operations inside the request lifecycle.
- Never mix callbacks, `.then()` chains, and `async/await` in the same flow. Use `async/await` consistently.

**Correct example:**

```ts
export async function getItemName(itemId: string, authenticatedUserId: string) {
  const item = await db.item.findFirst({
    where: { id: itemId, ownerId: authenticatedUserId },
    select: { id: true, name: true },
  });

  return item;
}
```

**Incorrect example:**

```ts
export function getItemName(itemId: string) {
  // Incorrect: the promise is returned without being awaited
  // and the function is not declared as async.
  const item = db.item.findUnique({ where: { id: itemId } });

  return item;
}
```

### 2. No Floating Promises

- Never leave a promise without `await`, even for operations whose result is not used (audit logs, analytics events).
- Never fire an operation detached from the request lifecycle by accident. In serverless environments, a detached promise may be killed when the response is sent.
- When an operation is intentionally independent of the response, delegate it to a worker (Restriction 7) instead of leaving a detached promise.
- Every promise must either be awaited or handled explicitly with a documented reason.

**Incorrect example:**

```ts
export async function POST(request: Request) {
  const body = await request.json();

  // Incorrect: floating promise. The write may never finish.
  db.auditLog.create({ data: { action: "report.requested" } });

  return Response.json({ success: true });
}
```

### 3. No Blocking Operations in the Request Lifecycle

- Never use synchronous APIs that block the event loop inside API routes or services (`fs.readFileSync`, `fs.writeFileSync`, `bcrypt.hashSync`, `bcrypt.compareSync` (`bcryptjs` in this project), synchronous crypto functions, and similar).
- Use the asynchronous version of every operation that has one.
- Never run CPU-heavy loops, large data transformations, or heavy parsing inside the request lifecycle. Delegate them to workers (Restriction 7).

**Correct example:**

```ts
const passwordMatches = await bcrypt.compare(input.password, user.passwordHash);
```

**Incorrect example:**

```ts
// Incorrect: blocks the event loop for every concurrent request.
const passwordMatches = bcrypt.compareSync(input.password, user.passwordHash);
```

### 4. Independent Operations Run in Parallel

- When two or more operations do not depend on each other's result, run them in parallel with `Promise.all` or `Promise.allSettled`.
- Never chain independent `await` calls one after another.
- Use `Promise.allSettled` when one failure must not cancel the other operations, and handle each rejected result explicitly.
- Never execute a database query or external call inside a loop when a single batched query can replace it (N+1 prevention).
- Limit the concurrency of parallel calls to external APIs, so that a large list never fires an unbounded number of simultaneous requests.

**Correct example:**

```ts
const [profile, preferences] = await Promise.all([
  db.profile.findFirst({
    where: { userId: authenticatedUserId },
    select: { id: true, displayName: true },
  }),
  db.preferences.findFirst({
    where: { userId: authenticatedUserId },
    select: { id: true, language: true },
  }),
]);
```

**Incorrect example:**

```ts
// Incorrect: sequential awaits for independent queries,
// and one query per item inside the loop.
const profile = await db.profile.findFirst({ where: { userId } });
const preferences = await db.preferences.findFirst({ where: { userId } });

for (const itemId of itemIds) {
  await db.item.findFirst({ where: { id: itemId, ownerId: userId } });
}
```

### 5. Timeouts on Every External Call

- Every call to an external API (see the Provider Map) must have an explicit timeout.
- Use `AbortController` or the timeout option of the client in use. In this project that means `AbortSignal.timeout(ms)` on every `fetch`, `timeout_ms` on the Gemini SDK, and the `timeout` option on the Stripe client.
- Never allow a request to wait indefinitely for a third-party response.
- When a timeout occurs, return a safe, generic error and log the diagnostic information on the server, following Rule 01, Restriction 13.
- The timeout of an external call must always be shorter than the maximum duration of the route that depends on it. A route that makes external calls declares its `maxDuration`, so this comparison can be verified.

**Correct example:**

```ts
const controller = new AbortController();
const timeoutId = setTimeout(() => controller.abort(), 15_000);

try {
  const response = await callModel(prompt, { signal: controller.signal });

  return response;
} finally {
  clearTimeout(timeoutId);
}
```

### 6. Retries Must Be Bounded and Safe

- Retry only operations that are idempotent or protected by an idempotency key.
- Use a limited number of attempts and exponential backoff.
- Never retry indefinitely.
- Never automatically retry operations that create charges, send messages, or cause other side effects that cannot be repeated safely.
- Respect `429` and `Retry-After` responses from external APIs.
- SDK default retries are not an exception. Set them explicitly (Gemini uses `retries: { strategy: "none" }`) so the real number of attempts is visible in the code.

### 7. Long-Running Operations Go to Standalone Celery Workers

- Long-running operations (billing, PDF processing, AI training) must be delegated to standalone Celery workers.
- Any other operation that can exceed the timeout of the route, or that scales with user-provided data size, must also be delegated.
- Never execute these operations inside an API route or inside a function called directly by it.
- The API route or service only validates the request, enqueues the job, and returns a response.
- Workers must run as separate processes from the Next.js application.

### 8. Enqueue Pattern for Delegated Jobs

An API route that delegates work to a worker must:

1. Check authentication first.
2. Validate all external input using Zod.
3. Derive `userId` exclusively from the verified server-side session.
4. Verify ownership of every resource the job will touch before enqueuing.
5. Enqueue the job with only the identifiers the worker needs.
6. Return immediately with `202 Accepted` and a job identifier.

**Correct example:**

```ts
export async function POST(request: Request) {
  const session = await getSession();

  if (!session) {
    return Response.json({ success: false, message: "Unauthorized." }, { status: 401 });
  }

  const parsed = generateReportSchema.safeParse(await request.json());

  if (!parsed.success) {
    return Response.json({ success: false, message: "Invalid input." }, { status: 400 });
  }

  const document = await db.document.findFirst({
    where: { id: parsed.data.documentId, ownerId: session.user.id },
    select: { id: true },
  });

  if (!document) {
    return Response.json({ success: false, message: "Not found." }, { status: 404 });
  }

  const jobId = await enqueueJob("process_pdf", {
    documentId: document.id,
    requestedBy: session.user.id,
  });

  return Response.json({ success: true, jobId }, { status: 202 });
}
```

**Incorrect example:**

```ts
export async function POST(request: Request) {
  const body = await request.json();

  // Incorrect: heavy processing runs inside the request,
  // and the input is neither authenticated nor validated.
  const result = await processPdf(body.documentId);

  return Response.json(result);
}
```

### 9. Worker Jobs Must Be Safe and Idempotent

- Every job must be idempotent. Running the same job twice must not duplicate charges, files, records, or messages.
- Use an idempotency key for jobs that cause external side effects, especially billing.
- Job payloads must carry identifiers only, never full records, secrets, password hashes, tokens, or other sensitive data.
- The worker must re-verify ownership and current state in the database before acting. Never trust the payload alone.
- Jobs must have a maximum execution time and a bounded number of retries.
- Failed jobs must end in a recorded failure state and never disappear silently.

### 10. Job Status Must Be Observable and Protected

- Every delegated job must expose its status (pending, running, succeeded, failed) through a server-side route or a database field.
- Status and result reads must enforce ownership directly in the query, following Rule 01, Restriction 10.
- Never reveal whether another user's job exists.
- Never return internal exception details from the worker to the frontend.

### 11. Database Usage Must Be Efficient

- Use explicit `select` and avoid retrieving more fields than needed.
- Paginate every query that can return an unbounded number of rows.
- Never load a full table or full collection into memory.
- Keep transactions short. Never call external APIs or workers inside a database transaction.
- Use a single shared database client. Never instantiate a new client per request.
- Prefer indexes for fields used in `where` and `orderBy` clauses of frequent queries.

### 12. External API Usage Must Be Efficient

- Use a single shared client per external provider. Never instantiate a new client per request.
- Never call an AI provider from an unauthenticated route without rate limiting, following Rule 01, Restriction 12.
- Enforce limits on prompt size and payload size before calling the provider.
- Never call the same provider multiple times for the same input within one request when the result can be reused.

### 13. Error Handling Must Not Break Async Flows

- Every `await` of an external resource must be inside a `try/catch` or inside a flow that handles rejection explicitly.
- Never swallow rejections silently.
- Never leave resources open after a failure (timers, connections, controllers). Use `finally` for cleanup.
- Error responses must stay safe and generic, following Rule 01, Restriction 13.
- What the `catch` logs follows Rule 03, Restriction 10: the error name, the Prisma `code`, the HTTP status, and a fixed context string. Never the raw error object.

**Correct example:**

```ts
try {
  const result = await db.item.findFirst({
    where: { id: itemId, ownerId: authenticatedUserId },
    select: { id: true, name: true },
  });

  return { success: true, data: result };
} catch (error) {
  console.error("getItemAction failed:", {
    name: error instanceof Error ? error.name : "UnknownError",
    code: (error as { code?: string }).code,
  });

  return {
    success: false,
    message: "Could not complete the operation right now.",
  };
}
```

**Incorrect example:**

```ts
// Incorrect: the rejection is swallowed, so a failed write looks like a success.
await db.item.update({ where: { id: itemId }, data }).catch(() => {});
```

### 14. Compatibility with Rule 01

- Performance optimizations must never remove authentication, validation, ownership checks, or rate limiting.
- Worker payloads and job results must follow the same secret-handling restrictions as the rest of the application (Rule 03).
- Moving logic into a service or a worker for performance must keep Rule 05 intact: entry points stay thin, and services stay session-free.

## Existing Patterns to Follow

- Timeouts on every provider call: `AbortSignal.timeout(...)` in `google-calendar-sync.ts`, `whatsapp-cloud.ts`, and `email.ts`, and `timeout_ms: 15_000` with `retries: { strategy: "none" }` on Gemini.
- Parallel independent work: the six account-export queries in `src/app/api/export/account/route.ts` run in one `Promise.all`.
- Shared clients: `prisma` from `src/shared/database/prisma.ts` and `getStripe()` from `src/modules/billing/infrastructure/stripe.ts`.
- Bounded batches: the reminder candidates in `whatsapp-dispatcher.ts` use `take: 100`, and the catch-up push in `google-calendar-sync.ts` is capped at 25.
- Background execution today: this project has no Celery worker or queue. Scheduled work runs in `src/app/api/cron/*` routes protected by `CRON_SECRET`, and `src/app/api/cron/whatsapp-reminders/route.ts` is the model: verify the secret, delegate to one function, respond with counters. Introducing a real worker infrastructure is an architectural decision for the project owner, and it is never introduced as a side effect of another task. Until then, every cron job must be bounded, time-boxed, and idempotent (Restrictions 7 and 9).

## Legacy Patterns Not To Copy

Parts of the existing code predate this rule. When a task touches one of these files, fix the pattern as part of the task when it is in scope, or report it. Never copy it into new code, and never treat it as precedent.

- `src/actions/assistant.ts` (`askAssistantCopilotAction`): creates `new GoogleGenAI({ apiKey })` on every call instead of one shared client (Restriction 12).
- `src/modules/billing/infrastructure/stripe.ts` (`getStripe`): the Stripe client sets neither `timeout` nor `maxNetworkRetries`, so the SDK defaults decide how long a request waits and how often it is retried (Restrictions 5 and 6).
- No route declares `maxDuration`, including the crons, the account export, and the webhooks, so the rule that a timeout is shorter than the route duration cannot be verified (Restriction 5).
- `src/modules/integrations/application/whatsapp-dispatcher.application.ts` (`dispatchDueWhatsAppReminders`): runs one `findMany` per clinic and one awaited WhatsApp send per reminder, sequentially, and the clinic query has no `take` and includes the whole `user` (Restrictions 4, 7, and 11).
- `src/app/api/cron/google-sync/route.ts`: loads every active integration with `include: { user: ... }` and no `take`, then runs `syncGoogleCalendarTwoWay` one account after another inside the route, with no concurrency limit (Restrictions 4, 7, and 11).
- `src/modules/integrations/application/google-calendar-sync.application.ts` (`syncGoogleCalendarTwoWay`): runs one `prisma` write per imported event and up to 25 sequential `pushAppointmentToGoogleCalendar` calls in loops, and two `findMany` calls have no `take` (Restrictions 4 and 11).
- `src/modules/integrations/application/google-calendar-sync.application.ts` (`pushAppointmentToGoogleCalendar`): swallows a failed `lastSyncError` update with `.catch(() => {})` (Restriction 13).
- `src/actions/appointments.ts` (recurring series): creates up to 24 rows with one `tx.appointment.create` per occurrence inside the transaction, then runs `Promise.all` over up to 24 Google Calendar pushes with no concurrency limit (Restriction 4).
- `src/app/api/webhooks/whatsapp/route.ts`: loops over status updates and inbound messages with up to three awaited queries per message, in a route that must answer Meta quickly (Restriction 4).
- `src/shared/config/ai/gemini.ts`: uses `fs.existsSync` and `fs.readFileSync` to read `.env` from disk at runtime (Restriction 3, and Rule 03, Restriction 2).
- `findMany` calls without `take` in `src/actions/appointments.ts`, `patients.ts`, `booking.ts`, `fiscal.ts`, `clinical-notes.ts`, `assistant.ts`, and the account export. Review each one when the file is touched (Restriction 11).

## Mandatory Performance Audit

Before completing any task that creates or modifies files inside `src/app/api`, `src/modules/<domain>/application`, `src/actions`, or any module that calls the database or an external provider, perform an audit of the entire affected implementation.

### Required Verification Checklist

1. Identify all affected files and every external resource they call.
2. Verify that every database and external API call is inside an `async` function.
3. Verify that every one of those calls is awaited.
4. Verify that no floating promises exist.
5. Verify that no synchronous blocking API is used in the request lifecycle.
6. Verify that independent operations run in parallel.
7. Verify that no database or external call runs inside a loop when a batched alternative exists.
8. Verify that concurrency toward external APIs is limited.
9. Verify that every external call has an explicit timeout shorter than the route's maximum duration, and that the route declares its `maxDuration`.
10. Verify that retries are bounded, use backoff, and only apply to safe operations, and that SDK default retries are set explicitly.
11. Verify that every long-running operation is delegated to a standalone Celery worker, or, while none exists, that the cron job doing it is bounded, time-boxed, and idempotent.
12. Verify that API routes only validate, authorize, enqueue, and return `202` for delegated work.
13. Verify that jobs are idempotent and protected against duplicate side effects.
14. Verify that job payloads contain identifiers only and no sensitive data.
15. Verify that workers re-verify ownership and state before acting.
16. Verify that job status reads enforce ownership.
17. Verify that queries use `select`, pagination, and a shared client.
18. Verify that no external call happens inside a database transaction.
19. Verify that errors are handled, cleanup runs in `finally`, no rejection is swallowed, responses stay generic, and logs contain only safe fields.
20. Verify that every provider client is a shared singleton and none is created per request.
21. Verify that every legacy pattern the task touched was fixed or reported, and that none was copied.
22. Verify that Rule 01 protections were not weakened, and that Rules 03, 04, 05, and 06 were not weakened either.
23. Verify that the implementation compiles and that relevant tests pass, when available (`npm run typecheck` and `npm run test`).

### Audit Reporting Requirements

- Report performance issues discovered during implementation.
- Fix identified issues before declaring the task complete.
- If a requirement cannot be verified, explicitly state what remains unverified and why.
- Never claim an implementation is performant merely because it compiles or passes basic tests.
- Never silently skip a requirement of this rule.
- Never mark an audit as successful when any applicable mandatory requirement remains unresolved.
- Do not weaken a restriction to make a test pass without first addressing the underlying issue.

## Final Performance Principle

Responsiveness is a mandatory architectural requirement, not an optional implementation detail.

The request lifecycle must stay short, non-blocking, and predictable. Anything that can be slow, heavy, or unbounded belongs in a worker, never in the request.

Every call you leave without a timeout, every query you leave inside a loop, every promise you leave unawaited, and every list you leave without a limit is a request that gets slower as the product grows.

**Never sacrifice security or reliability for speed.**
