import crypto from "node:crypto";
import { safeEqualStrings } from "./safe-compare";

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
