# Rule 07 - Error Handling

Before completing any of these tasks, check the entire implementation against every applicable restriction below.

## When This Rule Applies

This rule is always active. It applies to any task that creates or modifies a `try/catch` or `.catch`, an `ActionResult`, a Server Action (`src/actions`), a Route Handler (`src/app/api`, including webhooks and crons), a service or provider module in `src/lib`, an error boundary (`error.tsx`, `global-error.tsx`, `not-found.tsx`), `src/lib/friendly-errors.ts`, a client component that calls an action or an endpoint, or any column or field that stores error text (`GoogleCalendarIntegration.lastSyncError`, `WhatsAppReminderLog.errorMessage`), even when the task does not explicitly mention errors.

Names used in this rule and in the examples (`renameItemAction`, `db`, `ERROR_CODES`) are illustrative. When the project already has an equivalent (`getFriendlyErrorMessage` and `isNextRedirectError` from `src/lib/friendly-errors.ts`, `ActionResult` from `src/actions/auth.ts`, `FriendlyErrorState`, `sonner` toasts), use the existing implementation. Never create a second error translator, a second result type, or an error class hierarchy, and never rename existing code just to match these examples. This project avoids unnecessary abstractions (Rule 05), so this rule asks for a convention, not a framework.

## What This Rule Protects

Rules 01, 02, and 03 already decide what an error may reveal and how an async failure must not hang a request. This rule decides what an error must **do**: how it is classified, who handles it, what shape it takes at each boundary, and what the person on the other side sees next. It protects the application against four families of failure:

- **Leaked internals:** a provider message, a Prisma code, an environment variable name, or a stack trace that is returned, stored in a column, or rendered in the UI.
- **Silent failure:** a swallowed rejection, a `success: true` after something failed, or a cron that reports `ok` while half of the work was lost.
- **Inconsistent contracts:** every entry point inventing its own response shape and status code, so clients, webhooks, and schedulers cannot tell a client mistake from a server failure, or when to retry.
- **A broken user flow:** a white screen, a form that clears itself after failing, a button stuck in loading, a redirect caught as if it were an error, or a message that blames the user or gives no next step.

### Error Map

| Boundary               | Lives in                                            | Required behavior                                                                                             |
| ---------------------- | --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| Server Actions         | `src/actions`                                       | Never throw to the client. Return `ActionResult` with a PT-BR message (Restrictions 2 and 3).                 |
| Route Handlers         | `src/app/api` (export, receipts, OAuth routes)      | `{ error }` JSON with a correct status, `try/catch` around database and provider work (Restriction 6).        |
| Webhooks               | Stripe and Meta routes                              | The status code is the retry contract (Restriction 7).                                                        |
| Crons                  | `/api/cron/*`                                       | One failing item never aborts the others. Counters only in the response (Restriction 7).                      |
| Services and `src/lib` | `src/lib`, `src/lib/services`                       | Expected outcomes are values, unexpected failures propagate as exceptions to the entry point (Restriction 1). |
| Stored error text      | `lastSyncError`, `WhatsAppReminderLog.errorMessage` | A fixed code, mapped to text only when displayed (Restriction 8).                                             |
| Error boundaries       | `error.tsx`, `global-error.tsx`, `not-found.tsx`    | `FriendlyErrorState`, a retry, a way out, no raw error (Restriction 9).                                       |
| Client components      | `src/components`                                    | `try/catch` around every call, input preserved, pending state restored (Restriction 10).                      |

## Relationship With Other Rules

This rule complements Rules 01 to 06 and does not restate them:

- Rule 01, Restriction 13, and Rule 03, Restriction 10 decide what may appear in a log, a response, or a log table. Every `catch` in this rule follows them: the error name, the Prisma `code`, the HTTP status, and a fixed context string, never the raw error object and never `error.message` from a provider.
- Rule 01, Restriction 10 requires that a resource of another professional looks the same as a resource that does not exist. The `404` and the message in this rule are the same for both.
- Rule 02, Restriction 13 requires every awaited external call to be handled and forbids swallowed rejections. This rule defines what the handler returns after catching.
- Rule 04, Restriction 6 requires generic authentication errors. A message from `getFriendlyErrorMessage` never reveals whether an account exists.
- Rule 05 decides where the code lives: pure rules return values, services orchestrate and let unexpected errors propagate, and entry points translate. The error translator is a pure module and is tested like one.
- Rule 06 and Rule 03 require generic responses for secret and token failures. A missing secret is logged by its fixed name on the server and is never named in a response.

