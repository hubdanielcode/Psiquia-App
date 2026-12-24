import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import {
  buildClinicalDocumentWhatsAppMessage,
  buildDefaultClinicalDocumentTemplate,
  createClinicalDocumentSchema,
  sendClinicalDocumentSchema,
} from "@/modules/clinical/domain/clinical-documents";
import {
  buildDocumentVerificationUrl,
  computeClinicalDocumentFingerprint,
  computeDocumentShareExpiry,
  computeSha256Hex,
  formatShortFingerprint,
  generateDocumentCode,
  generateDocumentShareToken,
  hashDocumentShareToken,
  normalizeDocumentCode,
  verifyPatientCpfLast4,
  verifySha256Match,
} from "@/modules/clinical/infrastructure/document-security";
import { buildQrCodePdfOps, generateQrMatrix } from "../src/lib/qr-code";
import { generateClinicalDocumentPdfBytes } from "@/modules/clinical/infrastructure/clinical-documents-pdf";
import { buildClinicalDocumentEmailContent } from "@/shared/notifications/email";
import { decryptClinicalText, encryptClinicalText } from "@/modules/clinical/infrastructure/clinical-crypto";
import { buildUTC3Date } from "@/shared/datetime/date-utils";

const VALID_UUID = "11111111-2222-4333-8444-555555555555";

test("createClinicalDocumentSchema validates DECLARATION, CERTIFICATE, and REFERRAL rules", () => {
  const validDeclaration = createClinicalDocumentSchema.safeParse({
    patientId: VALID_UUID,
    documentType: "DECLARATION",
    title: "Declaração de Comparecimento — 13/12/26",
    sessionDateIso: "2026-12-13",
    startTime: "14:00",
    endTime: "14:50",
    modality: "Online",
    body: "Declaro que Maria compareceu ao atendimento psicológico no período informado.",
  });
  assert.equal(validDeclaration.success, true);

  const invertedTimes = createClinicalDocumentSchema.safeParse({
    patientId: VALID_UUID,
    documentType: "DECLARATION",
    title: "Declaração com horário invertido",
    sessionDateIso: "2026-12-13",
    startTime: "15:00",
    endTime: "14:00",
    body: "Declaro que Maria compareceu ao atendimento psicológico.",
  });
  assert.equal(invertedTimes.success, false);

  const missingTimes = createClinicalDocumentSchema.safeParse({
    patientId: VALID_UUID,
    documentType: "DECLARATION",
    title: "Declaração sem horário",
    sessionDateIso: "2026-12-13",
    body: "Declaro que Maria compareceu ao atendimento psicológico.",
  });
  assert.equal(missingTimes.success, false);

  const certificateMissingPurpose = createClinicalDocumentSchema.safeParse({
    patientId: VALID_UUID,
    documentType: "CERTIFICATE",
    title: "Atestado Psicológico",
    sessionDateIso: "2026-12-13",
    body: "Atesto que o paciente encontra-se em acompanhamento psicológico.",
  });
  assert.equal(certificateMissingPurpose.success, false);

  const validCertificate = createClinicalDocumentSchema.safeParse({
    patientId: VALID_UUID,
    documentType: "CERTIFICATE",
    title: "Atestado Psicológico",
    sessionDateIso: "2026-12-13",
    purpose: "Justificativa junto ao empregador",
    daysOff: 3,
    cidCode: "f41.1",
    body: "Atesto que o paciente necessita de repouso temporário de suas atividades.",
  });
  assert.equal(validCertificate.success, true);
  if (validCertificate.success) {
    assert.equal(validCertificate.data.cidCode, "F41.1");
    assert.equal(validCertificate.data.daysOff, 3);
  }

  const referralMissingSpecialty = createClinicalDocumentSchema.safeParse({
    patientId: VALID_UUID,
    documentType: "REFERRAL",
    title: "Encaminhamento",
    sessionDateIso: "2026-12-13",
    body: "Encaminho o paciente para avaliação complementar especializada.",
  });
  assert.equal(referralMissingSpecialty.success, false);

  const validReferral = createClinicalDocumentSchema.safeParse({
    patientId: VALID_UUID,
    documentType: "REFERRAL",
    title: "Encaminhamento Psiquiátrico",
    sessionDateIso: "2026-12-13",
    recipientSpecialty: "Médico(a) Psiquiatra",
    body: "Encaminho o paciente para avaliação psiquiátrica conjunta.",
  });
  assert.equal(validReferral.success, true);

  const reportMissingSections = createClinicalDocumentSchema.safeParse({
    patientId: VALID_UUID,
    documentType: "REPORT",
    title: "Laudo Psicológico",
    sessionDateIso: "2026-12-13",
    purpose: "Avaliação psicológica solicitada.",
    body: "Análise clínica detalhada dos achados da avaliação psicológica.",
  });
  assert.equal(reportMissingSections.success, false);

  const validReport = createClinicalDocumentSchema.safeParse({
    patientId: VALID_UUID,
    documentType: "REPORT",
    title: "Laudo Psicológico — Avaliação",
    sessionDateIso: "2026-12-13",
    purpose: "Avaliação psicológica solicitada para compreensão emocional.",
    evaluationProcedure: "Entrevistas clínicas de anamnese e testes SATEPSI ao longo de 4 sessões.",
    body: "Durante a avaliação observou-se boa adesão e indicadores consistentes com o quadro.",
    conclusion: "Recomenda-se continuidade do acompanhamento psicoterapêutico semanal.",
  });
  assert.equal(validReport.success, true);
});

