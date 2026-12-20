"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { isAdminEmail } from "@/lib/admin-auth";
import { canAccessProfessionalWorkspace, isAdminAccount } from "@/lib/professional-access";
import { requireProfessionalActionContext } from "@/lib/professional-access.server";
import {
  ULTRA_MARKETPLACE_COMMISSION_PERCENT,
  getMarketplaceCommissionPercent,
  isProSubscription,
} from "@/lib/billing";
import { checkDistributedRateLimit, formatRateLimitMessage, getClientIpFromHeaders } from "@/lib/rate-limit";
import { pixSettingsSchema } from "@/lib/pix-brcode";
import {
  checkScheduleAvailabilityForDate,
  DEFAULT_SCHEDULE_CONFIG,
  generateScheduleSlots,
  type BlockedSlotDTO,
  type ScheduleConfigDTO,
} from "@/lib/clinic-utils";
import { computePublicAvailableSlots, doesSlotOverlapBooked, normalizeBookingSlug, type PublicAvailableDay } from "@/lib/booking-utils";
import { addDaysUTC3, formatDateISOKeyUTC3, formatHourLabel, getUTC3Parts } from "@/lib/date-utils";
import { normalizeBrazilWhatsAppPhone } from "@/lib/assistant-utils";
import { bookingAndFiscalProfileSchema, publicBookingRequestSchema } from "@/lib/validations";
import { isValidFullName } from "@/lib/masks-and-regex";
import { getFriendlyErrorMessage } from "@/lib/friendly-errors";
import { logSafeError } from "@/lib/log-safe-error";
import { pushAppointmentToGoogleCalendar } from "@/lib/google-calendar-sync";
import { DEFAULT_COMMISSION_PERCENT, calculateLeadCommissionCents } from "@/lib/directory-utils";
import {
  doesPatientRecordMatchBooking,
  hasActivePendingMarketplaceHoldForPatient,
  hasValidPriorHistoryForCommission,
  isPsychologistListedForCommission,
  normalizeCpfDigits,
} from "@/lib/vitrine-commission";
import {
  BOOKING_HOLD_MINUTES,
  calculateMarketplaceSplitCents,
  isActiveAppointmentSlotOccupant,
  isStripeConnectReady,
  MIN_MARKETPLACE_SESSION_CENTS,
  shouldRequireMarketplaceCheckout,
} from "@/lib/stripe-connect-utils";
import { releaseExpiredPaymentHoldsInTx } from "@/lib/payment-holds";
import { createMarketplaceBookingCheckoutSession } from "@/lib/stripe-connect.server";
import type { ActionResult } from "@/actions/auth";


/**
 * Whether a public booking page may be shown and accept new bookings.
 *
 * A syntactically valid CRP that is still `SUBMITTED` or was `REJECTED` must not receive
 * bookings: the professional cannot open the workspace yet (option A), so a patient would book
 * a session that nobody can confirm. `UNSUBMITTED`/`VERIFIED`/`null` stay publishable, matching
 * the workspace rule.
 *
 * @param configRow - Clinic config joined with its owning user.
 * @returns `true` when the page can be published and booked.
 */
function isBookingPagePublishable(configRow: {
  crpCode: string | null;
  professionalRegistry: string | null;
  crpVerificationStatus: string | null;
}): boolean {
  return canAccessProfessionalWorkspace({
    role: "PROFESSIONAL",
    crpCode: configRow.crpCode,
    professionalRegistry: configRow.professionalRegistry,
    crpVerificationStatus: configRow.crpVerificationStatus,
  });
}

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
  marketplaceOnlinePaymentEnabled: boolean;
  availableDays: PublicAvailableDay[];
}

export interface PublicBookingConfirmationDTO {
  appointmentId: string;
  patientName: string;
  dateFormatted: string;
  hourLabel: string;
  durationMinutes: number;
  professionalName: string;
  requiresPayment?: boolean;
  checkoutUrl?: string;
}

/**
 * Reads the signed-in professional's booking and fiscal profile for the settings page.
 *
 * @returns The profile, or a default empty profile when there is no session.
 */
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

/**
 * Saves the professional's booking and fiscal profile after validation.
 *
 * @param input - The profile fields submitted by the settings form.
 * @returns The saved profile on success, or a PT-BR failure message.
 */
