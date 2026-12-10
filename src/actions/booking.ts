"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { isProSubscription } from "@/lib/billing";
import { checkRateLimit, formatRateLimitMessage, getClientIpFromHeaders } from "@/lib/rate-limit";
import { pixSettingsSchema } from "@/lib/pix-brcode";
import { DEFAULT_SCHEDULE_CONFIG, getSlotBlockReason, type BlockedSlotDTO, type ScheduleConfigDTO } from "@/lib/clinic-utils";
import { computePublicAvailableSlots, doesSlotOverlapBooked, normalizeBookingSlug, type PublicAvailableDay } from "@/lib/booking-utils";
import { addDaysUTC3, formatDateISOKeyUTC3, formatHourLabel, getUTC3Parts } from "@/lib/date-utils";
import { normalizeBrazilWhatsAppPhone } from "@/lib/assistant-utils";
import { bookingAndFiscalProfileSchema, publicBookingRequestSchema } from "@/lib/validations";
import { getFriendlyErrorMessage } from "@/lib/friendly-errors";
import { pushAppointmentToGoogleCalendar } from "@/lib/google-calendar-sync";
import { DEFAULT_COMMISSION_PERCENT, calculateLeadCommissionCents, normalizeAcquisitionSource } from "@/lib/directory-utils";
import type { ActionResult } from "@/actions/auth";

export interface BookingAndFiscalProfileDTO {
  bookingEnabled: boolean;
  bookingSlug: string | null;
  clinicName: string | null;
  professionalTitle: string | null;
  professionalRegistry: string | null;
  professionalCpf: string | null;
  defaultBookingPriceCents: number | null;
  bookingDescription: string | null;
  pixKey?: string | null;
  pixReceiverName?: string | null;
  pixCity?: string | null;
}

export interface PublicBookingPageDTO {
  slug: string;
  displayName: string;
  avatarUrl?: string | null;
  professionalTitle: string | null;
  professionalRegistry: string | null;
  bookingDescription: string | null;
  specialties: string[];
  approach: string | null;
  modality: string;
  city: string | null;
  state: string | null;
  slotDurationMinutes: number;
  defaultBookingPriceCents: number | null;
  availableDays: PublicAvailableDay[];
}

export interface PublicBookingConfirmationDTO {
  appointmentId: string;
  patientName: string;
  dateFormatted: string;
  hourLabel: string;
  durationMinutes: number;
  professionalName: string;
}

