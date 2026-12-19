# Rule 03 - Secrets Vault

Before completing any of these tasks, check the entire implementation against every applicable restriction below.

## When This Rule Applies

This rule is always active. It applies to any task that creates, modifies, or affects API keys, tokens, passwords, credentials, secrets, environment variables, `.env*` files, `next.config.ts`, configuration modules, encryption, hashing, or signing helpers, OAuth flows, webhooks, crons, integrations with external providers (Stripe, Meta WhatsApp Cloud API, Google, Gemini, Resend), Prisma schema fields that store credentials or sensitive personal data, deployment configuration, and any `console.*` call, error handler, or debug output that could contain sensitive data, even when the task does not explicitly mention secrets.

Names used in this rule and in the examples (`env`, `@/lib/env.server`, `safeEqual`, `logSafeError`) are illustrative. When the project already has an equivalent, use the existing implementation:

- `src/lib/clinical-crypto.ts` for AES-256-GCM encryption and decryption.
- `verifyCronSecret` and `verifyMetaWebhookSignature` in `src/lib/whatsapp-cloud.ts` for secret verification.
- `getStripe()` in `src/lib/stripe.ts` for the Stripe client.
- `prisma` from `src/lib/prisma.ts` for database access.

Never create duplicate wrappers (a second encryption service, a second Stripe client), and never rename existing code just to match these examples.

This rule uses the stack defined in Rule 01 and adds:

- Vercel environment variables as the only store for infrastructure secrets.
- `node:crypto` for AES-256-GCM, HMAC, hashing, and randomness, used on the server only.
- Stripe, Meta WhatsApp Cloud API, Google OAuth and Calendar API, Google Gemini, and Resend as external providers.

## What This Rule Protects

Psiquia handles health-related data of patients, which the LGPD treats as sensitive personal data, plus credentials of professionals and of the infrastructure itself. This rule protects three categories:

