import { computePublicAvailableSlots } from "@/modules/booking/domain/booking-utils";
import {
  DEFAULT_SCHEDULE_CONFIG,
  type BlockedSlotDTO,
  type ScheduleConfigDTO,
} from "@/modules/clinical/domain/clinic-utils";
import { formatDateDDMMYY, formatDateISOKeyUTC3 } from "@/shared/datetime/date-utils";

export interface InsightAppointmentLike {
  id: string;
  name: string;
  patientId?: string | null;
  phone?: string | null;
  date: Date | string;
  durationMinutes?: number | null;
  confirmationStatus?: string | null;
}

export interface ChurnRiskPatient {
  key: string;
  patientName: string;
  phone: string | null;
  lastSessionDateFormatted: string;
  daysSinceLastSession: number;
  totalSessions: number;
  suggestedReengagementMessage: string;
}

export interface GapFillSuggestion {
  isoKey: string;
  dateFormatted: string;
  weekdayShort: string;
  slotLabel: string;
  isAdjacentGap: boolean;
  suggestedPatientName: string | null;
}

export interface ProactiveCopilotInsights {
  churnRisks: ChurnRiskPatient[];
  gapSuggestions: GapFillSuggestion[];
  promptSummary: string;
}

/**
 * Computes proactive clinic intelligence strictly in UTC-3:
 * patient drop-off / churn risk and upcoming gap-filling opportunities.
 *
 * @param params - Appointments, optional schedule/block config, reference date, churn threshold, and neutral-copy flag.
 * @returns Churn-risk patients, prioritized open-slot gap suggestions, and a PT-BR prompt summary.
 */
