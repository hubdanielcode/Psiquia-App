import "server-only";
import { prisma } from "@/shared/database";
import { isAdminEmail } from "@/modules/admin/domain/admin-auth";
import { canAccessProfessionalWorkspace, isAdminAccount } from "@/modules/authentication/domain/professional-access";
import {
  ULTRA_MARKETPLACE_COMMISSION_PERCENT,
  getMarketplaceCommissionPercent,
  isProSubscription,
} from "@/modules/billing/domain/billing";
import {
  checkScheduleAvailabilityForDate,
  generateScheduleSlots,
  type BlockedSlotDTO,
  type ScheduleConfigDTO,
} from "@/modules/clinical/domain/clinic-utils";
import {
  computePublicAvailableSlots,
  doesSlotOverlapBooked,
  type PublicAvailableDay,
} from "@/modules/booking/domain/booking-utils";
import {
  addDaysUTC3,
  formatDateISOKeyUTC3,
  formatHourLabel,
  getUTC3Parts,
} from "@/shared/datetime/date-utils";
import { normalizeBrazilWhatsAppPhone } from "@/modules/assistant/domain/assistant-utils";
import { getFriendlyErrorMessage, isScheduleConflictDatabaseError, logSafeError } from "@/shared/errors";
import { pushAppointmentToGoogleCalendar } from "@/modules/integrations/application/google-calendar-sync.application";
import { calculateLeadCommissionCents } from "@/modules/directory/domain/directory-utils";
import {
  doesPatientRecordMatchBooking,
  hasAcceptedLatestVitrineTerms,
  hasActivePendingMarketplaceHoldForPatient,
  hasValidPriorHistoryForCommission,
  isPsychologistListedForCommission,
  normalizeCpfDigits,
} from "@/modules/directory/domain/vitrine-commission";
import {
  BOOKING_HOLD_MINUTES,
  calculateMarketplaceSplitCents,
  isActiveAppointmentSlotOccupant,
  isStripeConnectReady,
  MIN_MARKETPLACE_SESSION_CENTS,
  shouldRequireMarketplaceCheckout,
} from "@/modules/billing/domain/stripe-connect-utils";
import { releaseExpiredPaymentHoldsInTx } from "@/modules/booking/application/release-expired-payment-holds.application";
import { createMarketplaceBookingCheckoutSession } from "@/modules/billing/infrastructure/stripe-connect.server";
import {
  mapBlockedSlotRow,
  mapScheduleConfigRow,
} from "@/shared/schedule/schedule-mappers";
import type { ActionResult } from "@/shared/contracts/action-result";

