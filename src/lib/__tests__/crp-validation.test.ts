import test from "node:test";
import assert from "node:assert/strict";
import {
  canPublishToDirectory,
  crpReviewDecisionSchema,
  crpSubmissionSchema,
  evaluateCrpAiCheckResult,
  formatCrpAiCheckStatusLabel,
  formatCrpRegistryLabel,
  formatCrpVerificationStatusLabel,
  isValidCrpCode,
  normalizeCrpCode,
  sanitizeCrpDocumentFileName,
  validateCrpDocumentDataUrl,
} from "../crp-validation";
import { isAdminEmail, parseAdminEmails } from "../admin-auth";

const VALID_PNG_DATA_URL =
  "data:image/png;base64," +
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d]).toString("base64");

const VALID_JPEG_DATA_URL =
  "data:image/jpeg;base64," +
  Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46]).toString("base64");

const VALID_WEBP_DATA_URL =
  "data:image/webp;base64," +
  Buffer.from("RIFF\x24\x00\x00\x00WEBPVP8 ", "latin1").toString("base64");

const VALID_PDF_DATA_URL =
  "data:application/pdf;base64," +
  Buffer.from("%PDF-1.7\n1 0 obj\n<<>>\nendobj\n", "utf8").toString("base64");

test("normalizeCrpCode and isValidCrpCode accept valid Brazilian CRP codes and reject invalid ones", () => {
  assert.equal(normalizeCrpCode("06/123456"), "06/123456");
  assert.equal(normalizeCrpCode("CRP 6/12345"), "06/12345");
  assert.equal(normalizeCrpCode("crp-03-98765"), "03/98765");
  assert.equal(normalizeCrpCode("24/4321"), "24/4321");
  assert.equal(isValidCrpCode("01/54321"), true);
  assert.equal(formatCrpRegistryLabel("6/12345"), "CRP 06/12345");

  // Out-of-range regions (only 01..24 exist in Brazil)
  assert.equal(normalizeCrpCode("00/12345"), null);
  assert.equal(normalizeCrpCode("25/12345"), null);
  assert.equal(normalizeCrpCode("99/12345"), null);

  // Repeated/fake registration digits or wrong length
  assert.equal(normalizeCrpCode("06/00000"), null);
  assert.equal(normalizeCrpCode("06/111111"), null);
  assert.equal(normalizeCrpCode("06/123"), null);
  assert.equal(normalizeCrpCode("06/1234567"), null);
  assert.equal(normalizeCrpCode("CRM 12345"), null);
  assert.equal(normalizeCrpCode(""), null);
});

test("validateCrpDocumentDataUrl accepts valid PNG, JPEG, WebP, and PDF magic bytes", () => {
  const png = validateCrpDocumentDataUrl(VALID_PNG_DATA_URL);
  assert.equal(png.valid, true);
  if (png.valid) assert.equal(png.mimeType, "image/png");

  const jpeg = validateCrpDocumentDataUrl(VALID_JPEG_DATA_URL);
  assert.equal(jpeg.valid, true);
  if (jpeg.valid) assert.equal(jpeg.mimeType, "image/jpeg");

  const webp = validateCrpDocumentDataUrl(VALID_WEBP_DATA_URL);
  assert.equal(webp.valid, true);
  if (webp.valid) assert.equal(webp.mimeType, "image/webp");

  const pdf = validateCrpDocumentDataUrl(VALID_PDF_DATA_URL);
  assert.equal(pdf.valid, true);
  if (pdf.valid) assert.equal(pdf.mimeType, "application/pdf");
});

test("validateCrpDocumentDataUrl blocks SVG/HTML payloads, spoofed MIME types, and oversized files", () => {
  const svg = "data:image/svg+xml;base64," + Buffer.from("<svg onload=alert(1)/>").toString("base64");
  assert.equal(validateCrpDocumentDataUrl(svg).valid, false);

  // HTML disguised as PNG
  const spoofedPng = "data:image/png;base64," + Buffer.from("<html><script>alert(1)</script></html>").toString("base64");
  assert.equal(validateCrpDocumentDataUrl(spoofedPng).valid, false);

  // Plain text disguised as PDF
  const spoofedPdf = "data:application/pdf;base64," + Buffer.from("not a pdf file").toString("base64");
  assert.equal(validateCrpDocumentDataUrl(spoofedPdf).valid, false);

  // Empty
  assert.equal(validateCrpDocumentDataUrl("").valid, false);
  assert.equal(validateCrpDocumentDataUrl(null).valid, false);

  // Oversized (> 2 MB)
  const oversized = "data:application/pdf;base64," + Buffer.from("%PDF-1.7" + "A".repeat(2_100_000)).toString("base64");
  assert.equal(validateCrpDocumentDataUrl(oversized).valid, false);
});