An error path must never be used to bypass, relax, or skip a check from another rule.

## Non-Negotiable Restrictions

### 1. Expected Failures Are Values, Unexpected Failures Are Exceptions

- An **expected failure** is an outcome the code can name in advance: invalid input, an item that is not found or not owned, the Free plan limit, a schedule conflict, a rate limit, an unpaid receipt. It is returned as a value (`{ success: false, message }` or a discriminated result from a pure rule) with a specific, safe, PT-BR message.
- An **unexpected failure** is anything the code did not plan for: the database is unreachable, a provider times out, a bug throws. It is thrown, caught once at the entry point, logged with safe fields, and translated to a generic message.
- Never use `throw` for an expected outcome, and never use a `success: false` value to hide a bug.
- Pure rule modules never throw for business outcomes. They return a result the caller maps (the `isProSubscription`, availability, and conflict checks are the pattern).
- Never decide by parsing the text of an `Error`. Decide by the `code`, the status, or the typed result.

**Correct example:**

```ts
const patient = await db.patient.findFirst({
  where: { id: parsed.data.patientId, userId },
  select: { id: true },
});

// Expected: not found or not owned look the same (Rule 01, Restriction 10).
if (!patient) {
  return { success: false, message: "Paciente não encontrado." };
}
```

**Incorrect example:**

```ts
// Incorrect: an expected outcome thrown as an exception, then leaked by the boundary.
if (!patient) throw new Error(`Patient ${id} not found for user ${userId}`);
```

### 2. Server Actions Return `ActionResult` and Never Throw to the Client

- Every exported Server Action returns the project's `ActionResult` (`success`, `message`, and optionally `fieldErrors` and `data`). Never invent a second shape.
- After the session check and the Zod validation, the body that touches Prisma or a provider runs inside `try/catch`. The `catch` logs safe fields (Restriction 4) and returns `{ success: false, message }`.
- Validation failures return `fieldErrors` from Zod so the form can place each message next to its input.
- `redirect()` and `notFound()` work by throwing. A `catch` that can contain one must call `isNextRedirectError(error)` first and rethrow. Never call `redirect()` inside a `try` without that guard.
- A Server Action that can fail for a reason the user can fix says what to change. One that failed for an unexpected reason says that it was not possible to complete the operation now.
- Every export of a `"use server"` file is a public endpoint (Rule 05, Restriction 3), so a helper that is exported by accident is also an uncaught entry point.

**Correct example:**

```ts
export async function renameItemAction(input: unknown): Promise<ActionResult> {
  const session = await auth();
  if (!session?.user?.id) return { success: false, message: "Sessão expirada. Faça login novamente." };

  const parsed = renameItemSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, message: "Dados inválidos.", fieldErrors: parsed.error.flatten().fieldErrors };
  }

  try {
    await db.item.updateMany({
      where: { id: parsed.data.itemId, userId: session.user.id },
      data: { name: parsed.data.name },
    });
    return { success: true, message: "Item atualizado." };
  } catch (error) {
    if (isNextRedirectError(error)) throw error;
    console.error("renameItemAction failed:", {
      name: error instanceof Error ? error.name : "UnknownError",
      code: (error as { code?: string }).code,
    });
    return {
      success: false,
      message: getFriendlyErrorMessage(error, "Não foi possível atualizar o item agora."),
    };
  }
}
```

**Incorrect example:**

```ts
// Incorrect: no try/catch, so a database failure reaches the client as an unhandled rejection.
export async function renameItemAction(input: { itemId: string; name: string }) {
  await db.item.update({ where: { id: input.itemId }, data: { name: input.name } });
  return { success: true };
}
```

### 3. One Translation Point for User-Facing Messages

- Every message that leaves the server for a person comes from a fixed string written in the code or from `getFriendlyErrorMessage(error, contextFallback)` in `src/lib/friendly-errors.ts`. Never from `error.message`, a Prisma code, a SQL fragment, a provider payload, a file path, or an environment variable name.
- Every call passes a **context fallback** that says what the person was trying to do ("Não foi possível cadastrar o paciente agora."). The generic default is only a last resort.
- A new known failure (a Prisma code, a provider status) is added to `friendly-errors.ts` with a test in `src/lib/__tests__/friendly-errors.test.ts`. Never add ad hoc string matching on `error.message` inside an action or a component.
- Messages are in PT-BR, say what happened in plain language, and say what to do next. They never blame the person, never use technical terms (`P2002`, `timeout`, `500`, `token`), and never describe how the system is configured.
- A message states that data is safe or saved only when the code knows that is true.
- Authentication messages stay generic (Rule 04, Restriction 6).

