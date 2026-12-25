import assert from "node:assert/strict";
import test from "node:test";
import { evaluateCrpAiCheckResult } from "../src/modules/directory/domain/crp-validation";
import {
  formatGreetingFirstName,
  isValidFullName,
  sanitizeOAuthPersonName,
} from "../src/shared/validation/masks-and-regex";

test("full name rejects professional titles", () => {
  for (const name of ["Dr. Fulano", "Dra Ana Silva", "Psi Camila Souza", "Msc João Lima", "Me. João Lima", "João Lima PhD"]) {
    assert.equal(isValidFullName(name), false, name);
  }
  for (const name of ["Camila Souza", "Psiana Souza", "Drauzio Varella", "Maria Mestre"]) {
    assert.equal(isValidFullName(name), true, name);
  }
});

test("OAuth name sanitization strips titles and symbols without blocking sign-in", () => {
  assert.equal(sanitizeOAuthPersonName("Dr. Fulano Silva"), "Fulano Silva");
  assert.equal(sanitizeOAuthPersonName("Prof. Dra. Ana Souza PhD"), "Ana Souza");
  assert.equal(sanitizeOAuthPersonName("Psi Camila Souza 😀"), "Camila Souza");
  assert.equal(sanitizeOAuthPersonName("Drauzio Varella"), "Drauzio Varella");
  assert.equal(sanitizeOAuthPersonName("😀🔥"), null);
  assert.equal(sanitizeOAuthPersonName(null), null);
});

test("greeting first name strips any residual titles without breaking normal names", () => {
  assert.equal(formatGreetingFirstName("Dr. Fulano Silva"), "Fulano");
  assert.equal(formatGreetingFirstName("Psi Camila Souza"), "Camila");
  assert.equal(formatGreetingFirstName("João PhD"), "João");
  assert.equal(formatGreetingFirstName("Drauzio Varella"), "Drauzio");
  assert.equal(formatGreetingFirstName(""), "Profissional");
});

test("account name must be contained in the document name", () => {
  const run = (accountName: string, extractedName: string | null) =>
    evaluateCrpAiCheckResult(
      {
        isOfficialCrpDocument: true,
        isOfficialIdentityDocument: null,
        extractedCrpCode: "03/12345",
        extractedName,
        extractedIdentityName: null,
        confidence: "high",
        notes: "",
      },
      "03/12345",
      accountName,
    ).status;

  assert.equal(run("Camila Souza", "Camila Maria de Souza"), "MATCH");
  assert.equal(run("Camila Souza", "Ana Souza"), "MISMATCH");
  assert.equal(run("Neuropsi Camila Souza", "Camila Souza"), "MISMATCH");
  assert.equal(run("Camila Souza", null), "UNREADABLE");
});