- **Infrastructure credentials:** values the application owns and needs to run, such as `DATABASE_URL`, `DIRECT_URL`, `AUTH_SECRET`, `CRON_SECRET`, `GOOGLE_CLIENT_SECRET`, `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `WHATSAPP_CLOUD_ACCESS_TOKEN`, `WHATSAPP_APP_SECRET`, `WHATSAPP_WEBHOOK_VERIFY_TOKEN`, `GEMINI_API_KEY`, `RESEND_API_KEY`, and `CLINICAL_NOTES_ENCRYPTION_KEY`. Their vault is the server environment (Vercel). Restrictions 1, 2, 6, and 7 focus on them.
- **Customer credentials:** values that professionals give to the application or that the application issues to them, such as passwords, password reset tokens, and Google Calendar OAuth tokens. Their vault is a hashed or encrypted database column. Restrictions 3, 4, 5, 9, and 12 focus on them.
- **Sensitive personal data:** patient names, CPF, e-mail, phone and WhatsApp numbers, Pix keys, and clinical notes. They are not credentials, but they leak through the same channels (logs, error objects, AI prompts, exports). Restrictions 10 and 11 focus on them.

Restrictions 8, 13, and 14 apply to all three.

### Credential Map

| Item                                                        | Lives in                                   | Required protection                                                                         |
| ----------------------------------------------------------- | ------------------------------------------ | ------------------------------------------------------------------------------------------- |
| Infrastructure secrets listed above                         | Vercel environment variables, local `.env` | Server-only, validated at startup, never logged                                             |
| `User.passwordHash`                                         | Database                                   | bcrypt hash                                                                                 |
| `PasswordResetToken.tokenHash`                              | Database                                   | SHA-256 of 32 random bytes, expiration, single use                                          |
| `GoogleCalendarIntegration` access and refresh tokens       | Database                                   | AES-256-GCM through `encryptGoogleTokens`, AAD bound to `userId`                            |
| `ClinicalNote.encryptedContent`                             | Database                                   | AES-256-GCM through `encryptClinicalText`, AAD bound to `userId:patientId`                  |
| Auth.js `Account.access_token`, `refresh_token`, `id_token` | Database                                   | Never persisted in plaintext (Restriction 3)                                                |
| CPF, e-mail, phone, patient names, Pix key                  | Database                                   | RLS lockdown, never logged, never sent to AI, telemetry, or errors (Restrictions 10 and 11) |

## Relationship With Rule 01 and Rule 02

This rule complements Rule 01 and Rule 02 and does not restate them. The following are already mandatory and apply to every secret covered here:

- No secrets in Client Components, `NEXT_PUBLIC_` variables, API responses, Server Action results, serialized props, or browser storage (Rule 01, Restriction 1), and no raw database records passed to the client (Rule 01, Restriction 3).
- `server-only` boundaries for modules that handle secrets (Rule 01, Restriction 2). Modules that use `node:*` builtins never enter Client Components, as recorded in `learned-rules.md`.
- Supabase used only as PostgreSQL, and the RLS lockdown for every table that stores sensitive data (Rule 01, Restrictions 5 and 7).
- Authentication, Zod validation, session identity, and ownership checks on every operation involving a protected resource (Rule 01, Restrictions 8 and 10), and rate limiting of sensitive endpoints (Rule 01, Restriction 12).
- Safe logging and generic error responses (Rule 01, Restriction 13). Restriction 10 of this rule is stricter for code that touches the data protected here.
- Timeouts on every external call (Rule 02, Restriction 5), identifiers-only payloads for delegated jobs (Rule 02, Restriction 9), and the ban on blocking operations in the request lifecycle (Rule 02, Restriction 3).

Rule 01 defines what must never be exposed. This rule defines how secrets are configured, stored, used, compared, generated, rotated, logged, and kept out of repositories, prompts, exports, and bundles.

Secret handling must never be weakened to make a feature work or to make it faster. If an implementation conflicts with this rule, fix the implementation rather than bypassing the restriction.

## Non-Negotiable Restrictions

### 1. Secrets Stay Out of Source, Version Control, CI, and Build Artifacts

- Never hardcode a secret in source code, tests, fixtures, seeds, comments, documentation, `.agents/` files, or CI files. Tests use obviously fake values and inject them through function parameters (the existing `rawKeyOverride` and `secretOverride` pattern), never real keys.
- Real `.env*` files are never committed. `.gitignore` must exclude `.env` and every variant (`.env.local`, `.env.production`, `.env.*.local`), except `.env.example`, which contains placeholders only.
- Never use a real secret as a placeholder, an example, a screenshot, or a chat message, even an expired one.
- `.env.example` documents each variable: its purpose, which process needs it (runtime, Prisma CLI, cron), and how to rotate it. It never contains a value.
- Run a secret scan before every commit. The `pre-commit-check` skill must block staged `.env*` files and strings with known key prefixes (`sk_live_`, `sk_test_`, `whsec_`, `AIza`, `re_`, `EAA`).
- Production secrets live only in the Vercel project settings, scoped to the correct environment. Never print them in build logs.
- Never publish browser source maps that expose server code.
- A secret that was committed, even once and even in a deleted branch, is compromised. Rotate it first, then clean the history.

**Correct example:**

```bash
# .env.example (placeholders only, never real values)
# CRON_SECRET: protects /api/cron/*. Runtime only. Rotate: generate a new value, update Vercel, redeploy.
CRON_SECRET="generate-with-openssl-rand-base64-32"
```

**Incorrect example:**

```ts
// Incorrect: hardcoded live key. It ends up in git history, builds, and logs.
const stripe = new Stripe("sk_live_51Example1234567890");
```

### 2. One Centralized, Validated Configuration Module

- Read secrets in one dedicated `server-only` module (for example `src/lib/env.server.ts`) and validate every variable with Zod. Import the typed `env` object instead of reading `process.env.X` across the codebase.
- Validation runs when the server starts, not at the first request that needs the secret. Import the module from `src/instrumentation.ts` (`register()`, Node.js runtime) so a missing or malformed secret stops the server immediately.
- Never provide fallback defaults or fallback chains for secrets (`?? "dev-secret"`, `AUTH_SECRET ?? GOOGLE_CLIENT_SECRET`, `GEMINI_API_KEY || GOOGLE_API_KEY`). A missing secret is an error, not a default.
- Never read `.env` files from disk at runtime (for example with `fs` and `dotenv`) to recover a missing variable. The platform provides the environment.
- Required secrets are validated by shape, not only by presence: at least 32 characters for random secrets (`AUTH_SECRET`, `CRON_SECRET`), exactly 32 bytes for encryption keys (64-character hex or 32-byte base64), and the provider's known prefix where one exists (`sk_`, `whsec_`, `price_`).
- Reject placeholder values copied from `.env.example` (for example any value containing `replace`).
- Optional integrations (Stripe, WhatsApp Cloud API, Google Calendar, Gemini, Resend) are validated as groups. A group with no variables set means the feature is disabled. A group with only some variables set is a startup error that lists the variable names.
- Every new critical environment variable must be added to the validation schema in the same change that introduces it.
- Variables used only by the Prisma CLI (`DIRECT_URL`) are not required by the runtime schema.
- Never log the parsed `env` object. When validation fails, log only the names of the invalid variables, never their values.
- Never declare secrets in the `env` option of `next.config.ts`. Values listed there are inlined into the client bundle. Any new `NEXT_PUBLIC_` variable must hold public information only.
- Pure helpers (crypto, signature verification) receive secrets as parameters and never import `env` directly. This keeps them unit-testable with `npm test`, where `server-only` would throw outside the Next.js server bundle.

**Correct example:**

```ts
// src/lib/env.server.ts
import "server-only";

