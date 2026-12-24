/**
 * Fixed UTC-3 (Brasília) date utilities for Psiquia.
 * Guarantees deterministic DD/MM/YY formatting and 08:00h–20:00h weekly grid placement
 * regardless of the host server or browser timezone.
 */

import { REGEX } from "@/shared/validation/masks-and-regex";

export const UTC_MINUS_3_OFFSET_MS = -3 * 60 * 60 * 1000;

export const WORKING_HOURS = [8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20] as const;

export const PT_BR_MONTHS = [
  "Janeiro",
  "Fevereiro",
  "Março",
  "Abril",
  "Maio",
  "Junho",
  "Julho",
  "Agosto",
  "Setembro",
  "Outubro",
  "Novembro",
  "Dezembro",
] as const;

export const PT_BR_WEEKDAYS = [
  { key: 1, short: "Seg", full: "Segunda-feira" },
  { key: 2, short: "Ter", full: "Terça-feira" },
  { key: 3, short: "Qua", full: "Quarta-feira" },
  { key: 4, short: "Qui", full: "Quinta-feira" },
  { key: 5, short: "Sex", full: "Sexta-feira" },
  { key: 6, short: "Sáb", full: "Sábado" },
  { key: 0, short: "Dom", full: "Domingo" },
] as const;

export interface UTC3DateParts {
  year: number;
  monthIndex: number; // 0..11
  day: number; // 1..31
  hour: number; // 0..23
  minute: number; // 0..59
  dayOfWeek: number; // 0 (Dom) .. 6 (Sáb)
}

/**
 * Extracts calendar components of a `Date` as observed in fixed UTC-3.
 *
 * @param date - Instant to decompose in UTC-3.
 * @returns Calendar and clock components (`year`, `monthIndex`, `day`, `hour`, `minute`, `dayOfWeek`).
 */
export function getUTC3Parts(date: Date): UTC3DateParts {
  const shifted = new Date(date.getTime() + UTC_MINUS_3_OFFSET_MS);
  return {
    year: shifted.getUTCFullYear(),
    monthIndex: shifted.getUTCMonth(),
    day: shifted.getUTCDate(),
    hour: shifted.getUTCHours(),
    minute: shifted.getUTCMinutes(),
    dayOfWeek: shifted.getUTCDay(),
  };
}

/**
 * Builds a UTC `Date` representing `YYYY-MM-DD HH:MM:00` in fixed UTC-3.
 *
 * @param year - Full 4-digit year.
 * @param monthIndex - Zero-based month index (`0..11`).
 * @param day - Day of the month (`1..31`).
 * @param hour - Hour in UTC-3 (`0..23`, defaults to `8`).
 * @param minute - Minute in UTC-3 (`0..59`, defaults to `0`).
 * @returns UTC `Date` anchored to the specified UTC-3 wall-clock time.
 */
export function buildUTC3Date(year: number, monthIndex: number, day: number, hour = 8, minute = 0): Date {
  const utcMs = Date.UTC(year, monthIndex, day, hour, minute, 0, 0) - UTC_MINUS_3_OFFSET_MS;
  return new Date(utcMs);
}

/**
 * Formats a `Date` as exact `DD/MM/YY` in UTC-3 (e.g. `"05/12/26"`).
 *
 * @param date - Instant to format.
 * @returns Date formatted as `DD/MM/YY` in UTC-3.
 */
export function formatDateDDMMYY(date: Date): string {
  const { day, monthIndex, year } = getUTC3Parts(date);
  const dd = String(day).padStart(2, "0");
  const mm = String(monthIndex + 1).padStart(2, "0");
  const yy = String(Math.abs(year) % 100).padStart(2, "0");
  return `${dd}/${mm}/${yy}`;
}

/**
 * Formats a `Date` as `YYYY-MM-DD` in UTC-3 (for HTML date inputs and slot keys).
 *
 * @param date - Instant to format.
 * @returns ISO date key (`YYYY-MM-DD`) in UTC-3.
 */
