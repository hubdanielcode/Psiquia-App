# Rule 06 - Credentials Hygiene

Before completing any of these tasks, check the entire implementation against every applicable restriction below.

## When This Rule Applies

This rule is always active. It applies to any task that creates, modifies, or affects how a password is validated, hashed, compared, or stored, or how a single-use token (password reset, invite, e-mail verification, or any similar link) is generated, hashed, stored, or consumed. That includes `src/actions/auth.ts`, `src/auth.ts`, `src/modules/<contexto>/presentation/schemas/` (`signInSchema`, `signUpSchema`, `confirmPasswordResetSchema`), `User.passwordHash`, `PasswordResetToken`, the password fields of `auth-form.tsx` and `recover-password-form.tsx`, any future change-password or invite feature, and any import of `bcryptjs` or of a random-number API, even when the task does not explicitly mention credentials.

Names used in this rule (`BCRYPT_COST`, `hashPassword`, `needsRehash`, `newPasswordSchema`, `generateSecureToken`, `hashToken`) are illustrative. When the project already has an equivalent, use the existing implementation. Never create a second hashing or token mechanism in parallel, and never rename existing code just to match these examples.

## What This Rule Protects

A password is the one credential the user chose, and a token is the one credential that lets someone act as the user without the password. This rule protects both against:

- **Offline cracking:** a leaked `users` table must not yield passwords. Only a slow, salted, adaptive hash with a fixed cost makes that true.
- **Weak and guessable passwords:** a minimum policy that blocks trivially guessable input at the moment a password is set.
- **Predictable tokens:** a reset or invite link that an attacker can guess or enumerate is an account takeover.
- **Silent downgrade:** hashes in an old format, or at a lower cost, that stay in the database forever because nothing ever rewrites them.

### Credential Map

| Item                           | Lives in                          | Required protection                                                               |
| ------------------------------ | --------------------------------- | --------------------------------------------------------------------------------- |
| Password (plaintext)           | Request memory only               | Never stored, logged, returned, or trimmed. Validated by one shared policy.       |
| `User.passwordHash`            | Database                          | `bcryptjs`, cost 12, asynchronous API only. Legacy formats migrate at next login. |
| Raw reset or invite token      | Link in an e-mail, request memory | Generated with `crypto.getRandomValues`, at least 32 bytes, shown once.           |
| `PasswordResetToken.tokenHash` | Database                          | SHA-256 digest of the raw token, single-use (`usedAt`), expiring.                 |

## Relationship With Other Rules

This rule complements Rules 01 to 05 and does not restate them:

- Rule 03, Restriction 3 already requires bcrypt (`bcryptjs`) for passwords and SHA-256 digests for random tokens. This rule fixes the cost, the migration path, the complexity policy, and the token generator.
- Rule 03, Restriction 9 lists `crypto.randomBytes`, `crypto.getRandomValues`, and `crypto.randomUUID` as acceptable for secrets in general. For the tokens covered by Restriction 2 below, this rule is stricter: only `crypto.getRandomValues`. The stricter requirement wins, so this rule prevails for those tokens. Rule 03, Restriction 9 stays in force for everything else (API keys, idempotency keys, AES IVs).
- Rule 04, Restriction 4 requires `sessionVersion` to be incremented on password change and reset. Rule 04, Restriction 6 requires a dummy `bcrypt.compare` when the user does not exist and generic login errors. Both still apply, and the migration in Restriction 1 must not break either.
- Rule 02, Restriction 3 forbids synchronous hashing (`hashSync`, `compareSync`). Rule 01, Restriction 12 still requires rate limiting on every credential endpoint.
- Rule 05 decides where the code lives: complexity checks are pure rules, hashing and token helpers sit in `src/lib` (never exported from a `"use server"` file), and entry points only validate, delegate, and respond.
- `bcryptjs` stays in `serverExternalPackages` in `next.config.ts`, and client components never import `node:*` modules.

Credential hygiene must never be weakened to make a feature work, to speed up tests, or to make local development easier.

## Non-Negotiable Restrictions

### 1. Password Requirements