import { z } from "zod";

const key32 = z
  .string()
  .refine((v) => /^[0-9a-fA-F]{64}$/.test(v) || Buffer.from(v, "base64").length === 32, "Must be 32 bytes as 64-char hex or base64.");
const notPlaceholder = (v: string) => !/replace|your_|example/i.test(v);

const core = z.object({
  DATABASE_URL: z.string().url(),
  AUTH_SECRET: z.string().min(32).refine(notPlaceholder),
  CRON_SECRET: z.string().min(32).refine(notPlaceholder),
  CLINICAL_NOTES_ENCRYPTION_KEY: key32,
});

// Optional integrations are all-or-nothing.
const stripe = z.object({
  STRIPE_SECRET_KEY: z.string().startsWith("sk_"),
  STRIPE_WEBHOOK_SECRET: z.string().startsWith("whsec_"),
});

function parseGroup<T extends z.ZodRawShape>(schema: z.ZodObject<T>) {
  const keys = Object.keys(schema.shape);
  const present = keys.filter((k) => process.env[k]?.trim());

  if (present.length === 0) return null; // feature disabled

  const parsed = schema.safeParse(process.env);
  if (!parsed.success) {
    // Log only variable names, never values.
    console.error("Invalid server environment:", Object.keys(parsed.error.flatten().fieldErrors));
    throw new Error("Invalid server environment.");
  }

  return parsed.data;
}

const coreParsed = core.safeParse(process.env);
if (!coreParsed.success) {
  console.error("Invalid server environment:", Object.keys(coreParsed.error.flatten().fieldErrors));
  throw new Error("Invalid server environment.");
}

export const env = { ...coreParsed.data, stripe: parseGroup(stripe) };
```

**Incorrect example:**

```ts
// Incorrect: scattered access, no validation, an insecure fallback, and a disk read.
// If CRON_SECRET is missing, the secret becomes the public string "dev-secret".
const secret = process.env.CRON_SECRET ?? "dev-secret";
const parsed = dotenv.parse(fs.readFileSync(path.join(process.cwd(), ".env"), "utf8"));

// next.config.ts
const nextConfig = {
  // Incorrect: values listed here are inlined into the client bundle.
  env: { STRIPE_SECRET_KEY: process.env.STRIPE_SECRET_KEY },
};
```

### 3. Credentials Are Stored Hashed or Encrypted, Never in Plaintext

Choose the protection by what the application needs to do with the value:

- If the value is only compared later (passwords, reset tokens), store a hash. Passwords use bcrypt with the asynchronous `compare` (cost, migration, and policy are in Rule 06). Random tokens use a SHA-256 digest. Never encrypt a password, because encryption is reversible.
- If the value must be used later (OAuth access and refresh tokens, third-party API keys), encrypt it at the application level, before the `INSERT` or `UPDATE` reaches the database. This includes `create`, `update`, and `upsert`.
- Auth.js persists Google sign-in tokens (`access_token`, `refresh_token`, `id_token`) in `Account` through the Prisma adapter. Psiquia uses JWT sessions and never calls Google with those tokens, so they must not be stored in plaintext. Drop them in the adapter's `linkAccount` (keep only provider identifiers). If a future feature needs them, encrypt them under Restriction 4. Calendar access uses its own encrypted integration and never reads `Account`.
- Store only the minimum needed to operate. Never store a credential "just in case".
- Any new column that holds a credential follows the existing convention: ciphertext, `iv`, `authTag`, and `keyVersion` columns (see `ClinicalNote` and `GoogleCalendarIntegration`), added to the RLS lockdown file under Rule 01, Restriction 7.
- Sensitive personal data that the application must display or format today (CPF, Pix key, phone, e-mail) stays in regular columns. Encrypting it is an architectural decision, because it affects search, receipts, and Pix generation. Explain the trade-offs before changing it. Until then it is protected by Restrictions 10 and 11 and the RLS lockdown.

**Incorrect example:**

```ts
// Incorrect: plaintext token in the database, readable from backups and any SQL access.
await prisma.googleCalendarIntegration.create({
  data: { userId, googleAccountEmail, accessToken: tokens.access_token },
});

