/**
 * Compatibility facade re-exporting Psiquia's centralized `masks` and `regex` modules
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

/**
 * Removes every non-digit character, for comparing a masked value with its raw form.
 *
 * @param value - The masked or formatted value.
 * @returns Only the digits, or an empty string when the value is empty.
 */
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

/**
 * Removes emoji characters from free text and optionally caps its length.
 *
 * @param value - The text to clean.
 * @param maxLength - The maximum number of characters to keep.
 * @returns The cleaned text.
 */
export function maskNoEmoji(value: string, maxLength?: number): string {
  const cleaned = value.replace(regex.emojiChars, "");
  return typeof maxLength === "number" ? cleaned.slice(0, maxLength) : cleaned;
}

/**
 * Keeps only the digits of a value and optionally caps the count.
 *
 * @param value - The value to clean.
 * @param maxDigits - The maximum number of digits to keep.
 * @returns The digit-only string.
 */
export function maskInteger(value: string, maxDigits?: number): string {
  const digits = unmaskDigits(value);
  return typeof maxDigits === "number" ? digits.slice(0, maxDigits) : digits;
}

/* -------------------------------------------------------------------------- */
/* Lightweight Regex Format Predicates                                        */
/* -------------------------------------------------------------------------- */

/**
 * Checks whether a string has a valid e-mail shape.
 *
 * @param value - The candidate e-mail.
 * @returns `true` when the trimmed value matches the e-mail pattern.
 */
export function isValidEmail(value: string): boolean {
  return regex.email.test(value.trim());
}

/**
 * Checks whether a string is a valid Brazilian landline or mobile number.
 *
 * @param value - The candidate phone number, masked or raw.
 * @returns `true` when the digits match the Brazilian format.
 */
export function isValidPhoneBR(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed) return false;
  const digits = unmaskDigits(trimmed);
  return regex.phoneDigitsBR.test(digits);
}

/**
 * Checks whether a string is a valid BRL currency input.
 *
 * @param value - The candidate amount.
 * @returns `true` when the trimmed value matches the currency pattern.
 */
export function isValidBRLCurrency(value: string): boolean {
  return regex.sessionPrice.test(value.trim());
}

/**
 * Checks whether a booking slug has a valid format and length.
 *
 * @param value - The candidate slug.
 * @returns `true` between 3 and 50 characters and matching the slug pattern.
 */
export function isValidBookingSlugFormat(value: string): boolean {
  const trimmed = value.trim();
  return trimmed.length >= 3 && trimmed.length <= 50 && regex.bookingSlug.test(trimmed);
}

/**
 * Checks whether a professional registry value has a valid shape.
 *
 * @param value - The candidate registry.
 * @returns `true` when the trimmed value matches the registry pattern.
 */
export function isValidProfessionalRegistry(value: string): boolean {
  return regex.professionalRegistry.test(value.trim());
}

/**
 * Checks whether a value is an acceptable single or full person name.
 *
 * @param value - The candidate name.
 * @returns `true` between 2 and 120 characters and matching the name pattern.
 */
export function isValidPersonName(value: string): boolean {
  const trimmed = value.trim();
  return trimmed.length >= 2 && trimmed.length <= 120 && regex.singleOrFullName.test(trimmed);
}

/**
 * Checks whether a value is an acceptable full name with at least two words.
 *
 * @param value - The candidate full name.
 * @returns `true` between 3 and 120 characters and matching the full-name pattern.
 */
export function isValidFullName(value: string): boolean {
  const trimmed = value.trim();
  return trimmed.length >= 3 && trimmed.length <= 120 && regex.name.test(trimmed);
}

const LEADING_PERSON_TITLE_REGEX =
  /^(?:(?:dr|dra|doutora?|profa?|professora?|psi|psic|psic[oó]log[oa]|msc|mestr[ea]|phd|esp|sr|sra|srta)(?:[.\s]+|$)|(?:me|ma)\.(?:\s+|$))/i;
const TRAILING_PERSON_TITLE_REGEX = /\s+(?:msc|phd|esp)\.?\s*$/i;

/**
 * Removes leading and trailing professional/academic titles from a person's name
 * without altering regular names such as "Drauzio Varella" or "Psiana Souza".
 */
export function stripPersonNameTitles(value: string): string {
  let cleaned = value.trim().replace(/\s+/g, " ");
  let previous = "";
  while (cleaned && cleaned !== previous) {
    previous = cleaned;
    cleaned = cleaned.replace(LEADING_PERSON_TITLE_REGEX, "").trim();
  }
  cleaned = cleaned.replace(TRAILING_PERSON_TITLE_REGEX, "").trim();
  return cleaned;
}

/**
 * Sanitizes a display name received from an OAuth provider (such as Google)
 * so professional titles, emojis, and invalid symbols are stripped without blocking sign-in.
 */
export function sanitizeOAuthPersonName(rawName: string | null | undefined): string | null {
  if (!rawName) return null;
  const withoutEmoji = rawName.replace(regex.emojiChars, " ");
  const withoutInvalidChars = withoutEmoji.replace(/[^\p{L}\p{M}\s'.-]/gu, " ");
  const stripped = stripPersonNameTitles(withoutInvalidChars).replace(/\s+/g, " ").trim().slice(0, 120);
  if (!stripped) return null;
  return stripped;
}

/**
 * Extracts the first name for the dashboard greeting ("Olá, Dr(a). <nome>"),
 * ensuring any residual title is stripped so titles are never repeated.
 */
export function formatGreetingFirstName(rawName: string | null | undefined): string {
  const stripped = stripPersonNameTitles(rawName ?? "");
  const firstWord = stripped.split(/\s+/)[0];
  return firstWord || "Profissional";
}

/**
 * Checks whether a value contains no emoji characters.
 *
 * @param value - The candidate text.
 * @returns `true` when no emoji is present.
 */
export function hasNoEmoji(value: string): boolean {
  return regex.noEmoji.test(value);
}

/**
 * Checks whether a value is an acceptable specialty title.
 *
 * @param value - The candidate title.
 * @returns `true` between 2 and 100 characters and matching the title pattern.
 */
export function isValidSpecialtyTitle(value: string): boolean {
  const trimmed = value.trim();
  return trimmed.length >= 2 && trimmed.length <= 100 && regex.professionalTitle.test(trimmed);
}

/**
 * Checks whether a value is a valid `HH:MM` time.
 *
 * @param value - The candidate time.
 * @returns `true` when the trimmed value matches the time pattern.
 */
export function isValidTimeHHMM(value: string): boolean {
  return regex.time.test(value.trim());
}

/**
 * Checks whether a value is a real `DD/MM/YYYY` calendar date.
 *
 * @param value - The candidate date.
 * @returns `true` when the format matches and the day exists in that month.
 */
export function isValidDateBR(value: string): boolean {
  const trimmed = value.trim();
  if (!regex.dateBR.test(trimmed)) return false;
  const [dd, mm, yyyy] = trimmed.split("/").map(Number);
  const candidate = new Date(Date.UTC(yyyy, mm - 1, dd));
  return candidate.getUTCFullYear() === yyyy && candidate.getUTCMonth() === mm - 1 && candidate.getUTCDate() === dd;
}

/**
 * Checks whether a password satisfies the sign-up strength policy.
 *
 * @param value - The candidate password.
 * @returns `true` when the value matches the strong-password pattern.
 */
export function isStrongPassword(value: string): boolean {
  return regex.passwordStrong.test(value);
}