**Correct example:**

```ts
if (code === "P2002") {
  return "Já existe um cadastro com essas informações. Verifique os dados e tente novamente.";
}
```

**Incorrect example:**

```ts
// Incorrect: the provider message goes straight to the person.
return { success: false, message: error instanceof Error ? error.message : "Erro" };
```

### 4. Catch Narrowly, Log Once, Type the Error as `unknown`

- Declare the caught value as `unknown` and narrow it before reading a field. Never use `catch (error: any)`, and never cast to read `code` or `status` without a guard.
- A `try` block wraps the operation that can fail, not the whole function. The `catch` handles the failure it expects or rethrows.
- The layer that **handles** an error logs it, once. A lower layer that only propagates it does not log it as well, so one failure produces one log line.
- What the log contains follows Rule 01, Restriction 13 and Rule 03, Restriction 10: a fixed context string (the function name), the error name, the Prisma `code`, and the HTTP status. Never the raw error object, never `error.message` from a provider or the database, never the input, never an identifier of a patient.
- When the same safe-fields pattern appears in many places, it lives in one helper (Rule 05, Restriction 4). Never copy a fifth variant.
- `console.error` is for failures that need attention. An expected outcome (a validation error, a schedule conflict, a rate limit) is not logged as an error.

### 5. Never Swallow a Failure, and Never Report Success After One

- No empty `catch`, no `.catch(() => {})`, and no `catch` that returns `success: true`. The only accepted exception is a best-effort cleanup whose failure changes nothing for the person (closing a pool, updating a service worker), and it carries a one-line comment that says why.
- `.catch(() => null)` on a response body parse (`res.json()`) is accepted only when the very next lines treat `null` as a failure.
- A secondary effect that fails after the main write succeeded (a Google Calendar push, a WhatsApp message, an e-mail) never undoes the main write and never hides itself. The result says that the main operation worked and that the follow-up did not, and the failure is recorded for the person to see (Restriction 8).
- Never return `success: true` for an operation that did not happen, and never return `success: false` for one that did.
- A failed side effect that cannot be repeated safely (a message sent, a charge created) is never retried by the error handler (Rule 02, Restriction 6).

**Correct example:**

```ts
const pushed = await pushAppointmentToGoogleCalendar(appointmentId, userId);

return {
  success: true,
  message: pushed.ok ? "Agendamento criado." : "Agendamento criado, mas não foi possível sincronizar com o Google Agenda agora.",
};
```

**Incorrect example:**

```ts
// Incorrect: the failure is discarded and the person is told everything worked.
await pushAppointmentToGoogleCalendar(appointmentId, userId).catch(() => {});
return { success: true, message: "Agendamento criado." };
```

### 6. Route Handlers Use One Shape and the Right Status

- A Route Handler that serves a person returns JSON `{ error: string }` with a PT-BR message that follows Restriction 3. A handler that returns a file or a redirect returns a redirect to a page with a fixed status code in the query (`/integrations?google=error`), never error text.
- Use the status that matches the cause: `400` invalid input, `401` not authenticated, `403` not allowed or plan-gated, `404` not found or not owned, `409` conflict, `429` rate limited (with `Retry-After`, Rule 01, Restriction 12), `500` unexpected failure, `503` a provider that is down.
- Never return `200` for a failure, and never return `500` for a mistake of the caller.
- Every handler that does database or provider work has a `try/catch` that returns a generic `500` and logs safe fields. An uncaught exception is not an error contract.
- A misconfiguration (a missing secret, a missing provider key) is logged on the server with its fixed variable name and answered with a generic `500`. The response never names the variable or says that a secret is not configured (Rule 03, Restriction 2).

### 7. Webhooks and Crons: The Status Code Is the Retry Contract

