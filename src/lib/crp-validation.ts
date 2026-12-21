import { z } from "zod";

export const CRP_VERIFICATION_STATUSES = [
  "UNSUBMITTED",
  "SUBMITTED",
  "VERIFIED",
  "REJECTED",
] as const;

export type CrpVerificationStatus = (typeof CRP_VERIFICATION_STATUSES)[number];

export const ALLOWED_CRP_DOCUMENT_MIME_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "application/pdf",
] as const;

export type CrpDocumentMimeType =
  (typeof ALLOWED_CRP_DOCUMENT_MIME_TYPES)[number];

export const MAX_CRP_DOCUMENT_BYTES = 2 * 1024 * 1024;
export const MAX_CRP_DOCUMENT_DATA_URL_LENGTH = 2_900_000;
export const MAX_CRP_DOCUMENT_NAME_LENGTH = 120;

const MIN_CRP_REGION = 1;
const MAX_CRP_REGION = 24;
const CRP_PATTERN = /^(?:CRP[\s-]*)?(\d{1,2})\s*[\/\-]\s*(\d{4,6})$/i;
const REPEATED_DIGITS_PATTERN = /^(\d)\1+$/;
const DATA_URL_PATTERN =
  /^data:(image\/(?:jpeg|png|webp)|application\/pdf);base64,([A-Za-z0-9+/=]+)$/;

/**
 * Normalizes a Brazilian CRP (Conselho Regional de Psicologia) code into canonical `XX/NNNNN` format.
 * Accepts prefixes like `CRP`, region numbers `01` through `24`, and 4 to 6 non-trivial registration digits.
 *
 * @param raw - Raw CRP code entered by the psychologist.
 * @returns Canonical `XX/NNNNN` string (e.g. `"06/123456"`), or `null` when invalid.
 */
export function normalizeCrpCode(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim().replace(/\s+/g, " ");
  const match = CRP_PATTERN.exec(trimmed);
  if (!match) return null;

  const regionNum = Number(match[1]);
  const registrationDigits = match[2];

  if (
    !Number.isInteger(regionNum) ||
    regionNum < MIN_CRP_REGION ||
    regionNum > MAX_CRP_REGION
  ) {
    return null;
  }

  if (REPEATED_DIGITS_PATTERN.test(registrationDigits)) {
    return null;
  }

  const paddedRegion = String(regionNum).padStart(2, "0");
  return `${paddedRegion}/${registrationDigits}`;
}

/**
 * Checks whether a string is a valid Brazilian CRP registration code.
 *
 * @param raw - Candidate CRP code string.
 * @returns `true` when the value normalizes to a valid `XX/NNNNN` CRP code.
 */
export function isValidCrpCode(raw: string | null | undefined): boolean {
  return normalizeCrpCode(raw) !== null;
}

/**
 * Formats a normalized CRP code with the standard `"CRP "` prefix for public display and receipts.
 *
 * @param crpCode - Normalized or raw CRP code string.
 * @returns Formatted label such as `"CRP 06/123456"`, or trimmed input if already non-empty.
 */
export function formatCrpRegistryLabel(crpCode: string): string {
  const normalized = normalizeCrpCode(crpCode);
  return normalized ? `CRP ${normalized}` : crpCode.trim();
}

/**
 * Sanitizes an uploaded CRP document filename for safe display, removing path segments and control characters.
 *
 * @param raw - Original filename reported by the browser file input.
 * @returns Cleaned filename truncated to 120 characters, or `null` when empty.
 */
export function sanitizeCrpDocumentFileName(
  raw: string | null | undefined
): string | null {
  if (!raw) return null;
  const baseName = raw.split(/[\\/]/).pop() ?? "";
  const cleaned = baseName
    .replace(/[\u0000-\u001F\u007F]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (!cleaned) return null;
  return cleaned.slice(0, MAX_CRP_DOCUMENT_NAME_LENGTH);
}

function decodeBase64PrefixBytes(base64Payload: string, maxBytes: number): Uint8Array | null {
  const charsNeeded = Math.ceil(maxBytes / 3) * 4;
  const slice = base64Payload.slice(0, charsNeeded);
  try {
    if (typeof atob === "function") {
      const binary = atob(slice);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i += 1) {
        bytes[i] = binary.charCodeAt(i);
      }
      return bytes;
    }
    const buf = Buffer.from(slice, "base64");
    return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
  } catch {
    return null;
  }
}

