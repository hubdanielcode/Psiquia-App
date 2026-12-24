import test from "node:test";
import assert from "node:assert/strict";
import { prisma } from "@/shared/database/prisma";

async function openSharedDocument(overrides: Record<string, unknown>): Promise<number> {
  const { CLINICAL_DOCUMENT_TYPE_META } = await import("@/modules/clinical/domain/clinical-documents");
  const doc = {
    id: "d1", userId: "u1", documentCode: "ABC123", title: "Atestado", status: "ISSUED",
    documentType: Object.keys(CLINICAL_DOCUMENT_TYPE_META)[0], revokedAt: null, shareExpiresAt: null,
    sessionDate: new Date(), issuedAt: new Date(),
    user: { name: "Psi", email: "psi@example.test", cpf: null },
    patient: { name: "Paciente", cpf: "52998224725", email: null },
    ...overrides,
  };
  Object.defineProperty(prisma, "clinicalDocument", { value: { findUnique: async () => doc }, configurable: true });
  Object.defineProperty(prisma, "clinicScheduleConfig", { value: { findUnique: async () => null }, configurable: true });

  const { POST } = await import("@/app/api/public/documents/[token]/route");
  const request = new Request("https://localhost/api/public/documents/x", {
    method: "POST",
    body: JSON.stringify({ cpfLast4: "4725" }),
  });
  const response = await POST(request, { params: Promise.resolve({ token: "t".repeat(40) }) });
  return response.status;
}

test("active shared document opens with the right CPF digits", async () => {
  assert.equal(await openSharedDocument({}), 200);
});

test("revoked status blocks the public link", async () => {
  assert.equal(await openSharedDocument({ status: "REVOKED" }), 404);
});

test("revocation date blocks the public link", async () => {
  assert.equal(await openSharedDocument({ revokedAt: new Date() }), 404);
});