test("sendClinicalDocumentSchema validates allowed channels", () => {
  assert.equal(
    sendClinicalDocumentSchema.safeParse({ documentId: VALID_UUID, channel: "WHATSAPP_LINK" }).success,
    true,
  );
  assert.equal(
    sendClinicalDocumentSchema.safeParse({ documentId: VALID_UUID, channel: "EMAIL" }).success,
    true,
  );
  assert.equal(
    sendClinicalDocumentSchema.safeParse({ documentId: VALID_UUID, channel: "SMS" }).success,
    false,
  );
});

test("generateDocumentCode, share token hashing, expiry, and CPF last-4 verification", () => {
  const code = generateDocumentCode();
  assert.match(code, /^DOC-[0-9A-F]{8}$/);

  const { token, tokenHash } = generateDocumentShareToken();
  assert.ok(token.length >= 32);
  assert.equal(hashDocumentShareToken(token), tokenHash);
  assert.notEqual(hashDocumentShareToken(`${token}x`), tokenHash);

  const baseDate = buildUTC3Date(2026, 11, 13, 10, 0);
  const expires = computeDocumentShareExpiry(baseDate, 30);
  assert.equal(expires.getTime() - baseDate.getTime(), 30 * 24 * 60 * 60 * 1000);

  // Valid CPF on file
  assert.equal(verifyPatientCpfLast4("12345678901", "8901"), true);
  assert.equal(verifyPatientCpfLast4("123.456.789-01", "89-01"), true);
  assert.equal(verifyPatientCpfLast4("12345678901", "8902"), false);
  assert.equal(verifyPatientCpfLast4("12345678901", "890"), false);

  // No CPF on file -> fail closed (never bypass CPF gate)
  assert.equal(verifyPatientCpfLast4(null, ""), false);
  assert.equal(verifyPatientCpfLast4("123", "0123"), false);
});