export async function updateBookingAndFiscalProfileAction(input: BookingAndFiscalProfileDTO): Promise<ActionResult<BookingAndFiscalProfileDTO>> {
  const profCheck = await requireProfessionalActionContext();
  if (!profCheck.ok) {
    return { success: false, message: profCheck.message };
  }
  const userId = profCheck.userId;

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
    if (parsed.data.bookingEnabled && !profCheck.isAdmin) {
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

    revalidatePath("/painel");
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

    logSafeError("updateBookingAndFiscalProfileAction", error);
    return {
      success: false,
      message: getFriendlyErrorMessage(error, "Não foi possível salvar suas configurações agora."),
    };
  }
}

/**
 * Loads the public booking page for a slug, with rate limiting and available slots.
 *
 * @param rawSlug - The slug from the URL, normalized before use.
 * @returns The public page data, or `null` when the slug is unknown, disabled, or rate limited.
 */
export async function getPublicBookingPageData(rawSlug: string): Promise<PublicBookingPageDTO | null> {
  const slug = normalizeBookingSlug(rawSlug);
  if (!slug) return null;

  const reqHeaders = await headers();
  const ip = getClientIpFromHeaders(reqHeaders);
  const rate = await checkDistributedRateLimit(`public-booking-page:${ip}:${slug}`, {
    limit: 60,
    windowMs: 15 * 60_000,
  });
  if (!rate.allowed) return null;

  const configRow = await prisma.clinicScheduleConfig.findUnique({
    where: { bookingSlug: slug },
    include: {
      user: {
        select: {
          id: true,
          name: true,
          email: true,
          role: true,
          image: true,
          subscription: true,
          blockedSlots: true,
        },
      },
    },
  });

  if (!configRow || !configRow.bookingEnabled) return null;
  if (!isBookingPagePublishable(configRow)) return null;
  const ownerIsAdmin = isAdminAccount({
    role: configRow.user.role,
    isAdmin: isAdminEmail(configRow.user.email),
  });
  if (!ownerIsAdmin && !isProSubscription(configRow.user.subscription)) return null;

  const now = new Date();
  const rangeEnd = addDaysUTC3(now, 16);

  const bookedRows = await prisma.appointment.findMany({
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
      confirmationStatus: true,
      paymentHoldExpiresAt: true,
    },
  });

  const booked = bookedRows.filter((row) => isActiveAppointmentSlotOccupant(row, now));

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
    displayName: configRow.clinicName || configRow.user.name || "Profissional Psiquia",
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
    marketplaceOnlinePaymentEnabled:
      isPsychologistListedForCommission(configRow) &&
      Boolean(process.env.STRIPE_SECRET_KEY?.trim()) &&
      (configRow.defaultBookingPriceCents ?? 0) >= MIN_MARKETPLACE_SESSION_CENTS,
    availableDays,
  };
}

/**
 * Increments the public profile view counter as best-effort analytics.
 *
 * @param slug - The public slug whose view is being counted.
 */
export async function recordPublicProfileView(slug: string): Promise<void> {
  const normalized = normalizeBookingSlug(slug);
  if (!normalized) return;

  const reqHeaders = await headers();
  const ip = getClientIpFromHeaders(reqHeaders);
  const rate = await checkDistributedRateLimit(`public-profile-view:${ip}:${normalized}`, {
    limit: 30,
    windowMs: 60 * 60_000,
  });
  if (!rate.allowed) return;

  try {
    await prisma.clinicScheduleConfig.updateMany({
      where: { bookingSlug: normalized, bookingEnabled: true },
      data: { profileViews: { increment: 1 } },
    });
  } catch (error) {
    // Non-critical analytics counter: never block the page, but record the failure.
    logSafeError("recordPublicProfileView", error);
  }
}

/**
 * Creates a booking from the public page, with rate limiting, slot checks, and lead capture.
 *
 * @param input - The patient details and the requested slot submitted by the visitor.
 * @returns The confirmation details on success, or a PT-BR failure message.
 */
