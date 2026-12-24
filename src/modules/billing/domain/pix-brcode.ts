import { z } from "zod";
import { isValidCPF } from "@/modules/clinical/domain/clinic-utils";

export interface PixBrCodeInput {
  pixKey: string;
  receiverName?: string | null;
  city?: string | null;
  amountCents?: number | null;
  txid?: string | null;
  description?: string | null;
}

export interface PixSettingsDTO {
  pixKey: string | null;
  pixReceiverName: string | null;
  pixCity: string | null;
}

/**
 * Removes accents and non-ASCII printable characters for EMVCo Pix BR Code fields.
 *
 * @param raw - Raw text to sanitize, or null/undefined.
 * @param maxLength - Maximum allowed character length for the EMVCo field.
 * @param fallback - Fallback ASCII string used when the sanitized input is empty.
 * @returns Uppercase ASCII string truncated to `maxLength`.
 */
export function sanitizePixAscii(raw: string | null | undefined, maxLength: number, fallback: string): string {
  const cleaned = (raw ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^A-Za-z0-9 .\-/]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toUpperCase();

  const candidate = cleaned || fallback;
  return candidate.slice(0, maxLength).trim() || fallback.slice(0, maxLength);
}

/**
 * Formats an EMVCo TLV (Tag-Length-Value) field with 2-digit zero-padded byte length.
 */
function emvField(id: string, value: string): string {
  const len = String(Buffer.byteLength(value, "utf8")).padStart(2, "0");
  return `${id}${len}${value}`;
}

/**
 * Computes CRC-16/CCITT-FALSE (polynomial `0x1021`, initial value `0xFFFF`) per Banco Central BR Code spec.
 *
 * @param payload - UTF-8 EMVCo payload string up to and including `"6304"`.
 * @returns 4-character uppercase hexadecimal CRC checksum.
 */
export function computeCrc16Ccitt(payload: string): string {
  let crc = 0xffff;
  const bytes = Buffer.from(payload, "utf8");

  for (const byte of bytes) {
    crc ^= byte << 8;
    for (let bit = 0; bit < 8; bit += 1) {
      if ((crc & 0x8000) !== 0) {
        crc = ((crc << 1) ^ 0x1021) & 0xffff;
      } else {
        crc = (crc << 1) & 0xffff;
      }
    }
  }

  return crc.toString(16).toUpperCase().padStart(4, "0");
}

const CNPJ_WEIGHTS_FIRST = [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2] as const;
const CNPJ_WEIGHTS_SECOND = [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2] as const;

/**
 * Removes standard CNPJ punctuation (`.`, `/`, `-`, whitespace) and uppercases letters.
 */
function cleanCNPJ(raw: string | null | undefined): string {
  return (raw ?? "").trim().replace(/[.\-/\s]/g, "").toUpperCase();
}

/**
 * Validates a Brazilian numeric or alphanumeric CNPJ per Receita Federal (IN RFB 2.229/2024):
 * 12 alphanumeric characters (`0-9`, `A-Z`) + 2 numeric Modulo-11 check digits using `ASCII - 48`.
 *
 * @param raw - Candidate CNPJ string (formatted or unformatted), or null/undefined.
 * @returns `true` if the CNPJ has valid format and Modulo-11 check digits.
 */
export function isValidCNPJ(raw: string | null | undefined): boolean {
  const cleaned = cleanCNPJ(raw);
  if (!/^[0-9A-Z]{12}\d{2}$/.test(cleaned)) return false;
  if (/^([0-9A-Z])\1{13}$/.test(cleaned)) return false;

  let firstSum = 0;
  for (let i = 0; i < 12; i += 1) {
    firstSum += (cleaned.charCodeAt(i) - 48) * CNPJ_WEIGHTS_FIRST[i];
  }
  const firstRem = firstSum % 11;
  const firstDigit = firstRem < 2 ? 0 : 11 - firstRem;
  if (firstDigit !== cleaned.charCodeAt(12) - 48) return false;

  let secondSum = 0;
  for (let i = 0; i < 13; i += 1) {
    secondSum += (cleaned.charCodeAt(i) - 48) * CNPJ_WEIGHTS_SECOND[i];
  }
  const secondRem = secondSum % 11;
  const secondDigit = secondRem < 2 ? 0 : 11 - secondRem;
  return secondDigit === cleaned.charCodeAt(13) - 48;
}

const PIX_UUID_REGEX = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;
const PIX_ZERO_UUID = "00000000-0000-0000-0000-000000000000";
const PIX_EMAIL_LOCAL_REGEX = /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+$/;
const PIX_EMAIL_LABEL_REGEX = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?$/;
const PIX_EMAIL_TLD_REGEX = /^[A-Za-z]{2,}$/;