- **Verify before anything else.** A bad signature or a bad `CRON_SECRET` returns `401` or `400` and processes nothing.
- **Stripe and Meta webhooks:** an event that is valid but irrelevant returns `200` so the sender stops retrying. A transient failure while handling a valid event returns a generic `5xx` so the sender retries, which makes the handler idempotent by Rule 02, Restriction 9. A payload that will never succeed is logged with safe fields and answered with `200`, never retried forever.
- **Meta webhook:** acknowledge quickly. A failure in one status update or one message never prevents the others from being processed.
- **Crons:** wrap the work of each item (each account, each reminder) in its own `try/catch`, so one failing item never aborts the rest. The response carries counters only (`processed`, `failed`), never error text, never user identifiers (Rule 03, Restriction 10). A run that could not start (a missing `CRON_SECRET`) returns a generic `500`.
- A failed item is recorded for the person who owns it (Restriction 8), so the next run and the person's screen both show it.

### 8. Stored and Displayed Error Text Is a Code, Not a Message

- `GoogleCalendarIntegration.lastSyncError`, `WhatsAppReminderLog.errorMessage`, and any future error column store a code from a small closed set (for example `GOOGLE_AUTH_REVOKED`, `GOOGLE_RATE_LIMITED`, `PROVIDER_TIMEOUT`, `PROVIDER_REJECTED`, `UNKNOWN`), never `error.message`, never a provider payload, never a truncated copy of either (`message.slice(0, 400)` is still a leak).
- The code is mapped to PT-BR text when it is displayed, in one pure function with a test, and an unknown code maps to the generic text.
- The columns are `String` fields, so a code fits without a migration. A task that adds a column follows Rule 01, Restriction 7.
- The UI never prints a stored value directly. It prints the mapped text.
- A recorded failure is cleared when the next attempt succeeds, so the person never keeps seeing a warning for a problem that is gone.

**Correct example:**

```ts
const SYNC_ERROR_TEXT: Record<string, string> = {
  GOOGLE_AUTH_REVOKED: "O acesso ao Google foi revogado. Conecte sua conta novamente.",
  GOOGLE_RATE_LIMITED: "O Google pediu uma pausa. Tentaremos novamente em instantes.",
  UNKNOWN: "Não foi possível sincronizar com o Google Agenda.",
};

await prisma.googleCalendarIntegration.update({
  where: { id: integration.id },
  data: { lastSyncError: classifySyncError(error) }, // returns a code, never a message
});
```

**Incorrect example:**

```ts
// Incorrect: provider text is persisted and later shown to the person.
data: { lastSyncError: error instanceof Error ? error.message.slice(0, 400) : "erro" },
```

### 9. Error Boundaries Cover Every Screen and Never Show the Error

- Every route group that reads data has an `error.tsx` that renders `FriendlyErrorState`. A segment whose failure needs different wording or a different way out has its own (the `(auth)` and dashboard boundaries are the pattern).
- `global-error.tsx` is self-contained: it renders its own `<html>` and `<body>` and imports no provider, no context, and no module that can itself fail. `not-found.tsx` handles `404` with the same visual language.
- A boundary logs a fixed context string and the error `name` and `digest`. Never the raw error object and never `error.message`.
- A boundary never renders `error.message`, `error.stack`, or `error.digest`. The description comes from `getFriendlyErrorMessage(error, contextFallback)`.
- Every boundary offers a retry (`reset()`) and a way out (a link to a page that works). A boundary with no next step is a dead end.
- An essential read (the schedule, the patient list) that fails reaches the boundary. A page that can degrade (an optional widget, the Copilot, the insights) catches only that piece and renders a fallback in its place, so the rest of the page still works.
- A boundary never repeats a state that cannot be true. The default text that says the data is safe applies only where nothing was being written.

### 10. Client Components Handle Failure Where the Person Sees It

- Every call from a client component to a Server Action or an endpoint is inside `try/catch`, because a network failure rejects the promise instead of returning an `ActionResult`.
- Show `result.message` through the existing feedback pattern (`sonner` toasts and inline `fieldErrors`). Never `alert`, never `console.log` the error as the only feedback, and never print the caught value.
- On failure, keep what the person typed. A form is cleared only after a success.
- Restore the pending state in `finally`. A button never stays in "loading" after a failure.
- A catch in a client component uses `getFriendlyErrorMessage(error, contextFallback)`, so a lost connection reads as a lost connection and not as a generic failure.
- A mutation is never retried automatically (Rule 02, Restriction 6). The person decides to try again.
- A failure never leaves the interface showing a state that the server does not have. After a failed optimistic update, the UI returns to the last confirmed state.

### 11. Error Paths Are Tested Through Their Pure Core

