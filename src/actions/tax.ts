"use server";

import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { isProSubscription } from "@/lib/billing";
import { getCurrentUserAccessContext } from "@/lib/professional-access.server";
import { logSafeError } from "@/lib/log-safe-error";
import type { BookingAndFiscalProfileDTO } from "@/actions/booking";

export interface FiscalPaidAppointmentDTO {
  id: string;
  receiptNumber: string;
  patientName: string;
  patientCpf: string | null;
  sessionDate: string;
  paymentDate: string;
  durationMinutes: number;
  priceCents: number | null;
}

export interface FiscalPageDataDTO {
  isPro: boolean;
  userName: string;
  profile: BookingAndFiscalProfileDTO;
  paidAppointments: FiscalPaidAppointmentDTO[];
}

/**
 * Loads the fiscal page data for the signed-in professional: plan, fiscal profile, and paid sessions.
 * Unexpected database failures are logged and rethrown so the route error boundary renders them.
 *
 * @returns The fiscal page data, or `null` when there is no session.
 * @throws {Error} When the database read fails.
 */
export async function getFiscalPageDataForCurrentUser(): Promise<FiscalPageDataDTO | null> {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) return null;

  const [subscription, configRow, paidRows] = await (async () => {
    try {
      return await Promise.all([
        prisma.subscription.findUnique({ where: { userId } }),
        prisma.clinicScheduleConfig.findUnique({ where: { userId } }),
        prisma.appointment.findMany({
          where: { userId, isPaid: true },
          orderBy: { date: "desc" },
          include: {
            patient: {
              select: { cpf: true },
            },
          },
        }),
      ]);
    } catch (error) {
      logSafeError("getFiscalPageDataForCurrentUser", error);
      throw error;
    }
  })();

  const access = await getCurrentUserAccessContext();
  const isPro = Boolean(access?.isAdmin) || isProSubscription(subscription);

  return {
    isPro,
    userName: session?.user?.name || session?.user?.email || "Profissional",
    profile: {
      bookingEnabled: Boolean(configRow?.bookingEnabled),
      bookingSlug: configRow?.bookingSlug ?? null,
      clinicName: configRow?.clinicName ?? null,
      professionalTitle: configRow?.professionalTitle ?? null,
      professionalRegistry: configRow?.professionalRegistry ?? null,
      professionalCpf: configRow?.professionalCpf ?? null,
      defaultBookingPriceCents: configRow?.defaultBookingPriceCents ?? null,
      bookingDescription: configRow?.bookingDescription ?? null,
      pixKey: configRow?.pixKey ?? null,
      pixReceiverName: configRow?.pixReceiverName ?? null,
      pixCity: configRow?.pixCity ?? null,
    },
    paidAppointments: paidRows.map((a) => ({
      id: a.id,
      receiptNumber: a.id.slice(0, 8).toUpperCase(),
      patientName: a.name,
      patientCpf: a.patient?.cpf ?? null,
      sessionDate: a.date.toISOString(),
      paymentDate: a.updated_at.toISOString(),
      durationMinutes: a.durationMinutes,
      priceCents: a.priceCents,
    })),
  };
}