export async function createPublicBookingAction(input: {
  slug: string;
  name?: string;
  phone: string;
  cpf?: string | null;
  dateFormatted: string;
  hour: number;
  minute?: number;
  notes?: string | null;
  source?: string | null;
}): Promise<ActionResult<PublicBookingConfirmationDTO>> {
  const session = await auth();
  const bookingUserId = session?.user?.id;
  if (!bookingUserId) {
    return {
      success: false,
      message: "Faça login ou crie sua conta gratuita para confirmar o agendamento.",
    };
  }

  const bookingUser = await prisma.user.findUnique({
    where: { id: bookingUserId },
    select: { id: true, name: true, email: true },
  });

  const verifiedFullName = bookingUser?.name?.trim() ?? "";
  if (!bookingUser || !isValidFullName(verifiedFullName)) {
    return {
      success: false,
      message: "Complete seu nome e sobrenome válidos no seu perfil antes de agendar a consulta.",
    };
  }

  // Always enforce the authenticated user's registered full name (ignore client-supplied name).
  const parsed = publicBookingRequestSchema.safeParse({
    ...input,
    name: verifiedFullName,
  });
  if (!parsed.success) {
    return {
      success: false,
      message: parsed.error.issues[0]?.message ?? "Revise seus dados para confirmar o agendamento.",
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }

  const reqHeaders = await headers();
  const ip = getClientIpFromHeaders(reqHeaders);
  const rate = await checkDistributedRateLimit(`public-booking:${ip}:${parsed.data.slug}`, {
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
            email: true,
            role: true,
            subscription: true,
            blockedSlots: true,
          },
        },
      },
    });

    const ownerIsAdmin = configRow
      ? isAdminAccount({
          role: configRow.user.role,
          isAdmin: isAdminEmail(configRow.user.email),
        })
      : false;

    if (
      !configRow ||
      !configRow.bookingEnabled ||
      !isBookingPagePublishable(configRow) ||
      (!ownerIsAdmin && !isProSubscription(configRow.user.subscription))
    ) {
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

    const availabilityError = checkScheduleAvailabilityForDate(targetDate, slotDuration, scheduleConfig, blockedSlots);
    const validGridSlots = generateScheduleSlots(scheduleConfig);
    const isAlignedToGrid = validGridSlots.some((s) => s.hour * 60 + s.minute === startMinutes);

    if (availabilityError || !isAlignedToGrid) {
      return {
        success: false,
        message: "Este horário não está disponível para agendamento online.",
      };
    }

    // Commission eligibility is decided strictly server-side from database state; client `input.source` is ignored.
    const isListedForCommission = isPsychologistListedForCommission(configRow);
    const acquisitionSource = isListedForCommission ? "MARKETPLACE" : "DIRECT_LINK";
    const normalizedPhone = normalizeBrazilWhatsAppPhone(parsed.data.phone) ?? parsed.data.phone;
    const normalizedEmail = bookingUser.email.trim().toLowerCase();
    const sessionPriceCents = configRow.defaultBookingPriceCents ?? 0;
    const professionalName = configRow.clinicName || configRow.user.name || "Profissional";
    const hourLabel = formatHourLabel(parsed.data.hour, parsed.data.minute);

    const dayStart = addDaysUTC3(targetDate, -1);
    const dayEnd = addDaysUTC3(targetDate, 1);

    // Serialize concurrent bookings for the same clinician using a transaction-scoped advisory lock.
    const bookingTx = await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`schedule:${userId}`}))`;

      const now = new Date();
      await releaseExpiredPaymentHoldsInTx(tx, userId, now);

      const nearby = await tx.appointment.findMany({
        where: {
          userId,
          date: { gte: dayStart, lte: dayEnd },
        },
        select: {
          date: true,
          durationMinutes: true,
          confirmationStatus: true,
          paymentHoldExpiresAt: true,
        },
      });

      const sameDayBooked = nearby
        .filter((a) => isActiveAppointmentSlotOccupant(a, now) && formatDateISOKeyUTC3(a.date) === targetIsoKey)
        .map((a) => {
          const p = getUTC3Parts(a.date);
          const s = p.hour * 60 + p.minute;
          return { startMinutes: s, endMinutes: s + Math.max(15, a.durationMinutes) };
        });

      if (doesSlotOverlapBooked(startMinutes, slotDuration, sameDayBooked)) {
        return { conflict: true as const };
      }

      const existingPatients = await tx.patient.findMany({
        where: { userId },
        select: {
          id: true,
          name: true,
          email: true,
          cpf: true,
          phone: true,
          acquisitionSource: true,
          created_at: true,
        },
      });

      const matchingPatients = existingPatients.filter((p) =>
        doesPatientRecordMatchBooking(p, {
          cpf: parsed.data.cpf,
          email: normalizedEmail,
          name: verifiedFullName,
        }),
      );
      const matchingPatientIds = matchingPatients.map((p) => p.id);
      const matchingPatientIdSet = new Set(matchingPatientIds);

      const priorAppointments = await tx.appointment.findMany({
        where: {
          userId,
          OR: [
            ...(matchingPatientIds.length > 0 ? [{ patientId: { in: matchingPatientIds } }] : []),
            { bookedByUserId: bookingUserId },
            { patientId: null },
          ],
        },
        select: {
          id: true,
          patientId: true,
          bookedByUserId: true,
          name: true,
          confirmationStatus: true,
          isPaid: true,
          stripePaymentIntentId: true,
          paymentHoldExpiresAt: true,
          acquisitionSource: true,
          created_at: true,
        },
      });

      const hasValidPriorHistory =
        isListedForCommission && configRow.directoryListedAt
          ? hasValidPriorHistoryForCommission({
              directoryListedAt: configRow.directoryListedAt,
              matchingPatients,
              priorAppointments,
              bookingUserId,
              bookingName: verifiedFullName,
            })
          : false;

      const isCommissionableNewPatient = isListedForCommission && !hasValidPriorHistory;

      const requiresMarketplacePayment = shouldRequireMarketplaceCheckout({
        acquisitionSource,
        isBrandNewPatient: isCommissionableNewPatient,
        commissionOptIn: configRow.commissionOptIn,
        sessionPriceCents,
        stripeConnectReady: isStripeConnectReady(configRow),
        stripeSecretConfigured: Boolean(process.env.STRIPE_SECRET_KEY?.trim()),
      });

      // Prevent duplicate simultaneous commission checkouts for the same new patient under the advisory lock.
      if (
        requiresMarketplacePayment &&
        hasActivePendingMarketplaceHoldForPatient({
          matchingPatientIds: matchingPatientIdSet,
          bookingUserId,
          priorAppointments,
          now,
        })
      ) {
        return { pendingCheckout: true as const };
      }

      // Link to an existing Patient when CPF or email already matches; never overwrite an empty email via phone.
      const targetCpfDigits = normalizeCpfDigits(parsed.data.cpf);
      let matchedPatient =
        matchingPatients.find((p) => targetCpfDigits && normalizeCpfDigits(p.cpf) === targetCpfDigits) ??
        matchingPatients.find((p) => p.email?.trim().toLowerCase() === normalizedEmail) ??
        null;

      if (!matchedPatient) {
        matchedPatient = await tx.patient.create({
          data: {
            userId,
            name: verifiedFullName,
            email: bookingUser.email,
            phone: normalizedPhone,
            cpf: parsed.data.cpf,
            defaultPriceCents: configRow.defaultBookingPriceCents,
            acquisitionSource,
          },
          select: {
            id: true,
            name: true,
            email: true,
            cpf: true,
            phone: true,
            acquisitionSource: true,
            created_at: true,
          },
        });
      }

      const commissionPercent = ownerIsAdmin
        ? ULTRA_MARKETPLACE_COMMISSION_PERCENT
        : getMarketplaceCommissionPercent(configRow.user.subscription);

      if (requiresMarketplacePayment && configRow.stripeConnectAccountId) {
        const split = calculateMarketplaceSplitCents(sessionPriceCents, commissionPercent);
        if (!split) {
          return { invalidPrice: true as const };
        }

        const holdExpiresAt = new Date(Date.now() + BOOKING_HOLD_MINUTES * 60_000);
        const created = await tx.appointment.create({
          data: {
            userId,
            patientId: matchedPatient.id,
            bookedByUserId: bookingUserId,
            name: parsed.data.name,
            phone: normalizedPhone,
            date: targetDate,
            durationMinutes: slotDuration,
            priceCents: sessionPriceCents,
            isPaid: false,
            confirmationStatus: "AWAITING_PAYMENT",
            paymentHoldExpiresAt: holdExpiresAt,
            acquisitionSource,
            whatsappCallLink:
              configRow.whatsappVideoCallsEnabled && configRow.defaultWhatsappCallLink
                ? configRow.defaultWhatsappCallLink
                : null,
            notes: parsed.data.notes ? `[Agendamento Vitrine] ${parsed.data.notes}` : "[Agendamento Vitrine]",
          },
        });

        const lead = await tx.acquisitionLead.create({
          data: {
            userId,
            patientId: matchedPatient.id,
            appointmentId: created.id,
            source: "MARKETPLACE",
            sessionPriceCents,
            commissionPercent: split.commissionPercent,
            commissionCents: split.platformFeeCents,
            stripeApplicationFeeCents: split.platformFeeCents,
            status: "PENDING_PAYMENT",
          },
        });

        return {
          conflict: false as const,
          mode: "marketplace_checkout" as const,
          created,
          lead,
          split,
        };
      }

      const created = await tx.appointment.create({
        data: {
          userId,
          patientId: matchedPatient.id,
          bookedByUserId: bookingUserId,
          name: parsed.data.name,
          phone: normalizedPhone,
          date: targetDate,
          durationMinutes: slotDuration,
          priceCents: configRow.defaultBookingPriceCents,
          isPaid: false,
          acquisitionSource,
          whatsappCallLink: configRow.whatsappVideoCallsEnabled && configRow.defaultWhatsappCallLink ? configRow.defaultWhatsappCallLink : null,
          notes: parsed.data.notes ? `[Agendamento Online] ${parsed.data.notes}` : "[Agendamento Online]",
        },
      });

      if (isCommissionableNewPatient && configRow.commissionOptIn && sessionPriceCents > 0) {
        await tx.acquisitionLead.create({
          data: {
            userId,
            patientId: matchedPatient.id,
            appointmentId: created.id,
            source: "MARKETPLACE",
            sessionPriceCents,
            commissionPercent,
            commissionCents: calculateLeadCommissionCents(sessionPriceCents, commissionPercent),
            status: "BOOKED",
          },
        });
      }

      return {
        conflict: false as const,
        mode: "direct" as const,
        created,
      };
    });

    if ("conflict" in bookingTx && bookingTx.conflict) {
      return {
        success: false,
        message: "Ops! Esse horário acabou de ser reservado. Escolha outro horário livre.",
      };
    }

    if ("pendingCheckout" in bookingTx && bookingTx.pendingCheckout) {
      return {
        success: false,
        message:
          "Você já possui um agendamento aguardando pagamento com este profissional. Conclua o pagamento pendente antes de agendar outro horário.",
      };
    }

    if ("invalidPrice" in bookingTx && bookingTx.invalidPrice) {
      return {
        success: false,
        message: "Valor da sessão inválido para pagamento online.",
      };
    }

    if (bookingTx.mode === "marketplace_checkout" && configRow.stripeConnectAccountId) {
      const { created, lead, split } = bookingTx;
      try {
        const checkout = await createMarketplaceBookingCheckoutSession({
          slug: parsed.data.slug,
          appointmentId: created.id,
          leadId: lead.id,
          professionalUserId: userId,
          professionalName,
          connectAccountId: configRow.stripeConnectAccountId,
          patientEmail: bookingUser.email,
          patientName: verifiedFullName,
          sessionDateLabel: `${parsed.data.dateFormatted} às ${hourLabel}`,
          sessionPriceCents,
          commissionPercent: split.commissionPercent,
        });

        await prisma.appointment.update({
          where: { id: created.id },
          data: {
            stripeCheckoutSessionId: checkout.sessionId,
            paymentHoldExpiresAt: checkout.expiresAt,
          },
        });

        revalidatePath(`/agendar/${parsed.data.slug}`);

        return {
          success: true,
          message: "Horário reservado por 30 minutos! Redirecionando para o pagamento seguro...",
          data: {
            appointmentId: created.id,
            patientName: created.name,
            dateFormatted: parsed.data.dateFormatted,
            hourLabel,
            durationMinutes: slotDuration,
            professionalName,
            requiresPayment: true,
            checkoutUrl: checkout.url,
          },
        };
      } catch (checkoutError) {
        // Clean up temporary hold so the slot is immediately released if Stripe Checkout fails
        await prisma.$transaction([
          prisma.acquisitionLead.deleteMany({ where: { id: lead.id } }),
          prisma.appointment.deleteMany({ where: { id: created.id, confirmationStatus: "AWAITING_PAYMENT" } }),
        ]);
        throw checkoutError;
      }
    }

    const created = bookingTx.created;
    await pushAppointmentToGoogleCalendar(userId, created);

    revalidatePath("/painel");
    revalidatePath("/pacientes");
    revalidatePath("/divulgacao");
    revalidatePath(`/agendar/${parsed.data.slug}`);

    return {
      success: true,
      message: "Agendamento confirmado com sucesso!",
      data: {
        appointmentId: created.id,
        patientName: created.name,
        dateFormatted: parsed.data.dateFormatted,
        hourLabel,
        durationMinutes: slotDuration,
        professionalName,
      },
    };
  } catch (error) {
    logSafeError("createPublicBookingAction", error);
    return {
      success: false,
      message: getFriendlyErrorMessage(error, "Não foi possível concluir o agendamento agora. Tente novamente em instantes."),
    };
  }
}