function isValidPixEmail(value: string): boolean {
  const parts = value.split("@");
  if (parts.length !== 2) return false;
  const [local, domain] = parts;
  if (!local || !domain) return false;
  if (local.startsWith(".") || local.endsWith(".") || local.includes("..")) return false;
  if (!PIX_EMAIL_LOCAL_REGEX.test(local)) return false;
  if (domain.includes("..")) return false;

  const labels = domain.split(".");
  if (labels.length < 2) return false;
  for (const label of labels) {
    if (!PIX_EMAIL_LABEL_REGEX.test(label)) return false;
  }
  return PIX_EMAIL_TLD_REGEX.test(labels[labels.length - 1]);
}

function cleanPixPhone(value: string): string | null {
  if (!/^\+[\d\s()-]+$/.test(value)) return null;
  return `+${value.replace(/\D/g, "")}`;
}

function isValidPixPhone(value: string): boolean {
  const cleaned = cleanPixPhone(value);
  if (!cleaned) return false;
  if (cleaned.startsWith("+55")) {
    return /^\+55[1-9]{2}9\d{8}$/.test(cleaned);
  }
  return /^\+[1-9]\d{10,14}$/.test(cleaned);
}

function cleanPixCPF(value: string): string | null {
  if (!/^[\d.\-\s]+$/.test(value)) return null;
  const digits = value.replace(/[.\-\s]/g, "");
  return digits.length === 11 ? digits : null;
}

export type PixKeyType = "CPF" | "CNPJ" | "e-mail" | "telefone" | "chave aleatória";

export interface PixKeyConfirmationPreview {
  type: PixKeyType;
  normalizedKey: string;
}

/**
 * Detects the Pix key type for a valid key, or returns `null` if invalid.
 *
 * @param raw - Candidate Pix key string, or null/undefined.
 * @returns Human-readable PT-BR Pix key type, or `null` when invalid.
 */
export function detectPixKeyType(raw: string | null | undefined): PixKeyType | null {
  const value = (raw ?? "").trim();
  if (!value || value.length > 77) return null;

  // UUID random key (EVP)
  if (PIX_UUID_REGEX.test(value)) {
    return value !== PIX_ZERO_UUID ? "chave aleatória" : null;
  }

  // E-mail
  if (isValidPixEmail(value)) {
    return "e-mail";
  }

  // International phone (+55 Brazilian mobile or generic E.164 for other countries)
  if (isValidPixPhone(value)) {
    return "telefone";
  }

  // Pure numeric or masked CPF (11 digits, Modulo-11)
  const cpfDigits = cleanPixCPF(value);
  if (cpfDigits && isValidCPF(cpfDigits)) {
    return "CPF";
  }

  // Numeric or alphanumeric CNPJ (14 chars, Modulo-11)
  if (isValidCNPJ(value)) {
    return "CNPJ";
  }

  return null;
}

/**
 * Returns the confirmation preview (`type` + normalized key) when the user is registering
 * or changing a valid Pix key. Returns `null` when the key is empty, invalid, or unchanged.
 */
export function getPixKeyConfirmationPreview(
  draftPixKey: string | null | undefined,
  savedPixKey: string | null | undefined,
): PixKeyConfirmationPreview | null {
  const draftTrimmed = (draftPixKey ?? "").trim();
  if (!draftTrimmed) return null;

  const type = detectPixKeyType(draftTrimmed);
  if (!type) return null;

  const normalizedDraft = normalizePixKey(draftTrimmed);
  const savedTrimmed = (savedPixKey ?? "").trim();
  const normalizedSaved = savedTrimmed ? normalizePixKey(savedTrimmed) : null;
  if (normalizedSaved === normalizedDraft) return null;

  return { type, normalizedKey: normalizedDraft };
}

/**
 * Validates common Brazilian Pix key formats (Modulo-11 CPF, Modulo-11 numeric or alphanumeric CNPJ,
 * e-mail, international phone `+55...`, or random UUID EVP key).
 *
 * @param raw - Candidate Pix key string, or null/undefined.
 * @returns `true` if the value matches a valid Pix key format.
 */
export function isValidPixKey(raw: string | null | undefined): boolean {
  return detectPixKeyType(raw) !== null;
}

/**
 * Normalizes a Pix key for EMVCo payload (strips formatting from CPF/CNPJ/phone while preserving email/UUID).
 *
 * @param raw - Valid Pix key string to normalize.
 * @returns Normalized Pix key string ready for EMVCo encoding.
 */
