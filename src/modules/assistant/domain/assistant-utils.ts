import { WORKING_HOURS, addDaysUTC3, formatDateDDMMYY, formatDateISOKeyUTC3, formatHourUTC3, getUTC3Parts } from "@/shared/datetime/date-utils";
import { generatePixBrCode } from "@/modules/billing/domain/pix-brcode";

export const MAX_APPOINTMENT_PRICE_CENTS = 10_000_000; // R$ 100.000,00

export type WhatsAppTemplateKey = "confirm" | "payment" | "reschedule";

export interface FinancialAppointmentLike {
  id: string;
  name: string;
  date: string | Date;
  isPaid: boolean;
  priceCents?: number | null;
}

export interface FinancialSummary {
  monthReceivedCents: number;
  monthPendingCents: number;
  totalPendingCents: number;
  monthPaidCount: number;
  monthUnpaidCount: number;
  totalUnpaidCount: number;
  monthUnpricedCount: number;
}

export interface DayFreeSlots {
  isoKey: string;
  dateFormatted: string;
  weekdayShort: string;
  freeHours: number[];
}

const WEEKDAY_SHORT_PT_BR = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"] as const;

/**
 * Normalizes a Brazilian phone/WhatsApp string to international digits (e.g. 5511999998888)
 * suitable for `https://wa.me/<digits>`.
 *
 * @param raw - Raw user-supplied phone string, or null/undefined.
 * @returns Normalized E.164 digit string without `+`, or `null` if invalid.
 */
export function normalizeBrazilWhatsAppPhone(raw: string | null | undefined): string | null {
  if (!raw) return null;
  let digits = raw.replace(/\D/g, "");
  if (digits.startsWith("00")) {
    digits = digits.slice(2);
  }
  if (digits.startsWith("0") && (digits.length === 11 || digits.length === 12)) {
    digits = digits.slice(1);
  }

  // Local Brazilian DDD + 8 or 9 digits -> prepend Brazil country code 55
  if (digits.length === 10 || digits.length === 11) {
    return `55${digits}`;
  }

  // Already includes country code (e.g., 55 + DDD + 8/9 digits = 12/13 digits, or other E.164 up to 15)
  if (digits.length >= 12 && digits.length <= 15) {
    return digits;
  }

  return null;
}

/**
 * Deterministic BRL currency formatter (avoids non-breaking-space differences across OS/Node locales).
 *
 * @param cents - Monetary amount in integer BRL centavos.
 * @returns Formatted BRL string (e.g. `"R$ 200,50"` or `"R$ 1.250,00"`).
 */
export function formatBRL(cents: number): string {
  const safeCents = Number.isFinite(cents) ? Math.round(cents) : 0;
  const isNegative = safeCents < 0;
  const abs = Math.abs(safeCents);
  const reais = Math.floor(abs / 100);
  const remCents = abs % 100;
  const reaisFormatted = String(reais).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  const centsFormatted = String(remCents).padStart(2, "0");
  return `${isNegative ? "-" : ""}R$ ${reaisFormatted},${centsFormatted}`;
}

/**
 * Formats integer cents for a plain BRL text input (e.g. `20000` -> `"200,00"`).
 *
 * @param cents - Monetary amount in BRL centavos, or null/undefined.
 * @returns Plain comma-decimal string for inputs, or `""` when unset or non-finite.
 */
export function formatCentsForInput(cents: number | null | undefined): string {
  if (cents === null || cents === undefined || !Number.isFinite(cents)) {
    return "";
  }
  const abs = Math.max(0, Math.round(cents));
  const reais = Math.floor(abs / 100);
  const remCents = abs % 100;
  return `${reais},${String(remCents).padStart(2, "0")}`;
}

/**
 * Parses a user-typed BRL value (`"200"`, `"200,50"`, `"R$ 1.250,90"`, `"150.00"`) into integer centavos.
 *
 * @param raw - Raw BRL input string, or null/undefined.
 * @returns `{ valid: true, cents }` (with `cents: null` for empty input) or `{ valid: false }` if malformed or out of bounds.
 */