/**
 * Whether a public booking page may be shown and accept new bookings.
 *
 * A syntactically valid CRP that is still `SUBMITTED` or was `REJECTED` must not receive
 * bookings: the professional cannot open the workspace yet (option A), so a patient would book
 * a session that nobody can confirm. `UNSUBMITTED`/`VERIFIED`/`null` stay publishable, matching
 * the workspace rule.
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

export async function getPublicBookingPageBySlug(
  slug: string,
): Promise<PublicBookingPageDTO | null> {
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
  if (!ownerIsAdmin && !isProSubscription(configRow.user.subscription)) {
    return null;
  }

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

  const booked = bookedRows.filter((row) =>
    isActiveAppointmentSlotOccupant(row, now),
  );
  const scheduleConfig: ScheduleConfigDTO = mapScheduleConfigRow(configRow);
  const blockedSlots: BlockedSlotDTO[] =
    configRow.user.blockedSlots.map(mapBlockedSlotRow);
  const availableDays = computePublicAvailableSlots(
    scheduleConfig,
    blockedSlots,
    booked,
    now,
    14,
  );

  return {
    slug,
    displayName:
      configRow.clinicName || configRow.user.name || "Profissional Psiquia",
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

export async function recordPublicProfileViewBySlug(
  normalizedSlug: string,
): Promise<void> {
  try {
    await prisma.clinicScheduleConfig.updateMany({
      where: { bookingSlug: normalizedSlug, bookingEnabled: true },
      data: { profileViews: { increment: 1 } },
    });
  } catch (error) {
    // Non-critical analytics counter: never block the page, but record the failure.
    logSafeError("recordPublicProfileView", error);
  }
}

export interface CreatePublicBookingOutcome {
  result: ActionResult<PublicBookingConfirmationDTO>;
  revalidatePaths: string[];
}

export async function createPublicBookingForUser(params: {
  bookingUserId: string;
  bookingUserEmail: string;
  verifiedFullName: string;
  data: {
    slug: string;
    name: string;
    phone: string;
    cpf: string | null;
    date: Date;
    dateFormatted: string;
    hour: number;
    minute: number;
    notes: string | null;
    source?: string | null;
  };
}): Promise<CreatePublicBookingOutcome> {
  const { bookingUserId, bookingUserEmail, verifiedFullName, data } = params;

  const configRow = await prisma.clinicScheduleConfig.findUnique({
    where: { bookingSlug: data.slug },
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
      result: {
        success: false,
        message: "Este link de agendamento não está disponível no momento.",
      },
      revalidatePaths: [],
    };
  }

  const userId = configRow.userId;
  const slotDuration = configRow.slotDurationMinutes || 60;
  const targetDate = data.date;
  const targetParts = getUTC3Parts(targetDate);
  const targetIsoKey = formatDateISOKeyUTC3(targetDate);
  const startMinutes = targetParts.hour * 60 + targetParts.minute;

  if (targetDate.getTime() < Date.now() + 60 * 60 * 1000) {
    return {
      result: {
        success: false,
        message: "Escolha um horário futuro com pelo menos 1 hora de antecedência.",
      },
      revalidatePaths: [],
    };
  }

  const scheduleConfig: ScheduleConfigDTO = mapScheduleConfigRow({
    workStartMinutes: configRow.workStartMinutes,
    workEndMinutes: configRow.workEndMinutes,
    slotDurationMinutes: slotDuration,
    workingDays: configRow.workingDays,
  });

  const blockedSlots: BlockedSlotDTO[] =
    configRow.user.blockedSlots.map(mapBlockedSlotRow);

  const availabilityError = checkScheduleAvailabilityForDate(
    targetDate,
    slotDuration,
    scheduleConfig,
    blockedSlots,
  );
  const validGridSlots = generateScheduleSlots(scheduleConfig);
  const isAlignedToGrid = validGridSlots.some(
    (s) => s.hour * 60 + s.minute === startMinutes,
  );

  if (availabilityError || !isAlignedToGrid) {
    return {
      result: {
        success: false,
        message: "Este horário não está disponível para agendamento online.",
      },
      revalidatePaths: [],
    };
  }

  // Commission eligibility is decided strictly server-side from database state; client `input.source` is ignored for waiving fees,
  // but an explicit Vitrine booking (`source === "MARKETPLACE"`) is blocked if the profile is unlisted or lacks current terms acceptance.
  const isListedForCommission = isPsychologistListedForCommission(configRow);
  const requestedMarketplaceSource =
    data.source?.trim().toUpperCase() === "MARKETPLACE";
  if (
    requestedMarketplaceSource &&
    (!isListedForCommission ||
      !hasAcceptedLatestVitrineTerms(
        (configRow as { commissionTermsVersion?: string | null }).commissionTermsVersion,
      ))
  ) {
    return {
      result: {
        success: false,
        message:
          "Este profissional não está publicado na Vitrine ou precisa atualizar o aceite dos termos da Vitrine.",
      },
      revalidatePaths: [],
    };
  }
  const acquisitionSource = isListedForCommission ? "MARKETPLACE" : "DIRECT_LINK";
  const normalizedPhone = normalizeBrazilWhatsAppPhone(data.phone) ?? data.phone;
  const normalizedEmail = bookingUserEmail.trim().toLowerCase();
  const sessionPriceCents = configRow.defaultBookingPriceCents ?? 0;
  const professionalName =
    configRow.clinicName || configRow.user.name || "Profissional";
  const hourLabel = formatHourLabel(data.hour, data.minute);

  const dayStart = addDaysUTC3(targetDate, -1);
  const dayEnd = addDaysUTC3(targetDate, 1);

  // Serialize concurrent bookings for the same clinician using a transaction-scoped advisory lock.
  let bookingTx;
  try {
    bookingTx = await prisma.$transaction(async (tx) => {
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
      .filter(
        (a) =>
          isActiveAppointmentSlotOccupant(a, now) &&
          formatDateISOKeyUTC3(a.date) === targetIsoKey,
      )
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
        cpf: data.cpf,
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
          ...(matchingPatientIds.length > 0
            ? [{ patientId: { in: matchingPatientIds } }]
            : []),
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

    const isCommissionableNewPatient =
      isListedForCommission && !hasValidPriorHistory;

    const requiresMarketplacePayment = shouldRequireMarketplaceCheckout({
      acquisitionSource,
      isBrandNewPatient: isCommissionableNewPatient,
      commissionOptIn: configRow.commissionOptIn,
      sessionPriceCents,
      stripeConnectReady: isStripeConnectReady(configRow),
      stripeSecretConfigured: Boolean(process.env.STRIPE_SECRET_KEY?.trim()),
    });

    if (
      requiresMarketplacePayment &&
      !hasAcceptedLatestVitrineTerms(
        (configRow as { commissionTermsVersion?: string | null }).commissionTermsVersion,
      )
    ) {
      throw new Error(
        "Este psicólogo precisa atualizar o aceite dos termos da Vitrine antes de receber novos agendamentos pagos.",
      );
    }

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
    const targetCpfDigits = normalizeCpfDigits(data.cpf);
    let matchedPatient =
      matchingPatients.find(
        (p) => targetCpfDigits && normalizeCpfDigits(p.cpf) === targetCpfDigits,
      ) ??
      matchingPatients.find(
        (p) => p.email?.trim().toLowerCase() === normalizedEmail,
      ) ??
      null;

    if (!matchedPatient) {
      matchedPatient = await tx.patient.create({
        data: {
          userId,
          name: verifiedFullName,
          email: bookingUserEmail,
          phone: normalizedPhone,
          cpf: data.cpf,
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
      const split = calculateMarketplaceSplitCents(
        sessionPriceCents,
        commissionPercent,
      );
      if (!split) {
        return { invalidPrice: true as const };
      }

      const holdExpiresAt = new Date(Date.now() + BOOKING_HOLD_MINUTES * 60_000);
      const created = await tx.appointment.create({
        data: {
          userId,
          patientId: matchedPatient.id,
          bookedByUserId: bookingUserId,
          name: data.name,
          phone: normalizedPhone,
          date: targetDate,
          durationMinutes: slotDuration,
          priceCents: sessionPriceCents,
          isPaid: false,
          confirmationStatus: "AWAITING_PAYMENT",
          paymentHoldExpiresAt: holdExpiresAt,
          acquisitionSource,
          whatsappCallLink:
            configRow.whatsappVideoCallsEnabled &&
            configRow.defaultWhatsappCallLink
              ? configRow.defaultWhatsappCallLink
              : null,
          notes: data.notes
            ? `[Agendamento Vitrine] ${data.notes}`
            : "[Agendamento Vitrine]",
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
        name: data.name,
        phone: normalizedPhone,
        date: targetDate,
        durationMinutes: slotDuration,
        priceCents: configRow.defaultBookingPriceCents,
        isPaid: false,
        acquisitionSource,
        whatsappCallLink:
          configRow.whatsappVideoCallsEnabled &&
          configRow.defaultWhatsappCallLink
            ? configRow.defaultWhatsappCallLink
            : null,
        notes: data.notes
          ? `[Agendamento Online] ${data.notes}`
          : "[Agendamento Online]",
      },
    });

    if (
      isCommissionableNewPatient &&
      configRow.commissionOptIn &&
      sessionPriceCents > 0
    ) {
      await tx.acquisitionLead.create({
        data: {
          userId,
          patientId: matchedPatient.id,
          appointmentId: created.id,
          source: "MARKETPLACE",
          sessionPriceCents,
          commissionPercent,
          commissionCents: calculateLeadCommissionCents(
            sessionPriceCents,
            commissionPercent,
          ),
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
  } catch (error) {
    if (isScheduleConflictDatabaseError(error)) {
      return {
        result: {
          success: false,
          message: getFriendlyErrorMessage(error),
        },
        revalidatePaths: [],
      };
    }
    throw error;
  }

  if ("conflict" in bookingTx && bookingTx.conflict) {
    return {
      result: {
        success: false,
        message:
          "Ops! Esse horário acabou de ser reservado. Escolha outro horário livre.",
      },
      revalidatePaths: [],
    };
  }

  if ("pendingCheckout" in bookingTx && bookingTx.pendingCheckout) {
    return {
      result: {
        success: false,
        message:
          "Você já possui um agendamento aguardando pagamento com este profissional. Conclua o pagamento pendente antes de agendar outro horário.",
      },
      revalidatePaths: [],
    };
  }

  if ("invalidPrice" in bookingTx && bookingTx.invalidPrice) {
    return {
      result: {
        success: false,
        message: "Valor da sessão inválido para pagamento online.",
      },
      revalidatePaths: [],
    };
  }

  if (
    bookingTx.mode === "marketplace_checkout" &&
    configRow.stripeConnectAccountId
  ) {
    const { created, lead, split } = bookingTx;
    try {
      const checkout = await createMarketplaceBookingCheckoutSession({
        slug: data.slug,
        appointmentId: created.id,
        leadId: lead.id,
        professionalUserId: userId,
        professionalName,
        connectAccountId: configRow.stripeConnectAccountId,
        patientEmail: bookingUserEmail,
        patientName: verifiedFullName,
        sessionDateLabel: `${data.dateFormatted} às ${hourLabel}`,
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

      return {
        result: {
          success: true,
          message:
            "Horário reservado por 30 minutos! Redirecionando para o pagamento seguro...",
          data: {
            appointmentId: created.id,
            patientName: created.name,
            dateFormatted: data.dateFormatted,
            hourLabel,
            durationMinutes: slotDuration,
            professionalName,
            requiresPayment: true,
            checkoutUrl: checkout.url,
          },
        },
        revalidatePaths: [`/agendar/${data.slug}`],
      };
    } catch (checkoutError) {
      // Clean up temporary hold so the slot is immediately released if Stripe Checkout fails
      await prisma.$transaction([
        prisma.acquisitionLead.deleteMany({ where: { id: lead.id } }),
        prisma.appointment.deleteMany({
          where: { id: created.id, confirmationStatus: "AWAITING_PAYMENT" },
        }),
      ]);
      throw checkoutError;
    }
  }

  const created = bookingTx.created;
  await pushAppointmentToGoogleCalendar(userId, created);

  return {
    result: {
      success: true,
      message: "Agendamento confirmado com sucesso!",
      data: {
        appointmentId: created.id,
        patientName: created.name,
        dateFormatted: data.dateFormatted,
        hourLabel,
        durationMinutes: slotDuration,
        professionalName,
      },
    },
    revalidatePaths: [
      "/painel",
      "/pacientes",
      "/divulgacao",
      `/agendar/${data.slug}`,
    ],
  };
}
