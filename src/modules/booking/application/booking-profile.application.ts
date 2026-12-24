import "server-only";
import { prisma } from "@/shared/database";
import { isProSubscription } from "@/modules/billing/domain/billing";
import type { ActionResult } from "@/shared/contracts/action-result";
import type { BookingAndFiscalProfileDTO } from "@/shared/contracts/booking.dto";

export function getEmptyBookingProfile(): BookingAndFiscalProfileDTO {
  return {
    bookingEnabled: false,
    bookingSlug: null,
    clinicName: null,
    professionalTitle: null,
    professionalRegistry: null,
    professionalCpf: null,
    defaultBookingPriceCents: null,
    bookingDescription: null,
    pixKey: null,
    pixReceiverName: null,
    pixCity: null,
  };
}

export async function getBookingAndFiscalProfileForUser(
  userId: string,
): Promise<BookingAndFiscalProfileDTO> {
  const row = await prisma.clinicScheduleConfig.findUnique({ where: { userId } });
  return {
    bookingEnabled: Boolean(row?.bookingEnabled),
    bookingSlug: row?.bookingSlug ?? null,
    clinicName: row?.clinicName ?? null,
    professionalTitle: row?.professionalTitle ?? null,
    professionalRegistry: row?.professionalRegistry ?? null,
    professionalCpf: row?.professionalCpf ?? null,
    defaultBookingPriceCents: row?.defaultBookingPriceCents ?? null,
    bookingDescription: row?.bookingDescription ?? null,
    pixKey: row?.pixKey ?? null,
    pixReceiverName: row?.pixReceiverName ?? null,
    pixCity: row?.pixCity ?? null,
  };
}

export interface UpdateBookingProfileParams {
  userId: string;
  isAdmin: boolean;
  data: {
    bookingEnabled: boolean;
    bookingSlug: string | null;
    clinicName: string | null;
    professionalTitle: string | null;
    professionalRegistry: string | null;
    professionalCpf: string | null;
    defaultBookingPriceCents: number | null;
    bookingDescription: string | null;
  };
  pix: {
    pixKey: string | null;
    pixReceiverName: string | null;
    pixCity: string | null;
  };
  pixFieldsProvided: {
    pixKey: boolean;
    pixReceiverName: boolean;
    pixCity: boolean;
  };
}

export async function updateBookingAndFiscalProfileForUser(
  params: UpdateBookingProfileParams,
): Promise<ActionResult<BookingAndFiscalProfileDTO>> {
  const { userId, isAdmin, data, pix, pixFieldsProvided } = params;

  if (data.bookingEnabled && !isAdmin) {
    const sub = await prisma.subscription.findUnique({ where: { userId } });
    if (!isProSubscription(sub)) {
      return {
        success: false,
        message: "O Link Público de Agendamento Online é exclusivo do Psiquia Pro.",
      };
    }
  }

  const saved = await prisma.clinicScheduleConfig.upsert({
    where: { userId },
    create: {
      userId,
      bookingEnabled: data.bookingEnabled,
      bookingSlug: data.bookingSlug,
      clinicName: data.clinicName,
      professionalTitle: data.professionalTitle,
      professionalRegistry: data.professionalRegistry,
      professionalCpf: data.professionalCpf,
      defaultBookingPriceCents: data.defaultBookingPriceCents,
      bookingDescription: data.bookingDescription,
      pixKey: pix.pixKey,
      pixReceiverName: pix.pixReceiverName,
      pixCity: pix.pixCity,
    },
    update: {
      bookingEnabled: data.bookingEnabled,
      bookingSlug: data.bookingSlug,
      clinicName: data.clinicName,
      professionalTitle: data.professionalTitle,
      professionalRegistry: data.professionalRegistry,
      professionalCpf: data.professionalCpf,
      defaultBookingPriceCents: data.defaultBookingPriceCents,
      bookingDescription: data.bookingDescription,
      ...(pixFieldsProvided.pixKey ? { pixKey: pix.pixKey } : {}),
      ...(pixFieldsProvided.pixReceiverName
        ? { pixReceiverName: pix.pixReceiverName }
        : {}),
      ...(pixFieldsProvided.pixCity ? { pixCity: pix.pixCity } : {}),
    },
  });

  return {
    success: true,
    message: "Perfil público, Pix e dados fiscais salvos com sucesso!",
    data: {
      bookingEnabled: saved.bookingEnabled,
      bookingSlug: saved.bookingSlug,
      clinicName: saved.clinicName,
      professionalTitle: saved.professionalTitle,
      professionalRegistry: saved.professionalRegistry,
      professionalCpf: saved.professionalCpf,
      defaultBookingPriceCents: saved.defaultBookingPriceCents,
      bookingDescription: saved.bookingDescription,
      pixKey: saved.pixKey,
      pixReceiverName: saved.pixReceiverName,
      pixCity: saved.pixCity,
    },
  };
}