export function parseBRLInputToCents(raw: string | null | undefined): { valid: true; cents: number | null } | { valid: false } {
  if (raw === null || raw === undefined) {
    return { valid: true, cents: null };
  }
  const trimmed = raw.trim();
  if (!trimmed) {
    return { valid: true, cents: null };
  }

  // Strip currency prefix and whitespace
  const cleaned = trimmed.replace(/^r\$\s*/i, "").replace(/\s+/g, "");
  if (!/^\d[\d.,]*$/.test(cleaned)) {
    return { valid: false };
  }

  let normalizedNumber: string;
  if (cleaned.includes(",") && cleaned.includes(".")) {
    // Brazilian format: 1.250,90 (dots are thousands, last comma is decimal)
    const lastComma = cleaned.lastIndexOf(",");
    const lastDot = cleaned.lastIndexOf(".");
    if (lastComma > lastDot) {
      normalizedNumber = cleaned.replace(/\./g, "").replace(",", ".");
    } else {
      // US format: 1,250.90
      normalizedNumber = cleaned.replace(/,/g, "");
    }
  } else if (cleaned.includes(",")) {
    const parts = cleaned.split(",");
    if (parts.length > 2 || parts[1].length > 2) {
      return { valid: false };
    }
    normalizedNumber = `${parts[0]}.${parts[1]}`;
  } else if (cleaned.includes(".")) {
    const parts = cleaned.split(".");
    if (parts.length === 2 && parts[1].length <= 2) {
      normalizedNumber = cleaned;
    } else if (parts.slice(1).every((p) => p.length === 3)) {
      // Thousands separator like "1.200"
      normalizedNumber = parts.join("");
    } else {
      return { valid: false };
    }
  } else {
    normalizedNumber = cleaned;
  }

  const parsed = Number(normalizedNumber);
  if (!Number.isFinite(parsed) || parsed < 0) {
    return { valid: false };
  }

  const cents = Math.round(parsed * 100);
  if (cents > MAX_APPOINTMENT_PRICE_CENTS) {
    return { valid: false };
  }

  return { valid: true, cents };
}

export interface WhatsAppMessageOptions {
  neutralCopy?: boolean;
  pixKey?: string | null;
  pixReceiverName?: string | null;
  pixCity?: string | null;
  appointmentId?: string | null;
  whatsappCallLink?: string | null;
}

/**
 * Extracts only the person's first name for warmer, more personal reminders and billing messages.
 *
 * @param name - Full or partial name string.
 * @param fallback - Value returned when the input is empty or whitespace-only.
 * @returns Trimmed first token of `name`, or `fallback`.
 */
export function extractFirstName(name: string | null | undefined, fallback = ""): string {
  const trimmed = (name ?? "").trim();
  if (!trimmed) return fallback;
  return trimmed.split(/\s+/)[0] || fallback;
}

/**
 * Generates warm, professional PT-BR WhatsApp messages strictly using UTC-3 dates
 * and addressing the patient by their first name only.
 * Supports ultra-neutral CFP lock-screen copy (`neutralCopy: true`) and automatic
 * EMVCo Pix Copia e Cola embedding when `pixKey` is configured.
 *
 * @param template - Message template variant (`"confirm"`, `"payment"`, or `"reschedule"`).
 * @param appt - Appointment summary containing patient name, date, and optional price in centavos.
 * @param options - Optional privacy, Pix BR Code, and WhatsApp video call settings.
 * @returns Ready-to-send PT-BR WhatsApp message body.
 */
export function buildWhatsAppMessage(
  template: WhatsAppTemplateKey,
  appt: { name: string; date: Date | string; priceCents?: number | null },
  options?: WhatsAppMessageOptions,
): string {
  const firstName = extractFirstName(appt.name, appt.name.trim());
  const dateObj = appt.date instanceof Date ? appt.date : new Date(appt.date);
  const formattedDate = formatDateDDMMYY(dateObj);
  const formattedHour = formatHourUTC3(dateObj);
  const neutral = Boolean(options?.neutralCopy);
  const priceSegment = typeof appt.priceCents === "number" && appt.priceCents > 0 ? ` no valor de ${formatBRL(appt.priceCents)}` : "";

  if (template === "confirm") {
    const callSuffix = options?.whatsappCallLink?.trim() ? `\n\nLink da chamada de vídeo: ${options.whatsappCallLink.trim()}` : "";
    if (neutral) {
      return `Olá ${firstName}, tudo bem? Passando para confirmar seu compromisso no dia ${formattedDate} às ${formattedHour}. Posso contar com a sua presença?${callSuffix}`;
    }
    return `Olá ${firstName}, tudo bem? Passando para confirmar nossa sessão no dia ${formattedDate} às ${formattedHour}. Posso contar com a sua presença?${callSuffix}`;
  }

  if (template === "reschedule") {
    if (neutral) {
      return `Olá ${firstName}, tudo bem? Gostaria de verificar se precisamos reagendar seu compromisso do dia ${formattedDate} às ${formattedHour}. Qual horário fica melhor para você?`;
    }
    return `Olá ${firstName}, tudo bem? Gostaria de verificar se precisamos reagendar sua sessão do dia ${formattedDate} às ${formattedHour}. Qual horário fica melhor para você?`;
  }

  const eventLabel = neutral ? "ao compromisso" : "à sua sessão";
  const pixKey = options?.pixKey?.trim();
  if (pixKey) {
    const brCode = generatePixBrCode({
      pixKey,
      receiverName: options?.pixReceiverName,
      city: options?.pixCity,
      amountCents: appt.priceCents,
      txid: options?.appointmentId ? `Psiquia${options.appointmentId.replace(/[^A-Za-z0-9]/g, "").slice(0, 12)}` : undefined,
    });

    if (brCode) {
      return [
        `Olá ${firstName}, tudo bem? Passando para lembrar do pagamento${priceSegment} referente ${eventLabel} do dia ${formattedDate} às ${formattedHour}.`,
        "",
        `Chave Pix: ${pixKey}`,
        `Pix Copia e Cola:\n${brCode}`,
        "",
        "Qualquer dúvida estou à disposição!",
      ].join("\n");
    }
  }

  return `Olá ${firstName}, tudo bem? Passando para lembrar do pagamento${priceSegment} referente ${eventLabel} do dia ${formattedDate} às ${formattedHour}. Caso prefira, posso enviar a chave Pix por aqui. Qualquer dúvida estou à disposição!`;
}

