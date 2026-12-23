---
name: setup-auth
description: >-
  Implements or debugs authentication in the psiquia Next.js app with Auth.js v5 (next-auth beta): Google OAuth,
  email/password with bcrypt, JWT sessions, route protection middleware and password recovery. Use when adding
  or fixing sign in, sign up, Google login, recover password, session user id, or /dashboard route protection.
---

# Auth setup (Auth.js v5 + Prisma, no Supabase Auth)

Supabase is only the database. Auth is handled by Auth.js with the Prisma adapter and JWT sessions.
Reference implementation lives in the repo. Read the file before changing it:

| Concern                                                                       | File                                                                                                 |
| ----------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| Edge-safe config, Google provider, callbacks (`jwt`, `session`, `authorized`) | `src/auth.config.ts`                                                                                 |
| Adapter + Credentials provider (bcrypt)                                       | `src/auth.ts`                                                                                        |
| Route protection                                                              | `src/middleware.ts` (matcher: `/dashboard`, `/auth`, `/sign-in`, `/sign-up`)                         |
| Route handler                                                                 | `src/app/api/auth/[...nextauth]/route.ts`                                                            |
| Server actions (sign in/up, Google, sign out, reset)                          | `src/actions/auth.ts`                                                                                |
| Zod schemas                                                                   | `src/modules/<contexto>/presentation/schemas/` (`signInSchema`, `signUpSchema`, reset schemas)                             |
| Pages                                                                         | `src/app/(auth)/auth`, `recover-password`; `sign-in` and `sign-up` just redirect to `/auth?mode=...` |
| Prisma models                                                                 | `User`, `Account`, `PasswordResetToken` in `src/prisma/schema.prisma`                                    |

## Steps

1. Prisma models: add `User` (with nullable `passwordHash`), `Account`, `PasswordResetToken`
   (store only `tokenHash`). Follow `nextjs-prisma7-setup` for the DB wiring.
2. `.env`: `AUTH_SECRET` (generate with `npx auth secret` or `openssl rand -base64 32`), `AUTH_URL`,
   `NEXT_PUBLIC_APP_URL`, and optional `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET`.
   Add the same keys with placeholders to `.env.example`.
3. Keep `auth.config.ts` free of Node-only imports (no Prisma, no bcrypt) because middleware runs on the edge.
   Put those in `auth.ts`.
4. Sessions use `strategy: "jwt"`. Propagate `user.id` in the `jwt` and `session` callbacks so
   server actions can read `session.user.id`.
5. Sign up: validate with Zod, check duplicate email, `bcrypt.hash(password, 12)`, create user, then
   `signIn("credentials", { redirect: false })`.
6. Sign in action: catch `AuthError`; map `CredentialsSignin` to a friendly message; re-throw redirect errors
   with `isNextRedirectError`.
7. Google: show the button only when `isGoogleAuthConfigured()` is true. Redirect to `/dashboard`.
8. Password reset: generate `crypto.randomBytes(32)`, store its SHA-256 hash with a 1 hour expiry, mark `usedAt`
   when consumed, update the password and token in one `prisma.$transaction`. Always return the same message
   whether or not the email exists.
9. Header must not render on `(auth)` pages; it lives in the `(main)` layout.
10. Verify with `npm run typecheck` and `npm run test` (`tests/auth-config.test.ts` covers callbacks).

## Done when

- Sign up, sign in, Google sign in (when configured), sign out and password reset all work.
- Unauthenticated `/dashboard` redirects to `/auth`; authenticated `/auth` redirects to `/dashboard`.
- `session.user.id` is available in server actions.

## Known gaps to flag to the user, not silently fix

- Password reset emails are not sent (external integrations are out of scope). The link is only logged in dev.
- `allowDangerousEmailAccountLinking: true` on Google lets a Google account attach to an existing email/password
  user. Acceptable only because Google verifies emails; confirm with the user.

## Don't

- Don't use Supabase Auth or `@supabase/*` clients.
- Don't store raw reset tokens or plain passwords.
- Don't reveal whether an email exists on reset or sign in errors (sign up duplicate check is the exception).
- Don't import `@/auth` (Prisma) from `middleware.ts`; import `@/auth.config` only.
