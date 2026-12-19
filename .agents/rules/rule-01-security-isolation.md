# Rule 01 - Security Isolation

Before completing any of these tasks, check the entire implementation against every applicable restriction below.

## When This Rule Applies

This rule is always active. It applies to any task that creates, modifies, or affects components, Server Actions, API routes (including webhooks and crons), pages and layouts that read data, authentication, authorization, middleware, `next.config.ts`, Prisma schema, database queries, migrations, or RLS SQL files (`prisma/rls-lockdown.sql`), even when the task does not explicitly mention security.

Names used in this rule and in the examples (`db`, `getSession`, `ownerId`, `lib/db.ts`) are illustrative. When the project already has an equivalent (for example `prisma` from `lib/prisma.ts`, or `auth()` from Auth.js with `session.user.id`, and `userId` as the ownership column), use the existing implementation. Never create duplicate wrappers, and never rename existing code just to match these examples.

This rule establishes mandatory security boundaries for all projects using the standard stack:

- Next.js
- TypeScript
- Prisma ORM
- Supabase exclusively as a PostgreSQL database
- Auth.js with JWT session strategy
- Zod for input validation
- Bcrypt for hash and compare operations (`bcryptjs` in this project, see Rule 06)

Security must never be weakened to make a feature work. If an implementation conflicts with this rule, fix the implementation rather than bypassing the security restriction.

## What This Rule Protects

Psiquia stores health-related data of patients, which the LGPD treats as sensitive personal data, and every professional's records must stay invisible to every other professional. This rule protects the application against three families of failure:

- **Exposure of secrets and server code:** a secret, a password hash, or a server-only module that reaches the browser bundle, a serialized prop, or a response.
- **Cross-tenant access:** one professional reading or changing another one's patients, appointments, notes, or integrations, through a guessed ID, a manipulated relationship, a mass-assigned field, or a database table opened to the wrong role.
- **Abuse and leakage at the edges:** cross-site requests, clickjacking, brute force and scraping of public endpoints, and sensitive data leaking through logs and error responses.

### Trust Boundary Map

| Boundary                 | Lives in                                                     | Required protection                                                                        |
| ------------------------ | ------------------------------------------------------------ | ------------------------------------------------------------------------------------------ |
| Browser                  | `src/components`, serialized props                           | No secrets. Only the fields the UI needs, through explicit `select` and DTOs.              |
| Entry points             | `src/actions`, `src/app/api`, pages and layouts              | Session, rate limit, Zod, ownership in the query, in that order (Restriction 8).           |
| Edge middleware          | `src/middleware.ts`                                          | Signature and expiration only. Never Prisma.                                               |
| Server modules           | `src/lib`, `src/lib/services`                                | `server-only`, receive `userId` from the entry point, never trust the client.              |
| Database                 | Supabase PostgreSQL, reached only through Prisma             | RLS enabled and `anon`/`authenticated` revoked on every table (`prisma/rls-lockdown.sql`). |
| Public surface by design | `/agendar/[slug]`, the directory, sign-up, password recovery | Rate limiting and abuse prevention (Restrictions 8 and 12).                                |
| Machine callers          | Stripe and Meta webhooks, `/api/cron/*`                      | Signature verification or `CRON_SECRET`, never a session.                                  |

## Relationship With Other Rules

This rule is the base of the set and is complemented by Rules 02 to 06, which do not restate it:

- Rule 02 governs performance. An optimization never removes authentication, validation, ownership, or rate limiting from this rule.
- Rule 03 governs secrets and sensitive personal data, and its Restriction 10 is stricter than the logging example in Restriction 13 below. The example here follows it.
- Rule 04 governs cookies and sessions in detail. Where Restriction 11 below mentions cookie attributes, Rule 04, Restriction 1 is the authority: `Secure` in every environment, never conditional on `NODE_ENV`. It also details the `sessionVersion` behavior required by Authentication Standards, section 2.
- Rule 05 decides where the code lives, including why every export of a `"use server"` file is a public endpoint (Restriction 3), which matters for Restrictions 8 and 10 below.
- Rule 06 governs password hashing and token generation. `bcryptjs` is the implementation of the "Bcrypt" item in the stack list.

