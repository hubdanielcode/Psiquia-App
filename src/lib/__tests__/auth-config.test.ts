import test from "node:test";
import assert from "node:assert/strict";
import { authConfig } from "../../auth.config";
import { config as middlewareConfig } from "../../middleware";

function makeRequest(pathname: string) {
  return {
    nextUrl: new URL(`http://localhost:3000${pathname}`),
  } as unknown as Parameters<NonNullable<NonNullable<typeof authConfig.callbacks>["authorized"]>>[0]["request"];
}

test("authConfig uses JWT session strategy and /auth sign-in page", () => {
  assert.equal(authConfig.session?.strategy, "jwt");
  assert.equal(authConfig.pages?.signIn, "/auth");
  assert.equal(authConfig.trustHost, true);
});

test("middleware matcher covers all protected and auth routes while excluding public routes", () => {
  const matcher = middlewareConfig.matcher;
  for (const requiredMatcher of [
    "/dashboard/:path*",
    "/billing/:path*",
    "/patients/:path*",
    "/fiscal/:path*",
    "/integrations/:path*",
    "/auth",
    "/sign-in",
    "/sign-up",
  ]) {
    assert.ok(
      matcher.includes(requiredMatcher),
      `Expected middleware matcher to include ${requiredMatcher}`
    );
  }

  for (const publicPath of [
    "/api/stripe/webhook",
    "/api/webhooks/whatsapp",
    "/api/cron/whatsapp-reminders",
    "/api/cron/google-sync",
    "/agendar/dra-camila",
    "/termos",
    "/privacidade",
    "/dpa",
    "/reembolso",
  ]) {
    assert.equal(matcher.includes(publicPath), false);
  }
});

test("authorized callback blocks unauthenticated access to /dashboard, /billing, /patients, and /fiscal routes", async () => {
  const authorized = authConfig.callbacks?.authorized;
  assert.ok(authorized);

  for (const protectedPath of [
    "/dashboard",
    "/dashboard/settings",
    "/billing",
    "/billing/invoices",
    "/patients",
    "/patients/550e8400-e29b-41d4-a716-446655440000",
    "/fiscal",
    "/fiscal/export",
    "/integrations",
  ]) {
    assert.equal(
      await authorized({ auth: null, request: makeRequest(protectedPath) }),
      false,
      `Expected ${protectedPath} to require authentication`
    );
  }

  // Public, self-booking, legal, and Stripe webhook routes remain accessible when logged out
  for (const path of [
    "/",
    "/auth",
    "/sign-in",
    "/sign-up",
    "/recover-password",
    "/agendar/dra-camila-silva",
    "/api/stripe/webhook",
    "/api/webhooks/whatsapp",
    "/termos",
    "/privacidade",
    "/dpa",
    "/reembolso",
  ]) {
    assert.equal(
      await authorized({ auth: null, request: makeRequest(path) }),
      true,
      `Expected ${path} to be accessible while logged out`
    );
  }
});

test("authorized callback allows protected routes and redirects auth routes when authenticated", async () => {
  const authorized = authConfig.callbacks?.authorized;
  assert.ok(authorized);

  const fakeAuth = {
    user: { id: "user-123", email: "doc@clinica.com", name: "Dra. Ana" },
    expires: new Date(Date.now() + 3600_000).toISOString(),
  };

  for (const allowedPath of [
    "/dashboard",
    "/billing",
    "/billing/manage",
    "/patients",
    "/fiscal",
    "/integrations",
    "/agendar/dra-camila-silva",
    "/",
    "/recover-password",
    "/api/stripe/webhook",
    "/api/webhooks/whatsapp",
    "/termos",
    "/privacidade",
    "/dpa",
    "/reembolso",
  ]) {
    assert.equal(
      await authorized({ auth: fakeAuth, request: makeRequest(allowedPath) }),
      true,
      `Expected authenticated user to access ${allowedPath}`
    );
  }

  for (const authPath of ["/auth", "/sign-in", "/sign-up"]) {
    const res = await authorized({ auth: fakeAuth, request: makeRequest(authPath) });
    assert.ok(res instanceof Response, `Expected redirect Response for ${authPath}`);
    assert.equal(res.status, 302);
    assert.equal(res.headers.get("location"), "http://localhost:3000/dashboard");
  }
});

test("jwt and session callbacks propagate user.id safely and handle missing IDs", async () => {
  const jwt = authConfig.callbacks?.jwt;
  const sessionCb = authConfig.callbacks?.session;
  assert.ok(jwt && sessionCb);

  const tokenWithUser = await jwt({
    token: { sub: "sub-1" },
    user: { id: "uuid-user-42", email: "doc@clinica.com" },
    account: null,
  } as Parameters<typeof jwt>[0]);

  assert.equal(tokenWithUser?.id, "uuid-user-42");

  // Subsequent call without user preserves token.id
  const tokenRefresh = await jwt({
    token: tokenWithUser!,
    account: null,
  } as Parameters<typeof jwt>[0]);
  assert.equal(tokenRefresh?.id, "uuid-user-42");

  // User without id does not erase existing token.id
  const tokenMissingUserId = await jwt({
    token: tokenWithUser!,
    user: { email: "doc@clinica.com" },
    account: null,
  } as Parameters<typeof jwt>[0]);
  assert.equal(tokenMissingUserId?.id, "uuid-user-42");

  const hydratedSession = await sessionCb({
    session: {
      user: { id: "", email: "doc@clinica.com", name: "Dra. Ana" },
      expires: new Date().toISOString(),
    },
    token: tokenRefresh!,
  } as Parameters<typeof sessionCb>[0]);
  assert.equal(hydratedSession.user?.id, "uuid-user-42");

  // Token without id does not stringify undefined into session.user.id
  const sessionWithoutTokenId = await sessionCb({
    session: {
      user: { id: "", email: "doc@clinica.com", name: "Dra. Ana" },
      expires: new Date().toISOString(),
    },
    token: { sub: "sub-1" },
  } as Parameters<typeof sessionCb>[0]);
  assert.equal(sessionWithoutTokenId.user?.id, "");
});
