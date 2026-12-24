import {
  DEFAULT_SCHEDULE_CONFIG,
  type BlockedSlotDTO,
  type ScheduleConfigDTO,
} from "@/modules/clinical/domain/clinic-utils";

export interface ScheduleConfigRowLike {
  workStartMinutes: number;
  workEndMinutes: number;
  slotDurationMinutes: number;
  workingDays: number[];
}

export interface BlockedSlotRowLike {
  id: string;
  title: string;
  dayOfWeek: number | null;
  dateIso: string | null;
  startMinutes: number;
  endMinutes: number;
}

/**
 * Pure mapper converting a nullable `ClinicScheduleConfig` row into a
 * {@link ScheduleConfigDTO}, always falling back to {@link DEFAULT_SCHEDULE_CONFIG}
 * and protecting against empty `workingDays` arrays.
 */
export function mapScheduleConfigRow(
  row: ScheduleConfigRowLike | null | undefined,
): ScheduleConfigDTO {
  if (!row) return DEFAULT_SCHEDULE_CONFIG;
  return {
    workStartMinutes: row.workStartMinutes,
    workEndMinutes: row.workEndMinutes,
    slotDurationMinutes: row.slotDurationMinutes,
    workingDays:
      row.workingDays.length > 0
        ? row.workingDays
        : DEFAULT_SCHEDULE_CONFIG.workingDays,
  };
}

/**
 * Pure mapper converting a `BlockedSlot` row into a {@link BlockedSlotDTO}.
 */
export function mapBlockedSlotRow(row: BlockedSlotRowLike): BlockedSlotDTO {
  return {
    id: row.id,
    title: row.title,
    dayOfWeek: row.dayOfWeek,
    dateIso: row.dateIso,
    startMinutes: row.startMinutes,
    endMinutes: row.endMinutes,
  };
}
