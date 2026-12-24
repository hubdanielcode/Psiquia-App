import {
  addDaysUTC3,
  formatDateDDMMYY,
  formatDateISOKeyUTC3,
  getUTC3Parts,
} from "@/shared/datetime/date-utils";
import {
  generateScheduleSlots,
  getSlotBlockReason,
  type BlockedSlotDTO,
  type ScheduleConfigDTO,
} from "@/modules/clinical/domain/clinic-utils";

const RESERVED_BOOKING_SLUGS = new Set([
  "dashboard",
  "patients",
  "billing",
  "fiscal",
  "auth",
  "sign-in",
  "sign-up",
  "recover-password",
  "api",
  "admin",
  "agendar",
  "book",
  "psychologists",
  "psicologos",
  "appointments",
  "documents",
  "termos",
  "terms",
  "privacidade",
  "privacy",
  "reembolso",
  "refund",
  "dpa",
]);

const WEEKDAY_SHORT = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"] as const;
const WEEKDAY_FULL = [
  "Domingo",
  "Segunda-feira",
  "Terça-feira",
  "Quarta-feira",
  "Quinta-feira",
  "Sexta-feira",
  "Sábado",
] as const;

export interface PublicSlotOption {
  totalMinutes: number;
  hour: number;
  minute: number;
  label: string;
}

export interface PublicAvailableDay {
  isoKey: string;
  dateFormatted: string;
  weekdayShort: string;
  weekdayFull: string;
  dayNumber: string;
  slots: PublicSlotOption[];
}

export interface BookedIntervalLike {
  date: Date | string;
  durationMinutes?: number | null;
}

/**
 * Converts a user-entered slug into a clean URL-safe booking slug.
 *
 * @param raw - Raw slug or professional name entered by the user.
 * @returns Normalized URL-safe slug, or `null` if shorter than 3 chars, longer than 50 chars, or reserved.
 */
export function normalizeBookingSlug(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const cleaned = raw
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .replace(/-{2,}/g, "-");

  if (cleaned.length < 3 || cleaned.length > 50) return null;
  if (RESERVED_BOOKING_SLUGS.has(cleaned)) return null;
  return cleaned;
}

/**
 * Checks whether a candidate slot `[slotStartMinutes, slotStartMinutes + slotDurationMinutes)`
 * overlaps any existing booked appointment on the same UTC-3 day.
 *
 * @param slotStartMinutes - Candidate slot start time in minutes since UTC-3 midnight.
 * @param slotDurationMinutes - Candidate slot duration in minutes.
 * @param bookedOnSameDay - Existing booked intervals on that UTC-3 day.
 * @returns `true` if the candidate slot overlaps any booked interval.
 */
export function doesSlotOverlapBooked(
  slotStartMinutes: number,
  slotDurationMinutes: number,
  bookedOnSameDay: Array<{ startMinutes: number; endMinutes: number }>
): boolean {
  const slotEnd = slotStartMinutes + slotDurationMinutes;
  for (const b of bookedOnSameDay) {
    if (slotStartMinutes < b.endMinutes && slotEnd > b.startMinutes) {
      return true;
    }
  }
  return false;
}

/**
 * Computes sanitized public self-booking slots across the next `days` UTC-3 days,
 * automatically respecting custom working hours, slot durations, active weekdays,
 * blocked slots, minimum lead time today, and existing appointments without exposing patient data.
 *
 * @param config - Clinic schedule configuration defining hours, duration, and working days.
 * @param blockedSlots - Weekly recurring and date-specific blocked intervals.
 * @param bookedAppointments - Existing appointments used only for overlap exclusion.
 * @param now - Reference instant in UTC-3.
 * @param days - Number of future days to compute (clamped to `1..31`).
 * @param minLeadMinutesToday - Minimum notice in minutes required for same-day bookings.
 * @returns Array of days that have at least one open public slot.
 */
export function computePublicAvailableSlots(
  config: ScheduleConfigDTO,
  blockedSlots: BlockedSlotDTO[],
  bookedAppointments: BookedIntervalLike[],
  now: Date = new Date(),
  days = 14,
  minLeadMinutesToday = 120
): PublicAvailableDay[] {
  const baseSlots = generateScheduleSlots(config);
  const todayKey = formatDateISOKeyUTC3(now);
  const nowParts = getUTC3Parts(now);
  const nowMinutes = nowParts.hour * 60 + nowParts.minute;

  // Group booked intervals by UTC-3 date key
  const bookedByDay = new Map<string, Array<{ startMinutes: number; endMinutes: number }>>();
  for (const appt of bookedAppointments) {
    const d = appt.date instanceof Date ? appt.date : new Date(appt.date);
    const key = formatDateISOKeyUTC3(d);
    const parts = getUTC3Parts(d);
    const startMin = parts.hour * 60 + parts.minute;
    const dur = Math.max(15, appt.durationMinutes ?? 60);
    const list = bookedByDay.get(key) ?? [];
    list.push({ startMinutes: startMin, endMinutes: startMin + dur });
    bookedByDay.set(key, list);
  }

  const results: PublicAvailableDay[] = [];
  const safeDays = Math.max(1, Math.min(31, days));

  for (let offset = 0; offset < safeDays; offset += 1) {
    const dayDate = addDaysUTC3(now, offset);
    const isoKey = formatDateISOKeyUTC3(dayDate);
    const parts = getUTC3Parts(dayDate);
    const dayBooked = bookedByDay.get(isoKey) ?? [];

    const openSlots: PublicSlotOption[] = [];
    for (const slot of baseSlots) {
      if (isoKey === todayKey && slot.totalMinutes < nowMinutes + minLeadMinutesToday) {
        continue;
      }

      const blockReason = getSlotBlockReason(
        isoKey,
        parts.dayOfWeek,
        slot.totalMinutes,
        config.slotDurationMinutes,
        config,
        blockedSlots
      );
      if (blockReason) continue;

      if (doesSlotOverlapBooked(slot.totalMinutes, config.slotDurationMinutes, dayBooked)) {
        continue;
      }

      openSlots.push(slot);
    }

    if (openSlots.length > 0) {
      results.push({
        isoKey,
        dateFormatted: formatDateDDMMYY(dayDate),
        weekdayShort: WEEKDAY_SHORT[parts.dayOfWeek],
        weekdayFull: WEEKDAY_FULL[parts.dayOfWeek],
        dayNumber: String(parts.day).padStart(2, "0"),
        slots: openSlots,
      });
    }
  }

  return results;
}
