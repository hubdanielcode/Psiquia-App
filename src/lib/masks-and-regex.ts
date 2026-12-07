/**
 * Compatibility facade re-exporting Marcaí's centralized `masks` and `regex` modules
 * along with lightweight regex validation predicates.
 */

import { masks } from "./masks";
import { regex } from "./regex";

export { masks } from "./masks";
export { regex } from "./regex";

/**
 * Legacy UPPER_SNAKE_CASE alias for `regex`.
 */
export const REGEX = {
  ONLY_DIGITS: regex.onlyDigits,
  CPF_FORMATTED: regex.cpf,
  CPF_DIGITS: regex.cpfDigits,
  CPF_REPEATED: regex.cpfRepeated,
  PHONE_BR_FORMATTED: regex.phoneNumber,
  PHONE_BR_MOBILE: regex.phoneMobile,
  PHONE_BR_LANDLINE: regex.phoneLandline,
  PHONE_BR_VALID_DIGITS: regex.phoneDigitsBR,
  BRL_CURRENCY_INPUT: regex.sessionPrice,
  EMAIL: regex.email,
  REPEATED_LETTERS: regex.repeatedLetters,
  PERSON_NAME: regex.singleOrFullName,
  FULL_NAME: regex.name,
  NO_EMOJI: regex.noEmoji,
  EMOJI_CHARS: regex.emojiChars,
  SPECIALTY_TITLE: regex.professionalTitle,
  PASSWORD_MIN_LENGTH: regex.passwordMinLength,
  PASSWORD_STRONG: regex.passwordStrong,
  DATE_DD_MM_YY: regex.dateUTC3Display,
  DATE_ISO: regex.dateIso,
  DATE_BR: regex.dateBR,
  TIME_HHMM: regex.time,
  BOOKING_SLUG: regex.bookingSlug,
  PROFESSIONAL_REGISTRY: regex.professionalRegistry,
  UUID: regex.uuid,
  INTEGER: regex.integer,
} as const;

export function unmaskDigits(value: string | null | undefined): string {
  if (!value) return "";
  return value.replace(regex.onlyDigits, "");
}

export const maskCPF = masks.cpf;
export const maskPhoneBR = masks.phoneNumber;
export const maskCurrencyBRL = masks.sessionPrice;
export const maskDateDDMMYY = masks.dateDDMMYY;
export const maskDateBR = masks.dateBR;
export const maskTimeHHMM = masks.time;
export const maskBookingSlug = masks.bookingSlug;
export const maskProfessionalRegistry = masks.professionalRegistry;
export const maskPersonName = masks.name;
export const maskEmail = masks.email;
export const maskSpecialtyTitle = masks.professionalTitle;
export const maskClinicName = masks.clinicName;

export function maskNoEmoji(value: string, maxLength?: number): string {
  const cleaned = value.replace(regex.emojiChars, "");
  return typeof maxLength === "number" ? cleaned.slice(0, maxLength) : cleaned;
}

export function maskInteger(value: string, maxDigits?: number): string {
  const digits = unmaskDigits(value);
  return typeof maxDigits === "number" ? digits.slice(0, maxDigits) : digits;
}

/* -------------------------------------------------------------------------- */
/* Lightweight Regex Format Predicates                                        */
/* -------------------------------------------------------------------------- */

export function isValidEmail(value: string): boolean {
  return regex.email.test(value.trim());
}

export function isValidPhoneBR(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed) return false;
  const digits = unmaskDigits(trimmed);
  return regex.phoneDigitsBR.test(digits);
}

export function isValidBRLCurrency(value: string): boolean {
  return regex.sessionPrice.test(value.trim());
}

export function isValidBookingSlugFormat(value: string): boolean {
  const trimmed = value.trim();
  return trimmed.length >= 3 && trimmed.length <= 50 && regex.bookingSlug.test(trimmed);
}

export function isValidProfessionalRegistry(value: string): boolean {
  return regex.professionalRegistry.test(value.trim());
}

export function isValidPersonName(value: string): boolean {
  const trimmed = value.trim();
  return trimmed.length >= 2 && trimmed.length <= 120 && regex.singleOrFullName.test(trimmed);
}

export function isValidFullName(value: string): boolean {
  const trimmed = value.trim();
  return trimmed.length >= 3 && trimmed.length <= 120 && regex.name.test(trimmed);
}

export function hasNoEmoji(value: string): boolean {
  return regex.noEmoji.test(value);
}

export function isValidSpecialtyTitle(value: string): boolean {
  const trimmed = value.trim();
  return trimmed.length >= 2 && trimmed.length <= 100 && regex.professionalTitle.test(trimmed);
}

export function isValidTimeHHMM(value: string): boolean {
  return regex.time.test(value.trim());
}

export function isValidDateBR(value: string): boolean {
  const trimmed = value.trim();
  if (!regex.dateBR.test(trimmed)) return false;
  const [dd, mm, yyyy] = trimmed.split("/").map(Number);
  const candidate = new Date(Date.UTC(yyyy, mm - 1, dd));
  return (
    candidate.getUTCFullYear() === yyyy &&
    candidate.getUTCMonth() === mm - 1 &&
    candidate.getUTCDate() === dd
  );
}

export function isStrongPassword(value: string): boolean {
  return regex.passwordStrong.test(value);
}
