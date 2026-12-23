# Rule 04 - Session Hardening

Before completing any of these tasks, check the entire implementation against every applicable restriction below.

## When This Rule Applies

This rule is always active. It applies to any task that creates, modifies, or affects cookies, sessions, JWT callbacks, Auth.js configuration (`src/auth.ts`, `src/auth.config.ts`), `src/middleware.ts`, login, logout, sign-up, password reset, "remember me", session expiration, account linking, redirects after authentication, the service worker (`public/sw.js`), and any code that reads or writes `cookies()` or `NextResponse.cookies`, even when the task does not explicitly mention sessions.

Names used in this rule (`SESSION_TTL`, `REMEMBER_TTL`, `clearAuthCookies`, `sessionVersion`) are illustrative. When the project already has an equivalent, use the existing implementation. Never create a second session mechanism in parallel to Auth.js, and never rename existing code just to match these examples.

## What This Rule Protects

The session is the key that opens every patient record. This rule protects the authentication state against two families of attack:

- **Cross-site attacks:** CSRF, cookie injection from other origins, open redirects after login, and account takeover through account linking.
- **Side-channel and client-side attacks:** session theft through XSS, interception over plain HTTP, session fixation, patient data left on the device after logout, and information leaks through different responses or response times for expired, invalid, or non-existent accounts.

### Session Map

| Item                                                           | Lives in                      | Required protection                                               |
| -------------------------------------------------------------- | ----------------------------- | ----------------------------------------------------------------- |
| Session JWT (`__Secure-authjs.session-token`, chunked `.0/.1`) | Cookie                        | `httpOnly`, `secure`, `sameSite: lax`, server-enforced expiration |
| CSRF token (`__Host-authjs.csrf-token`)                        | Cookie                        | Same attributes, deleted with the session                         |
| Callback URL (`__Secure-authjs.callback-url`)                  | Cookie                        | Same attributes, same-origin relative paths only                  |
| `User.sessionVersion` (or `passwordChangedAt`)                 | Database                      | Checked on the Node side to invalidate old JWTs                   |
| Authenticated HTML and data on the device                      | Browser cache, service worker | Never cached; nothing survives logout                             |

## Relationship With Other Rules

This rule complements Rules 01, 02, and 03 and does not restate them:

- `AUTH_SECRET` is configured, validated, and rotated under Rule 03 (Restrictions 2, 6, and 7). Rotating it invalidates every session.
- Authentication, ownership checks, CSRF protection, and rate limiting of login endpoints remain mandatory under Rule 01.
- Logs never contain cookie values, tokens, or `Authorization` headers, and raw error objects are never logged (Rule 03, Restriction 10).
- Middleware runs on the Edge runtime in this project (the `auth.config.ts` / `auth.ts` split exists for that reason). It verifies the token signature and expiration only. Anything that needs Prisma runs on the Node side (Rule 02).

Session hardening must never be weakened to make a feature work or to make local development easier.

## Non-Negotiable Restrictions

### 1. Every Cookie Is `httpOnly`, `secure`, and `sameSite: lax`

- Every cookie set by the application, including session, CSRF, callback URL, and preference cookies, uses `httpOnly: true`, `secure: true`, and `sameSite: "lax"`.
- Declare the attributes explicitly in the Auth.js `cookies` option and set `useSecureCookies: true`. Never rely on defaults, because the Auth.js default for `secure` depends on the URL protocol.
- Never make these attributes conditional on `NODE_ENV` or on the request protocol.
- Local development uses HTTPS (`next dev --experimental-https`). Chrome and Firefox accept `Secure` cookies on `localhost` over HTTP, but Safari does not. The fix for Safari is HTTPS, never a weaker attribute.
- Never use `sameSite: "none"` unless an architectural decision documents why. Never use `sameSite: "strict"` on the session cookie without testing the Google return flow, because it breaks the redirect from Google.
- Always set `path: "/"` explicitly and never set `domain`, so the cookie stays host-only.
- Keep the `__Secure-` and `__Host-` prefixes in every environment. A cookie with a prefix is rejected by the browser unless it is `Secure`.
- Never store tokens, user data, roles, or patient information in a cookie that is readable by JavaScript.
- Never move a session token to `localStorage`, `sessionStorage`, or a URL parameter (Rule 01, Restriction 1).