When two rules seem to conflict, the stricter requirement wins.

## Non-Negotiable Restrictions

### 1. No Secrets in the Frontend

- Never expose `DATABASE_URL`, `DIRECT_URL`, the Auth.js secret, payment provider keys, encryption keys, private API keys, or any other secret in Client Components (`"use client"`) or `NEXT_PUBLIC_` variables.
- Secrets may only exist in server-only code.
- Never return secrets through API responses, Server Action results, serialized props, browser storage, or client-accessible configuration.
- Never expose internal authentication tokens, session tokens, password hashes, or encrypted sensitive data to the frontend.
- In this project the only `NEXT_PUBLIC_` variables are `NEXT_PUBLIC_APP_URL` and the `NEXT_PUBLIC_LEGAL_*` company fields. They are public by design. Never add another one for a value that is not meant to be public.

### 2. Enforce `server-only` Boundaries

- Server-only modules (database clients, encryption helpers, secret-handling utilities, and privileged services) must include `import "server-only";`. This ensures the build fails if these modules are imported into a Client Component bundle.
- Never import server-only modules into Client Components, even indirectly.
- Keep server-side business logic separated from client-side presentation and interaction.
- The `server-only` package is not a dependency yet. The first module that adds it must also confirm that `npm test` still passes, because tests import Route Handlers directly (Rule 05, Relationship With Other Rules). Never drop the import to make a test pass.

### 3. No Raw Database Records Passed to Client Components

- Never pass complete Prisma records from Server Components to Client Components.
- Select and pass only the fields the UI actually needs.
- Never expose `passwordHash`, internal tokens, encrypted blobs, private metadata, or other sensitive fields unless explicitly required by a secure server-side operation.
- Use explicit Prisma `select` statements instead of retrieving complete database records.
- Treat all serialized props as publicly accessible to the browser.
- Convert records to a DTO before they cross to the client (the existing `serializePatient` is the pattern). Never use `include: { user: true }` where `passwordHash` could travel with the result (Rule 03, Restriction 5).

### 4. Prisma on the Server Only

- Prisma must never be imported into Client Components.
- All database reads and writes must happen in Server Components, Server Actions, route handlers (`/api/*`), or `server-only` modules.
- Never execute Prisma queries inside Edge middleware.
- Never expose direct database access through browser-accessible endpoints without authentication, authorization, validation, and ownership checks.
- Never trust frontend-provided database records or authorization decisions.

### 5. Supabase Is Only a PostgreSQL Database

- Never install or use `@supabase/supabase-js`, `@supabase/ssr`, the Supabase Data API, PostgREST, Storage, Realtime, or any other Supabase service.
- Never add `SUPABASE_URL`, Supabase anon keys, or service role keys.
- Access the PostgreSQL database exclusively through Prisma.
- Never introduce an alternative database access mechanism that bypasses the established architecture.

### 6. Never Use Supabase Auth

- Identity must come exclusively from Auth.js.
- Never use `supabase.auth`, Supabase sessions, or `auth.uid()` in SQL policies.
- Never create parallel authentication systems or manually manage authentication cookies.
- All authenticated operations must use the project's existing Auth.js session helper.

### 7. RLS Lockdown Must Remain Intact

- Every table must have Row-Level Security enabled.
- All privileges must remain revoked from `anon` and `authenticated`.
- Every new table must be added to the project's RLS SQL file with RLS enabled and access revoked.
- Never create policies or grants that open tables to those roles.
- Never weaken existing RLS restrictions to make an application feature work.
- Database access must continue through the established trusted Prisma server-side connection.
- The RLS SQL file is `prisma/rls-lockdown.sql`. A task that adds a model or a column to `prisma/schema.prisma` updates that file in the same task, and the data model documented in `GEMINI.md` stays in sync with the schema.

### 8. Writes Must Always Be Validated on the Server

Every state-changing operation must go through a Server Action or API route that:

1. Checks authentication first.
2. Validates all external input using Zod.
3. Derives `userId` exclusively from the verified server-side session.
4. Enforces resource ownership directly in the database query.
5. Performs only the explicitly authorized operation.
6. Returns a safe response without exposing internal implementation details.