- The translator, the code-to-text maps, and the status-and-body decisions are pure, so they are tested in `src/lib/__tests__/*.test.ts` with `node:test`, without a database or a network (Rule 05, Restriction 6).
- A new Prisma code, provider status, or stored error code adds a case to the existing test file for it.
- A Route Handler error branch (an invalid signature, a missing secret, a bad payload) is tested for its status and for the shape of its body, including that the body does not contain a variable name, a provider message, or an identifier (see `api-routes.test.ts` and `stripe-webhook.test.ts`).
- A test never relaxes an error assertion to pass. A failing error-path test points at a real defect.

### 12. Compatibility With Rules 01 to 06

- Handling an error never weakens authentication, validation, ownership, rate limiting, or generic authentication messages.
- A friendlier message never reveals whether an account, a patient, or an appointment exists for someone else (Rule 01, Restriction 10; Rule 04, Restriction 6).
- A retry, a fallback, or a partial result never skips an ownership check, a Pro check, or a rate limit.
- Moving error handling into a service keeps Rule 05 intact: the service never calls `auth()`, `revalidatePath`, or an action, and the entry point still authenticates, validates, delegates, and responds.

## Existing Patterns to Follow

- `getFriendlyErrorMessage(error, fallback)` and `isNextRedirectError` in `src/lib/friendly-errors.ts`, with `src/lib/__tests__/friendly-errors.test.ts`, and the context fallback used in `src/actions/patients.ts` (`createPatientAction`, `updatePatientAction`).
- The `isNextRedirectError` rethrow in `src/actions/auth.ts`.
- `ActionResult` with `fieldErrors`, and the toast pattern in `src/components/patients/patients-workspace.tsx` (`toast.error(res.message)`, and `getFriendlyErrorMessage` in the client `catch`).
- `FriendlyErrorState` with a segment-specific `error.tsx` in the root, `(auth)`, and dashboard, plus `global-error.tsx` and `not-found.tsx`.
- Per-account `try/catch` with `syncedAccounts` and `failedAccounts` counters in `src/app/api/cron/google-sync/route.ts`.
- Status discipline in the Stripe webhook: `400` for a missing or invalid signature, `500` when handling a valid event fails, so Stripe retries.
- The OAuth callback redirects to `/integrations?google=error` and never carries error text.
- The transient versus permanent classification of Gemini failures in `src/actions/assistant.ts` (`isTransientGeminiError`).

## Legacy Patterns Not To Copy

Parts of the existing code predate this rule. When a task touches one of these files, fix the pattern as part of the task when it is in scope, or report it. Never copy it into new code, and never treat it as precedent.

- `src/lib/google-calendar-sync.ts` writes `error.message.slice(0, 400)` into `lastSyncError` in two places, and `src/lib/whatsapp-dispatcher.ts` stores `sendResult.errorMessage`, which `whatsapp-cloud.ts` and `email.ts` build from `error.message` (Restriction 8, and Rule 03, Restriction 10).
- `src/components/integrations/integrations-workspace.tsx` prints `lastSyncError` as "Último aviso: …", and `src/actions/appointments.ts` returns it in a message, so a stored provider text reaches the screen (Restrictions 3 and 8).
- The crons and the webhooks answer a misconfiguration with a message that names the variable: `CRON_SECRET não configurado no servidor.` in both cron routes, `WHATSAPP_WEBHOOK_VERIFY_TOKEN não configurado.` and `WHATSAPP_APP_SECRET não configurado.` in the Meta webhook, and `Webhook do Stripe não configurado.` (Restriction 6, and Rule 03, Restriction 2).
- `error.tsx`, `(auth)/error.tsx`, the dashboard `error.tsx`, and `global-error.tsx` pass the raw `error` object to `console.error`, and the Stripe webhook does the same for `err` on signature failure and on event handling (Restrictions 4 and 9).
- `src/app/api/cron/google-sync/route.ts` logs `error.message` together with the `userId`, and `src/actions/assistant.ts` logs `modelError.message` on every failover step (Restriction 4).
- `.catch(() => {})` on the `lastSyncError` update in `google-calendar-sync.ts` swallows the failure of recording a failure (Restriction 5, and Rule 02, Restriction 13).
- `src/app/api/receipts/[appointmentId]/route.ts` and `src/app/api/cron/whatsapp-reminders/route.ts` have no `try/catch`, so a database failure becomes an uncaught exception instead of the error contract (Restriction 6).
- `src/actions/fiscal.ts` exports an action with no `try/catch`, and `src/actions/directory.ts` has fewer `try` blocks than exported functions. Review each export when the file is touched (Restriction 2).
- `friendly-errors.ts` maps `P1000` and the "authentication failed" patterns to messages that tell the person to check the database credentials or configuration, which is information for the developer and not for the user (Restriction 3).
- `FriendlyErrorState` has a default description that says the data remains safe, for every error and every screen (Restriction 9).