- **Hashing:** hash every password with `bcryptjs` (the project dependency) at cost factor 12, through the asynchronous `hash` and `compare`. Never add the native `bcrypt` package, never use `hashSync` or `compareSync`, and never use any other algorithm (SHA-256, SHA-512, MD5, scrypt, PBKDF2, or Argon2) for a password without an architectural decision approved by the project owner.
- **One cost constant:** the cost lives in one named constant (`BCRYPT_COST = 12`) used by sign-up, password reset, any future change-password, and the rehash in this restriction. Never write the literal `12` at a call site, and never make the cost depend on `NODE_ENV`, an environment variable, or the test runner. Raising the cost is a product decision. When it changes, `/privacidade` and `/dpa`, which state "bcrypt (custo 12)", must be updated in the same task.
- **Legacy hashes:** any `passwordHash` that is not a bcrypt hash at cost 12 is legacy. That includes a SHA-256 digest, any non-bcrypt value, and bcrypt at another cost. Legacy hashes are marked for immediate migration at the next login: after the password is verified, rewrite `passwordHash` with `hashPassword` in the same request. The rewrite updates only `passwordHash` and never touches `sessionVersion`, because rehashing is not a password change.
- **Legacy verification is isolated:** a non-bcrypt value is verified only in one dedicated, tested branch (a timing-safe comparison of the digest), never by a general-purpose path, and it is never used to create new hashes. A failed legacy check returns the same generic failure as any other wrong password.
- **Tokens are not passwords:** SHA-256 remains the correct digest for high-entropy random tokens (`PasswordResetToken.tokenHash`, Rule 03, Restriction 3). Never "fix" a token digest to bcrypt, and never treat a token digest as a legacy password hash.
- **Timing:** the dummy hash used when the user does not exist (Rule 04, Restriction 6) is a bcrypt hash at `BCRYPT_COST`, so a missing account and a wrong password take the same time.
- **Complexity:** validate every new password against all four checks: at least 8 characters, at least 1 uppercase letter, at least 1 lowercase letter, and at least 1 digit. The four checks are the whole policy. Never add or relax a check without the owner's approval.
- **Where the policy applies:** on every path that sets a password: `signUpSchema`, `confirmPasswordResetSchema`, and any future change-password. It never applies to `signInSchema`. Sign-in only requires a non-empty password within the length ceiling, so that existing users are not locked out and the login form never reveals the policy or whether an account exists (Rule 04, Restriction 6).
- **One shared definition:** the policy is a single Zod schema (`newPasswordSchema`) in `src/modules/<contexto>/presentation/schemas/`, reused by every schema that sets a password, and its regexes live with the existing ones in `src/shared/validation/regex.ts`. It is also wired into the sign-up and reset forms (live hint and client-side check), because a pattern that exists only in a helper file does not protect an input. Messages are in PT-BR and may state exactly which check failed, because the person is choosing their own password.
- **Maximum length in bytes:** bcrypt reads only the first 72 bytes. The ceiling is 72 UTF-8 bytes, not 72 characters, because accented letters and emojis use more than one byte. Never trim, normalize, or silently truncate a password. Reject it instead.
- **Existing passwords are not re-validated:** the policy applies when a password is set. Never reject a correct login because the stored password predates the policy.

**Correct example:**

```ts
// src/modules/<contexto>/presentation/schemas/ (pure module, importable by client components)
export const PASSWORD_MIN_LENGTH = 8;
export const PASSWORD_MAX_BYTES = 72; // bcrypt ignores everything after 72 bytes

export const newPasswordSchema = z
  .string()
  .min(PASSWORD_MIN_LENGTH, "A senha deve ter pelo menos 8 caracteres.")
  .refine(
    (value) => new TextEncoder().encode(value).length <= PASSWORD_MAX_BYTES,
    "A senha é muito longa (máximo de 72 bytes; acentos e emojis ocupam mais de um).",
  )
  .regex(/\p{Lu}/u, "Inclua pelo menos uma letra maiúscula.")
  .regex(/\p{Ll}/u, "Inclua pelo menos uma letra minúscula.")
  .regex(/\d/, "Inclua pelo menos um número.");

// Sign-in never applies the policy.
export const signInSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, "Informe sua senha."),
});

// src/modules/authentication/infrastructure/password.ts (server-only, never exported from a "use server" file)
import bcrypt from "bcryptjs";

export const BCRYPT_COST = 12;

export function hashPassword(plain: string): Promise<string> {
  return bcrypt.hash(plain, BCRYPT_COST);
}

export function needsRehash(storedHash: string): boolean {
  const isBcrypt = /^\$2[aby]\$\d{2}\$/.test(storedHash);

  return !isBcrypt || bcrypt.getRounds(storedHash) !== BCRYPT_COST;
}

// src/auth.ts, inside authorize (Node side, never middleware)
const isValid = await bcrypt.compare(password, user.passwordHash);
if (!isValid) return null;

if (needsRehash(user.passwordHash)) {
  await prisma.user.update({
    where: { id: user.id },
    data: { passwordHash: await hashPassword(password) }, // sessionVersion untouched
  });
}
```