**Correct example:**

```ts
// src/auth.config.ts
export const authConfig: NextAuthConfig = {
  useSecureCookies: true,
  // Longest mode. The 8-hour window of short sessions is enforced by claims (Restriction 2).
  session: { strategy: "jwt", maxAge: REMEMBER_TTL },
  cookies: {
    sessionToken: {
      name: "__Secure-authjs.session-token",
      options: { httpOnly: true, secure: true, sameSite: "lax", path: "/" },
    },
    callbackUrl: {
      name: "__Secure-authjs.callback-url",
      options: { httpOnly: true, secure: true, sameSite: "lax", path: "/" },
    },
    csrfToken: {
      name: "__Host-authjs.csrf-token",
      options: { httpOnly: true, secure: true, sameSite: "lax", path: "/" },
    },
  },
  // ...
};
```

**Incorrect example:**

```ts
// Incorrect: readable by JavaScript, sent over HTTP in development,
// and secure only when a variable says so.
cookieStore.set("session", token, {
  httpOnly: false,
  secure: process.env.NODE_ENV === "production",
});
```

### 2. Expiration Is Controlled and Enforced on the Server

- Two session modes exist and are chosen at login:
  - **Short session (default):** an 8-hour window (`SESSION_TTL`) that renews while the user is active, up to a hard cap counted from login (`SESSION_MAX_LIFETIME`).
  - **"Remember me":** a 7-day window (`REMEMBER_TTL`) that renews while the user is active, up to its own hard cap counted from login (`REMEMBER_MAX_LIFETIME`).
  - In both modes, renewal happens at most once per `RENEW_INTERVAL` (1 hour) and never extends past the cap of the mode. Every session has an absolute end.
- The lifetimes are named constants in one place (a pure module importable by Edge and Node). Never scatter magic numbers, and never leave the Auth.js default of 30 days for every user.
- The chosen mode and the timestamps are stored as signed claims in the token: `remember`, `sessionStartedAt`, and `sessionExpiresAt` (the end of the current window).
- Auth.js recalculates the standard `exp` when it encodes the token, so do not rely on writing `token.exp` yourself. The claim `sessionExpiresAt` is the source of truth: it is checked in the `jwt` callback and in the middleware on every request. A cookie that the browser still holds but whose `sessionExpiresAt` has passed is an invalid session.
- Auth.js has a single `session.maxAge`. Set it to `REMEMBER_TTL` (the longest mode) and let the claims enforce the shorter 8-hour window. The cookie `maxAge` is only a hint to the browser. A lifetime that exists only in the cookie is not a lifetime.
- Sliding renewal rewrites the cookie, and a cookie can only be written where the response can be modified: the middleware wrapper and Route Handlers. Server Components cannot persist it. Make sure the middleware matcher covers the routes where the user stays active, or renewal silently never happens.
- "Remember me" is opt-in, never the default, and never applies to Google sign-in unless the user chose it before the redirect.
- `SESSION_MAX_LIFETIME` and `REMEMBER_MAX_LIFETIME` bound sessions that would otherwise renew forever. Their values are product decisions already approved by the project owner: 24 hours for the short session and 15 days for "remember me". Never change them without the owner's approval.
- Sensitive operations (changing password, disconnecting integrations, exporting the account) may require recent authentication.
- Session lifetimes must never be extended to fix an unrelated bug.

**Correct example:**

