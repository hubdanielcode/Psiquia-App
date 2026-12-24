import test from "node:test";
import assert from "node:assert/strict";
import Module from "node:module";

let mockedSession: { user?: { id?: string; email?: string; name?: string } } | null = null;

const origLoad = (
  Module as unknown as {
    _load: (request: string, parent: unknown, isMain: boolean) => unknown;
  }
)._load;
(
  Module as unknown as {
    _load: (request: string, parent: unknown, isMain: boolean) => unknown;
  }
)._load = function patchedLoad(request: string, parent: unknown, isMain: boolean) {
  if (request === "next/headers") {
    return {
      headers: async () => new Headers({ "x-forwarded-for": "127.0.0.1" }),
      cookies: async () => ({ get: () => undefined }),
    };
  }
  if (request === "next/cache") {
    return {
      revalidatePath: () => {},
    };
  }
  if (request === "next/navigation") {
    return {
      redirect: (url: string) => {
        throw new Error(`NEXT_REDIRECT:${url}`);
      },
    };
  }
  if (request === "server-only") {
    return {};
  }
  if (request === "react") {
    const actualReact = origLoad.call(this, request, parent, isMain) as Record<string, unknown>;
    return {
      ...actualReact,
      cache: <T extends (...args: never[]) => unknown>(fn: T) => fn,
    };
  }
  if (request === "@/auth" || request.endsWith("/auth") || request.endsWith("\\auth")) {
    return {
      auth: async () => mockedSession,
      signIn: async () => "",
      signOut: async () => {},
      isGoogleAuthConfigured: () => false,
    };
  }
  return origLoad.call(this, request, parent, isMain);
};

import { prisma } from "@/shared/database/prisma";
import { encryptClinicalText } from "@/modules/clinical/infrastructure/clinical-crypto";
import type { ClinicalDocumentPayload } from "@/modules/clinical/domain/clinical-documents";

const clinicalDocumentsActionsPromise = import("../src/actions/clinical-documents");

const CURRENT_CRYPTO_KEY = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
const ROTATED_OLD_KEY = "fedcba9876543210fedcba9876543210fedcba9876543210fedcba9876543210";

const OWNER_USER_ID = "00000000-0000-4000-8000-00000000aa01";
const OTHER_USER_ID = "00000000-0000-4000-8000-00000000aa02";
const PATIENT_ID = "00000000-0000-4000-8000-00000000bb01";

interface MockClinicalDocRow {
  id: string;
  userId: string;
  patientId: string;
  appointmentId: string | null;
  documentType: string;
  documentCode: string;
  status: string;
  title: string;
  sessionDate: Date;
  issuedAt: Date;
  sentAt: Date | null;
  revokedAt: Date | null;
  shareExpiresAt: Date | null;
  encryptedPayload: string;
  iv: string;
  authTag: string;
  deliveryLogs: Array<{
    id: string;
    channel: string;
    recipient: string;
    status: string;
    created_at: Date;
  }>;
}

function makePayload(body: string): ClinicalDocumentPayload {
  return {
    purpose: "Finalidade clínica",
    body,
    startTime: "14:00",
    endTime: "14:50",
    modality: "Online",
    recipientSpecialty: null,
    daysOff: null,
    cidCode: null,
    companionName: null,
    evaluationProcedure: null,
    conclusion: null,
  };
}

function makeEncryptedRow(params: {
  id: string;
  documentCode: string;
  title: string;
  rawJson: string;
  keyHex: string;
  corruptAuthTag?: boolean;
}): MockClinicalDocRow {
  const aad = `clinical-doc:${OWNER_USER_ID}:${PATIENT_ID}`;
  const encrypted = encryptClinicalText(params.rawJson, aad, params.keyHex);
  const now = new Date("2026-12-20T15:00:00.000Z");

  return {
    id: params.id,
    userId: OWNER_USER_ID,
    patientId: PATIENT_ID,
    appointmentId: null,
    documentType: "DECLARATION",
    documentCode: params.documentCode,
    status: "ISSUED",
    title: params.title,
    sessionDate: now,
    issuedAt: now,
    sentAt: null,
    revokedAt: null,
    shareExpiresAt: null,
    encryptedPayload: encrypted.encryptedContent,
    iv: encrypted.iv,
    authTag: params.corruptAuthTag ? "AAAAAAAAAAAAAAAAAAAAAA==" : encrypted.authTag,
    deliveryLogs: [],
  };
}