export async function getBookingAndFiscalProfileForCurrentUser(): Promise<BookingAndFiscalProfileDTO> {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) {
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

export async function updateBookingAndFiscalProfileAction(input: BookingAndFiscalProfileDTO): Promise<ActionResult<BookingAndFiscalProfileDTO>> {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) {
    return { success: false, message: "Sessão expirada. Faça login novamente." };
  }

  const parsed = bookingAndFiscalProfileSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      message: parsed.error.issues[0]?.message ?? "Revise os dados informados.",
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }

  const parsedPix = pixSettingsSchema.safeParse({
    pixKey: input.pixKey ?? null,
    pixReceiverName: input.pixReceiverName ?? null,
    pixCity: input.pixCity ?? null,
  });
  if (!parsedPix.success) {
    return {
      success: false,
      message: parsedPix.error.issues[0]?.message ?? "Revise os dados da chave Pix.",
      fieldErrors: parsedPix.error.flatten().fieldErrors,
    };
  }

  try {
    if (parsed.data.bookingEnabled) {
      const sub = await prisma.subscription.findUnique({ where: { userId } });
      if (!isProSubscription(sub)) {
        return {
          success: false,
          message: "O Link Público de Agendamento Online é exclusivo do psiquia Pro.",
        };
      }
    }

    const saved = await prisma.clinicScheduleConfig.upsert({
      where: { userId },
      create: {
        userId,
        bookingEnabled: parsed.data.bookingEnabled,
        bookingSlug: parsed.data.bookingSlug,
        clinicName: parsed.data.clinicName,
        professionalTitle: parsed.data.professionalTitle,
        professionalRegistry: parsed.data.professionalRegistry,
        professionalCpf: parsed.data.professionalCpf,
        defaultBookingPriceCents: parsed.data.defaultBookingPriceCents,
        bookingDescription: parsed.data.bookingDescription,
        pixKey: parsedPix.data.pixKey,
        pixReceiverName: parsedPix.data.pixReceiverName,
        pixCity: parsedPix.data.pixCity,
      },
      update: {
        bookingEnabled: parsed.data.bookingEnabled,
        bookingSlug: parsed.data.bookingSlug,
        clinicName: parsed.data.clinicName,
        professionalTitle: parsed.data.professionalTitle,
        professionalRegistry: parsed.data.professionalRegistry,
        professionalCpf: parsed.data.professionalCpf,
        defaultBookingPriceCents: parsed.data.defaultBookingPriceCents,
        bookingDescription: parsed.data.bookingDescription,
        ...(input.pixKey !== undefined ? { pixKey: parsedPix.data.pixKey } : {}),
        ...(input.pixReceiverName !== undefined ? { pixReceiverName: parsedPix.data.pixReceiverName } : {}),
        ...(input.pixCity !== undefined ? { pixCity: parsedPix.data.pixCity } : {}),
      },
    });

    revalidatePath("/dashboard");
    revalidatePath("/fiscal");
    if (saved.bookingSlug) {
      revalidatePath(`/agendar/${saved.bookingSlug}`);
    }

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
  } catch (error) {
    const code = typeof error === "object" && error !== null && "code" in error ? String((error as { code?: unknown }).code) : null;
    if (code === "P2002") {
      return {
        success: false,
        message: "Esse link personalizado já está em uso. Escolha outro nome.",
        fieldErrors: { bookingSlug: ["Esse link já está em uso."] },
      };
    }

    console.error("updateBookingAndFiscalProfileAction error:", error);
    return {
      success: false,
      message: getFriendlyErrorMessage(error, "Não foi possível salvar suas configurações agora."),
    };
  }
}

export async function getPublicBookingPageData(rawSlug: string): Promise<PublicBookingPageDTO | null> {
  const slug = normalizeBookingSlug(rawSlug);
  if (!slug) return null;

  const configRow = await prisma.clinicScheduleConfig.findUnique({
    where: { bookingSlug: slug },
    include: {
      user: {
        select: {
          id: true,
          name: true,
          image: true,
          subscription: true,
          blockedSlots: true,
        },
      },
    },
  });

  if (!configRow || !configRow.bookingEnabled) return null;
  if (!isProSubscription(configRow.user.subscription)) return null;

  const now = new Date();
  const rangeEnd = addDaysUTC3(now, 16);

  const booked = await prisma.appointment.findMany({
    where: {
      userId: configRow.userId,
      date: {
        gte: addDaysUTC3(now, -1),
        lte: rangeEnd,
      },
    },
    select: {
      date: true,
      durationMinutes: true,
    },
  });

  const scheduleConfig: ScheduleConfigDTO = {
    workStartMinutes: configRow.workStartMinutes,
    workEndMinutes: configRow.workEndMinutes,
    slotDurationMinutes: configRow.slotDurationMinutes,
    workingDays: configRow.workingDays.length > 0 ? configRow.workingDays : DEFAULT_SCHEDULE_CONFIG.workingDays,
  };

  const blockedSlots: BlockedSlotDTO[] = configRow.user.blockedSlots.map((b) => ({
    id: b.id,
    title: b.title,
    dayOfWeek: b.dayOfWeek,
    dateIso: b.dateIso,
    startMinutes: b.startMinutes,
    endMinutes: b.endMinutes,
  }));

  const availableDays = computePublicAvailableSlots(scheduleConfig, blockedSlots, booked, now, 14);

  return {
    slug,
    displayName: configRow.clinicName || configRow.user.name || "Profissional psiquia",
    avatarUrl: configRow.user.image ?? null,
    professionalTitle: configRow.professionalTitle,
    professionalRegistry: configRow.professionalRegistry,
    bookingDescription: configRow.bookingDescription,
    specialties: configRow.specialties ?? [],
    approach: configRow.approach ?? null,
    modality: configRow.modality || "ONLINE",
    city: configRow.city ?? null,
    state: configRow.state ?? null,
    slotDurationMinutes: configRow.slotDurationMinutes,
    defaultBookingPriceCents: configRow.defaultBookingPriceCents,
    availableDays,
  };
}