// Incorrect: reversible encryption of a password. Passwords must be hashed with bcrypt.
const encryptedPassword = encryptClinicalText(input.password, aad);
```

### 4. Encryption Uses the Existing AES-256-GCM Helper, With Bound Context

- Use `encryptClinicalText` and `decryptClinicalText` from `src/lib/clinical-crypto.ts` (the name is historical), or a thin typed wrapper over them such as `encryptGoogleTokens`. Never write a second cipher helper, never call `createCipher`, never use ECB or CBC, and never derive a key from a short passphrase.
- Every encryption uses a new random 12-byte IV. Never reuse an IV with the same key.
- Every encryption binds Additional Authenticated Data (AAD) to the owner and purpose, in the format `<purpose>:<userId>[:<field>]` (for example `google-calendar-oauth:<userId>:refresh`, or `userId:patientId` for clinical notes). A ciphertext must fail to decrypt when copied to another user, patient, or field.
- A new credential category uses a new purpose prefix in its AAD. Never reuse the prefix of another category.
- The key must be a real 32-byte key supplied through `CLINICAL_NOTES_ENCRYPTION_KEY` or a dedicated variable. Never derive it from `AUTH_SECRET`, never hash an arbitrary passphrase into a key, and never fall back to another secret in any environment.
- Key resolution fails closed. A missing key throws and never produces a weaker key.
- Every encrypted row stores the `keyVersion` that encrypted it, and decryption selects the key by that version (Restriction 7).
- Bulk encryption or re-encryption never runs inside the request lifecycle (Rule 02, Restriction 7).
- Every new encryption path has unit tests in `src/lib/__tests__/` covering: round trip, wrong key, tampered ciphertext, wrong AAD, and missing key.

**Correct example:**

```ts
// After authentication, Zod validation, and ownership checks (Rule 01, Restriction 8):
const aad = `whatsapp-token:${session.user.id}`;
const encrypted = encryptClinicalText(parsed.data.token, aad);