## Mandatory Error Handling Audit

Before completing any task that creates or modifies error handling, a Server Action, a Route Handler, a webhook, a cron, an error boundary, a client call to the server, or a column that stores error text, audit the entire affected implementation. The audits of Rules 01 to 06 still apply.

### Required Verification Checklist

1. Identify every file the task touches and the boundary each one belongs to in the Error Map.
2. Verify that expected failures are returned as values and unexpected failures are exceptions caught at the entry point (Restriction 1).
3. Verify that every exported Server Action returns `ActionResult` and wraps its database and provider work in `try/catch` (Restriction 2).
4. Verify that every `catch` that can contain a `redirect()` or `notFound()` calls `isNextRedirectError` first and rethrows (Restriction 2).
5. Verify that no user-facing message comes from `error.message`, a Prisma code, SQL, a provider payload, or a variable name, and that every `getFriendlyErrorMessage` call has a context fallback (Restriction 3).
6. Verify that messages are in PT-BR, say what to do next, do not blame the person, and do not claim data is safe or saved without knowing it (Restriction 3).
7. Verify that the caught value is `unknown`, narrowed before use, and that a failure is logged once with a fixed context, the error name, the Prisma `code`, and the status, and never as a raw object or `error.message` (Restriction 4).
8. Verify that no empty `catch`, `.catch(() => {})`, or `success: true` after a failure was introduced, and that any best-effort exception has a comment (Restriction 5).
9. Verify that a failed secondary effect is reported to the person and recorded, and that it never undoes or hides the main write (Restriction 5).
10. Verify that every Route Handler returns the `{ error }` shape with the right status, has a `try/catch` around its work, and never names a variable or a secret in a response (Restriction 6).
11. Verify the retry contract of every webhook and the per-item isolation and counters-only response of every cron (Restriction 7).
12. Verify that no error column stores `error.message` or a provider payload, that stored values are codes from a closed set, and that the UI prints only mapped text (Restriction 8).
13. Verify that every screen that reads data is covered by an `error.tsx`, that `global-error.tsx` stays self-contained, and that no boundary renders or logs the raw error (Restriction 9).
14. Verify that every client call to the server has a `try/catch`, restores its pending state in `finally`, keeps the person's input on failure, and shows the message through the existing pattern (Restriction 10).
15. Verify that each new error mapping, stored code, or route error branch has a test of its pure core or its status and body shape, without a database or a network (Restriction 11).
16. Verify that Rules 01 to 06 protections were not weakened, and that no message reveals whether an account or a resource exists for someone else (Restriction 12).
17. Verify that every legacy pattern the task touched was fixed or reported, and that none was copied.
18. Verify that `npm run typecheck` and `npm test` pass.

### Audit Reporting Requirements

- Report error handling gaps and leaked internals discovered during implementation, and fix them before declaring the task complete when they are in scope.
- If a requirement cannot be verified (for example, how a provider reports a failure, or what a boundary shows in production), state what remains unverified and why.
- Never claim error handling is correct merely because it compiles, passes basic tests, or shows a friendly message on the happy path.
- Never silently skip a requirement of this rule.
- Never mark an audit as successful when any applicable mandatory requirement remains unresolved.
- Do not weaken an error assertion to make a test pass without first addressing the underlying defect.

## Final Error Handling Principle

An error is the moment when a person is most exposed: a professional in the middle of a working day, with a patient's record on the screen, deciding whether the app can be trusted with the next one. A raw message is a door left open, a swallowed failure is a promise that was not kept, and a screen with no next step is a person left alone with the problem.

Every unexpected failure must be caught by the layer that can act on it, logged once with safe fields, recorded as a code, and shown as a clear PT-BR message with a next step. Every expected failure must be named, returned as a value, and explained in words that a person can act on.

**Never sacrifice error handling for convenience, implementation speed, or a shorter catch block.**
