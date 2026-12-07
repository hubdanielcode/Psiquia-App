import crypto from "node:crypto";

export interface EncryptedClinicalPayload {
  encryptedContent: string;
  iv: string;
  authTag: string;
}

const ALGORITHM = "aes-256-gcm";
const IV_LENGTH = 12; // 96-bit GCM nonce

/**
 * Resolves a 32-byte AES-256 key from CLINICAL_NOTES_ENCRYPTION_KEY (64-char hex,
 * 32-byte base64, or arbitrary secret hashed via SHA-256).
 * Fails closed in production if CLINICAL_NOTES_ENCRYPTION_KEY is missing so rotating
 * AUTH_SECRET can never break decryption of persisted notes or OAuth tokens.
 */
export function resolveClinicalEncryptionKey(
  rawOverride?: string,
  nodeEnv: string = process.env.NODE_ENV ?? "development"
): Buffer {
  const dedicated = (
    rawOverride ?? process.env.CLINICAL_NOTES_ENCRYPTION_KEY ?? ""
  ).trim();

  if (nodeEnv === "production" && !dedicated) {
    throw new Error(
      "CLINICAL_NOTES_ENCRYPTION_KEY is required in production (AUTH_SECRET fallback is disabled to protect encrypted clinical data)."
    );
  }

  const raw = dedicated || (process.env.AUTH_SECRET ?? "").trim();

  if (!raw) {
    throw new Error(
      "CLINICAL_NOTES_ENCRYPTION_KEY is required to encrypt or decrypt clinical notes."
    );
  }

  if (/^[0-9a-fA-F]{64}$/.test(raw)) {
    return Buffer.from(raw, "hex");
  }

  const base64Candidate = Buffer.from(raw, "base64");
  if (base64Candidate.length === 32 && base64Candidate.toString("base64") === raw) {
    return base64Candidate;
  }

  return crypto.createHash("sha256").update(`marcai-clinical-v1:${raw}`, "utf8").digest();
}

export function isDedicatedClinicalKeyConfigured(): boolean {
  return Boolean(process.env.CLINICAL_NOTES_ENCRYPTION_KEY?.trim());
}

/**
 * Encrypts sensitive LGPD/CFP clinical notes with AES-256-GCM.
 * Binds Additional Authenticated Data (AAD) to `userId:patientId` so ciphertext
 * cannot be transplanted across patients or tenants.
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

  const encrypted = Buffer.concat([
    cipher.update(plaintext, "utf8"),
    cipher.final(),
  ]);
  const authTag = cipher.getAuthTag();

  return {
    encryptedContent: encrypted.toString("base64"),
    iv: iv.toString("base64"),
    authTag: authTag.toString("base64"),
  };
}

/**
 * Decrypts and authenticates an AES-256-GCM clinical note payload.
 * Throws if tampered, wrong key, or mismatched AAD context.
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

  const decipher = crypto.createDecipheriv(ALGORITHM, key, iv);
  decipher.setAAD(Buffer.from(aadContext, "utf8"));
  decipher.setAuthTag(authTag);

  const decrypted = Buffer.concat([
    decipher.update(encrypted),
    decipher.final(),
  ]);

  return decrypted.toString("utf8");
}