function hasExpectedMagicBytes(mimeType: CrpDocumentMimeType, bytes: Uint8Array): boolean {
  if (mimeType === "image/jpeg") {
    return bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  }
  if (mimeType === "image/png") {
    return (
      bytes.length >= 8 &&
      bytes[0] === 0x89 &&
      bytes[1] === 0x50 &&
      bytes[2] === 0x4e &&
      bytes[3] === 0x47 &&
      bytes[4] === 0x0d &&
      bytes[5] === 0x0a &&
      bytes[6] === 0x1a &&
      bytes[7] === 0x0a
    );
  }
  if (mimeType === "image/webp") {
    return (
      bytes.length >= 12 &&
      bytes[0] === 0x52 &&
      bytes[1] === 0x49 &&
      bytes[2] === 0x46 &&
      bytes[3] === 0x46 &&
      bytes[8] === 0x57 &&
      bytes[9] === 0x45 &&
      bytes[10] === 0x42 &&
      bytes[11] === 0x50
    );
  }
  if (mimeType === "application/pdf") {
    return (
      bytes.length >= 5 &&
      bytes[0] === 0x25 &&
      bytes[1] === 0x50 &&
      bytes[2] === 0x44 &&
      bytes[3] === 0x46 &&
      bytes[4] === 0x2d
    );
  }
  return false;
}

export type CrpDocumentValidationResult =
  | { valid: true; mimeType: CrpDocumentMimeType; byteSize: number }
  | { valid: false; reason: string };

/**
 * Validates a base64-encoded CRP document data URL for MIME allowlist, byte size, and magic-byte integrity.
 * Rejects SVG, HTML, executables, oversized files, and mismatched file signatures.
 *
 * @param dataUrl - Base64 data URL of the uploaded CRP card or certificate.
 * @returns Validation result with detected `mimeType` and `byteSize`, or a PT-BR rejection `reason`.
 */
export function validateCrpDocumentDataUrl(
  dataUrl: string | null | undefined
): CrpDocumentValidationResult {
  if (!dataUrl || !dataUrl.trim()) {
    return {
      valid: false,
      reason: "Anexe a foto ou PDF da sua Carteira de Identidade Profissional (CRP).",
    };
  }

  const trimmed = dataUrl.trim();
  if (trimmed.length > MAX_CRP_DOCUMENT_DATA_URL_LENGTH) {
    return {
      valid: false,
      reason: "O arquivo do CRP ultrapassa o limite de 2 MB. Envie uma imagem ou PDF menor.",
    };
  }

  const match = DATA_URL_PATTERN.exec(trimmed);
  if (!match) {
    return {
      valid: false,
      reason: "Formato de documento inválido. Envie uma imagem JPG, PNG, WebP ou um arquivo PDF.",
    };
  }

  const mimeType = match[1] as CrpDocumentMimeType;
  const base64Payload = match[2];
  const padding = base64Payload.endsWith("==")
    ? 2
    : base64Payload.endsWith("=")
      ? 1
      : 0;
  const byteSize = Math.floor((base64Payload.length * 3) / 4) - padding;

  if (byteSize <= 0 || byteSize > MAX_CRP_DOCUMENT_BYTES) {
    return {
      valid: false,
      reason: "O arquivo do CRP deve ter no máximo 2 MB.",
    };
  }

  const headerBytes = decodeBase64PrefixBytes(base64Payload, 16);
  if (!headerBytes || !hasExpectedMagicBytes(mimeType, headerBytes)) {
    return {
      valid: false,
      reason: "O conteúdo do arquivo não corresponde a um JPG, PNG, WebP ou PDF válido.",
    };
  }

  return { valid: true, mimeType, byteSize };
}

export type ProfessionalIdentityDocumentsResult =
  | {
      valid: true;
      crpDocumentData: string;
      crpDocumentName: string;
      crpDocumentMimeType: CrpDocumentMimeType;
      identityDocumentData: string;
      identityDocumentName: string;
      identityDocumentMimeType: CrpDocumentMimeType;
    }
  | {
      valid: false;
      message: string;
      fieldErrors: {
        crpDocument?: string[];
        identityDocument?: string[];
      };
    };

/**
 * Validates both mandatory documents for psychologist onboarding/activation
 * (CRP card and RG/CNH) with identical MIME allowlist, size, and magic-byte rigor.
 */
