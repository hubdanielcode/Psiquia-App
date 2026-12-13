import test from "node:test";
import assert from "node:assert/strict";
import { authConfig, getGoogleOAuthCredentials } from "../../auth.config";
import { config as middlewareConfig } from "../../middleware";
import { resolveRouteAction } from "../route-access";
import { isSessionClaimValid, type SessionPolicyClaims } from "../session-policy";
import { detectInAppBrowser, getAuthErrorMessage } from "../auth-utils";

test("authConfig uses JWT session strategy and /auth sign-in and error pages", () => {
  assert.equal(authConfig.session?.strategy, "jwt");
  assert.equal(authConfig.pages?.signIn, "/auth");
  assert.equal(authConfig.pages?.error, "/auth");
  assert.equal(authConfig.trustHost, process.env.AUTH_TRUST_HOST === "true");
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

test("protected routes require a valid session and public routes stay open", () => {
  for (const path of ["/dashboard", "/dashboard/settings", "/billing", "/patients/123", "/fiscal", "/integrations", "/marketing", "/profile"]) {
    assert.equal(resolveRouteAction(path, false), "redirect-to-auth", path);
    assert.equal(resolveRouteAction(path, true), "allow", path);
  }

  for (const path of ["/", "/recover-password", "/agendar/dra-camila", "/psicologos", "/api/stripe/webhook", "/termos", "/privacidade", "/dpa", "/reembolso"]) {
    assert.equal(resolveRouteAction(path, false), "allow", path);
    assert.equal(resolveRouteAction(path, true), "allow", path);
  }
});

test("auth routes redirect signed-in users and clear stale cookies otherwise", () => {
  for (const path of ["/auth", "/sign-in", "/sign-up"]) {
    assert.equal(resolveRouteAction(path, true), "redirect-to-dashboard", path);
    assert.equal(resolveRouteAction(path, false), "clear-stale-cookies", path);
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
      sessionStartedAt: Date.now(),
      sessionExpiresAt: Date.now() + 3600_000,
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

test("getGoogleOAuthCredentials trims whitespace, ignores AUTH_GOOGLE_*, and rejects incomplete pairs", () => {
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

  assert.equal(
    getGoogleOAuthCredentials({
      AUTH_GOOGLE_ID: "authjs-id",
      AUTH_GOOGLE_SECRET: "authjs-secret",
    }),
    null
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

test("session callback exposes the claims the middleware validates", async () => {
  const sessionCb = authConfig.callbacks?.session;
  assert.ok(sessionCb);
  const now = Date.now();

  const session = await sessionCb({
    session: { user: {}, expires: "" },
    token: { id: "u1", sessionStartedAt: now, sessionExpiresAt: now + 3600_000 },
  } as unknown as Parameters<typeof sessionCb>[0]);

  assert.equal(isSessionClaimValid(session as unknown as SessionPolicyClaims), true);
});
