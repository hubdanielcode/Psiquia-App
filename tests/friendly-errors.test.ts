import test from "node:test";
import assert from "node:assert/strict";
import { getFriendlyErrorMessage, isNextRedirectError } from "@/shared/errors/friendly-errors";

test("isNextRedirectError detects Next.js redirect errors by digest or message only", () => {
  assert.equal(
    isNextRedirectError({ digest: "NEXT_REDIRECT;replace;/dashboard;307;" }),
    true
  );
  assert.equal(isNextRedirectError(new Error("NEXT_REDIRECT")), true);
  assert.equal(isNextRedirectError({ message: "NEXT_REDIRECT" }), true);
  assert.equal(isNextRedirectError({ message: "NEXT_REDIRECT extra" }), false);
  assert.equal(isNextRedirectError({ digest: "OTHER_ERROR" }), false);
  assert.equal(isNextRedirectError({ digest: 123 }), false);
  assert.equal(isNextRedirectError(new Error("Normal failure")), false);
  assert.equal(isNextRedirectError(null), false);
  assert.equal(isNextRedirectError(undefined), false);
  assert.equal(isNextRedirectError("NEXT_REDIRECT"), false);
});

test("maps known Prisma error codes to clear Portuguese messages without leaking codes", () => {
  const cases: Array<{ code: string; expectedSubstring: string }> = [
    { code: "P1000", expectedSubstring: "Não conseguimos concluir a operação agora" },
    { code: "P1001", expectedSubstring: "conectar ao servidor" },
    { code: "P1002", expectedSubstring: "conectar ao servidor" },
    { code: "P1008", expectedSubstring: "conectar ao servidor" },
    { code: "P1017", expectedSubstring: "conectar ao servidor" },
    { code: "P2002", expectedSubstring: "Já existe um cadastro" },
    { code: "P2025", expectedSubstring: "Não encontramos o item selecionado" },
    { code: "P2003", expectedSubstring: "informações vinculadas" },
  ];

  for (const { code, expectedSubstring } of cases) {
    const msg = getFriendlyErrorMessage({ code, message: `Prisma ${code} internal details` });
    assert.ok(
      msg.includes(expectedSubstring),
      `Expected ${code} message "${msg}" to include "${expectedSubstring}"`
    );
    assert.ok(!msg.includes(code), `Message should not expose raw Prisma code ${code}`);
  }
});

test("maps network, database authentication, and credentials patterns cleanly across Error, string, and plain objects", () => {
  for (const raw of [
    "Can't reach database server at aws-0.pooler.supabase.com:6543",
    "connect ECONNREFUSED 127.0.0.1:5432",
    "getaddrinfo ENOTFOUND db.example.com",
    "request ETIMEDOUT",
    "TypeError: fetch failed",
    "NetworkError when attempting to fetch resource",
    "FAILED TO FETCH",
  ]) {
    const msg = getFriendlyErrorMessage(new Error(raw));
    assert.ok(msg.includes("falha de conexão"), `Unexpected message for "${raw}": ${msg}`);
    assert.ok(!msg.includes("ECONNREFUSED") && !msg.includes("ENOTFOUND"));
  }

  // A thrown error-shaped object (real runtime errors carry a stack) is still mapped.
  assert.ok(
    getFriendlyErrorMessage({ message: "Failed to fetch", stack: "Error: Failed to fetch" }).includes(
      "falha de conexão"
    )
  );

  // BUG-10: free-form text must never be mistaken for a network failure. A patient named
  // "Fetch Failed" or a validation message quoting "ECONNREFUSED" is not a connection error.
  for (const notNetwork of [
    { message: "Fetch Failed" },
    { message: "ECONNREFUSED" },
    "FAILED TO FETCH",
    { message: "Não foi possível salvar a evolução clínica agora." },
  ]) {
    const msg = getFriendlyErrorMessage(notNetwork, "Mensagem específica do contexto.");
    assert.equal(msg, "Mensagem específica do contexto.", `Falso positivo para ${JSON.stringify(notNetwork)}: ${msg}`);
  }

  for (const raw of [
    "password authentication failed for user postgres",
    "Tenant or user not found",
    "Authentication failed against database server",
  ]) {
    const msg = getFriendlyErrorMessage(new Error(raw));
    assert.ok(msg.includes("Não conseguimos concluir a operação agora"));
    assert.ok(!msg.toLowerCase().includes("postgres"));
  }

  // Auth.js exposes the failure as the error class NAME, not as a message string.
  assert.ok(
    getFriendlyErrorMessage({ name: "CredentialsSignin", message: "" }).includes(
      "E-mail ou senha incorretos"
    )
  );
  // A raw string identifier is no longer pattern-matched: only real errors and names are.
  assert.ok(
    getFriendlyErrorMessage("CREDENTIALSSIGNIN", "Falha ao entrar.").includes("Falha ao entrar.")
  );
});

test("falls back safely without leaking raw errors on unknown, non-string, or null inputs", () => {
  const defaultMsg = getFriendlyErrorMessage(null);
  assert.ok(defaultMsg.includes("Ops!"));

  const customFallback = "Mensagem personalizada de erro.";
  assert.equal(getFriendlyErrorMessage(null, customFallback), customFallback);
  assert.equal(getFriendlyErrorMessage(undefined, customFallback), customFallback);
  assert.equal(
    getFriendlyErrorMessage({ code: 500, message: 12345 }, customFallback),
    customFallback
  );

  const sanitized = getFriendlyErrorMessage(
    new Error("SELECT * FROM users WHERE passwordHash = 'secret'"),
    customFallback
  );
  assert.equal(sanitized, customFallback);
  assert.ok(!sanitized.includes("SELECT"));
});