export async function recordPublicProfileView(slug: string): Promise<void> {
  const normalized = normalizeBookingSlug(slug);
  if (!normalized) return;
  try {
    await prisma.clinicScheduleConfig.updateMany({
      where: { bookingSlug: normalized, bookingEnabled: true },
      data: { profileViews: { increment: 1 } },
    });
  } catch {
    // Non-critical analytics counter; never block page render
  }
}

export async function createPublicBookingAction(input: {
  slug: string;
  name: string;
  phone: string;
  cpf?: string | null;
  dateFormatted: string;
  hour: number;
  minute?: number;
  notes?: string | null;
  source?: string | null;
}): Promise<ActionResult<PublicBookingConfirmationDTO>> {
  const parsed = publicBookingRequestSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      message: parsed.error.issues[0]?.message ?? "Revise seus dados para confirmar o agendamento.",
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }

  const reqHeaders = await headers();
  const ip = getClientIpFromHeaders(reqHeaders);
  const rate = checkRateLimit(`public-booking:${ip}:${parsed.data.slug}`, {
    limit: 10,
    windowMs: 15 * 60_000,
  });
  if (!rate.allowed) {
    return {
      success: false,
      message: formatRateLimitMessage(rate.retryAfterSeconds),
    };
  }

  try {
    const configRow = await prisma.clinicScheduleConfig.findUnique({
      where: { bookingSlug: parsed.data.slug },
      include: {
        user: {
          select: {
            id: true,
            name: true,
            subscription: true,
            blockedSlots: true,
          },
        },
      },
    });

    if (!configRow || !configRow.bookingEnabled || !isProSubscription(configRow.user.subscription)) {
      return {
        success: false,
        message: "Este link de agendamento não está disponível no momento.",
      };
    }

    const userId = configRow.userId;
    const slotDuration = configRow.slotDurationMinutes || 60;
    const targetDate = parsed.data.date;
    const targetParts = getUTC3Parts(targetDate);
    const targetIsoKey = formatDateISOKeyUTC3(targetDate);
    const startMinutes = targetParts.hour * 60 + targetParts.minute;

    if (targetDate.getTime() < Date.now() + 60 * 60 * 1000) {
      return {
        success: false,
        message: "Escolha um horário futuro com pelo menos 1 hora de antecedência.",
      };
    }

    const scheduleConfig: ScheduleConfigDTO = {
      workStartMinutes: configRow.workStartMinutes,
      workEndMinutes: configRow.workEndMinutes,
      slotDurationMinutes: slotDuration,
      workingDays: configRow.workingDays.length > 0 ? configRow.workingDays : DEFAULT_SCHEDULE_CONFIG.workingDays,
    };

    const blockedSlots: BlockedSlotDTO[] = configRow.user.blockedSlots.map((b) => ({
      id: b.id,
      title: b.title,
      dayOfWeek: b.dayOfWeek,
      dateIso: b.dateIso,
      startMinutes: b.startMinutes,
      endMinutes: b.endMinutes,
    }));

    const blockReason = getSlotBlockReason(targetIsoKey, targetParts.dayOfWeek, startMinutes, slotDuration, scheduleConfig, blockedSlots);

    if (blockReason) {
      return {
        success: false,
        message: "Este horário não está disponível para agendamento online.",
      };
    }

    // Re-verify no overlapping appointment exists on the same UTC-3 day
    const dayStart = addDaysUTC3(targetDate, -1);
    const dayEnd = addDaysUTC3(targetDate, 1);
    const nearby = await prisma.appointment.findMany({
      where: {
        userId,
        date: { gte: dayStart, lte: dayEnd },
      },
      select: { date: true, durationMinutes: true },
    });

    const sameDayBooked = nearby
      .filter((a) => formatDateISOKeyUTC3(a.date) === targetIsoKey)
      .map((a) => {
        const p = getUTC3Parts(a.date);
        const s = p.hour * 60 + p.minute;
        return { startMinutes: s, endMinutes: s + Math.max(15, a.durationMinutes) };
      });

    if (doesSlotOverlapBooked(startMinutes, slotDuration, sameDayBooked)) {
      return {
        success: false,
        message: "Ops! Esse horário acabou de ser reservado. Escolha outro horário livre.",
      };
    }

    const acquisitionSource = normalizeAcquisitionSource(input.source, "DIRECT_LINK");

    // Match or create normalized Patient profile automatically
    const normalizedPhone = normalizeBrazilWhatsAppPhone(parsed.data.phone);
    const existingPatients = await prisma.patient.findMany({
      where: { userId },
      select: { id: true, cpf: true, phone: true },
    });

    let matchedPatient = existingPatients.find(
      (p) =>
        (parsed.data.cpf && p.cpf === parsed.data.cpf) || (normalizedPhone && p.phone && normalizeBrazilWhatsAppPhone(p.phone) === normalizedPhone),
    );
    const isBrandNewPatient = !matchedPatient;

    if (!matchedPatient) {
      matchedPatient = await prisma.patient.create({
        data: {
          userId,
          name: parsed.data.name,
          phone: parsed.data.phone,
          cpf: parsed.data.cpf,
          defaultPriceCents: configRow.defaultBookingPriceCents,
          acquisitionSource,
        },
        select: { id: true, cpf: true, phone: true },
      });
    }

    const created = await prisma.appointment.create({
      data: {
        userId,
        patientId: matchedPatient.id,
        name: parsed.data.name,
        phone: parsed.data.phone,
        date: targetDate,
        durationMinutes: slotDuration,
        priceCents: configRow.defaultBookingPriceCents,
        isPaid: false,
        acquisitionSource,
        whatsappCallLink: configRow.whatsappVideoCallsEnabled && configRow.defaultWhatsappCallLink ? configRow.defaultWhatsappCallLink : null,
        notes: parsed.data.notes ? `[Agendamento Online] ${parsed.data.notes}` : "[Agendamento Online]",
      },
    });

    // Zero-risk 20% commission tracking: ONLY for brand-new patients acquired via /psicologos
    // when the professional explicitly opted into performance commission.
    const sessionPriceCents = configRow.defaultBookingPriceCents ?? 0;
    if (acquisitionSource === "MARKETPLACE" && isBrandNewPatient && configRow.commissionOptIn && sessionPriceCents > 0) {
      await prisma.acquisitionLead.create({
        data: {
          userId,
          patientId: matchedPatient.id,
          appointmentId: created.id,
          source: "MARKETPLACE",
          sessionPriceCents,
          commissionPercent: DEFAULT_COMMISSION_PERCENT,
          commissionCents: calculateLeadCommissionCents(sessionPriceCents, DEFAULT_COMMISSION_PERCENT),
          status: "BOOKED",
        },
      });
    }

    await pushAppointmentToGoogleCalendar(userId, created);

    revalidatePath("/dashboard");
    revalidatePath("/patients");
    revalidatePath("/marketing");
    revalidatePath(`/agendar/${parsed.data.slug}`);

    return {
      success: true,
      message: "Agendamento confirmado com sucesso!",
      data: {
        appointmentId: created.id,
        patientName: created.name,
        dateFormatted: parsed.data.dateFormatted,
        hourLabel: formatHourLabel(parsed.data.hour, parsed.data.minute),
        durationMinutes: slotDuration,
        professionalName: configRow.clinicName || configRow.user.name || "Profissional",
      },
    };
  } catch (error) {
    console.error("createPublicBookingAction error:", error);
    return {
      success: false,
      message: getFriendlyErrorMessage(error, "Não foi possível concluir o agendamento agora. Tente novamente em instantes."),
    };
  }
}