```ts
// src/modules/authentication/domain/session-policy.ts (pure module, importable by Edge and Node). Values in seconds.
export const SESSION_TTL = 8 * 60 * 60; // short session window
export const SESSION_MAX_LIFETIME = 24 * 60 * 60; // short session hard cap: 24 hours
export const REMEMBER_TTL = 7 * 24 * 60 * 60; // "remember me" window
export const REMEMBER_MAX_LIFETIME = 15 * 24 * 60 * 60; // "remember me" hard cap: 15 days
export const RENEW_INTERVAL = 60 * 60; // renew at most once per hour

// jwt callback: runs on sign-in (user present) and on every later read.
jwt({ token, user }) {
  const now = Date.now();

  if (user?.id) {
    const remember = Boolean((user as { remember?: boolean }).remember);

    token.id = user.id;
    token.remember = remember;
    token.sessionStartedAt = now;
    token.sessionExpiresAt = now + (remember ? REMEMBER_TTL : SESSION_TTL) * 1000;
  }

  if (typeof token.sessionStartedAt !== "number" || typeof token.sessionExpiresAt !== "number") {
    return null; // malformed: no session
  }

  if (token.sessionExpiresAt <= now) {
    return null; // expired
  }

  const window = (token.remember ? REMEMBER_TTL : SESSION_TTL) * 1000;
  const hardCap = token.sessionStartedAt + (token.remember ? REMEMBER_MAX_LIFETIME : SESSION_MAX_LIFETIME) * 1000;

  if (now >= hardCap) {
    return null; // no session renews forever
  }

  const renewedUntil = Math.min(now + window, hardCap);

  if (renewedUntil - token.sessionExpiresAt >= RENEW_INTERVAL * 1000) {
    token.sessionExpiresAt = renewedUntil; // sliding renewal, never past the cap
  }

  return token;
}
```

**Incorrect example:**

```ts
// Incorrect: the lifetime exists only in the cookie, which the client controls.
cookieStore.set("session", token, { maxAge: 60 * 60 * 24 * 365 });
```

### 3. The Middleware Cleans Up Invalid or Expired Sessions

- When the middleware finds a session that is missing, malformed, tampered with, or expired on a protected route, it deletes the authentication cookies in the same response, then redirects to login.
- In middleware, deletion is done on the response (`NextResponse.cookies.delete()`), because `cookies()` from `next/headers` cannot write there. In Server Actions and Route Handlers, `cookies().delete()` is used.
- Take the decision in one place. Wrap the handler with `auth((req) => { ... })` and do the redirect and cleanup there. Never split the decision between the `authorized` callback and the wrapper, because `authorized` cannot clear cookies.
- Deletion must match the cookie's `name` and `path` (and `domain`, if one was ever set). A mismatched delete leaves the cookie in place.
- Delete every authentication cookie through one shared helper (`clearAuthCookies`): the session token including its chunks (`.0`, `.1`, ...), the CSRF cookie, and the callback URL cookie, with their `__Secure-` and `__Host-` variants. Never delete only the session token.
- The same helper runs on `/auth`, `/sign-in`, and `/sign-up` when a stale cookie is present, so a dead cookie does not survive on the pages that are reachable without a session.
- No redirect loop: public routes (login, reset password, public booking, webhooks, crons) never redirect, and the cleanup helper is safe to call without a session.
- The cleanup response is identical for expired, invalid, and tampered sessions. Never reveal which one happened.

**Correct example:**

```ts
// src/middleware.ts
import NextAuth from "next-auth";
import { NextResponse } from "next/server";
import { authConfig } from "@/auth.config";
import { clearAuthCookies } from "@/modules/authentication/infrastructure/auth-cookies";

const { auth } = NextAuth(authConfig);

export default auth((req) => {
  const isProtected = PROTECTED_PREFIXES.some((p) => req.nextUrl.pathname.startsWith(p));

  if (isProtected && !req.auth) {
    const response = NextResponse.redirect(new URL("/auth", req.nextUrl));
    clearAuthCookies(response); // same name and path as the cookies it deletes

    return response;
  }

  return NextResponse.next();
});
```

**Incorrect example:**

```ts
// Incorrect: redirects but keeps the dead cookie, so every request repeats the failure.
if (!session) {
  return NextResponse.redirect(new URL("/auth", request.url));
}

// Incorrect: cookies().delete() does not write the response in middleware.
cookies().delete("session");
```

### 4. Login, Logout, and Password Change Rotate and Destroy State

- Login always issues a new token. Never reuse a token that existed before authentication (session fixation).
- Logout deletes every authentication cookie on the server (through `signOut` and `clearAuthCookies`), never only in client code.
- With JWT sessions, a deleted cookie does not kill a stolen token. Add `User.sessionVersion` (an integer, or a `passwordChangedAt` timestamp), store it as a claim at login, and compare it with the database on the Node side (the session helper used by Server Components, Server Actions, and Route Handlers). The middleware cannot query Prisma and only checks signature and expiration.
- Logout-all, password change, and password reset increment `sessionVersion`. After a reset, every old session stops working.
- Logout is a `POST` (Server Action), never a `GET` link. A `GET` can be triggered cross-site.
- No state-changing operation is ever reachable through `GET`, because `sameSite: lax` still sends cookies on top-level `GET` navigation.
- Redirects after login accept only relative, same-origin paths. Reject absolute URLs and protocol-relative values (`//evil.com`). Never pass a user-supplied URL to `redirectTo` without validating it.