**Incorrect example:**

```ts
// Incorrect: literal cost repeated at call sites, so the two flows drift apart.
const passwordHash = await bcrypt.hash(password, 12);

// Incorrect: synchronous, blocks the event loop (Rule 02, Restriction 3).
const hash = bcrypt.hashSync(password, 10);

// Incorrect: a fast, unsalted digest is not a password hash.
const passwordHash = crypto.createHash("sha256").update(password).digest("hex");

// Incorrect: the policy on sign-in locks out existing users and teaches attackers the rules.
export const signInSchema = z.object({ email: emailSchema, password: newPasswordSchema });
```

### 2. Token Security

- Every generator of an invite, password reset, or e-mail verification token, and of any other single-use link that authorizes an action, uses `crypto.getRandomValues` as its only source of randomness, to guarantee cryptographic entropy. Use `globalThis.crypto.getRandomValues` so the helper does not depend on a `node:*` import (client components never import `node:*` modules).
- Tokens carry at least 32 random bytes (256 bits), encoded as hex. Never use `Math.random()`, timestamps, sequential numbers, user data, `crypto.randomUUID()`, or `crypto.randomBytes` as the source of one of these tokens.
- Never map random bytes to a custom alphabet with `%`, because it introduces bias. Encode the bytes directly (hex).
- All generators call one shared helper (`generateSecureToken`). Never write a second generator, and never inline the randomness in an action.
- The helper lives in `src/lib`, never in a `"use server"` file, because every export of such a file is a public endpoint (Rule 05, Restriction 3).
- Only the SHA-256 digest of the token is stored (Rule 03, Restrictions 3 and 9). The raw token is shown once, at creation, and never logged.
- Tokens are single-use (`usedAt`) and expire. Password reset tokens expire in at most 1 hour. An invite token has an explicit expiration defined by its feature, never an unlimited one.
- A token received from a request is checked for its expected shape (64 hex characters) before it is hashed and looked up.
- Existing links must keep working: tokens stay hex-encoded, so `/recover-password?token=...` does not change.

**Correct example:**

```ts
// src/modules/authentication/infrastructure/credential-tokens.ts (server-only)
import { createHash } from "node:crypto";

export function generateSecureToken(byteLength = 32): string {
  const bytes = new Uint8Array(byteLength);
  globalThis.crypto.getRandomValues(bytes);

  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export function hashToken(rawToken: string): string {
  return createHash("sha256").update(rawToken).digest("hex");
}

// requestPasswordResetAction
const rawToken = generateSecureToken();
await prisma.passwordResetToken.create({
  data: { email, tokenHash: hashToken(rawToken), expiresAt: new Date(Date.now() + 60 * 60 * 1000) },
});
```

**Incorrect example:**

```ts
// Incorrect: not the mandated source for this category of token.
const rawToken = crypto.randomBytes(32).toString("hex");

// Incorrect: predictable, and biased by the modulo.
const token = Array.from({ length: 24 }, () => ALPHABET[Math.floor(Math.random() * ALPHABET.length)]).join("");

// Incorrect: only 122 random bits in a fixed, well-known format, and not getRandomValues.
const inviteToken = crypto.randomUUID();
```

## Legacy Patterns Not To Copy

Parts of the existing code predate this rule. When a task touches one of these files, fix the pattern as part of the task when it is in scope, or report it. Never copy it into new code, and never treat it as precedent.

