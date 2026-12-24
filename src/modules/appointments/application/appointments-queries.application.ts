import "server-only";
import { prisma } from "@/shared/database";
import {
  serializeAppointment,
  type AppointmentDTO,
} from "@/shared/contracts/appointments.dto";
import { addDaysUTC3 } from "@/shared/datetime/date-utils";

export interface DashboardAppointmentsWindowDTO {
  appointments: AppointmentDTO[];
  hasMoreHistorical: boolean;
  windowStartIso: string;
  windowEndIso: string;
}

/**
 * Bounded appointment fetch for `/painel` SSR: loads `[today - 90d, today + 180d]`
 * plus any unpaid balances (capped at 500 rows) so large accounts never perform
 * unbounded full-table loads into memory.
 */
export async function getDashboardAppointmentsForUser(
  userId: string | null,
): Promise<DashboardAppointmentsWindowDTO> {
  const now = new Date();
  const windowStart = addDaysUTC3(now, -90);
  const windowEnd = addDaysUTC3(now, 180);

  if (!userId) {
    return {
      appointments: [],
      hasMoreHistorical: false,
      windowStartIso: windowStart.toISOString(),
      windowEndIso: windowEnd.toISOString(),
    };
  }

  const [windowRows, olderCount] = await Promise.all([
    prisma.appointment.findMany({
      where: {
        userId,
        OR: [{ date: { gte: windowStart, lte: windowEnd } }, { isPaid: false }],
      },
      orderBy: { date: "asc" },
      take: 500,
    }),
    prisma.appointment.count({
      where: {
        userId,
        isPaid: true,
        OR: [{ date: { lt: windowStart } }, { date: { gt: windowEnd } }],
      },
    }),
  ]);

  return {
    appointments: windowRows.map(serializeAppointment),
    hasMoreHistorical: olderCount > 0,
    windowStartIso: windowStart.toISOString(),
    windowEndIso: windowEnd.toISOString(),
  };
}

/**
 * On-demand paginated/range fetch when the clinician navigates outside the initial
 * dashboard date window or requests older historical appointments.
 */
export async function getAppointmentsInRangeForUser(
  userId: string,
  input?: {
    startIso?: string;
    endIso?: string;
    take?: number;
  },
): Promise<AppointmentDTO[]> {
  const startDate = input?.startIso ? new Date(input.startIso) : undefined;
  const endDate = input?.endIso ? new Date(input.endIso) : undefined;
  const safeTake = Math.min(500, Math.max(20, input?.take ?? 300));

  const rows = await prisma.appointment.findMany({
    where: {
      userId,
      ...(startDate || endDate
        ? {
            date: {
              ...(startDate && !Number.isNaN(startDate.getTime())
                ? { gte: startDate }
                : {}),
              ...(endDate && !Number.isNaN(endDate.getTime())
                ? { lte: endDate }
                : {}),
            },
          }
        : {}),
    },
    orderBy: { date: "asc" },
    take: safeTake,
  });

  return rows.map(serializeAppointment);
}