await prisma.whatsAppCredential.upsert({
  where: { userId: session.user.id },
  create: { userId: session.user.id, ...toColumns(encrypted), keyVersion: 1, last4 },
  update: { ...toColumns(encrypted), keyVersion: 1, last4 },
});
```

**Incorrect example:**

```ts
// Incorrect: fixed IV, no AAD, and a key hashed from a short passphrase.
const key = crypto.createHash("sha256").update(process.env.AUTH_SECRET!).digest();
const cipher = crypto.createCipheriv("aes-256-gcm", key, Buffer.alloc(12));
```

### 5. Decrypt Only at the Point of Use; Secret Columns Are Never Selected or Returned by Default

- Decrypt a secret only inside the function that uses it, after the record was loaded with ownership enforced in the query (Rule 01, Restriction 10).
- Prefer service functions that perform the external call internally (`syncGoogleCalendarTwoWay(userId)`) over functions that return a plaintext secret.
- Never keep decrypted secrets in module-level variables, long-lived caches, or objects that may be serialized or logged.
- Never return a decrypted secret to a caller that does not strictly need it.
- Never use `include` to join `User`. A joined user brings `passwordHash` with it. Use `select` with only the needed fields.
- Exclude `passwordHash`, token hashes, ciphertext, `iv`, and `authTag` columns from every query that does not decrypt or verify them.
- Cron and webhook handlers load identifiers first and let the service function load and decrypt what it needs (Rule 02, Restriction 9).

**Correct example:**

```ts
const integrations = await prisma.googleCalendarIntegration.findMany({
  where: { syncEnabled: true },
  select: {
    userId: true,
    user: { select: { subscription: true } },
  },
});
```

**Incorrect example:**

```ts
// Incorrect: loads the whole User row, including passwordHash,
// plus every encrypted token column of the integration.
const integrations = await prisma.googleCalendarIntegration.findMany({
  where: { syncEnabled: true },
  include: { user: { include: { subscription: true } } },
});
```

### 6. One Purpose Per Secret, Least Privilege Per Process and Environment

- Never reuse one value for two purposes. `AUTH_SECRET`, `CRON_SECRET`, `WHATSAPP_APP_SECRET`, `WHATSAPP_WEBHOOK_VERIFY_TOKEN`, `STRIPE_WEBHOOK_SECRET`, and every encryption key must all be different values.
- A new signing or encryption need gets its own dedicated variable. Never extend an existing secret to a new purpose, and never chain fallbacks between secrets.
- Use separate secrets for development, preview, and production. Production secrets are never used locally, in tests, or in Vercel preview deployments. Outside production, Stripe uses `sk_test_` keys and a non-production database.
- Prefer provider credentials scoped to the minimum permissions: restricted Stripe keys where possible, a Gemini key limited to the Generative Language API with a spending cap, a Meta system user token with only the WhatsApp permissions, and Google OAuth scopes limited to what the feature uses (`calendar.events`, `userinfo.email`).
- The runtime receives only the variables it uses. `DIRECT_URL` is for Prisma CLI and CI migrations, not for the running application.
- Never grant the application database role more privileges than it needs.

### 7. Rotation and Revocation Must Be Possible Without Downtime

- Every secret must be replaceable without a code change, and its rotation steps are documented in `.env.example`.
- Encrypted data carries its `keyVersion`. To rotate an encryption key: add the new key as a new version, encrypt new data with it, keep old versions available for decryption only, re-encrypt existing rows with a job that runs outside the request lifecycle (Rule 02, Restriction 7), and remove the old key only after no row uses it.
- Re-encryption jobs process rows in pages, are idempotent, and end in a recorded failure state when they fail.
- Webhook signing secrets that cannot be rolled by the provider accept the old and the new value during a short overlap window, then the old one is removed.
- Rotating `AUTH_SECRET` invalidates every JWT. Plan it as a forced sign-out of all users.
- Rotating `CRON_SECRET` requires updating the Vercel environment and redeploying, because the scheduler sends the value as the `Authorization` header.
- When a user disconnects an integration, delete the encrypted value. Never only mark it as inactive.
- When a secret may have leaked, rotate it first and investigate afterwards.

### 8. Secret Comparison Is Timing-Safe, and Secrets Travel in Headers

- Compare every secret (`CRON_SECRET`, webhook tokens, signatures, API tokens) with `crypto.timingSafeEqual`, never with `===` or `!==`. Use the existing `verifyCronSecret` and `verifyMetaWebhookSignature`, and extract one shared `safeEqual` helper for other comparisons instead of writing new inline comparisons.
- Check lengths first, because `timingSafeEqual` throws on buffers of different sizes.
- A missing or empty expected secret always rejects the request. It never becomes a guessable value such as `"Bearer undefined"`.
- Stripe webhooks are verified only with `stripe.webhooks.constructEvent` on the raw body. Meta webhooks are verified with `X-Hub-Signature-256` on the raw body.
- Never accept secrets through query strings. The only exception is the Meta verification handshake (`hub.verify_token`), which delivers the token in the query string by protocol design. That comparison must still be timing-safe, and the token must not be reused for anything else.
- Constant-time comparison of short values completes in microseconds and is not the kind of blocking operation restricted by Rule 02, Restriction 3.

**Correct example:**

```ts
if (mode === "subscribe" && safeEqual(token, env.whatsapp.WHATSAPP_WEBHOOK_VERIFY_TOKEN) && challenge) {
  return new NextResponse(challenge, { status: 200 });
}
```

**Incorrect example:**

```ts
// Incorrect: non-constant-time comparison.
if (mode === "subscribe" && token === process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN) {
  // ...
}
```

### 9. Tokens and Keys Use Cryptographically Secure Randomness

- Generate tokens, reset links, API keys, and idempotency keys with `crypto.getRandomValues` only. Never use `crypto.randomBytes`, `crypto.randomUUID`, or any other source. Rule 06, Restriction 5 defines the shared generator for single-use tokens.
- Never use `Math.random()`, timestamps, sequential numbers, or user data as the source of a secret.
- Tokens carry at least 128 bits of entropy (16 random bytes). Password reset tokens use 32 bytes (256 bits), and that size stays the reference. Only the source of randomness changes.
- Tokens that authorize an action are single-use (`usedAt`) and expire. Password reset tokens expire in at most 1 hour.
- Store only the hash of a token. Show the plaintext once, at creation, and never again.
- The only sanctioned exception for exposing a reset link is the existing development fallback (the dev console message and `devResetUrl`), and only when `NODE_ENV !== "production"` and no e-mail provider is configured. Never copy this pattern to another flow.

**Correct example:**

```ts
const bytes = new Uint8Array(32);
globalThis.crypto.getRandomValues(bytes);
const rawToken = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
const tokenHash = crypto.createHash("sha256").update(rawToken).digest("hex");