async function withMockedPrisma(
  rows: MockClinicalDocRow[],
  fn: (stats: { clinicalDocFindManyCalls: number }) => Promise<void>,
) {
  const prismaMutable = prisma as unknown as Record<string, Record<string, unknown>>;
  const origUserFindUnique = prismaMutable.user.findUnique;
  const origSubFindUnique = prismaMutable.subscription.findUnique;
  const origPatientFindFirst = prismaMutable.patient.findFirst;
  const origDocFindMany = prismaMutable.clinicalDocument.findMany;

  const origKey = process.env.CLINICAL_NOTES_ENCRYPTION_KEY;
  process.env.CLINICAL_NOTES_ENCRYPTION_KEY = CURRENT_CRYPTO_KEY;

  const stats = { clinicalDocFindManyCalls: 0 };

  prismaMutable.user.findUnique = async ({ where }: { where: { id?: string } }) => {
    if (where.id === OWNER_USER_ID || where.id === OTHER_USER_ID) {
      return {
        id: where.id,
        name: where.id === OWNER_USER_ID ? "Dra. Titular" : "Dr. Outro",
        email: where.id === OWNER_USER_ID ? "owner@psiquia.test" : "other@psiquia.test",
        image: null,
        role: "PROFESSIONAL",
        scheduleConfig: {
          crpCode: "06/123456",
          professionalRegistry: "CRP 06/123456",
          crpVerificationStatus: "VERIFIED",
        },
      };
    }
    return null;
  };

  prismaMutable.subscription.findUnique = async ({ where }: { where: { userId?: string } }) => {
    if (where.userId === OWNER_USER_ID || where.userId === OTHER_USER_ID) {
      return {
        plan: "PRO",
        status: "ACTIVE",
        currentPeriodEnd: new Date(Date.now() + 86_400_000),
      };
    }
    return null;
  };

  prismaMutable.patient.findFirst = async ({
    where,
  }: {
    where: { id?: string; userId?: string };
  }) => {
    if (where.id === PATIENT_ID && where.userId === OWNER_USER_ID) {
      return { id: PATIENT_ID };
    }
    return null;
  };

  prismaMutable.clinicalDocument.findMany = async ({
    where,
  }: {
    where: { userId?: string; patientId?: string };
  }) => {
    stats.clinicalDocFindManyCalls += 1;
    return rows.filter((r) => r.userId === where.userId && r.patientId === where.patientId);
  };

  try {
    await fn(stats);
  } finally {
    prismaMutable.user.findUnique = origUserFindUnique;
    prismaMutable.subscription.findUnique = origSubFindUnique;
    prismaMutable.patient.findFirst = origPatientFindFirst;
    prismaMutable.clinicalDocument.findMany = origDocFindMany;
    if (origKey === undefined) {
      delete process.env.CLINICAL_NOTES_ENCRYPTION_KEY;
    } else {
      process.env.CLINICAL_NOTES_ENCRYPTION_KEY = origKey;
    }
    mockedSession = null;
  }
}

