import "server-only";
import crypto from "node:crypto";

export interface EncryptedClinicalPayload {
  encryptedContent: string;
  iv: string;
  authTag: string;
}

const ALGORITHM = "aes-256-gcm";
const IV_LENGTH = 12;
const AUTH_TAG_LENGTH = 16;

/** Placeholder shown in place of a note whose ciphertext cannot be opened. */
export const CLINICAL_NOTE_UNDECRYPTABLE_PLACEHOLDER =
  "[Não foi possível abrir esta evolução com a chave de criptografia atual. O conteúdo permanece salvo e será recuperado quando a chave correta estiver configurada.]";

/**
 * Resolves the dedicated 32-byte AES-256 key from `CLINICAL_NOTES_ENCRYPTION_KEY`.
 * The value must be exactly 32 bytes, encoded as 64 hexadecimal characters or base64.
 * There is no fallback secret and no passphrase derivation: a missing or malformed key throws.
 *
 * @param rawOverride - Optional key supplied by a test or migration, instead of the environment variable.
 * @returns The 32-byte key buffer used by AES-256-GCM.
 * @throws {Error} If the key is missing or is not exactly 32 bytes.
 */
export function resolveClinicalEncryptionKey(rawOverride?: string): Buffer {
  const raw = (rawOverride ?? process.env.CLINICAL_NOTES_ENCRYPTION_KEY ?? "").trim();

  if (!raw) {
    throw new Error("CLINICAL_NOTES_ENCRYPTION_KEY is required to encrypt or decrypt clinical notes.");
  }

  if (/^[0-9a-fA-F]{64}$/.test(raw)) {
    return Buffer.from(raw, "hex");
  }

  const base64Candidate = Buffer.from(raw, "base64");
  if (base64Candidate.length === 32 && base64Candidate.toString("base64") === raw) {
    return base64Candidate;
  }

  throw new Error("CLINICAL_NOTES_ENCRYPTION_KEY must be exactly 32 bytes (64-character hex or base64).");
}

/**
 * Reports whether a dedicated encryption key is present in the environment.
 *
 * @returns `true` when `CLINICAL_NOTES_ENCRYPTION_KEY` is configured.
 */
export function isDedicatedClinicalKeyConfigured(): boolean {
  return Boolean(process.env.CLINICAL_NOTES_ENCRYPTION_KEY?.trim());
}

/**
 * Encrypts sensitive LGPD/CFP clinical notes with AES-256-GCM.
 * The AAD is bound to the owner and purpose so a ciphertext cannot be transplanted.
 *
 * @param plaintext - The text to encrypt.
 * @param aadContext - The owner and purpose, for example `userId:patientId`.
 * @param rawKeyOverride - Optional key supplied by a test or migration.
 * @returns The ciphertext, random IV, and authentication tag, all base64 encoded.
 * @throws {Error} If the key is missing or malformed.
 */
export function encryptClinicalText(
  plaintext: string,
  aadContext: string,
  rawKeyOverride?: string
): EncryptedClinicalPayload {
  const key = resolveClinicalEncryptionKey(rawKeyOverride);
  const iv = crypto.randomBytes(IV_LENGTH);
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv);
  cipher.setAAD(Buffer.from(aadContext, "utf8"));

  const encrypted = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const authTag = cipher.getAuthTag();

  return {
    encryptedContent: encrypted.toString("base64"),
    iv: iv.toString("base64"),
    authTag: authTag.toString("base64"),
  };
}

/**
 * Decrypts and authenticates an AES-256-GCM clinical note payload.
 *
 * @param payload - The stored ciphertext, IV, and authentication tag.
 * @param aadContext - The owner and purpose used when the payload was encrypted.
 * @param rawKeyOverride - Optional key supplied by a test or migration.
 * @returns The decrypted UTF-8 text.
 * @throws {Error} If the key is missing, the payload was tampered with, or the AAD does not match.
 */
export function decryptClinicalText(
  payload: EncryptedClinicalPayload,
  aadContext: string,
  rawKeyOverride?: string
): string {
  const key = resolveClinicalEncryptionKey(rawKeyOverride);
  const iv = Buffer.from(payload.iv, "base64");
  const authTag = Buffer.from(payload.authTag, "base64");
  const encrypted = Buffer.from(payload.encryptedContent, "base64");

  if (iv.length !== IV_LENGTH) {
    throw new Error("Invalid AES-256-GCM IV length.");
  }
  if (authTag.length !== AUTH_TAG_LENGTH) {
    throw new Error("Invalid AES-256-GCM authentication tag length.");
  }

  const decipher = crypto.createDecipheriv(ALGORITHM, key, iv, { authTagLength: AUTH_TAG_LENGTH });
  decipher.setAAD(Buffer.from(aadContext, "utf8"));
  decipher.setAuthTag(authTag);

  const decrypted = Buffer.concat([decipher.update(encrypted), decipher.final()]);

  return decrypted.toString("utf8");
}