Public mutations without a session by design (sign-up, password recovery, public booking, webhooks, and crons) must instead enforce appropriate protections such as rate limiting, abuse prevention, webhook signature verification, or `CRON_SECRET`.

Never trust user IDs, owner IDs, role values, permission flags, or other authorization-related fields sent by the frontend.

In this project, the public mutations are: sign-up, password reset (request and confirmation), public booking, the public profile view counter, the Meta and Stripe webhooks, and the crons. A new public mutation is declared as public in its entry point and gets its protection in the same task.

### 9. Security Headers Implementation

- Every route must send Content Security Policy (CSP) and Anti-Clickjacking headers.
- `frame-ancestors 'none'` must be the default.
- Define security headers in a way that covers all routes (for example, `headers()` in `next.config.ts`), not only routes matched by middleware.
- Only routes explicitly designed to be embedded on external websites (for example `/embed`) may use `frame-ancestors *`.
- Never create an embedding route just to use this exception.
- Avoid conflicting security header definitions across middleware, route handlers, and Next.js configuration.
- The policy must still allow what the application legitimately loads: its own scripts and styles, the service worker (`/sw.js`), and Google profile images (`lh3.googleusercontent.com`, already in `images.remotePatterns`). Test the policy in a browser before shipping, and never loosen it with a wildcard to make a page work.
- The middleware `matcher` covers only the authenticated pages and the login pages, so it is never the place that guarantees these headers.

**Correct example:**

```ts
// next.config.ts
const securityHeaders = [
  { key: "Content-Security-Policy", value: "default-src 'self'; frame-ancestors 'none'; ..." },
  { key: "X-Frame-Options", value: "DENY" },
];

const nextConfig: NextConfig = {
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};
```

### 10. IDOR Prevention and Resource Ownership

Prevent Insecure Direct Object Reference (IDOR) vulnerabilities across all application operations.

- Every protected resource must be accessed through a server-side authorization check.
- Never assume that knowing a resource ID grants permission to access it.
- Enforce ownership directly in Prisma queries using both the resource identifier and the authenticated user's ID.
- Apply ownership verification to reads, updates, deletes, downloads, and other operations involving protected resources.
- Never fetch a resource using only its ID and perform authorization checks exclusively in the frontend.
- Never trust `ownerId`, `userId`, or similar identifiers supplied by the client.
- Verify ownership of related resources and nested relationships before performing operations.
- Prevent users from accessing another user's resources through manipulated IDs, nested API routes, query parameters, or related database records.
- When a resource is shared, apply the project's explicit sharing and permission rules instead of assuming ownership.
- Return safe responses that do not reveal whether another user's private resource exists.
- The `add-crud-feature` template does this in two steps: `findFirst` with `id` and `userId`, then a write using the `id` of the record just found. That is accepted. New code that can do it in one step prefers `updateMany` or `deleteMany` with both fields in the `where`.

**Correct example:**

```ts
const item = await db.item.findFirst({
  where: {
    id: parsedInput.itemId,
    ownerId: authenticatedUserId,
  },
  select: {
    id: true,
    name: true,
  },
});
```

**Incorrect example:**

```ts
const item = await db.item.findUnique({
  where: { id: input.itemId },
});

// Incorrect: authorization is missing or deferred to the frontend.
```

### 11. CSRF Protection

Protect all state-changing operations against Cross-Site Request Forgery (CSRF).

- Use the protections provided by Next.js and Auth.js where applicable.
- Never disable built-in CSRF protections to make requests work.
- For custom API routes using cookie-based authentication, implement appropriate CSRF protection.
- Validate request origins and trusted hosts where appropriate.
- Use secure cookie settings. Rule 04, Restriction 1 defines the exact attributes (`httpOnly`, `secure` in every environment, `sameSite: lax`).
- Never use GET requests for operations that modify application state.
- Ensure webhook endpoints use signature verification rather than relying on CSRF protections.
- Never assume that authentication alone protects an endpoint against CSRF.
- Ensure custom authentication flows do not introduce weaker CSRF protections than the existing architecture.
- Cron routes accept `GET` because the scheduler calls them that way. They are protected by `CRON_SECRET` in the `Authorization` header, never by a cookie, and they must never be callable with only a session.