test("QA-11: documento corrompido entre válidos não derruba a lista e não vaza dados no log", async () => {
  const validBefore = makeEncryptedRow({
    id: "doc-valid-1",
    documentCode: "DOC-001",
    title: "Declaração válida 1",
    rawJson: JSON.stringify(makePayload("Conteúdo sigiloso da sessão 1")),
    keyHex: CURRENT_CRYPTO_KEY,
  });

  const corruptedMiddle = makeEncryptedRow({
    id: "doc-corrupted-2",
    documentCode: "DOC-002",
    title: "Declaração com chave antiga",
    rawJson: JSON.stringify(makePayload("Segredo clínico do paciente Maria Silva")),
    keyHex: ROTATED_OLD_KEY,
    corruptAuthTag: true,
  });

  const invalidJsonRow = makeEncryptedRow({
    id: "doc-badjson-3",
    documentCode: "DOC-003",
    title: "Declaração com JSON quebrado",
    rawJson: "{conteudo-json-corrompido-Maria-Silva",
    keyHex: CURRENT_CRYPTO_KEY,
  });

  const validAfter = makeEncryptedRow({
    id: "doc-valid-4",
    documentCode: "DOC-004",
    title: "Declaração válida 2",
    rawJson: JSON.stringify(makePayload("Conteúdo sigiloso da sessão 2")),
    keyHex: CURRENT_CRYPTO_KEY,
  });

  const loggedLines: string[] = [];
  const origConsoleError = console.error;
  console.error = (...args: unknown[]) => {
    loggedLines.push(args.map((a) => (typeof a === "string" ? a : JSON.stringify(a))).join(" "));
  };

  try {
    await withMockedPrisma([validBefore, corruptedMiddle, invalidJsonRow, validAfter], async () => {
      mockedSession = { user: { id: OWNER_USER_ID, email: "owner@psiquia.test" } };
      const { listClinicalDocumentsForPatientAction } = await clinicalDocumentsActionsPromise;

      const res = await listClinicalDocumentsForPatientAction(PATIENT_ID);

      assert.equal(res.success, true, `esperava sucesso parcial, recebeu: ${res.message}`);
      assert.ok(res.data, "res.data deve existir");
      assert.equal(res.data.documents.length, 4);

      const [d1, d2, d3, d4] = res.data.documents;

      // Válidos continuam carregando normalmente
      assert.equal(d1.id, "doc-valid-1");
      assert.equal(d1.decryptionFailed, undefined);
      assert.equal(d1.payload?.body, "Conteúdo sigiloso da sessão 1");

      assert.equal(d4.id, "doc-valid-4");
      assert.equal(d4.decryptionFailed, undefined);
      assert.equal(d4.payload?.body, "Conteúdo sigiloso da sessão 2");

      // Corrompidos vêm sinalizados e com payload nulo, preservando metadados
      assert.equal(d2.id, "doc-corrupted-2");
      assert.equal(d2.documentCode, "DOC-002");
      assert.equal(d2.decryptionFailed, true);
      assert.equal(d2.payload, null);

      assert.equal(d3.id, "doc-badjson-3");
      assert.equal(d3.documentCode, "DOC-003");
      assert.equal(d3.decryptionFailed, true);
      assert.equal(d3.payload, null);

      // Log seguro: registrou falha, mas sem dados do paciente nem conteúdo
      assert.ok(loggedLines.length >= 2, "deve registrar erro seguro para cada documento corrompido");
      const allLogs = loggedLines.join("\n");
      assert.equal(allLogs.includes(PATIENT_ID), false, "log não pode conter ID do paciente");
      assert.equal(allLogs.includes("Maria Silva"), false, "log não pode conter nome do paciente");
      assert.equal(allLogs.includes("Segredo clínico"), false, "log não pode conter conteúdo do documento");
      assert.equal(allLogs.includes("conteudo-json-corrompido"), false, "log não pode conter payload quebrado");
    });
  } finally {
    console.error = origConsoleError;
  }
});

test("QA-11: outra conta continua negada ao listar documentos de paciente de terceiros", async () => {
  const validDoc = makeEncryptedRow({
    id: "doc-owner-only",
    documentCode: "DOC-999",
    title: "Declaração privada",
    rawJson: JSON.stringify(makePayload("Conteúdo exclusivo do profissional titular")),
    keyHex: CURRENT_CRYPTO_KEY,
  });

  await withMockedPrisma([validDoc], async (stats) => {
    mockedSession = { user: { id: OTHER_USER_ID, email: "other@psiquia.test" } };
    const { listClinicalDocumentsForPatientAction } = await clinicalDocumentsActionsPromise;

    const res = await listClinicalDocumentsForPatientAction(PATIENT_ID);

    assert.equal(res.success, false);
    assert.equal(res.message, "Paciente não encontrado.");
    assert.equal(res.data, undefined);
    assert.equal(stats.clinicalDocFindManyCalls, 0);
  });
});