export function validateProfessionalIdentityDocuments(input: {
  crpDocumentDataUrl?: string | null;
  crpDocumentName?: string | null;
  identityDocumentDataUrl?: string | null;
  identityDocumentName?: string | null;
}): ProfessionalIdentityDocumentsResult {
  const crpDocCheck = validateCrpDocumentDataUrl(input.crpDocumentDataUrl);
  if (!crpDocCheck.valid) {
    return {
      valid: false,
      message: crpDocCheck.reason,
      fieldErrors: { crpDocument: [crpDocCheck.reason] },
    };
  }

  const idDocCheck = validateCrpDocumentDataUrl(input.identityDocumentDataUrl);
  if (!idDocCheck.valid) {
    const idMsg = !input.identityDocumentDataUrl?.trim()
      ? "Anexe a foto ou PDF da sua Carteira de Identidade (RG ou CNH)."
      : idDocCheck.reason.replace(/do CRP/gi, "de identidade");
    return {
      valid: false,
      message: idMsg,
      fieldErrors: { identityDocument: [idMsg] },
    };
  }

  return {
    valid: true,
    crpDocumentData: input.crpDocumentDataUrl!.trim(),
    crpDocumentName: sanitizeCrpDocumentFileName(input.crpDocumentName) ?? "documento-crp",
    crpDocumentMimeType: crpDocCheck.mimeType,
    identityDocumentData: input.identityDocumentDataUrl!.trim(),
    identityDocumentName:
      sanitizeCrpDocumentFileName(input.identityDocumentName) ?? "carteira-identidade",
    identityDocumentMimeType: idDocCheck.mimeType,
  };
}

export const CRP_AI_CHECK_STATUSES = [
  "MATCH",
  "MISMATCH",
  "UNREADABLE",
  "SKIPPED",
  "ERROR",
] as const;

export type CrpAiCheckStatus = (typeof CRP_AI_CHECK_STATUSES)[number];

export interface DirectoryEligibilityInput {
  bookingEnabled: boolean;
  bookingSlug: string | null;
  crpCode: string | null;
  hasCrpDocument: boolean;
  crpVerificationStatus: string;
}

export type DirectoryEligibilityResult =
  | { allowed: true }
  | { allowed: false; reason: string };

/**
 * Determines whether a professional meets all prerequisites to be published on `/psicologos`:
 * active public booking link, valid CRP registration code, attached CRP document, and admin `VERIFIED` status.
 *
 * @param state - Current booking and CRP verification state of the professional.
 * @returns `{ allowed: true }` when eligible, or `{ allowed: false, reason }` with a PT-BR explanation.
 */
export function canPublishToDirectory(
  state: DirectoryEligibilityInput
): DirectoryEligibilityResult {
  if (!state.bookingEnabled || !state.bookingSlug) {
    return {
      allowed: false,
      reason:
        "Ative primeiro sua agenda online em Recibos e Link Público antes de publicar seu perfil na Vitrine.",
    };
  }

  if (state.crpVerificationStatus === "REJECTED") {
    return {
      allowed: false,
      reason:
        "Seu documento de CRP foi recusado. Reenvie um documento legível e compatível para publicar na Vitrine.",
    };
  }

  if (!isValidCrpCode(state.crpCode)) {
    return {
      allowed: false,
      reason:
        "Informe um código de CRP válido (ex.: 06/123456) para publicar seu perfil na Vitrine de Psicólogos.",
    };
  }

  if (state.crpVerificationStatus !== "VERIFIED") {
    return {
      allowed: false,
      reason:
        "Seu CRP está em análise pela nossa equipe. Assim que for aprovado, você poderá publicar seu perfil na Vitrine.",
    };
  }

  return { allowed: true };
}

/**
 * Formats a stored CRP verification status into a PT-BR badge label.
 *
 * @param status - Stored status value (`UNSUBMITTED`, `SUBMITTED`, `VERIFIED`, or `REJECTED`).
 * @returns Friendly PT-BR status label.
 */
export function formatCrpVerificationStatusLabel(status: string): string {
  switch (status) {
    case "VERIFIED":
      return "CRP verificado";
    case "SUBMITTED":
      return "CRP em análise";
    case "REJECTED":
      return "CRP recusado — reenvie o documento";
    default:
      return "CRP pendente";
  }
}

/**
 * Formats a Gemini AI CRP document pre-check status into a PT-BR badge label for the admin queue.
 *
 * @param status - Stored AI pre-check status, or null/undefined.
 * @returns Friendly PT-BR badge label.
 */
export function formatCrpAiCheckStatusLabel(
  status: string | null | undefined
): string {
  switch (status) {
    case "MATCH":
      return "IA: Compatível";
    case "MISMATCH":
      return "IA: Divergência detectada";
    case "UNREADABLE":
      return "IA: Documento ilegível";
    case "ERROR":
      return "IA: Erro na leitura";
    default:
      return "IA: Não analisado";
  }
}

export interface CrpAiExtractionPayload {
  isOfficialCrpDocument: boolean;
  extractedCrpCode: string | null;
  extractedName: string | null;
  confidence: "high" | "medium" | "low";
  notes: string;
}

export interface CrpAiEvaluationResult {
  status: Extract<CrpAiCheckStatus, "MATCH" | "MISMATCH" | "UNREADABLE">;
  summary: string;
}