export function normalizePixKey(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.includes("@")) return trimmed.toLowerCase();
  if (PIX_UUID_REGEX.test(trimmed)) return trimmed.toLowerCase();
  const normalizedPhone = cleanPixPhone(trimmed);
  if (normalizedPhone) return normalizedPhone;
  if (isValidCNPJ(trimmed)) {
    return cleanCNPJ(trimmed);
  }
  const cpfDigits = cleanPixCPF(trimmed);
  if (cpfDigits) return cpfDigits;
  const digits = trimmed.replace(/\D/g, "");
  if (digits.length === 11 || digits.length === 14) {
    return digits;
  }
  return trimmed;
}

export const pixSettingsSchema = z
  .object({
    pixKey: z.string().trim().max(77, "A chave Pix deve ter no máximo 77 caracteres.").optional().nullable(),
    pixReceiverName: z.string().trim().max(60, "Nome do recebedor muito longo.").optional().nullable(),
    pixCity: z.string().trim().max(40, "Nome da cidade muito longo.").optional().nullable(),
  })
  .superRefine((data, ctx) => {
    if (data.pixKey && data.pixKey.length > 0 && !isValidPixKey(data.pixKey)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["pixKey"],
        message: "Informe uma chave Pix válida (CPF, CNPJ, e-mail, telefone +55... ou chave aleatória).",
      });
    }
  })
  .transform((data) => ({
    pixKey: data.pixKey && data.pixKey.length > 0 ? normalizePixKey(data.pixKey) : null,
    pixReceiverName: data.pixReceiverName && data.pixReceiverName.length > 0 ? data.pixReceiverName : null,
    pixCity: data.pixCity && data.pixCity.length > 0 ? data.pixCity : null,
  }));

/**
 * Generates a Banco Central EMVCo-compliant static Pix BR Code (*Pix Copia e Cola*) string,
 * optionally embedding an exact BRL amount (`amountCents`) and alphanumeric transaction ID (`txid`).
 *
 * @param input - Pix key, receiver metadata, and optional amount, description, and transaction ID.
 * @returns Complete EMVCo Pix BR Code string with CRC-16 checksum, or `null` if `pixKey` is empty.
 */
export function generatePixBrCode(input: PixBrCodeInput): string | null {
  const rawKey = input.pixKey?.trim();
  if (!rawKey) return null;

  const normalizedKey = normalizePixKey(rawKey);
  const merchantName = sanitizePixAscii(input.receiverName, 25, "Psiquia CLINICA");
  const merchantCity = sanitizePixAscii(input.city, 15, "SAO PAULO");

  // Tag 26: Merchant Account Information (GUI + Key + optional Description)
  let merchantAccountInfo = emvField("00", "br.gov.bcb.pix") + emvField("01", normalizedKey);

  if (input.description?.trim()) {
    const cleanDesc = sanitizePixAscii(input.description, 40, "");
    if (cleanDesc) {
      // Ensure tag 26 total length <= 99 bytes
      const maxDescLen = Math.max(0, 99 - merchantAccountInfo.length - 4);
      if (maxDescLen >= 4) {
        merchantAccountInfo += emvField("02", cleanDesc.slice(0, maxDescLen));
      }
    }
  }

  // Tag 54: Transaction Amount (optional, formatted with dot decimal e.g. "200.00")
  const amountField =
    typeof input.amountCents === "number" && Number.isFinite(input.amountCents) && input.amountCents > 0
      ? emvField("54", (Math.round(input.amountCents) / 100).toFixed(2))
      : "";

  // Tag 62: Additional Data Field Template (Sub-tag 05: txid, max 25 alphanumeric chars or "***")
  const cleanTxid = (input.txid ?? "")
    .replace(/[^A-Za-z0-9]/g, "")
    .toUpperCase()
    .slice(0, 25);
  const additionalData = emvField("62", emvField("05", cleanTxid || "***"));

  const payloadWithoutCrc =
    emvField("00", "01") + // Payload Format Indicator
    emvField("26", merchantAccountInfo) +
    emvField("52", "0000") + // Merchant Category Code
    emvField("53", "986") + // Currency: BRL (ISO 4217)
    amountField +
    emvField("58", "BR") + // Country Code
    emvField("59", merchantName) +
    emvField("60", merchantCity) +
    additionalData +
    "6304"; // CRC16 tag + length prefix

  const crc = computeCrc16Ccitt(payloadWithoutCrc);
  return `${payloadWithoutCrc}${crc}`;
}
