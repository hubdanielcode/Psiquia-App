import { addDaysUTC3, addMonthsUTC3, formatDateISOKeyUTC3, formatHourLabel, getUTC3Parts } from "@/shared/datetime/date-utils";
import { REGEX, unmaskDigits } from "@/shared/validation/masks-and-regex";

export const ALLOWED_SLOT_DURATIONS = [30, 45, 50, 60] as const;
export type SlotDurationMinutes = (typeof ALLOWED_SLOT_DURATIONS)[number];

export type RecurrenceFrequency = "WEEKLY" | "BIWEEKLY" | "MONTHLY";
export const MAX_RECURRENCE_OCCURRENCES = 24;

export interface ScheduleConfigDTO {
  workStartMinutes: number; // e.g., 480 (08:00)
  workEndMinutes: number; // e.g., 1200 (20:00)
  slotDurationMinutes: number; // 30 | 45 | 50 | 60
  workingDays: number[]; // 0 (Dom) .. 6 (Sáb)
}

export interface BlockedSlotDTO {
  id: string;
  title: string;
  dayOfWeek: number | null; // 0..6 for weekly recurring block
  dateIso: string | null; // YYYY-MM-DD (UTC-3) for specific holiday/day-off
  startMinutes: number;
  endMinutes: number;
}

export interface ScheduleTimeSlot {
  totalMinutes: number;
  hour: number;
  minute: number;
  label: string;
}

export const DEFAULT_SCHEDULE_CONFIG: ScheduleConfigDTO = {
  workStartMinutes: 480, // 08:00
  workEndMinutes: 1200, // 20:00
  slotDurationMinutes: 60,
  workingDays: [1, 2, 3, 4, 5, 6, 0],
};

/**
 * Strips all non-numeric characters from a CPF string.
 *
 * @param raw - Raw CPF string (formatted or unformatted), or null/undefined.
 * @returns Digits-only CPF string.
 */
export function cleanCPF(raw: string | null | undefined): string {
  return unmaskDigits(raw);
}

/**
 * Validates a Brazilian CPF using the official Receita Federal Modulo-11 algorithm.
 *
 * @param raw - Raw CPF string (formatted or digits-only), or null/undefined.
 * @returns `true` if the CPF has 11 non-identical digits with valid check digits.
 */
export function isValidCPF(raw: string | null | undefined): boolean {
  const digits = cleanCPF(raw);
  if (!REGEX.CPF_DIGITS.test(digits)) return false;
  if (REGEX.CPF_REPEATED.test(digits)) return false;

  let sum = 0;
  for (let i = 0; i < 9; i += 1) {
    sum += Number(digits[i]) * (10 - i);
  }
  let rem = (sum * 10) % 11;
  if (rem === 10) rem = 0;
  if (rem !== Number(digits[9])) return false;

  sum = 0;
  for (let i = 0; i < 10; i += 1) {
    sum += Number(digits[i]) * (11 - i);
  }
  rem = (sum * 10) % 11;
  if (rem === 10) rem = 0;
  return rem === Number(digits[10]);
}

/**
 * Formats an 11-digit CPF as `"000.000.000-00"`.
 *
 * @param raw - Raw CPF string, or null/undefined.
 * @returns Formatted CPF string, or the trimmed original value when incomplete.
 */
export function formatCPF(raw: string | null | undefined): string {
  const digits = cleanCPF(raw);
  if (digits.length !== 11) return raw?.trim() ?? "";
  return `${digits.slice(0, 3)}.${digits.slice(3, 6)}.${digits.slice(6, 9)}-${digits.slice(9)}`;
}

/**
 * Formats minutes since midnight (e.g., `510`) as `"08:30h"`.
 *
 * @param totalMinutes - Minutes elapsed since midnight (`0..1439`).
 * @returns Formatted `"HH:MMh"` label.
 */
export function formatMinutesToTimeLabel(totalMinutes: number): string {
  const clamped = Math.max(0, Math.min(23 * 60 + 59, Math.floor(totalMinutes)));
  const hour = Math.floor(clamped / 60);
  const minute = clamped % 60;
  return formatHourLabel(hour, minute);
}

/**
 * Formats minutes since midnight as `"HH:MM"` for HTML time inputs.
 *
 * @param totalMinutes - Minutes elapsed since midnight (`0..1439`).
 * @returns Zero-padded `"HH:MM"` string.
 */