- `src/modules/<contexto>/presentation/schemas/`: `signInSchema`, `signUpSchema`, and `confirmPasswordResetSchema` use `.min(6)` with no complexity check, and `.max(72)` counts characters instead of bytes (Restriction 1). `signInSchema` also enforces a 6-character minimum that the policy does not call for.
- `src/components/auth/recover-password-form.tsx`: the placeholder says "Mínimo 6 caracteres" and the form runs no client-side password check. The sign-up mode of `auth-form.tsx` validates only name and e-mail on the client (Restriction 1).
- `tests/validations.test.ts`: fixtures and boundary tests use `"123456"` and a 6-character minimum. Update them to the new policy. Never weaken the policy to keep a test green.
- `src/actions/auth.ts`: the literal `12` is repeated in `signUpAction` and `resetPasswordAction` (Restriction 1).
- `src/actions/auth.ts` (`requestPasswordResetAction`): generates the reset token with `crypto.randomBytes(32)` and inlines the SHA-256 digest, here and in `resetPasswordAction` (Restriction 2).
- `src/auth.ts` (`authorize`): never rewrites a legacy or lower-cost hash after a successful login. It also returns before any `bcrypt.compare` when the user does not exist (Rule 04, Restriction 6).
- `src/app/(main)/privacidade/page.tsx` and `src/app/(main)/dpa/page.tsx` state "bcrypt (custo 12)". Keep them truthful whenever the hashing changes.

No SHA-256 password hashes exist in the current code (`signUpAction` and `resetPasswordAction` already write bcrypt). The legacy-hash requirement is therefore defensive: it covers imported or older rows and any future cost change, and it must not be used as a reason to touch `tokenHash`.

## Mandatory Credentials Hygiene Audit

Before completing any task that creates or modifies code that touches passwords, password hashes, or single-use tokens, audit the entire affected implementation. The audits of Rules 01 to 05 still apply.

### Required Verification Checklist

1. Identify every place the task validates, hashes, compares, stores, generates, or consumes a password or token.
2. Verify that every password hash is created with `bcryptjs` through `BCRYPT_COST` (12), with the asynchronous API, and that no native `bcrypt`, synchronous call, literal cost, or other algorithm was introduced.
3. Verify that the cost does not depend on `NODE_ENV`, an environment variable, or the test runner.
4. Verify that a `passwordHash` that is not bcrypt at cost 12 is rewritten at the next successful login, in the same request, without changing `sessionVersion`, and that legacy verification is isolated and timing-safe.
5. Verify that the dummy hash used for missing accounts is a bcrypt hash at `BCRYPT_COST`, and that login errors stay generic (Rule 04, Restriction 6).
6. Verify that every path that sets a password (sign-up, reset, change-password) uses `newPasswordSchema` with all four checks (8+ characters, uppercase, lowercase, digit), and that sign-in does not.
7. Verify that the policy is wired into the form inputs and not only into the Zod schema, that messages are in PT-BR, and that the byte ceiling (72) is enforced without trimming or truncating.
8. Verify that every invite, reset, or verification token comes from the shared generator, which uses `globalThis.crypto.getRandomValues` with at least 32 bytes and hex encoding, and that no `Math.random`, `randomUUID`, or `randomBytes` produces one.
9. Verify that only the SHA-256 digest of a token is stored, that the raw token is shown once and never logged, that tokens are single-use and expire (at most 1 hour for reset), and that the request token shape is checked before the lookup.
10. Verify that the token helper is not exported from a `"use server"` file and that no client component imports a `node:*` module.
11. Verify that `/privacidade` and `/dpa` still describe the hashing accurately.
12. Verify that Rules 01 to 05 protections were not weakened.
13. Verify that `npm run typecheck` and `npm run test` pass, and that tests cover: policy boundaries (7 characters fails, 8 passes), each missing character class, the 72-byte boundary with multi-byte characters, `signInSchema` accepting a password that fails the policy, `needsRehash` for cost 10, cost 12, and a non-bcrypt value, and the token generator (length, hex format, two calls differ).

### Audit Reporting Requirements

- Report credential issues discovered during implementation and fix them before declaring the task complete when they are in scope.
- If a requirement cannot be verified (for example, the real migration of old rows in production), state what remains unverified and why.
- Never claim an implementation is safe merely because it compiles or passes basic tests.
- Never silently skip a requirement of this rule.
- Never mark an audit as successful when any applicable mandatory requirement remains unresolved.

## Final Credentials Hygiene Principle

A password hash is only as strong as its weakest row, and a token is only as strong as its source of randomness. Every hash left at a lower cost, every legacy format that never gets rewritten, every policy that exists in a schema but not in a form, and every token drawn from a weaker generator is a credential waiting to leak.

Hash slowly with one cost, migrate silently at login, set a minimum when a password is chosen and never when it is used, and draw every token from `crypto.getRandomValues`.

**Never sacrifice credential safety for convenience, test speed, or user experience.**