test("generateClinicalDocumentPdfBytes generates valid PDF 1.4 for all 4 CFP document types including multi-page Laudo", () => {
  const sessionDate = buildUTC3Date(2026, 11, 13, 14, 0);
  const issuedAt = buildUTC3Date(2026, 11, 13, 15, 0);

  for (const docType of ["DECLARATION", "CERTIFICATE", "REFERRAL", "REPORT"] as const) {
    const pdf = generateClinicalDocumentPdfBytes({
      documentCode: "DOC-ABCD1234",
      documentType: docType,
      title: "Documento de Teste",
      professionalName: "Dra. Ana Paula Silva",
      professionalTitle: "Psicóloga Clínica",
      professionalRegistry: "CRP 06/123456",
      professionalCpf: "12345678901",
      cityState: "São Paulo - SP",
      patientName: "João Carlos",
      patientCpf: "98765432100",
      sessionDate,
      issuedAt,
      payload: {
        purpose: "Finalidade / demanda de teste",
        body:
          docType === "REPORT"
            ? Array.from({ length: 18 }, (_, i) => `Parágrafo ${i + 1}: análise detalhada dos aspectos cognitivos e emocionais avaliados nas sessões.`).join("\n\n")
            : "Texto clínico de validação do documento psicológico em conformidade com o CFP.",
        startTime: docType === "DECLARATION" ? "14:00" : null,
        endTime: docType === "DECLARATION" ? "14:50" : null,
        modality: docType === "DECLARATION" ? "Online" : null,
        recipientSpecialty: docType === "REFERRAL" ? "Médico Psiquiatra" : null,
        daysOff: docType === "CERTIFICATE" ? 2 : null,
        cidCode: docType === "CERTIFICATE" ? "F41.1" : null,
        companionName: null,
        evaluationProcedure: docType === "REPORT" ? "Entrevistas clínicas e aplicação de escalas validadas pelo SATEPSI." : null,
        conclusion: docType === "REPORT" ? "Conclui-se pela indicação de acompanhamento psicoterapêutico contínuo." : null,
      },
    });

    assert.ok(Buffer.isBuffer(pdf));
    const text = pdf.toString("latin1");
    assert.ok(text.startsWith("%PDF-1.4\n"));
    assert.ok(text.includes("%%EOF"));
    assert.ok(text.includes("DOC-ABCD1234"));
    assert.ok(text.includes("CRP 06/123456"));
    if (docType === "CERTIFICATE") {
      assert.ok(text.includes("F41.1"));
    }
    if (docType === "REPORT") {
      assert.ok(text.includes("LAUDO PSICOL"));
      assert.ok(text.includes("1. DESCRI"));
      assert.ok(text.includes("2. PROCEDIMENTO"));
      assert.ok(text.includes("3. AN"));
      assert.ok(text.includes("4. CONCLUS"));
      assert.ok(text.includes("/Count 2"));
    }
  }
});

test("WhatsApp and Email builders respect privacy and never leak clinical body text", () => {
  const issuedAt = buildUTC3Date(2026, 11, 13, 15, 0);
  const shareUrl = "https://psiquia.app/documents/tokensecreto1234567890";

  const standardMsg = buildClinicalDocumentWhatsAppMessage({
    patientName: "Maria Oliveira",
    documentType: "CERTIFICATE",
    documentCode: "DOC-11223344",
    shareUrl,
    professionalName: "Dra. Ana",
    issuedAt,
    neutralCopy: false,
  });
  assert.ok(standardMsg.includes("Atestado Psicológico"));
  assert.ok(standardMsg.includes(shareUrl));

  const neutralMsg = buildClinicalDocumentWhatsAppMessage({
    patientName: "Maria Oliveira",
    documentType: "CERTIFICATE",
    documentCode: "DOC-11223344",
    shareUrl,
    professionalName: "Dra. Ana",
    issuedAt,
    neutralCopy: true,
  });
  assert.equal(neutralMsg.includes("Psicológico"), false);
  assert.ok(neutralMsg.includes(shareUrl));

  const email = buildClinicalDocumentEmailContent({
    to: "maria@example.com",
    patientName: "Maria <Oliveira>",
    professionalName: "Dra. Ana",
    professionalRegistry: "CRP 06/123456",
    documentTypeLabel: "Declaração de Comparecimento",
    documentCode: "DOC-11223344",
    shareUrl,
    requiresCpfCheck: true,
  });
  assert.ok(email.subject.includes("DOC-11223344"));
  assert.ok(email.html.includes("Acessar e baixar PDF"));
  assert.equal(email.html.includes("<Oliveira>"), false);
  assert.ok(email.text.includes("4 últimos dígitos"));

  const tpl = buildDefaultClinicalDocumentTemplate({
    documentType: "DECLARATION",
    patientName: "Maria Oliveira",
    sessionDateLabel: "13/12/26",
    startTime: "14:00",
    endTime: "14:50",
    modality: "Online",
  });
  assert.ok(tpl.body.includes("14:00"));
  assert.ok(tpl.body.includes("14:50"));
});

test("clinical document payload encrypts and decrypts with isolated AAD", () => {
  const keyHex = crypto.randomBytes(32).toString("hex");
  const aad = "clinical-doc:user-1:patient-1";
  const serialized = JSON.stringify({ purpose: "Teste", body: "Conteúdo sigiloso CFP" });

  const encrypted = encryptClinicalText(serialized, aad, keyHex);
  assert.notEqual(encrypted.encryptedContent, serialized);

  const decrypted = decryptClinicalText(encrypted, aad, keyHex);
  assert.equal(decrypted, serialized);

  assert.throws(() => decryptClinicalText(encrypted, "clinical-doc:user-1:patient-2", keyHex));
});