await prisma.passwordResetToken.create({
  data: { email, tokenHash, expiresAt: new Date(Date.now() + 60 * 60 * 1000) },
});
```

**Incorrect example:**

```ts
// Incorrect: predictable token, stored in plaintext, with no expiration.
const token = Math.random().toString(36).slice(2);
await prisma.passwordResetToken.create({ data: { email, token } });

// Incorrect: not the mandated source of randomness.
const rawToken = crypto.randomBytes(32).toString("hex");
const idempotencyKey = crypto.randomUUID();
```

### 10. Logs and Error Objects Must Not Contain Secrets or Personal Data

Rule 01, Restriction 13 defines what must never be logged. This restriction covers the channels where secrets and personal data leak, and it is stricter than the example in Rule 01 for code that touches the data protected here.

Never log, print, return, or persist in a log table:

- Any value from the Credential Map: environment values, API keys, tokens, `Authorization` headers, cookies, hashes, ciphertext, `iv`, `authTag`, and decrypted values.
- Sensitive personal data: e-mail addresses, CPF (patient and professional), phone and WhatsApp numbers, patient names, Pix keys, and clinical notes, encrypted or decrypted.
- Password reset links and any URL that carries a token.
- `process.env`, the `env` object, request headers, or whole `session`, `user`, `patient`, or `appointment` objects.

Additional requirements:

- Errors thrown by Prisma, HTTP clients, and provider SDKs can embed the query arguments (including the values being written), request headers, and URLs that contain keys. For code that touches this data, log only safe fields: the error name, the Prisma `code`, the HTTP status, and a fixed context string. Never pass the raw error object to `console.*`.
- Database log tables follow the same rule. `WhatsAppReminderLog.errorMessage`, `WhatsAppReminderLog.bodyPreview`, and `GoogleCalendarIntegration.lastSyncError` store generic text or provider error codes, never raw provider payloads, tokens, or full patient replies.
- Cron and webhook responses return counts and status only, never secrets, identifiers of other users, or personal data.
- Error monitoring and analytics, if added, must scrub sensitive headers and personal data before events are sent.

**The development agent is bound by this restriction.** The development agent must never:

- Suggest, write, or leave behind `console.*` calls, debug prints, or temporary logs that print environment variables, secrets, tokens, or the personal data listed above. "Temporary" and "development only" are not exceptions.
- Read, print, or `cat` `.env*` files, or ask the user to paste secrets into the chat.
- Put real secrets or personal data in tests, commit messages, pull request descriptions, or documentation.

When debugging needs visibility into a secret, log its presence and shape (`Boolean(key)`, `key.length`, the last 4 characters), never the value, and remove the debug line before finishing the task.

**Correct example:**

```ts
} catch (error) {
  console.error("createPatientAction failed:", {
    name: error instanceof Error ? error.name : "UnknownError",
    code: (error as { code?: string }).code,
  });

  return { success: false, message: "Não foi possível concluir a operação agora." };
}
```

**Incorrect example:**

```ts
// Incorrect: the Prisma error can embed the patient data being written,
// the whole input is logged, and the reset link carries a live token.
console.error("createPatientAction error:", error, input);
console.log(`Reset link for ${email}: ${resetUrl}`);
console.log("Gemini key:", process.env.GEMINI_API_KEY);
```

### 11. Secrets and Personal Data Never Reach AI Prompts, Third Parties, or Exports

- Never include secrets, environment values, or decrypted credentials in prompts sent to Gemini, and never expose them to model tools.
- Never send decrypted clinical notes, CPF, Pix keys, or credentials to Gemini. Keep the existing minimization (a `hasNotes` flag instead of note content, sliding-window context) and the `store: false` setting.
- Never put CPF, clinical content, or credentials in WhatsApp message bodies or in e-mails. The password reset e-mail contains only the reset link.
- The account export (`/api/export/account`) and any backup or CSV must never include `passwordHash`, token hashes, ciphertext, `iv`, `authTag`, OAuth tokens, or `Account` token columns. Build exports with an explicit `select` or allowlist (Rule 01, Restriction 14).
- Never send a secret to a URL supplied by the user. Outbound calls that carry credentials go only to a fixed allowlist of provider hosts (Stripe, `graph.facebook.com`, Google, Gemini, Resend).

### 12. User-Connected Credentials Are Write-Only and Fully Deletable

When professionals connect their own third-party credentials (the Google Calendar OAuth tokens today, API keys or tokens in the future):

- The credential is accepted on create and update and never returned afterwards. The UI shows only server-computed indicators (connected account e-mail, `••••1234` from a stored `last4`).
- The connect and save operations follow the flow of Rule 01, Restriction 8, and the endpoints are rate limited under Rule 01, Restriction 12.
- Validate the format and length of the credential with Zod before encrypting it.
- OAuth `state` values are signed, bound to the authenticated `userId`, and short-lived, as the Google Calendar flow already does. Verify the state before exchanging the code.
- "Test connection" features use a timeout (Rule 02, Restriction 5) and call only allowlisted provider hosts.
- Disconnecting deletes the encrypted value. When the provider offers a revocation endpoint, attempt revocation with a timeout before deleting. A failed revocation never blocks the deletion.

### 13. Credentials in Transit Use Verified TLS

- Every call that carries a credential uses HTTPS or an encrypted database connection with certificate verification.
- Never disable certificate verification (`rejectUnauthorized: false`, `NODE_TLS_REJECT_UNAUTHORIZED=0`) to make a connection work. Provide the provider's CA certificate instead.
- Outbound provider calls send credentials in the `Authorization` header or the request body, never in the URL.

### 14. Compatibility With Rule 01 and Rule 02

- Secret handling must never remove or replace any protection from Rule 01, including authentication, ownership checks, validation, CSRF protection, rate limiting, and the RLS lockdown.
- Cryptographic operations in the request lifecycle stay small. Synchronous variants of heavy key derivation and hashing (`scryptSync`, `pbkdf2Sync`, `bcrypt.hashSync`, `bcrypt.compareSync`) remain forbidden by Rule 02, Restriction 3.
- Never introduce a second secret-management mechanism in parallel to the existing one (a second vault product, a custom secrets table, secrets in a config file or in the repository). Supabase Vault and `pgsodium` are Supabase services and remain forbidden by Rule 01, Restriction 5. Encryption happens in the application, as described in Restriction 4.
- Any proposal to adopt a dedicated secret manager is an architectural decision. Explain the trade-offs and the conflict with this rule before implementing it.
- Never trade secret safety for speed. A faster implementation that exposes a secret is a defect.

## Legacy Patterns Not To Copy

Parts of the existing code predate this rule. When a task touches one of these files, fix the pattern as part of the task when it is in scope, or report it. Never copy it into new code, and never treat it as precedent.

- Scattered `process.env.X` reads and `.trim()` checks across `src/lib`, `src/actions`, and `src/app/api` (Restriction 2).
- `src/lib/gemini-env.ts` reads `.env` from disk at runtime and accepts the `GOOGLE_API_KEY` alias (Restriction 2).
- `resolveClinicalEncryptionKey` falls back to `AUTH_SECRET` outside production and hashes arbitrary passphrases into a key (Restriction 4).
- `CLINICAL_NOTES_ENCRYPTION_KEY` encrypts both clinical notes and Google OAuth tokens, and `getValidGoogleAccessToken` keeps a legacy decrypt path with `AUTH_SECRET`. Remove that path once the data is migrated, and do not extend the shared key to new categories (Restrictions 4 and 6).
- `getOAuthStateSecret` falls back from `AUTH_SECRET` to `GOOGLE_CLIENT_SECRET` (Restrictions 2 and 6).
- `keyVersion` is written as `1` and never read, and `GoogleCalendarIntegration` has no `keyVersion` column, so key rotation is not possible yet (Restrictions 4 and 7).
- The WhatsApp verification handshake compares `WHATSAPP_WEBHOOK_VERIFY_TOKEN` with `===` (Restriction 8).
- Auth.js stores Google sign-in tokens in `accounts` in plaintext (Restriction 3).
- `include: { user: ... }` in cron and dispatcher queries loads `passwordHash` (Restriction 5).
- `console.error(..., error)` of raw Prisma and provider errors in actions, and `lastSyncError` and `errorMessage` columns that store raw provider messages (Restriction 10).
- `ssl: { rejectUnauthorized: false }` in `src/lib/prisma.ts` (Restriction 13).
- `.gitignore` excludes only `.env` and `.env.local`, and the project does not import `server-only` anywhere yet (Restrictions 1 and 2, Rule 01, Restriction 2).
- `requestPasswordResetAction` generates the reset token with `crypto.randomBytes(32)`, which Restriction 9 no longer allows. Move it to `crypto.getRandomValues` through the shared generator of Rule 06 (Restriction 9).

## Mandatory Secret Vault Audit

Before completing any task that creates or modifies code, configuration, or infrastructure that touches secrets or sensitive personal data, perform an audit of the entire affected implementation. The Mandatory Security Audit of Rule 01 and the Mandatory Performance Audit of Rule 02 still apply, and this audit adds the checks below.

### Required Verification Checklist

1. Identify all affected files and every secret or sensitive personal data field they read, store, transmit, or log.
2. Verify that no secret is hardcoded in source, tests, fixtures, seeds, CI files, comments, documentation, or `.agents/` files.
3. Verify that real `.env*` files are ignored by git, that `.env.example` contains placeholders only and documents purpose and rotation, and that the pre-commit secret scan passes.
4. Verify that no secret appears in build output, browser source maps, or the `env` option of `next.config.ts`, and that every new `NEXT_PUBLIC_` variable is public information.
5. Verify that secrets are read only through the centralized configuration module, validated by shape with Zod at server start, with no fallback defaults, no fallback chains, and no runtime `.env` file reads.
6. Verify that every new critical environment variable was added to the validation schema, and that optional integrations are validated as all-or-nothing groups.
7. Verify that values that must be used later are encrypted with AES-256-GCM through the existing helper, with a random IV, a bound AAD, and a stored `keyVersion`.
8. Verify that values that are only compared (passwords, tokens) are hashed, that passwords use bcrypt, and that no password is encrypted.
9. Verify that no Auth.js `Account` token and no other credential is stored in plaintext.
10. Verify that encrypted and hashed columns are excluded from default `select` statements, that no query uses `include` to join `User`, and that exports exclude them.
11. Verify that decryption happens only at the point of use, after ownership is enforced in the query, and that no decrypted secret is stored in module-level state, caches, job payloads, or responses.
12. Verify that no secret serves two purposes, that each environment has its own secrets, and that the runtime receives only the variables it needs.
13. Verify that rotation is possible: key versions exist, old keys decrypt only, and a job outside the request lifecycle can re-encrypt rows.
14. Verify that secret comparisons use `timingSafeEqual`, that a missing secret rejects the request, and that secrets are not accepted through query strings (except the documented Meta handshake).
15. Verify that tokens and keys come from `crypto.getRandomValues` (never `randomBytes`, `randomUUID`, or `Math.random`), have enough entropy, expire, are single-use when they authorize an action, and are stored only as hashes.
16. Verify that no log, error response, database log column, or cron or webhook response contains secrets, tokens, reset links, e-mail, CPF, phone, patient names, Pix keys, or clinical notes, and that raw Prisma and provider errors are not logged for code that touches this data.
17. Verify that no debug or temporary log was left behind, and that no `.env*` content was read, printed, or pasted during the task.
18. Verify that no secret or decrypted personal data is sent to Gemini, WhatsApp bodies, e-mails, or third parties, and that outbound credential calls go only to allowlisted provider hosts.
19. Verify that user-connected credentials are write-only, that OAuth state is signed, bound to the user, and short-lived, and that disconnecting deletes the encrypted value.
20. Verify that all credential-carrying connections use verified TLS.
21. Verify that no parallel secret mechanism, Supabase Vault, or `pgsodium` feature was introduced.
22. Verify that Rule 01 and Rule 02 protections were not weakened.
23. Verify that `npm run typecheck` and `npm test` pass, and that new secret helpers have tests for missing key, wrong key, tampering, and wrong AAD.

### Audit Reporting Requirements

- Report secret-handling issues discovered during implementation.
- Fix identified issues before declaring the task complete.
- If a secret is found exposed (in code, logs, git history, a client bundle, or a chat message), report it immediately and treat it as compromised until it is rotated.
- If a requirement cannot be verified, explicitly state what remains unverified and why.
- Never claim an implementation is safe merely because it compiles or passes basic tests.
- Never silently skip a requirement of this rule.
- Never mark an audit as successful when any applicable mandatory requirement remains unresolved.
- Do not weaken a restriction to make a test pass without first addressing the underlying issue.

## Final Secret Vault Principle

A secret has one job: to stay secret. So does a patient's data. Every place where it is stored, transmitted, compared, or logged is a place where it can leak.

Keep secrets on the server, encrypted or hashed when stored, minimal in scope, rotatable, and out of every log, prompt, export, repository, and bundle. A secret that has been exposed once must be treated as compromised.

**Never sacrifice secret safety for convenience, implementation speed, or functionality.**

When a requested feature conflicts with these restrictions, explain the conflict and implement a secure alternative without bypassing the established architecture.