### 12. Rate Limiting and Abuse Prevention

Protect sensitive endpoints and operations against automated abuse, brute-force attacks, resource exhaustion, and excessive requests.

Apply appropriate rate limiting to:

- Login and authentication attempts.
- Registration and account creation.
- Password recovery and reset requests.
- Email verification and resend operations.
- Public forms and booking endpoints.
- Search endpoints and expensive database queries.
- File uploads and resource-intensive operations.
- Other endpoints vulnerable to automated abuse.

Additional requirements:

- Use a centralized rate-limiting strategy compatible with the project's deployment architecture.
- Do not rely exclusively on in-memory rate limiting in serverless or horizontally scaled environments.
- Apply limits using appropriate identifiers, such as IP address, authenticated user ID, or a combination of both.
- Never trust client-provided IP addresses without correctly validating trusted proxy headers.
- Return HTTP `429 Too Many Requests` when a limit is exceeded.
- Apply reasonable payload size limits and request timeouts.
- Avoid allowing unauthenticated users to trigger expensive operations repeatedly.
- Do not introduce new infrastructure or external services without considering the existing project architecture.
- Use the existing `checkRateLimit` from `src/lib/rate-limit.ts` and its `formatRateLimitMessage`, and never write a second limiter. A store that survives across instances can be built on the database already in the stack, which adds no new infrastructure.

### 13. Secure Logging and Error Handling

Prevent sensitive information from leaking through logs, error responses, monitoring, or debugging output.

Never log:

- Passwords or password hashes.
- Authentication tokens or session cookies.
- API keys, database URLs, or encryption keys.
- Full payment information.
- Private user information that is not necessary for debugging.
- Encrypted sensitive data or secret configuration values.

Additional requirements:

- Never expose internal stack traces in production API responses or Server Action results.
- Never return raw Prisma errors, SQL errors, authentication errors, or internal exception details to the frontend.
- Sanitize error messages before returning them to clients.
- Use generic user-facing error messages while retaining useful diagnostic information in protected server-side logs.
- Log only the minimum information necessary to diagnose failures.
- Use structured logging where appropriate.
- Ensure logs do not contain secrets or sensitive personal information.
- Never suppress security-related errors silently.
- Never expose database structure, internal file paths, environment variables, or implementation details through error messages.
- Rule 03, Restriction 10 applies to what the `catch` logs: the error name, the Prisma `code`, the HTTP status, and a fixed context string. Never the raw error object.
- User-facing messages are in PT-BR and generic.

**Correct example:**

```ts
try {
  // Database operation
} catch (error) {
  console.error("renameItemAction failed:", {
    name: error instanceof Error ? error.name : "UnknownError",
    code: (error as { code?: string }).code,
  });

  return {
    success: false,
    message: "Não foi possível concluir a operação agora.",
  };
}
```

**Incorrect example:**

```ts
// Incorrect: a Prisma error can embed the values being written (patient data).
console.error("renameItemAction failed:", error);
```

### 14. Mass Assignment and Relationship Protection

Prevent mass assignment vulnerabilities and unauthorized modifications through manipulated input.

- Never pass raw request bodies directly into Prisma `create`, `update`, `updateMany`, or `upsert` operations.
- Never use unrestricted object spreading (`...input`, `...body`, or similar) to construct database mutation data.
- Validate input with Zod and explicitly map permitted fields into Prisma operations.
- Never allow clients to modify protected fields such as `userId`, `ownerId`, `role`, `permissions`, `isAdmin`, `sessionVersion`, or other security-sensitive properties.
- Separate schemas for creation, updates, and privileged administrative operations.
- Validate nested objects and arrays explicitly.
- Never assume that validating a parent resource automatically authorizes modifications to its related records.
- Verify ownership and authorization for every related resource involved in a mutation.
- Never connect arbitrary Prisma relationships using IDs supplied by the frontend without verifying that the authenticated user is authorized to access those records.
- Prevent unauthorized reassignment of ownership or relationships.
- Use explicit allowlists of mutable fields for each operation.
- In this project, `patientId` and `seriesId` on an appointment are such relationships: the patient is loaded with `id` and `userId` before the ID is written.

