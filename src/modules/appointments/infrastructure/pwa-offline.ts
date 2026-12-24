import { formatDateISOKeyUTC3, formatHourUTC3 } from "@/shared/datetime/date-utils";

export const OFFLINE_TODAY_CACHE_KEY = "psiquia_offline_today_schedule_v1";

export interface OfflineTodayAppointment {
  id: string;
  name: string;
  hourLabel: string;
  durationMinutes: number;
  isPaid: boolean;
  confirmationStatus: string;
}

export interface OfflineTodaySnapshot {
  dateIsoKey: string;
  savedAt: string;
  appointments: OfflineTodayAppointment[];
}

/**
 * Extracts today's UTC-3 appointments into a lightweight offline snapshot (excluding clinical notes).
 *
 * @param appointments - User's scheduled appointments.
 * @param now - Reference instant determining today's UTC-3 date key.
 * @returns Lightweight {@link OfflineTodaySnapshot} sorted chronologically.
 */
export function buildTodayOfflineSnapshot(
  appointments: Array<{
    id: string;
    name: string;
    date: string | Date;
    durationMinutes: number;
    isPaid: boolean;
    confirmationStatus?: string;
  }>,
  now: Date = new Date(),
): OfflineTodaySnapshot {
  const todayKey = formatDateISOKeyUTC3(now);
  const todayList = appointments
    .filter((a) => {
      const d = a.date instanceof Date ? a.date : new Date(a.date);
      return formatDateISOKeyUTC3(d) === todayKey;
    })
    .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime())
    .map((a) => {
      const d = a.date instanceof Date ? a.date : new Date(a.date);
      return {
        id: a.id,
        name: a.name,
        hourLabel: formatHourUTC3(d),
        durationMinutes: a.durationMinutes,
        isPaid: a.isPaid,
        confirmationStatus: a.confirmationStatus ?? "PENDING",
      };
    });

  return {
    dateIsoKey: todayKey,
    savedAt: now.toISOString(),
    appointments: todayList,
  };
}

/**
 * Stores today's schedule snapshot for offline reads. Storage failures are best-effort and ignored.
 *
 * @param snapshot - The schedule snapshot to persist.
 */
export function saveTodayOfflineSnapshot(snapshot: OfflineTodaySnapshot): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(OFFLINE_TODAY_CACHE_KEY, JSON.stringify(snapshot));
  } catch {
    // Ignore quota/private-mode storage errors
  }
}

/**
 * Reads the stored offline schedule snapshot, discarding malformed data.
 *
 * @returns The validated snapshot, or `null` when none is stored.
 */
export function loadTodayOfflineSnapshot(): OfflineTodaySnapshot | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(OFFLINE_TODAY_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as OfflineTodaySnapshot;
    if (!parsed || typeof parsed.dateIsoKey !== "string" || !Array.isArray(parsed.appointments)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}
