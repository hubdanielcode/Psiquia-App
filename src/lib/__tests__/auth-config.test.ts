import test from "node:test";
import assert from "node:assert/strict";
import { authConfig } from "../../auth.config";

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

test("authorized callback blocks unauthenticated access to /dashboard routes", async () => {
  const authorized = authConfig.callbacks?.authorized;
  assert.ok(authorized);

  assert.equal(
    await authorized({ auth: null, request: makeRequest("/dashboard") }),
    false
  );
  assert.equal(
    await authorized({ auth: null, request: makeRequest("/dashboard/settings") }),
    false
  );

  // Public routes remain accessible when logged out
  for (const path of ["/", "/auth", "/sign-in", "/sign-up", "/recover-password"]) {
    assert.equal(
      await authorized({ auth: null, request: makeRequest(path) }),
      true,
      `Expected ${path} to be accessible while logged out`
    );
  }
});

test("authorized callback allows /dashboard and redirects auth routes when authenticated", async () => {
  const authorized = authConfig.callbacks?.authorized;
  assert.ok(authorized);

  const fakeAuth = {
    user: { id: "user-123", email: "doc@clinica.com", name: "Dra. Ana" },
    expires: new Date(Date.now() + 3600_000).toISOString(),
  };

  assert.equal(
    await authorized({ auth: fakeAuth, request: makeRequest("/dashboard") }),
    true
  );
  assert.equal(
    await authorized({ auth: fakeAuth, request: makeRequest("/") }),
    true
  );

  for (const authPath of ["/auth", "/sign-in", "/sign-up"]) {
    const res = await authorized({ auth: fakeAuth, request: makeRequest(authPath) });
    assert.ok(res instanceof Response, `Expected redirect Response for ${authPath}`);
    assert.equal(res.status, 302);
    assert.equal(res.headers.get("location"), "http://localhost:3000/dashboard");
  }
});

test("jwt and session callbacks propagate user.id safely", async () => {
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

  const hydratedSession = await sessionCb({
    session: {
      user: { id: "", email: "doc@clinica.com", name: "Dra. Ana" },
      expires: new Date().toISOString(),
    },
    token: tokenRefresh!,
  } as Parameters<typeof sessionCb>[0]);

  assert.equal(hydratedSession.user?.id, "uuid-user-42");
});