export function formatMinutesToHHMM(totalMinutes: number): string {
  const clamped = Math.max(0, Math.min(23 * 60 + 59, Math.floor(totalMinutes)));
  const hour = Math.floor(clamped / 60);
  const minute = clamped % 60;
  return `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
}

/**
 * Parses `"HH:MM"` into minutes since midnight.
 *
 * @param value - Time string in `"HH:MM"` format.
 * @returns Minutes since midnight (`0..1439`), or `null` if malformed.
 */
export function parseHHMMToMinutes(value: string): number | null {
  const match = REGEX.TIME_HHMM.exec(value.trim());
  if (!match) return null;
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  return hour * 60 + minute;
}

/**
 * Generates ordered time slots from `workStartMinutes` through `workEndMinutes`
 * using the configured slot duration step.
 *
 * @param config - Clinic schedule configuration (defaults to {@link DEFAULT_SCHEDULE_CONFIG}).
 * @returns Ordered array of {@link ScheduleTimeSlot} entries for the day.
 */
export function generateScheduleSlots(
  config: ScheduleConfigDTO = DEFAULT_SCHEDULE_CONFIG
): ScheduleTimeSlot[] {
  const step = ALLOWED_SLOT_DURATIONS.includes(
    config.slotDurationMinutes as SlotDurationMinutes
  )
    ? config.slotDurationMinutes
    : 60;
  const start = Math.max(360, Math.min(21 * 60, config.workStartMinutes));
  const end = Math.max(start, Math.min(22 * 60, config.workEndMinutes));

  const slots: ScheduleTimeSlot[] = [];
  for (let m = start; m <= end; m += step) {
    const hour = Math.floor(m / 60);
    const minute = m % 60;
    slots.push({
      totalMinutes: m,
      hour,
      minute,
      label: formatHourLabel(hour, minute),
    });
  }
  return slots;
}

/**
 * Checks whether a given date/time slot is blocked by clinic working days or a {@link BlockedSlotDTO}.
 *
 * @param dayIsoKey - UTC-3 date key in `YYYY-MM-DD` format.
 * @param dayOfWeek - UTC-3 weekday index (`0` = Sunday .. `6` = Saturday).
 * @param startMinutes - Candidate slot start in minutes since midnight.
 * @param durationMinutes - Candidate slot duration in minutes.
 * @param config - Clinic schedule configuration.
 * @param blockedSlots - Weekly recurring and date-specific blocked intervals.
 * @returns PT-BR block reason if unavailable, or `null` if open.
 */
export function getSlotBlockReason(
  dayIsoKey: string,
  dayOfWeek: number,
  startMinutes: number,
  durationMinutes: number,
  config: ScheduleConfigDTO,
  blockedSlots: BlockedSlotDTO[]
): string | null {
  if (!config.workingDays.includes(dayOfWeek)) {
    return "Dia sem atendimento";
  }

  const slotEnd = startMinutes + Math.max(15, durationMinutes);

  for (const block of blockedSlots) {
    const matchesDay =
      (block.dateIso !== null && block.dateIso === dayIsoKey) ||
      (block.dateIso === null &&
        block.dayOfWeek !== null &&
        block.dayOfWeek === dayOfWeek);

    if (!matchesDay) continue;

    // Interval overlap: [startMinutes, slotEnd) overlaps [block.startMinutes, block.endMinutes)
    if (startMinutes < block.endMinutes && slotEnd > block.startMinutes) {
      return block.title || "Horário bloqueado";
    }
  }

  return null;
}

const WEEKDAY_NAMES_FULL_PT_BR = [
  "Domingo",
  "Segunda-feira",
  "Terça-feira",
  "Quarta-feira",
  "Quinta-feira",
  "Sexta-feira",
  "Sábado",
] as const;

/**
 * Validates whether a concrete UTC-3 appointment `Date` is open according to the
 * clinic's configured working days, working hours, and blocked slots.
 *
 * @param date - Candidate appointment `Date` in UTC-3.
 * @param durationMinutes - Candidate session duration in minutes.
 * @param config - Clinic schedule configuration.
 * @param blockedSlots - Weekly recurring and date-specific blocked intervals.
 * @returns PT-BR error message if closed or blocked, or `null` if available.
 */
export function checkScheduleAvailabilityForDate(
  date: Date,
  durationMinutes: number,
  config: ScheduleConfigDTO,
  blockedSlots: BlockedSlotDTO[]
): string | null {
  const parts = getUTC3Parts(date);
  const isoKey = formatDateISOKeyUTC3(date);
  const startMinutes = parts.hour * 60 + parts.minute;
  const weekdayName = WEEKDAY_NAMES_FULL_PT_BR[parts.dayOfWeek];

  if (!config.workingDays.includes(parts.dayOfWeek)) {
    return `A agenda está fechada em ${weekdayName} (dia sem atendimento).`;
  }

  if (startMinutes < config.workStartMinutes || startMinutes > config.workEndMinutes) {
    return `O horário ${formatMinutesToTimeLabel(startMinutes)} está fora do seu expediente configurado (${formatMinutesToTimeLabel(config.workStartMinutes)} às ${formatMinutesToTimeLabel(config.workEndMinutes)}).`;
  }

  const blockReason = getSlotBlockReason(
    isoKey,
    parts.dayOfWeek,
    startMinutes,
    durationMinutes,
    config,
    blockedSlots
  );

  if (blockReason) {
    return `Este horário está bloqueado na sua agenda (${blockReason}).`;
  }

  return null;
}

export interface ExistingAppointmentInterval {
  id?: string;
  name?: string;
  date: Date | string;
  durationMinutes?: number | null;
}

/**
 * Checks whether a candidate appointment `[candidateDate, candidateDate + duration)` overlaps
 * any existing appointment. Adjacent slots do not overlap.
 *
 * @param candidateDate - Candidate appointment start instant.
 * @param candidateDurationMinutes - Candidate appointment duration in minutes.
 * @param existingAppointments - Existing appointments to check against.
 * @param excludeAppointmentId - Optional appointment ID to exclude (when editing/rescheduling).
 * @returns The first overlapping appointment, or `null` if no conflict exists.
 */
export function findOverlappingAppointment<T extends ExistingAppointmentInterval>(
  candidateDate: Date,
  candidateDurationMinutes: number,
  existingAppointments: T[],
  excludeAppointmentId?: string
): T | null {
  const startMs = candidateDate.getTime();
  const durationMs = Math.max(15, candidateDurationMinutes) * 60_000;
  const endMs = startMs + durationMs;

  for (const existing of existingAppointments) {
    if (excludeAppointmentId && existing.id === excludeAppointmentId) {
      continue;
    }

    const existingStartMs =
      existing.date instanceof Date
        ? existing.date.getTime()
        : new Date(existing.date).getTime();
    if (!Number.isFinite(existingStartMs)) continue;

    const existingDurationMs =
      Math.max(15, existing.durationMinutes ?? 60) * 60_000;
    const existingEndMs = existingStartMs + existingDurationMs;

    if (startMs < existingEndMs && endMs > existingStartMs) {
      return existing;
    }
  }

  return null;
}

/**
 * Formats a clear PT-BR error message when a candidate slot conflicts with an existing booking.
 *
 * @param conflict - The overlapping appointment interval.
 * @returns PT-BR conflict message referencing the conflicting UTC-3 time and patient name.
 */
export function formatAppointmentConflictMessage(
  conflict: ExistingAppointmentInterval
): string {
  const conflictDate =
    conflict.date instanceof Date ? conflict.date : new Date(conflict.date);
  const parts = getUTC3Parts(conflictDate);
  const timeLabel = formatMinutesToTimeLabel(parts.hour * 60 + parts.minute);
  const patientPart = conflict.name ? ` com ${conflict.name}` : "";
  return `Já existe um agendamento${patientPart} às ${timeLabel} que conflita com este horário. Escolha outro horário livre.`;
}

/**
 * Finds the best grid row (`totalMinutes`) for displaying an existing appointment
 * even if the clinic later changed its slot duration or working hours.
 *
 * @param appointmentMinutes - Appointment start time in minutes since UTC-3 midnight.
 * @param slots - Available schedule grid slots.
 * @returns Closest matching slot `totalMinutes`, or `null` if `slots` is empty.
 */
export function resolveGridRowMinutes(
  appointmentMinutes: number,
  slots: ScheduleTimeSlot[]
): number | null {
  if (slots.length === 0) return null;
  const exact = slots.find((s) => s.totalMinutes === appointmentMinutes);
  if (exact) return exact.totalMinutes;

  let closest = slots[0];
  let bestDiff = Math.abs(slots[0].totalMinutes - appointmentMinutes);
  for (const slot of slots) {
    const diff = Math.abs(slot.totalMinutes - appointmentMinutes);
    if (diff < bestDiff) {
      bestDiff = diff;
      closest = slot;
    }
  }
  return closest.totalMinutes;
}

/**
 * Generates UTC-3 occurrence dates for a `WEEKLY` (+7d), `BIWEEKLY` (+14d), or `MONTHLY` (+1m) series.
 *
 * @param startDate - First occurrence date in UTC-3.
 * @param frequency - Recurrence interval (`"WEEKLY"`, `"BIWEEKLY"`, or `"MONTHLY"`).
 * @param occurrences - Requested number of occurrences (clamped to `1..MAX_RECURRENCE_OCCURRENCES`).
 * @returns Ordered array of UTC-3 `Date` instances for the series.
 */
export function generateRecurrenceDates(
  startDate: Date,
  frequency: RecurrenceFrequency,
  occurrences: number
): Date[] {
  const safeCount = Math.max(
    1,
    Math.min(MAX_RECURRENCE_OCCURRENCES, Math.floor(occurrences))
  );
  const dates: Date[] = [];

  if (frequency === "MONTHLY") {
    for (let i = 0; i < safeCount; i += 1) {
      dates.push(addMonthsUTC3(startDate, i));
    }
    return dates;
  }

  const stepDays = frequency === "BIWEEKLY" ? 14 : 7;
  for (let i = 0; i < safeCount; i += 1) {
    dates.push(addDaysUTC3(startDate, i * stepDays));
  }
  return dates;
}