### 5. Account Linking Never Merges Accounts by E-mail Alone

- Never set `allowDangerousEmailAccountLinking: true` while the application accepts sign-ups without verifying e-mail ownership. An attacker can register the victim's e-mail with a password of their own, wait for the victim to sign in with Google, and keep access through the password.
- Linking a Google identity to an existing credentials account requires proof of control of the existing account (a signed-in session, or a verified e-mail), never e-mail equality alone.
- If linking is ever enabled, the e-mail must be verified in the provider response (`email_verified`) and verified on the existing account.
- Auth.js errors such as `OAuthAccountNotLinked` stay generic for the user (the existing message does not reveal anything beyond the method of login and should be reviewed under Restriction 6).

### 6. Authentication Responses Do Not Leak Information

- Expired, invalid, tampered, and missing sessions produce the same visible response.
- Login errors are generic and never say whether the e-mail exists. When the user does not exist, run a dummy `bcrypt.compare` against a constant hash so the response time stays similar. Always use the asynchronous `compare`.
- Messages that reveal account state (for example "this e-mail is already registered with another login method") are shown only after the person has proven control of that account, or are replaced by a generic message.
- Never log cookie values, token contents, or session objects, and never pass raw errors to `console.*` (Rule 03, Restriction 10). Log only a fixed event name.
- Never return a session, token, or expiration value in an API response or serialized prop.

### 7. Nothing Authenticated Survives on the Device After Logout

- The service worker never stores authenticated HTML or data in Cache Storage. It caches only versioned static assets (`/_next/static/`, icons, the manifest). Never cache `/dashboard`, `/patients`, `/fiscal`, `/billing`, `/integrations`, `/marketing`, or `/profile` responses, and never cache responses that carry `Set-Cookie`.
- The offline fallback is a generic static page with no patient data.
- Logout and expired-session cleanup also clear client-side caches and storage that the application created (including `Cache Storage` entries and any `IndexedDB` data), for example by sending `Clear-Site-Data` from a Route Handler or by a message to the service worker.
- Authenticated pages respond with `Cache-Control: no-store` (and `Vary: Cookie` where a shared cache could exist), so the browser back button and intermediaries do not show them after logout.
- Never keep tokens or patient data in `localStorage`, `sessionStorage`, or `IndexedDB`. Privacy mode preferences (UI flags only) are the only acceptable use of browser storage.

## Legacy Patterns Not To Copy

Parts of the existing code predate this rule. When a task touches one of these files, fix the pattern as part of the task when it is in scope, or report it. Never copy it into new code, and never treat it as precedent.

- `src/auth.config.ts`: no `session.maxAge`, so every user gets the Auth.js default of 30 days, and there is no "remember me" (Restriction 2).
- `src/auth.config.ts`: no `cookies` or `useSecureCookies` option. The `secure` attribute follows the URL protocol (Restriction 1).
- `src/auth.config.ts`: `allowDangerousEmailAccountLinking: true` on Google, while `signUpAction` signs the user in right after creating the account, without e-mail verification (Restriction 5).
- `src/auth.config.ts`: `trustHost: true` is hardcoded. Confirm it is required on the deployment platform before keeping it.
- `src/auth.config.ts`: `getGoogleOAuthCredentials` chains `GOOGLE_CLIENT_ID ?? AUTH_GOOGLE_ID` and `GOOGLE_CLIENT_SECRET ?? AUTH_GOOGLE_SECRET` (Rule 03, Restriction 2).
- `src/middleware.ts`: exports `NextAuth(authConfig).auth` directly. A failed `authorized` check redirects without deleting the cookies (Restriction 3).
- `src/auth.ts` (`authorize`): returns `null` before any `bcrypt.compare` when the user does not exist, so response time reveals which e-mails have accounts (Restriction 6).
- `src/auth.ts` and the JWT callbacks: no `sessionVersion` or `passwordChangedAt` claim, so a stolen token stays valid after logout (Restriction 4).
- `resetPasswordAction` in `src/actions/auth.ts`: updates `passwordHash` but does not invalidate existing sessions (Restriction 4).
- `signOutAction`: calls `signOut` only. It does not invalidate other sessions or clear client-side caches (Restrictions 4 and 7).
- `public/sw.js`: in production, successful navigations under `/dashboard` are stored in `psiquia-pwa-v2`, and the offline fallback serves the cached `/dashboard`. Server-rendered patient data stays on the device after logout (Restriction 7).
- `console.error(..., error)` in `signInWithCredentialsAction`, `signUpAction`, `signInWithGoogleAction`, `requestPasswordResetAction`, and `resetPasswordAction` (Rule 03, Restriction 10).
- `src/shared/security/rate-limit.ts` keeps its buckets in memory, per server instance. On a serverless platform this does not limit distributed login attempts (Rule 01, Restriction 12).

