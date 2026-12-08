import test from "node:test";
import assert from "node:assert/strict";
import { authConfig, getGoogleOAuthCredentials } from "../../auth.config";
import { config as middlewareConfig } from "../../middleware";
import { detectInAppBrowser, getAuthErrorMessage } from "../auth-utils";

function makeRequest(pathname: string) {
  return {
    nextUrl: new URL(`http://localhost:3000${pathname}`),
  } as unknown as Parameters<NonNullable<NonNullable<typeof authConfig.callbacks>["authorized"]>>[0]["request"];
}

test("authConfig uses JWT session strategy and /auth sign-in and error pages", () => {
  assert.equal(authConfig.session?.strategy, "jwt");
  assert.equal(authConfig.pages?.signIn, "/auth");
  assert.equal(authConfig.pages?.error, "/auth");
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
    "/marketing/:path*",
    "/profile/:path*",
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
    "/psicologos",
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
    "/marketing",
    "/profile",
    "/profile/settings",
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
    "/psicologos",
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
    "/marketing",
    "/profile",
    "/agendar/dra-camila-silva",
    "/psicologos",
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

  // JWT callback strips base64 data URLs from token.picture (4KB cookie limit)
  // while preserving standard HTTPS Google profile photos
  const tokenWithDataPicture = await jwt({
    token: {
      sub: "sub-1",
      id: "uuid-user-42",
      picture: "data:image/webp;base64,UklGRh4AAABXRUJQ",
    },
    account: null,
  } as unknown as Parameters<typeof jwt>[0]);
  assert.equal(tokenWithDataPicture?.picture, undefined);

  const tokenWithUppercaseDataPicture = await jwt({
    token: {
      sub: "sub-1",
      id: "uuid-user-42",
      picture: "  DATA:image/jpeg;base64,/9j/4AAQ",
    },
    account: null,
  } as unknown as Parameters<typeof jwt>[0]);
  assert.equal(tokenWithUppercaseDataPicture?.picture, undefined);

  const tokenWithHttpsPicture = await jwt({
    token: {
      sub: "sub-1",
      id: "uuid-user-42",
      picture: "https://lh3.googleusercontent.com/a/photo",
    },
    account: null,
  } as unknown as Parameters<typeof jwt>[0]);
  assert.equal(tokenWithHttpsPicture?.picture, "https://lh3.googleusercontent.com/a/photo");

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

test("detectInAppBrowser flags WhatsApp, Instagram, Facebook, and Android WebViews but allows Safari and Chrome", () => {
  assert.deepEqual(
    detectInAppBrowser("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 WhatsApp/2.24.1"),
    { isInApp: true, appName: "WhatsApp" }
  );
  assert.deepEqual(
    detectInAppBrowser("Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/120.0.0.0 Mobile Safari/537.36 Instagram 310.0"),
    { isInApp: true, appName: "Instagram" }
  );
  assert.deepEqual(
    detectInAppBrowser("Mozilla/5.0 (Linux; Android 14; SM-S918B; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/120.0.0.0 Mobile Safari/537.36"),
    { isInApp: true, appName: "aplicativo" }
  );
  assert.deepEqual(
    detectInAppBrowser("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1"),
    { isInApp: false, appName: null }
  );
  assert.deepEqual(detectInAppBrowser(null), { isInApp: false, appName: null });
});

test("getAuthErrorMessage maps Auth.js OAuth error codes to friendly PT-BR messages", () => {
  assert.equal(getAuthErrorMessage(null), null);
  assert.equal(getAuthErrorMessage(undefined), null);
  assert.match(getAuthErrorMessage("OAuthCallbackError") ?? "", /WhatsApp|Chrome ou Safari/i);
  assert.match(getAuthErrorMessage("OAuthAccountNotLinked") ?? "", /outro método de login/i);
  assert.match(getAuthErrorMessage("AccessDenied") ?? "", /cancelado ou não autorizado/i);
  assert.match(getAuthErrorMessage("Configuration") ?? "", /e-mail e senha/i);
  assert.match(getAuthErrorMessage("UnknownErrorCode") ?? "", /Tente novamente/i);
});

test("getGoogleOAuthCredentials trims whitespace, supports AUTH_GOOGLE_* fallback, and rejects incomplete pairs", () => {
  assert.deepEqual(
    getGoogleOAuthCredentials({
      GOOGLE_CLIENT_ID: "  client-123.apps.googleusercontent.com \n",
      GOOGLE_CLIENT_SECRET: "\t secret-abc  ",
    }),
    {
      clientId: "client-123.apps.googleusercontent.com",
      clientSecret: "secret-abc",
    }
  );

  assert.deepEqual(
    getGoogleOAuthCredentials({
      AUTH_GOOGLE_ID: "authjs-id",
      AUTH_GOOGLE_SECRET: "authjs-secret",
    }),
    {
      clientId: "authjs-id",
      clientSecret: "authjs-secret",
    }
  );

  assert.equal(
    getGoogleOAuthCredentials({
      GOOGLE_CLIENT_ID: "   ",
      GOOGLE_CLIENT_SECRET: "secret-abc",
    }),
    null
  );
  assert.equal(getGoogleOAuthCredentials({}), null);
});