**Correct example:**

```ts
const updateSchema = z.object({
  itemId: z.string().uuid(),
  name: z.string().trim().min(1).max(120),
});

const parsed = updateSchema.safeParse(input);

if (!parsed.success) {
  return {
    success: false,
    message: "Dados inválidos.",
  };
}

await db.item.updateMany({
  where: {
    id: parsed.data.itemId,
    ownerId: authenticatedUserId,
  },
  data: {
    name: parsed.data.name,
  },
});
```

**Incorrect example:**

```ts
await db.item.update({
  where: { id: input.itemId },
  data: {
    ...input,
  },
});
```

## Authentication Standards

### 1. Authentication Architecture

Authentication must be handled exclusively through Auth.js with the JWT session strategy.

Supported authentication methods:

- Google OAuth.
- Email and password.

Additional requirements:

- Never create a `Session` table in the database.
- Never create session cookies manually.
- Never introduce a second authentication provider or parallel session mechanism.
- Keep authentication logic in the existing centralized authentication implementation (`src/auth.ts` and `src/auth.config.ts`, split so the middleware stays Edge-compatible).

### 2. Session and `sessionVersion` Verification

- Always verify identity on the server through the project's existing session helper (for example `auth()` or `getSession()`) before any authenticated read or write.
- Always use `session.user.id` as the source of authenticated identity.
- Never trust a user ID or owner ID sent by the frontend.
- Session verification must run in the Node.js runtime.
- The verification must ensure that the `sessionVersion` stored in the JWT matches `User.sessionVersion` in the database.
- Every password change or session revocation must increment `User.sessionVersion`.
- Never allow an outdated JWT to continue authorizing operations after session invalidation.
- Never perform database-backed session verification inside Edge middleware.

### 3. Authorization and Permissions

- Authentication and authorization are separate requirements.
- Being authenticated does not automatically grant permission to access every resource or perform every operation.
- Enforce permissions on the server for every protected operation.
- Never rely on frontend route guards, hidden buttons, disabled controls, or UI visibility as security boundaries.
- Apply the principle of least privilege.
- Administrative operations must explicitly verify administrative permissions on the server.
- Never trust role or permission information supplied by the client.
- Prevent privilege escalation through manipulated request payloads or related database records.
- Plan gating (Free vs. Psiquia Pro) is authorization too. It is checked on the server through the existing Pro helper, never by hiding a button.

## Existing Patterns to Follow

- The `prisma` singleton in `src/lib/prisma.ts` and the Auth.js helper `auth()` with `session.user.id` as the only identity.
- Ownership in the query: `findFirst({ where: { id, userId } })` in the `add-crud-feature` template and in the receipts route (`where: { id: appointmentId, userId }`).
- Zod schemas for writes in `src/lib/validations.ts`, and DTO serializers such as `serializePatient`.
- Machine callers: `verifyCronSecret` and `verifyMetaWebhookSignature` in `src/lib/whatsapp-cloud.ts`, Stripe webhook signature verification, and the signed OAuth `state` in `src/app/api/integrations/google/connect/route.ts`.
- `checkRateLimit` on sign-in, sign-up, password reset request, public booking creation, the Copilot, and the account export.
- The RLS lockdown file with `ENABLE ROW LEVEL SECURITY` on the tables it covers, and no Supabase client library in `package.json`.

## Legacy Patterns Not To Copy

Parts of the existing code predate this rule. When a task touches one of these files, fix the pattern as part of the task when it is in scope, or report it. Never copy it into new code, and never treat it as precedent.