## Mandatory Session Hardening Audit

Before completing any task that creates or modifies code that touches cookies, sessions, middleware, login, logout, account linking, or the service worker, audit the entire affected implementation. The audits of Rules 01, 02, and 03 still apply.

### Required Verification Checklist

1. Identify every cookie the task sets, reads, or deletes, and every cache or storage the task writes on the client.
2. Verify that every cookie is `httpOnly: true`, `secure: true`, `sameSite: "lax"`, with an explicit `path` and no `domain`, and that `useSecureCookies` is `true`.
3. Verify that no attribute depends on `NODE_ENV`, the protocol, or any other condition.
4. Verify that the short window (8 hours) and the "remember me" lifetime (7 days) come from named constants, that the mode, `sessionStartedAt`, and `sessionExpiresAt` are signed claims, and that "remember me" is opt-in.
5. Verify that `sessionExpiresAt` is checked on the server on every request, that both modes renew at most once per `RENEW_INTERVAL` and never past their hard cap (`SESSION_MAX_LIFETIME`, `REMEMBER_MAX_LIFETIME`), and that renewal happens only where the cookie can be written (middleware or Route Handler).
6. Verify that the middleware deletes every authentication cookie (including chunks and prefixed variants) on missing, expired, or invalid sessions, using the response object, with matching `name` and `path`.
7. Verify that there is no redirect loop on public routes and that the cleanup helper works without a session.
8. Verify that login issues a new token, that logout, password change, and password reset invalidate old sessions through `sessionVersion`, and that the version is checked on the Node side.
9. Verify that logout is a `POST`, that no state change is reachable through `GET`, and that redirect targets are restricted to same-origin relative paths.
10. Verify that account linking never merges accounts by e-mail alone and that sign-up e-mail verification matches the linking policy.
11. Verify that expired, invalid, and tampered sessions produce the same response, that login errors are generic, and that login runs a `bcrypt.compare` even when the user does not exist.
12. Verify that no cookie value, token, or session object is logged or returned to the client, and that no raw error object is logged.
13. Verify that the service worker caches no authenticated page or data, that authenticated responses are `no-store`, and that logout clears client-side caches.
14. Verify that Rules 01, 02, and 03 protections were not weakened.
15. Verify that `npm run typecheck` and `npm run test` pass, and that the cleanup helper, expiration logic, and `sessionVersion` check have tests for expired, tampered, missing, wrong-version, and remember-me sessions.

### Audit Reporting Requirements

- Report session-handling issues discovered during implementation and fix them before declaring the task complete.
- If a requirement cannot be verified (for example, behavior that only a real browser or the deployed platform shows), state what remains unverified and why.
- Never claim an implementation is safe merely because it compiles or passes basic tests.
- Never silently skip a requirement of this rule.
- Never mark an audit as successful when any applicable mandatory requirement remains unresolved.

## Final Session Hardening Principle

A session cookie is a copy of the user's identity. Every attribute you leave off, every lifetime you leave unchecked, every stale cookie you leave behind, and every page you leave in a cache is a door left open.

Keep cookies unreadable by scripts, sent only over HTTPS, bound to same-site requests, short-lived by default, enforced by the server, revocable, and destroyed completely, on the server and on the device, when the session ends.

**Never sacrifice session safety for convenience, local development, or user experience.**
