import "server-only";
import { prisma } from "@/shared/database";
import {
  DEFAULT_SCHEDULE_CONFIG,
  type BlockedSlotDTO,
  type ScheduleConfigDTO,
} from "@/modules/clinical/domain/clinic-utils";
import { mapBlockedSlotRow, mapScheduleConfigRow } from "@/shared/schedule/schedule-mappers";
import type { ActionResult } from "@/shared/contracts/action-result";

export interface ScheduleSettingsDTO {
  config: ScheduleConfigDTO;
  blockedSlots: BlockedSlotDTO[];
}

export async function getScheduleSettingsForUser(
  userId: string,
): Promise<ScheduleSettingsDTO> {
  const [configRow, blockRows] = await Promise.all([
    prisma.clinicScheduleConfig.findUnique({ where: { userId } }),
    prisma.blockedSlot.findMany({
      where: { userId },
      orderBy: [{ dateIso: "asc" }, { dayOfWeek: "asc" }, { startMinutes: "asc" }],
    }),
  ]);

  return {
    config: mapScheduleConfigRow(configRow),
    blockedSlots: blockRows.map(mapBlockedSlotRow),
  };
}

export async function getDefaultScheduleSettings(): Promise<ScheduleSettingsDTO> {
  return { config: DEFAULT_SCHEDULE_CONFIG, blockedSlots: [] };
}

export async function updateScheduleConfigForUser(
  userId: string,
  data: ScheduleConfigDTO,
): Promise<ScheduleConfigDTO> {
  const uniqueDays = Array.from(new Set(data.workingDays));
  const saved = await prisma.clinicScheduleConfig.upsert({
    where: { userId },
    create: {
      userId,
      workStartMinutes: data.workStartMinutes,
      workEndMinutes: data.workEndMinutes,
      slotDurationMinutes: data.slotDurationMinutes,
      workingDays: uniqueDays,
    },
    update: {
      workStartMinutes: data.workStartMinutes,
      workEndMinutes: data.workEndMinutes,
      slotDurationMinutes: data.slotDurationMinutes,
      workingDays: uniqueDays,
    },
  });

  return mapScheduleConfigRow(saved);
}

export async function createBlockedSlotForUser(
  userId: string,
  data: {
    title: string;
    dayOfWeek?: number | null;
    dateIso?: string | null;
    startMinutes: number;
    endMinutes: number;
  },
): Promise<BlockedSlotDTO> {
  const created = await prisma.blockedSlot.create({
    data: {
      userId,
      title: data.title,
      dayOfWeek: data.dateIso ? null : (data.dayOfWeek ?? null),
      dateIso: data.dateIso ?? null,
      startMinutes: data.startMinutes,
      endMinutes: data.endMinutes,
    },
  });

  return mapBlockedSlotRow(created);
}

export async function deleteBlockedSlotForUser(
  userId: string,
  id: string,
): Promise<ActionResult> {
  const existing = await prisma.blockedSlot.findFirst({
    where: { id, userId },
  });

  if (!existing) {
    return { success: false, message: "Bloqueio não encontrado." };
  }

  await prisma.blockedSlot.delete({ where: { id: existing.id } });
  return {
    success: true,
    message: `Bloqueio "${existing.title}" removido.`,
  };
}