- `next.config.ts` has no `headers()`, and no CSP or anti-clickjacking header is defined anywhere in the project (Restriction 9).
- No module imports `server-only`, and the package is not installed (Restriction 2).
- `prisma/rls-lockdown.sql` has no entry for `whatsapp_reminder_logs` or `google_calendar_integrations`, and its `users` table has no `sessionVersion` column, so the file is out of sync with `prisma/schema.prisma` (Restriction 7).
- `sessionVersion` exists in the schema but is never written into the JWT, never compared with the database, and never incremented by `resetPasswordAction` (Authentication Standards, section 2, and Rule 04, Restriction 4).
- Many `console.error` and `console.warn` calls pass the raw error object, for example in `src/actions/appointments.ts`, `patients.ts`, `clinical-notes.ts`, `auth.ts`, `billing.ts`, the Stripe webhook, and the Google OAuth callback (Restriction 13, and Rule 03, Restriction 10).
- `createPatientAction` writes `...parsed.data` straight into `prisma.patient.create` (Restriction 14).
- Rate limiting is missing on `resetPasswordAction` (the token confirmation), `getPublicDirectoryProfessionals`, `getPublicBookingPageData`, the receipts route, and the public `recordPublicProfileView` mutation, which any visitor can call to inflate `profileViews` (Restrictions 8 and 12).
- `src/lib/rate-limit.ts` keeps its buckets in memory, per instance, and `getClientIpFromHeaders` takes the first value of `x-forwarded-for` without checking that it comes from the platform's trusted proxy (Restriction 12).
- Cron and dispatcher queries (`src/app/api/cron/google-sync/route.ts`, `src/lib/whatsapp-dispatcher.ts`) load the related `user` without an explicit `select`, which brings `passwordHash` into memory (Restriction 3, and Rule 03, Restriction 5).
- `src/auth.config.ts` sets `allowDangerousEmailAccountLinking: true` and `trustHost: true` (Rule 04, Restriction 5 and its legacy list).

## Mandatory Security Audit

Before completing any task that creates or modifies security-sensitive code, perform a security audit of the entire affected implementation. The audits of Rules 02 to 06 still apply.

### Required Verification Checklist

1. Identify all affected files and execution boundaries.
2. Verify that no server-only dependency enters the client bundle.
3. Verify that secrets and sensitive environment variables remain exclusively server-side.
4. Verify authentication before every protected read or write.
5. Verify that `session.user.id` is the exclusive source of authenticated user identity.
6. Verify `sessionVersion` validation where authentication is required.
7. Verify authorization and resource ownership directly in database queries.
8. Verify protection against IDOR, including nested and related resources.
9. Verify that all external inputs are validated using Zod.
10. Verify that no mass assignment or unrestricted object spreading is used in database mutations.
11. Verify that users cannot modify protected fields or unauthorized relationships.
12. Verify CSRF protection for applicable state-changing endpoints.
13. Verify rate limiting and abuse prevention for sensitive and public endpoints.
14. Verify that logs and error responses do not expose secrets or sensitive information, and that no raw error object is logged.
15. Verify CSP and Anti-Clickjacking headers on every route; only embed routes may relax `frame-ancestors`.
16. Verify that RLS remains enabled and restrictive for all database tables, and that `prisma/rls-lockdown.sql` matches `prisma/schema.prisma`.
17. Verify that no new Supabase service, authentication mechanism, or unauthorized database access path was introduced.
18. Verify that existing security protections were not weakened or bypassed.
19. Verify that the implementation does not introduce unintended privilege escalation or information disclosure.
20. Verify that every legacy pattern the task touched was fixed or reported, and that none was copied.
21. Verify that Rules 02 to 06 protections were not weakened.
22. Verify that the implementation compiles and that relevant tests pass, when available (`npm run typecheck` and `npm test`).

### Audit Reporting Requirements

- Report security issues discovered during implementation.
- Fix identified vulnerabilities before declaring the task complete.
- If a requirement cannot be verified, explicitly state what remains unverified and why.
- Never claim an implementation is secure merely because it compiles or passes basic tests.
- Never silently skip a security requirement.
- Never mark an audit as successful when any applicable mandatory requirement remains unresolved.
- Do not weaken a security restriction to make a test pass without first addressing the underlying issue.

## Final Security Principle

Security is a mandatory architectural requirement, not an optional implementation detail.

Every new feature, modification, database operation, authentication flow, and API endpoint must preserve these security boundaries.

A professional trusts Psiquia with the records of the people who trust them. Every secret you leave reachable, every query you leave without an owner, every table you leave outside the lockdown, and every error you log with its payload is a door left open to someone else's patients.

**Never sacrifice security for convenience, implementation speed, or functionality.**

When a requested feature conflicts with these restrictions, explain the conflict and implement a secure alternative without bypassing the established architecture.