/**
 * Builds a zero-cost `wa.me` deep link. When a valid Brazilian phone is provided,
 * opens the direct chat; otherwise opens WhatsApp's contact picker with the message prefilled.
 *
 * @param phone - Optional recipient phone number in any Brazilian or E.164 format.
 * @param message - Plain-text message to URL-encode into the deep link.
 * @returns `https://wa.me/...` deep link URL.
 */
export function buildWhatsAppUrl(phone: string | null | undefined, message: string): string {
  const normalized = normalizeBrazilWhatsAppPhone(phone);
  const encoded = encodeURIComponent(message);
  if (normalized) {
    return `https://wa.me/${normalized}?text=${encoded}`;
  }
  return `https://wa.me/?text=${encoded}`;
}

/**
 * Computes monthly received/pending revenue and total overdue balance in BRL centavos,
 * strictly partitioned by the current UTC-3 calendar month.
 *
 * @param appointments - Professional's appointments already scoped by ownership.
 * @param now - Reference instant used to determine the active UTC-3 calendar month.
 * @returns Aggregated monthly and overall revenue counters in BRL centavos.
 */
export function computeFinancialSummary(appointments: FinancialAppointmentLike[], now: Date = new Date()): FinancialSummary {
  const nowParts = getUTC3Parts(now);

  let monthReceivedCents = 0;
  let monthPendingCents = 0;
  let totalPendingCents = 0;
  let monthPaidCount = 0;
  let monthUnpaidCount = 0;
  let totalUnpaidCount = 0;
  let monthUnpricedCount = 0;

  for (const appt of appointments) {
    const dateObj = appt.date instanceof Date ? appt.date : new Date(appt.date);
    const parts = getUTC3Parts(dateObj);
    const cents = typeof appt.priceCents === "number" && appt.priceCents > 0 ? appt.priceCents : 0;
    const isSameMonth = parts.year === nowParts.year && parts.monthIndex === nowParts.monthIndex;

    if (!appt.isPaid) {
      totalUnpaidCount += 1;
      totalPendingCents += cents;
    }

    if (isSameMonth) {
      if (appt.priceCents === null || appt.priceCents === undefined) {
        monthUnpricedCount += 1;
      }
      if (appt.isPaid) {
        monthPaidCount += 1;
        monthReceivedCents += cents;
      } else {
        monthUnpaidCount += 1;
        monthPendingCents += cents;
      }
    }
  }

  return {
    monthReceivedCents,
    monthPendingCents,
    totalPendingCents,
    monthPaidCount,
    monthUnpaidCount,
    totalUnpaidCount,
    monthUnpricedCount,
  };
}

/**
 * Finds open 1-hour slots (`08:00h`–`20:00h` UTC-3) across the next `days` calendar days.
 *
 * @param appointments - Existing appointments whose UTC-3 hours are already occupied.
 * @param startDate - Starting reference instant in UTC-3.
 * @param days - Number of consecutive calendar days to inspect.
 * @returns Per-day list of available UTC-3 hours.
 */
export function findFreeSlotsInRange(appointments: Array<{ date: string | Date }>, startDate: Date = new Date(), days = 5): DayFreeSlots[] {
  const occupiedByDay = new Map<string, Set<number>>();
  for (const appt of appointments) {
    const d = appt.date instanceof Date ? appt.date : new Date(appt.date);
    const key = formatDateISOKeyUTC3(d);
    const { hour } = getUTC3Parts(d);
    const set = occupiedByDay.get(key) ?? new Set<number>();
    set.add(hour);
    occupiedByDay.set(key, set);
  }

  const nowParts = getUTC3Parts(startDate);
  const todayKey = formatDateISOKeyUTC3(startDate);
  const result: DayFreeSlots[] = [];

  for (let offset = 0; offset < days; offset += 1) {
    const dayDate = addDaysUTC3(startDate, offset);
    const isoKey = formatDateISOKeyUTC3(dayDate);
    const parts = getUTC3Parts(dayDate);
    const occupied = occupiedByDay.get(isoKey) ?? new Set<number>();

    const freeHours = WORKING_HOURS.filter((h) => {
      if (occupied.has(h)) return false;
      if (isoKey === todayKey && h <= nowParts.hour) return false;
      return true;
    });

    result.push({
      isoKey,
      dateFormatted: formatDateDDMMYY(dayDate),
      weekdayShort: WEEKDAY_SHORT_PT_BR[parts.dayOfWeek],
      freeHours: [...freeHours],
    });
  }

  return result;
}