function normalizePersonNameTokens(value: string | null | undefined): string[] {
  if (!value) return [];
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z\s]/g, " ")
    .split(/\s+/)
    .filter((token) => token.length >= 2 && !["da", "de", "do", "das", "dos", "dr", "dra"].includes(token));
}

/**
 * Compares structured Gemini extraction output from a CRP document against the submitted CRP code
 * and account name, producing a deterministic pre-check verdict for the admin reviewer.
 *
 * @param extraction - Structured extraction returned by Gemini.
 * @param submittedCrpCode - Canonical CRP code entered by the psychologist.
 * @param accountName - Account display name of the psychologist.
 * @returns Evaluated status (`MATCH`, `MISMATCH`, or `UNREADABLE`) and a concise PT-BR summary.
 */
export function evaluateCrpAiCheckResult(
  extraction: CrpAiExtractionPayload,
  submittedCrpCode: string,
  accountName: string | null | undefined
): CrpAiEvaluationResult {
  const expectedCrp = normalizeCrpCode(submittedCrpCode);
  const extractedCrp = normalizeCrpCode(extraction.extractedCrpCode);
  const cleanNotes = extraction.notes.trim().slice(0, 220);

  if (!extraction.isOfficialCrpDocument) {
    return {
      status: "MISMATCH",
      summary:
        cleanNotes ||
        "O arquivo enviado não aparenta ser uma Carteira de Identidade Profissional ou declaração oficial do CRP.",
    };
  }

  if (!extractedCrp) {
    if (extraction.extractedCrpCode && extraction.extractedCrpCode.trim().length > 0) {
      return {
        status: "MISMATCH",
        summary: `O número lido no documento (${extraction.extractedCrpCode.trim()}) não é um CRP válido.${cleanNotes ? ` ${cleanNotes}` : ""}`,
      };
    }
    return {
      status: "UNREADABLE",
      summary:
        cleanNotes ||
        "Não foi possível ler o número do CRP com clareza no documento enviado. Verifique manualmente.",
    };
  }

  if (expectedCrp && extractedCrp !== expectedCrp) {
    return {
      status: "MISMATCH",
      summary: `Divergência no CRP: informado ${expectedCrp}, mas o documento indica ${extractedCrp}.${cleanNotes ? ` ${cleanNotes}` : ""}`,
    };
  }

  const expectedTokens = normalizePersonNameTokens(accountName);
  const extractedTokens = normalizePersonNameTokens(extraction.extractedName);
  if (expectedTokens.length > 0 && extractedTokens.length > 0) {
    const shared = expectedTokens.filter((token) => extractedTokens.includes(token));
    if (shared.length === 0) {
      return {
        status: "MISMATCH",
        summary: `CRP ${extractedCrp} confere, mas o nome no documento (${extraction.extractedName}) diverge do nome da conta.${cleanNotes ? ` ${cleanNotes}` : ""}`,
      };
    }
  }

  const namePart = extraction.extractedName ? ` para ${extraction.extractedName}` : "";
  return {
    status: "MATCH",
    summary: `Documento aparenta ser oficial com CRP ${extractedCrp}${namePart} (confiança: ${extraction.confidence}). Confirme situação ativa no Cadastro Nacional do CFP.`,
  };
}

export const crpReviewDecisionSchema = z
  .object({
    configId: z.string().uuid("Registro inválido."),
    decision: z.enum(["VERIFIED", "REJECTED"]),
    rejectionReason: z
      .string()
      .trim()
      .max(300, "Motivo muito longo (máx. 300 caracteres).")
      .optional()
      .nullable(),
  })
  .superRefine((data, ctx) => {
    if (data.decision === "REJECTED" && (!data.rejectionReason || data.rejectionReason.length < 5)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["rejectionReason"],
        message: "Informe um motivo claro para a recusa (mínimo 5 caracteres).",
      });
    }
  });

export type CrpReviewDecisionInput = z.infer<typeof crpReviewDecisionSchema>;

export const crpSubmissionSchema = z.object({
  crpCode: z
    .string()
    .trim()
    .min(6, "Informe seu número do CRP no formato XX/XXXXX (ex.: 06/123456).")
    .max(24, "Código de CRP muito longo.")
    .refine(
      (code) => isValidCrpCode(code),
      "Código de CRP inválido. Use o formato da sua região (01 a 24), ex.: 06/123456."
    )
    .transform((code) => normalizeCrpCode(code)!),
  documentDataUrl: z.string().trim().optional().nullable(),
  documentName: z.string().trim().max(200).optional().nullable(),
  identityDocumentDataUrl: z.string().trim().optional().nullable(),
  identityDocumentName: z.string().trim().max(200).optional().nullable(),
});

export type CrpSubmissionInput = z.input<typeof crpSubmissionSchema>;
