import crypto from "node:crypto";
import { safeEqualStrings } from "@/shared/security/safe-compare";

export const DOCUMENT_SHARE_TTL_DAYS = 30;

/**
 * Generates a short human-readable reference code for a clinical document (e.g. `DOC-8F4A2C1D`).
 */
export function generateDocumentCode(): string {
  return `DOC-${crypto.randomBytes(4).toString("hex").toUpperCase()}`;
}

/**
 * Generates a cryptographically strong URL-safe share token and its SHA-256 hash.
 * Only the hash is stored in the database; the raw token is embedded in `/documento/[token]`.
 */
export function generateDocumentShareToken(): { token: string; tokenHash: string } {
  const token = crypto.randomBytes(32).toString("base64url");
  const tokenHash = hashDocumentShareToken(token);
  return { token, tokenHash };
}

/**
 * Hashes a raw public document share token with SHA-256 for safe database lookup.
 */
export function hashDocumentShareToken(token: string): string {
  return crypto.createHash("sha256").update(token.trim(), "utf8").digest("hex");
}

/**
 * Validates the last 4 digits of a patient's CPF in constant time to gate public document access.
 * Fails closed (`false`) when no valid 11-digit CPF is stored on file.
 */
export function verifyPatientCpfLast4(storedCpf: string | null | undefined, providedLast4: string | null | undefined): boolean {
  const cleanedStored = (storedCpf ?? "").replace(/\D/g, "");
  if (cleanedStored.length !== 11) {
    return false;
  }

  const cleanedProvided = (providedLast4 ?? "").replace(/\D/g, "");
  if (cleanedProvided.length !== 4) {
    return false;
  }

  const expectedLast4 = cleanedStored.slice(-4);
  return safeEqualStrings(cleanedProvided, expectedLast4);
}

/**
 * Computes the expiration date for a public document share link.
 */
export function computeDocumentShareExpiry(now: Date = new Date(), ttlDays: number = DOCUMENT_SHARE_TTL_DAYS): Date {
  return new Date(now.getTime() + ttlDays * 24 * 60 * 60 * 1000);
}

/**
 * Normalizes a human-entered clinical document code (`DOC-8F4A2C1D` or `8F4A2C1D`).
 * Returns `null` when the input does not match the expected 8-hex-character format.
 */
export function normalizeDocumentCode(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const cleaned = raw.trim().toUpperCase().replace(/^DOC-?/i, "");
  if (!/^[0-9A-F]{8}$/.test(cleaned)) {
    return null;
  }
  return `DOC-${cleaned}`;
}

/**
 * Computes a lowercase 64-character SHA-256 hexadecimal digest for bytes or UTF-8 text.
 */
export function computeSha256Hex(data: Buffer | Uint8Array | string): string {
  return crypto.createHash("sha256").update(data).digest("hex");
}

/**
 * Builds the canonical public authenticity verification URL printed in the PDF QR Code.
 */
export function buildDocumentVerificationUrl(documentCode: string, appBaseUrl: string): string {
  const base = appBaseUrl.trim().replace(/\/+$/, "");
  return `${base}/validar/${encodeURIComponent(documentCode.trim().toUpperCase())}`;
}

/**
 * Computes a deterministic SHA-256 content fingerprint over the immutable fields of a clinical document.
 * Allows third parties to visually match the short fingerprint printed on the PDF against `/validar/[code]`.
 */
export function computeClinicalDocumentFingerprint(input: {
  documentCode: string;
  documentType: string;
  title: string;
  professionalName: string;
  professionalRegistry: string | null;
  professionalCpf: string | null;
  patientName: string;
  patientCpf: string | null;
  sessionDate: Date;
  issuedAt: Date;
  payload: unknown;
}): string {
  const canonical = JSON.stringify({
    v: 1,
    documentCode: input.documentCode,
    documentType: input.documentType,
    title: input.title,
    professionalName: input.professionalName,
    professionalRegistry: input.professionalRegistry ?? "",
    professionalCpf: input.professionalCpf ?? "",
    patientName: input.patientName,
    patientCpf: input.patientCpf ?? "",
    sessionDateIso: input.sessionDate.toISOString(),
    issuedAtIso: input.issuedAt.toISOString(),
    payload: input.payload,
  });
  return computeSha256Hex(canonical);
}

/**
 * Formats the first 16 hex chars of a SHA-256 hash into readable 4-character uppercase groups.
 */
export function formatShortFingerprint(sha256Hex: string): string {
  const head = sha256Hex.trim().toUpperCase().slice(0, 16);
  return head.replace(/(.{4})(?=.)/g, "$1-");
}

/**
 * Validates and normalizes a client-computed 64-character SHA-256 hex digest.
 */
export function normalizeSha256Hex(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const cleaned = raw.trim().toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(cleaned)) return null;
  return cleaned;
}

/**
 * Compares two SHA-256 hex digests in constant time.
 */
export function verifySha256Match(expectedHex: string, providedHex: string): boolean {
  const a = normalizeSha256Hex(expectedHex);
  const b = normalizeSha256Hex(providedHex);
  if (!a || !b) return false;
  return safeEqualStrings(a, b);
}