export function computeProactiveCopilotInsights(params: {
  appointments: InsightAppointmentLike[];
  scheduleConfig?: ScheduleConfigDTO;
  blockedSlots?: BlockedSlotDTO[];
  now?: Date;
  churnThresholdDays?: number;
  neutralCopy?: boolean;
}): ProactiveCopilotInsights {
  const now = params.now ?? new Date();
  const thresholdDays = params.churnThresholdDays ?? 21;
  const config = params.scheduleConfig ?? DEFAULT_SCHEDULE_CONFIG;
  const blockedSlots = params.blockedSlots ?? [];
  const neutral = Boolean(params.neutralCopy);

  // Group appointments by patientId (preferred) or normalized lowercase name
  const grouped = new Map<
    string,
    {
      key: string;
      name: string;
      phone: string | null;
      lastPastDate: Date | null;
      hasUpcoming: boolean;
      count: number;
    }
  >();

  const bookedMinutesByDay = new Map<string, Set<number>>();

  for (const appt of params.appointments) {
    if (appt.confirmationStatus === "CANCELLED") continue;
    const d = appt.date instanceof Date ? appt.date : new Date(appt.date);
    if (Number.isNaN(d.getTime())) continue;

    const key =
      appt.patientId ||
      `name:${appt.name.trim().toLowerCase().replace(/\s+/g, " ")}`;
    const entry = grouped.get(key) ?? {
      key,
      name: appt.name.trim(),
      phone: appt.phone ?? null,
      lastPastDate: null,
      hasUpcoming: false,
      count: 0,
    };

    entry.count += 1;
    if (!entry.phone && appt.phone) {
      entry.phone = appt.phone;
    }

    if (d.getTime() >= now.getTime()) {
      entry.hasUpcoming = true;
    } else if (!entry.lastPastDate || d.getTime() > entry.lastPastDate.getTime()) {
      entry.lastPastDate = d;
    }

    grouped.set(key, entry);

    const isoKey = formatDateISOKeyUTC3(d);
    const set = bookedMinutesByDay.get(isoKey) ?? new Set<number>();
    const utc3Ms = d.getTime() - 3 * 60 * 60 * 1000;
    const utc3Date = new Date(utc3Ms);
    set.add(utc3Date.getUTCHours() * 60 + utc3Date.getUTCMinutes());
    bookedMinutesByDay.set(isoKey, set);
  }

  const dayMs = 24 * 60 * 60 * 1000;
  const churnRisks: ChurnRiskPatient[] = [];

  for (const entry of grouped.values()) {
    if (entry.hasUpcoming || !entry.lastPastDate) continue;
    const daysSince = Math.floor((now.getTime() - entry.lastPastDate.getTime()) / dayMs);
    if (daysSince < thresholdDays) continue;

    const firstName = entry.name.split(/\s+/)[0] || entry.name;
    const suggestedReengagementMessage = neutral
      ? `Olá ${firstName}, tudo bem? Passando para saber como você está e verificar se gostaria de agendar um novo horário nos próximos dias.`
      : `Olá ${firstName}, tudo bem? Faz um tempinho desde nossa última sessão e passei para saber como você está. Se quiser agendar um horário nesta semana, tenho algumas vagas disponíveis!`;

    churnRisks.push({
      key: entry.key,
      patientName: entry.name,
      phone: entry.phone,
      lastSessionDateFormatted: formatDateDDMMYY(entry.lastPastDate),
      daysSinceLastSession: daysSince,
      totalSessions: entry.count,
      suggestedReengagementMessage,
    });
  }

  churnRisks.sort((a, b) => b.daysSinceLastSession - a.daysSinceLastSession);
  const topChurn = churnRisks.slice(0, 6);

  // Gap-filling slots in the next 3 days (today, tomorrow, +2d)
  const openDays = computePublicAvailableSlots(
    config,
    blockedSlots,
    params.appointments.filter((a) => a.confirmationStatus !== "CANCELLED"),
    now,
    3,
    60
  );

  const step = config.slotDurationMinutes || 60;
  const rawGaps: GapFillSuggestion[] = [];

  for (const day of openDays) {
    const bookedSet = bookedMinutesByDay.get(day.isoKey) ?? new Set<number>();
    for (const slot of day.slots) {
      const isAdjacentGap =
        bookedSet.has(slot.totalMinutes - step) ||
        bookedSet.has(slot.totalMinutes + step);

      rawGaps.push({
        isoKey: day.isoKey,
        dateFormatted: day.dateFormatted,
        weekdayShort: day.weekdayShort,
        slotLabel: slot.label,
        isAdjacentGap,
        suggestedPatientName: null,
      });
    }
  }

  // Prioritize adjacent calendar gaps first, then chronological
  rawGaps.sort((a, b) => {
    if (a.isAdjacentGap !== b.isAdjacentGap) {
      return a.isAdjacentGap ? -1 : 1;
    }
    return a.isoKey.localeCompare(b.isoKey) || a.slotLabel.localeCompare(b.slotLabel);
  });

  const topGaps = rawGaps.slice(0, 4).map((gap, idx) => ({
    ...gap,
    suggestedPatientName: topChurn[idx]?.patientName ?? null,
  }));

  const summaryParts: string[] = [];
  if (topChurn.length > 0) {
    const list = topChurn
      .slice(0, 4)
      .map(
        (c) =>
          `${c.patientName} (sem agendar há ${c.daysSinceLastSession} dias; última em ${c.lastSessionDateFormatted})`
      )
      .join("; ");
    summaryParts.push(`Pacientes com risco de abandono (>=${thresholdDays} dias sem retorno): ${list}.`);
  } else {
    summaryParts.push("Nenhum paciente em risco de abandono identificado no momento.");
  }

  if (topGaps.length > 0) {
    const gapsText = topGaps
      .map(
        (g) =>
          `${g.weekdayShort} ${g.dateFormatted} às ${g.slotLabel}${g.isAdjacentGap ? " (lacuna entre sessões)" : ""}`
      )
      .join("; ");
    summaryParts.push(`Sugestões de horários livres para preencher lacunas: ${gapsText}.`);
  }

  return {
    churnRisks: topChurn,
    gapSuggestions: topGaps,
    promptSummary: summaryParts.join(" "),
  };
}
