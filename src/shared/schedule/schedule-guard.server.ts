import "server-only";
import { prisma } from "@/shared/database";
import type { BlockedSlotDTO, ScheduleConfigDTO } from "@/modules/clinical/domain/clinic-utils";
import { mapBlockedSlotRow, mapScheduleConfigRow } from "./schedule-mappers";

export interface UserScheduleGuard {
  config: ScheduleConfigDTO;
  blockedSlots: BlockedSlotDTO[];
  defaultWhatsappCallLink: string | null;
}

/**
 * Loads a professional's schedule configuration, blocked slots, and optional default
 * WhatsApp video call room link from the database.
 */
export async function loadUserScheduleGuard(userId: string): Promise<UserScheduleGuard> {
  const [scheduleRow, blockRows] = await Promise.all([
    prisma.clinicScheduleConfig.findUnique({
      where: { userId },
      select: {
        workStartMinutes: true,
        workEndMinutes: true,
        slotDurationMinutes: true,
        workingDays: true,
        whatsappVideoCallsEnabled: true,
        defaultWhatsappCallLink: true,
      },
    }),
    prisma.blockedSlot.findMany({
      where: { userId },
      orderBy: [{ dateIso: "asc" }, { dayOfWeek: "asc" }, { startMinutes: "asc" }],
    }),
  ]);

  return {
    config: mapScheduleConfigRow(scheduleRow),
    blockedSlots: blockRows.map(mapBlockedSlotRow),
    defaultWhatsappCallLink:
      scheduleRow?.whatsappVideoCallsEnabled && scheduleRow.defaultWhatsappCallLink
        ? scheduleRow.defaultWhatsappCallLink
        : null,
  };
}
