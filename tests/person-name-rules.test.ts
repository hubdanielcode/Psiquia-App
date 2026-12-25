import assert from "node:assert/strict";
import test from "node:test";
import { evaluateCrpAiCheckResult } from "../src/modules/directory/domain/crp-validation";
import { isValidFullName } from "../src/shared/validation/masks-and-regex";

test("full name rejects professional titles", () => {
  for (const name of ["Dr. Fulano", "Dra Ana Silva", "Psi Camila Souza", "Msc João Lima", "Me. João Lima", "João Lima PhD"]) {
    assert.equal(isValidFullName(name), false, name);
  }
  for (const name of ["Camila Souza", "Psiana Souza", "Drauzio Varella", "Maria Mestre"]) {
    assert.equal(isValidFullName(name), true, name);
  }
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
