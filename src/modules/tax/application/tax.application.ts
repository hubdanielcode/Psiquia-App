import "server-only";
import { prisma } from "@/shared/database";
import { checkUserProAccess } from "@/shared/billing/pro-gate.server";
import { formatReceiptNumber } from "@/shared/billing/receipt-utils";
import { logSafeError } from "@/shared/errors";
import type { BookingAndFiscalProfileDTO } from "@/shared/contracts/booking.dto";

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

export async function getFiscalPageDataForUser(params: {
  userId: string;
  userName: string;
  isAdmin: boolean;
}): Promise<FiscalPageDataDTO> {
  const { userId, userName, isAdmin } = params;

  const [isPro, configRow, paidRows] = await (async () => {
    try {
      return await Promise.all([
        checkUserProAccess(userId, { isAdmin }),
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
      logSafeError("getFiscalPageDataForUser", error);
      throw error;
    }
  })();

  return {
    isPro,
    userName,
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
      receiptNumber: formatReceiptNumber(a.id),
      patientName: a.name,
      patientCpf: a.patient?.cpf ?? null,
      sessionDate: a.date.toISOString(),
      paymentDate: a.updated_at.toISOString(),
      durationMinutes: a.durationMinutes,
      priceCents: a.priceCents,
    })),
  };
}