test("canPublishToDirectory enforces booking, valid CRP code, attached document, and admin VERIFIED status", () => {
  assert.equal(
    canPublishToDirectory({
      bookingEnabled: false,
      bookingSlug: null,
      crpCode: "06/123456",
      hasCrpDocument: true,
      crpVerificationStatus: "VERIFIED",
    }).allowed,
    false
  );

  assert.equal(
    canPublishToDirectory({
      bookingEnabled: true,
      bookingSlug: "dra-ana-silva",
      crpCode: null,
      hasCrpDocument: true,
      crpVerificationStatus: "VERIFIED",
    }).allowed,
    false
  );

  // Admin-approved VERIFIED profiles can publish even when verified directly via CFP without a file attachment
  assert.equal(
    canPublishToDirectory({
      bookingEnabled: true,
      bookingSlug: "dra-ana-silva",
      crpCode: "06/123456",
      hasCrpDocument: false,
      crpVerificationStatus: "VERIFIED",
    }).allowed,
    true
  );

  assert.equal(
    canPublishToDirectory({
      bookingEnabled: true,
      bookingSlug: "dra-ana-silva",
      crpCode: "06/123456",
      hasCrpDocument: true,
      crpVerificationStatus: "REJECTED",
    }).allowed,
    false
  );

  // SUBMITTED (pending review) must NOT be allowed to publish publicly
  assert.equal(
    canPublishToDirectory({
      bookingEnabled: true,
      bookingSlug: "dra-ana-silva",
      crpCode: "06/123456",
      hasCrpDocument: true,
      crpVerificationStatus: "SUBMITTED",
    }).allowed,
    false
  );

  // Only admin-approved VERIFIED profiles can publish
  assert.equal(
    canPublishToDirectory({
      bookingEnabled: true,
      bookingSlug: "dra-ana-silva",
      crpCode: "06/123456",
      hasCrpDocument: true,
      crpVerificationStatus: "VERIFIED",
    }).allowed,
    true
  );
});

test("evaluateCrpAiCheckResult flags non-official docs, CRP mismatches, name mismatches, and unreadable docs", () => {
  const match = evaluateCrpAiCheckResult(
    {
      isOfficialCrpDocument: true,
      extractedCrpCode: "CRP 06/123456",
      extractedName: "Ana Paula Silva",
      confidence: "high",
      notes: "Carteira oficial legível.",
    },
    "06/123456",
    "Dra. Ana Silva"
  );
  assert.equal(match.status, "MATCH");

  const fakeDoc = evaluateCrpAiCheckResult(
    {
      isOfficialCrpDocument: false,
      extractedCrpCode: null,
      extractedName: null,
      confidence: "high",
      notes: "Foto de paisagem.",
    },
    "06/123456",
    "Ana Silva"
  );
  assert.equal(fakeDoc.status, "MISMATCH");

  const wrongCrp = evaluateCrpAiCheckResult(
    {
      isOfficialCrpDocument: true,
      extractedCrpCode: "06/654321",
      extractedName: "Ana Silva",
      confidence: "high",
      notes: "",
    },
    "06/123456",
    "Ana Silva"
  );
  assert.equal(wrongCrp.status, "MISMATCH");

  const wrongName = evaluateCrpAiCheckResult(
    {
      isOfficialCrpDocument: true,
      extractedCrpCode: "06/123456",
      extractedName: "Carlos Eduardo Mendes",
      confidence: "high",
      notes: "",
    },
    "06/123456",
    "Ana Silva"
  );
  assert.equal(wrongName.status, "MISMATCH");

  const blurry = evaluateCrpAiCheckResult(
    {
      isOfficialCrpDocument: true,
      extractedCrpCode: null,
      extractedName: "Ana Silva",
      confidence: "low",
      notes: "Imagem borrada.",
    },
    "06/123456",
    "Ana Silva"
  );
  assert.equal(blurry.status, "UNREADABLE");
});

test("crpReviewDecisionSchema and admin-auth enforce fail-closed rules", () => {
  const validId = "11111111-1111-4111-8111-111111111111";
  assert.equal(
    crpReviewDecisionSchema.safeParse({ configId: validId, decision: "VERIFIED" }).success,
    true
  );
  assert.equal(
    crpReviewDecisionSchema.safeParse({ configId: validId, decision: "REJECTED", rejectionReason: "" }).success,
    false
  );
  assert.equal(
    crpReviewDecisionSchema.safeParse({
      configId: validId,
      decision: "REJECTED",
      rejectionReason: "Documento ilegível, envie nova foto.",
    }).success,
    true
  );

  // Admin auth fails closed when ADMIN_EMAILS is empty
  assert.equal(parseAdminEmails("").size, 0);
  assert.equal(isAdminEmail("admin@example.test", ""), false);
  assert.equal(isAdminEmail("admin@example.test", null), false);
  assert.equal(isAdminEmail("ADMIN@example.test", " owner@example.test , admin@example.test "), true);
  assert.equal(isAdminEmail("other@example.test", "owner@example.test"), false);
  assert.equal(formatCrpAiCheckStatusLabel("MATCH"), "IA: Compatível");
  assert.equal(formatCrpAiCheckStatusLabel("MISMATCH"), "IA: Divergência detectada");
});

test("crpSubmissionSchema, sanitizeCrpDocumentFileName, and status labels work cleanly", () => {
  const parsed = crpSubmissionSchema.safeParse({
    crpCode: "CRP 03/45678",
    documentDataUrl: VALID_PDF_DATA_URL,
    documentName: "carteira-crp.pdf",
  });
  assert.equal(parsed.success, true);
  if (parsed.success) {
    assert.equal(parsed.data.crpCode, "03/45678");
  }

  assert.equal(
    crpSubmissionSchema.safeParse({ crpCode: "99/12345" }).success,
    false
  );

  assert.equal(
    sanitizeCrpDocumentFileName("C:\\Users\\fake\\carteira_crp.pdf"),
    "carteira_crp.pdf"
  );
  assert.equal(formatCrpVerificationStatusLabel("VERIFIED"), "CRP verificado");
  assert.equal(formatCrpVerificationStatusLabel("SUBMITTED"), "CRP em análise");
  assert.equal(formatCrpVerificationStatusLabel("UNSUBMITTED"), "CRP pendente");
});