export function formatDateISOKeyUTC3(date: Date): string {
  const { year, monthIndex, day } = getUTC3Parts(date);
  return `${year}-${String(monthIndex + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

/**
 * Converts an HTML date input string (`YYYY-MM-DD`) into `DD/MM/YY`.
 *
 * @param isoDate - ISO date string (`YYYY-MM-DD`).
 * @returns Formatted `DD/MM/YY` string, or `null` if malformed or not a real calendar date.
 */
export function isoDateToDDMMYY(isoDate: string): string | null {
  const match = REGEX.DATE_ISO.exec(isoDate.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const monthIndex = Number(match[2]) - 1;
  const day = Number(match[3]);
  if (monthIndex < 0 || monthIndex > 11) return null;
  const candidate = buildUTC3Date(year, monthIndex, day, 12);
  const parts = getUTC3Parts(candidate);
  if (parts.year !== year || parts.monthIndex !== monthIndex || parts.day !== day) {
    return null;
  }
  return formatDateDDMMYY(candidate);
}

/**
 * Parses a `DD/MM/YY` string (`2000–2099`) and clock time into a real UTC `Date` anchored to UTC-3.
 *
 * @param formattedDate - Date string in `DD/MM/YY` format.
 * @param hour - Hour in UTC-3 (`0..23`).
 * @param minute - Minute in UTC-3 (`0..59`, defaults to `0`).
 * @returns Valid UTC `Date`, or `null` if format, bounds, or calendar day is invalid.
 */
export function parseDDMMYYToUTC3Date(formattedDate: string, hour: number, minute = 0): Date | null {
  const match = REGEX.DATE_DD_MM_YY.exec(formattedDate.trim());
  if (!match) return null;

  const day = Number(match[1]);
  const monthIndex = Number(match[2]) - 1;
  const year = 2000 + Number(match[3]);

  if (
    monthIndex < 0 ||
    monthIndex > 11 ||
    !Number.isInteger(hour) ||
    hour < 0 ||
    hour > 23 ||
    !Number.isInteger(minute) ||
    minute < 0 ||
    minute > 59
  ) {
    return null;
  }

  const candidate = buildUTC3Date(year, monthIndex, day, hour, minute);
  const parts = getUTC3Parts(candidate);

  if (parts.year !== year || parts.monthIndex !== monthIndex || parts.day !== day || parts.hour !== hour || parts.minute !== minute) {
    return null;
  }

  return candidate;
}

/**
 * Formats an hour (and optional minute) as `"08:00h"` or `"08:30h"`.
 *
 * @param hour - Hour component (`0..23`).
 * @param minute - Minute component (`0..59`, defaults to `0`).
 * @returns Zero-padded `"HH:MMh"` label.
 */
export function formatHourLabel(hour: number, minute = 0): string {
  return `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}h`;
}

/**
 * Formats a `Date`'s time in UTC-3 as `"HH:MMh"`.
 *
 * @param date - Instant to format.
 * @returns Zero-padded `"HH:MMh"` time label in UTC-3.
 */
export function formatHourUTC3(date: Date): string {
  const { hour, minute } = getUTC3Parts(date);
  return `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}h`;
}

/**
 * Returns the 7 days (Monday through Sunday) of the week containing `anchorDate` in UTC-3.
 *
 * @param anchorDate - Any instant within the desired UTC-3 calendar week.
 * @returns Ordered 7-element array of day metadata objects from Monday to Sunday.
 */
export function getWeekDaysUTC3(anchorDate: Date): Array<{
  date: Date;
  isoKey: string;
  formatted: string;
  dayNumber: string;
  monthShort: string;
  weekdayShort: string;
  weekdayFull: string;
  isToday: boolean;
}> {
  const anchorParts = getUTC3Parts(anchorDate);
  const todayKey = formatDateISOKeyUTC3(new Date());

  // Monday = 0 offset, Sunday = 6 offset
  const diffToMonday = anchorParts.dayOfWeek === 0 ? -6 : 1 - anchorParts.dayOfWeek;
  const monday = buildUTC3Date(anchorParts.year, anchorParts.monthIndex, anchorParts.day + diffToMonday, 12);

  return PT_BR_WEEKDAYS.map((weekday, idx) => {
    const mondayParts = getUTC3Parts(monday);
    const dayDate = buildUTC3Date(mondayParts.year, mondayParts.monthIndex, mondayParts.day + idx, 12);
    const p = getUTC3Parts(dayDate);
    const isoKey = formatDateISOKeyUTC3(dayDate);

    return {
      date: dayDate,
      isoKey,
      formatted: formatDateDDMMYY(dayDate),
      dayNumber: String(p.day).padStart(2, "0"),
      monthShort: PT_BR_MONTHS[p.monthIndex].slice(0, 3),
      weekdayShort: weekday.short,
      weekdayFull: weekday.full,
      isToday: isoKey === todayKey,
    };
  });
}

/**
 * Shifts a `Date` by a number of days while preserving UTC-3 calendar alignment.
 *
 * @param date - Base instant.
 * @param days - Positive or negative integer day offset.
 * @returns Shifted `Date` preserving the original UTC-3 hour and minute.
 */
export function addDaysUTC3(date: Date, days: number): Date {
  const p = getUTC3Parts(date);
  return buildUTC3Date(p.year, p.monthIndex, p.day + days, p.hour, p.minute);
}

/**
 * Shifts a `Date` by a number of calendar months in UTC-3, clamping the day when
 * the target month has fewer days while preserving the exact UTC-3 hour and minute.
 *
 * @param date - Base instant.
 * @param months - Positive or negative integer month offset.
 * @returns Shifted `Date` in UTC-3.
 */
export function addMonthsUTC3(date: Date, months: number): Date {
  const p = getUTC3Parts(date);
  const totalMonths = p.year * 12 + p.monthIndex + months;
  const targetYear = Math.floor(totalMonths / 12);
  const targetMonthIndex = ((totalMonths % 12) + 12) % 12;
  const daysInTargetMonth = new Date(Date.UTC(targetYear, targetMonthIndex + 1, 0)).getUTCDate();
  const clampedDay = Math.min(p.day, daysInTargetMonth);
  return buildUTC3Date(targetYear, targetMonthIndex, clampedDay, p.hour, p.minute);
}

/**
 * Returns a human-friendly Portuguese relative description for an appointment time in UTC-3.
 *
 * @param appointmentDate - Scheduled appointment instant.
 * @param now - Reference instant (defaults to current time).
 * @returns PT-BR relative label (e.g. `"Começa em 15 min"`, `"Hoje às 14:00h (em 2h)"`, `"Amanhã às 09:00h"`).
 */
export function describeRelativeTimeUTC3(appointmentDate: Date, now: Date = new Date()): string {
  const diffMs = appointmentDate.getTime() - now.getTime();
  const diffMin = Math.round(diffMs / 60000);
  const apptKey = formatDateISOKeyUTC3(appointmentDate);
  const todayKey = formatDateISOKeyUTC3(now);
  const tomorrowKey = formatDateISOKeyUTC3(addDaysUTC3(now, 1));
  const hourStr = formatHourUTC3(appointmentDate);

  if (diffMin >= 0 && diffMin < 60) {
    return diffMin <= 1 ? "Começa agora" : `Começa em ${diffMin} min`;
  }
  if (apptKey === todayKey) {
    if (diffMin < 0) return `Hoje às ${hourStr} (já iniciada)`;
    const hours = Math.floor(diffMin / 60);
    return `Hoje às ${hourStr} (em ${hours}h)`;
  }
  if (apptKey === tomorrowKey) {
    return `Amanhã às ${hourStr}`;
  }
  return `${formatDateDDMMYY(appointmentDate)} às ${hourStr}`;
}