test("QR Code encoder generates valid ISO/IEC 18004 matrix and vector PDF ops", () => {
  const url = "https://psiquia.com.br/validar/DOC-8F4A2C1D";
  const qr = generateQrMatrix(url);

  assert.ok(qr.version >= 3 && qr.version <= 8);
  assert.equal(qr.size, qr.version * 4 + 17);
  assert.equal(qr.modules.length, qr.size);
  assert.equal(qr.modules[0].length, qr.size);

  // Top-left finder pattern outer border & center 3x3 are dark
  assert.equal(qr.modules[0][0], true);
  assert.equal(qr.modules[0][6], true);
  assert.equal(qr.modules[3][3], true);
  assert.equal(qr.modules[1][1], false);

  const ops = buildQrCodePdfOps(url, 54, 72, 62);
  assert.ok(ops.length > 50);
  assert.ok(ops.some((op) => op.endsWith("re f")));
});

test("clinical document authenticity helpers normalize codes, embed QR seal, and verify deterministic PDF SHA-256", () => {
  assert.equal(normalizeDocumentCode("doc-8f4a2c1d"), "DOC-8F4A2C1D");
  assert.equal(normalizeDocumentCode("  8f4a2c1d "), "DOC-8F4A2C1D");
  assert.equal(normalizeDocumentCode("DOC-ZZZZ9999"), null);
  assert.equal(normalizeDocumentCode("DOC-123"), null);

  const verificationUrl = buildDocumentVerificationUrl("DOC-8F4A2C1D", "https://psiquia.com.br/");
  assert.equal(verificationUrl, "https://psiquia.com.br/validar/DOC-8F4A2C1D");

  const sessionDate = buildUTC3Date(2026, 11, 13, 14, 0);
  const issuedAt = buildUTC3Date(2026, 11, 13, 15, 0);
  const baseInput = {
    documentCode: "DOC-8F4A2C1D",
    documentType: "DECLARATION" as const,
    title: "Declaração de Comparecimento",
    professionalName: "Dra. Ana Paula Silva",
    professionalTitle: "Psicóloga Clínica",
    professionalRegistry: "CRP 06/123456",
    professionalCpf: "12345678901",
    cityState: "São Paulo - SP",
    patientName: "João Carlos",
    patientCpf: "98765432100",
    sessionDate,
    issuedAt,
    payload: {
      purpose: "Comprovação de comparecimento",
      body: "Declaro que o paciente compareceu à sessão psicológica.",
      startTime: "14:00",
      endTime: "14:50",
      modality: "Online" as const,
      recipientSpecialty: null,
      daysOff: null,
      cidCode: null,
      companionName: null,
      evaluationProcedure: null,
      conclusion: null,
    },
  };

  const fp1 = computeClinicalDocumentFingerprint(baseInput);
  const fp2 = computeClinicalDocumentFingerprint(baseInput);
  assert.equal(fp1, fp2);
  assert.equal(fp1.length, 64);

  const shortFp = formatShortFingerprint(fp1);
  assert.match(shortFp, /^[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}$/);

  const pdfA = generateClinicalDocumentPdfBytes({
    ...baseInput,
    verificationUrl,
    authenticityFingerprint: shortFp,
  });
  const pdfB = generateClinicalDocumentPdfBytes({
    ...baseInput,
    verificationUrl,
    authenticityFingerprint: shortFp,
  });

  const hashA = computeSha256Hex(pdfA);
  const hashB = computeSha256Hex(pdfB);
  assert.equal(verifySha256Match(hashA, hashB), true);
  assert.equal(verifySha256Match(hashA, "0".repeat(64)), false);
  assert.equal(verifySha256Match(hashA, "not-a-hash"), false);

  const text = pdfA.toString("latin1");
  assert.ok(text.includes("SELO DE AUTENTICIDADE DIGITAL"));
  assert.ok(text.includes(shortFp));
  assert.ok(text.includes("psiquia.com.br/validar/DOC-8F4A2C1D"));
});
