import { prisma } from "@/shared/database/prisma";
import { isUltraSubscription } from "@/modules/billing/domain/billing";
import { isAdminEmail } from "@/modules/admin/domain/admin-auth";
import { isAdminAccount } from "@/modules/authentication/domain/professional-access";
import { normalizeBrazilWhatsAppPhone } from "@/modules/assistant/domain/assistant-utils";
import { logSafeError } from "@/shared/observability/log-safe-error";
import {
  buildMetaWhatsAppPayload,
  isAppointmentDueForReminder,
  isWhatsAppCloudConfigured,
  sendMetaWhatsAppMessage,
} from "@/modules/integrations/infrastructure/whatsapp-cloud";

export interface ReminderDispatchSummary {
  checkedClinics: number;
  eligibleAppointments: number;
  sentCount: number;
  failedCount: number;
  skippedNoPhone: number;
  skippedMaxRetries: number;
  /** Appointments whose stale `REMINDER_SENDING` claim was released back to `PENDING` before sending. */
  recoveredStaleClaims: number;
  cloudApiConfigured: boolean;
}

/**
 * How long a `REMINDER_SENDING` claim may stay open before it is considered abandoned.
 * A claim only lives for the duration of one Meta API call (a few seconds), so anything
 * older than this was left behind by a crashed, timed-out or killed worker.
 */
export const REMINDER_CLAIM_TIMEOUT_MS = 10 * 60_000;

/**
 * Releases abandoned `REMINDER_SENDING` claims back to `PENDING`.
 *
 * Without this, a process that dies between claiming an appointment and persisting the
 * result leaves the row stuck forever: it never gets a reminder, and — because every
 * status other than `AWAITING_PAYMENT` counts as an active slot occupant — the slot
 * stays blocked for new bookings.
 *
 * @param options - Optional `userId` scope and reference `now`.
 * @returns The number of appointments released back to `PENDING`.
 */
export async function recoverStaleReminderClaims(options?: {
  userId?: string;
  now?: Date;
}): Promise<number> {
  const now = options?.now ?? new Date();
  const staleBefore = new Date(now.getTime() - REMINDER_CLAIM_TIMEOUT_MS);

  try {
    const released = await prisma.appointment.updateMany({
      where: {
        confirmationStatus: "REMINDER_SENDING",
        reminderSentAt: null,
        updated_at: { lt: staleBefore },
        ...(options?.userId ? { userId: options.userId } : {}),
      },
      data: { confirmationStatus: "PENDING" },
    });
    return released.count;
  } catch (error) {
    logSafeError("recoverStaleReminderClaims", error);
    return 0;
  }
}

/**
 * Scans eligible Pro clinics with `whatsappRemindersEnabled = true` and dispatches
 * automatic Meta WhatsApp Cloud API reminders for upcoming appointments within the
 * configured lead window (default 24h), recording every attempt in `whatsapp_reminder_logs`.
 *
 * @param options - Optional `userId` filter (for manual single-user dispatch) and reference `now` instant.
 * @returns {@link ReminderDispatchSummary} containing sent, failed, skipped, and configuration counters.
 */
export async function dispatchDueWhatsAppReminders(options?: {
  userId?: string;
  now?: Date;
}): Promise<ReminderDispatchSummary> {
  const now = options?.now ?? new Date();
  const cloudApiConfigured = isWhatsAppCloudConfigured();

  const configs = await prisma.clinicScheduleConfig.findMany({
    where: {
      whatsappRemindersEnabled: true,
      ...(options?.userId ? { userId: options.userId } : {}),
    },
    take: options?.userId ? 1 : 50,
    orderBy: { updated_at: "asc" },
    select: {
      userId: true,
      clinicName: true,
      whatsappLeadHours: true,
      whatsappTemplateName: true,
      whatsappNeutralCopy: true,
      whatsappVideoCallsEnabled: true,
      defaultWhatsappCallLink: true,
      user: {
        select: {
          role: true,
          email: true,
          subscription: {
            select: {
              plan: true,
              status: true,
              currentPeriodEnd: true,
            },
          },
        },
      },
    },
  });

  let checkedClinics = 0;
  let eligibleAppointments = 0;
  let sentCount = 0;
  let failedCount = 0;
  let skippedNoPhone = 0;
  let skippedMaxRetries = 0;
  const recoveredStaleClaims = await recoverStaleReminderClaims({ userId: options?.userId, now });

  for (const cfg of configs) {
    const isAdmin = isAdminAccount({
      role: cfg.user.role,
      isAdmin: isAdminEmail(cfg.user.email),
    });
    if (!isAdmin && !isUltraSubscription(cfg.user.subscription, now)) {
      continue;
    }
    checkedClinics += 1;

    const leadHours = cfg.whatsappLeadHours || 24;
    const windowEnd = new Date(
      now.getTime() + (leadHours + 1) * 60 * 60 * 1000
    );

    let candidates: Array<{
      id: string;
      userId: string;
      name: string;
      phone: string | null;
      date: Date;
      reminderSentAt: Date | null;
      whatsappCallLink: string | null;
      patient: { phone: string | null } | null;
    }>;
    try {
      candidates = await prisma.appointment.findMany({
        where: {
          userId: cfg.userId,
          reminderSentAt: null,
          confirmationStatus: "PENDING",
          date: {
            gt: now,
            lte: windowEnd,
          },
        },
        select: {
          id: true,
          userId: true,
          name: true,
          phone: true,
          date: true,
          reminderSentAt: true,
          whatsappCallLink: true,
          patient: {
            select: { phone: true },
          },
        },
        orderBy: { date: "asc" },
        take: 100,
      });
    } catch (error) {
      logSafeError("dispatchDueWhatsAppReminders.loadCandidates", error);
      continue;
    }

    for (const appt of candidates) {
      if (
        !isAppointmentDueForReminder(appt.date, now, leadHours, appt.reminderSentAt)
      ) {
        continue;
      }

      const rawPhone = appt.phone ?? appt.patient?.phone ?? null;
      const phoneE164 = normalizeBrazilWhatsAppPhone(rawPhone);
      if (!phoneE164) {
        skippedNoPhone += 1;
        continue;
      }

      eligibleAppointments += 1;

      try {
        // Cap retries per appointment so persistent Meta/recipient failures never loop forever.
        const priorFailures = await prisma.whatsAppReminderLog.count({
          where: {
            appointmentId: appt.id,
            direction: "OUTBOUND",
            status: "FAILED",
          },
        });
        if (priorFailures >= 3) {
          skippedMaxRetries += 1;
          continue;
        }

        // Atomically claim the appointment before calling Meta to prevent duplicate sends across concurrent crons.
        const claim = await prisma.appointment.updateMany({
          where: {
            id: appt.id,
            reminderSentAt: null,
            confirmationStatus: "PENDING",
          },
          data: {
            confirmationStatus: "REMINDER_SENDING",
          },
        });
        if (claim.count !== 1) {
          continue;
        }

        const { payload, bodyPreview } = buildMetaWhatsAppPayload({
          phoneE164,
          patientName: appt.name,
          date: appt.date,
          clinicName: cfg.clinicName,
          templateName: cfg.whatsappTemplateName,
          neutralCopy: cfg.whatsappNeutralCopy,
          whatsappCallLink:
            appt.whatsappCallLink ??
            (cfg.whatsappVideoCallsEnabled ? cfg.defaultWhatsappCallLink : null),
        });

        const sendResult = await sendMetaWhatsAppMessage(payload);

        if (sendResult.ok) {
          sentCount += 1;
          await prisma.$transaction([
            prisma.whatsAppReminderLog.create({
              data: {
                userId: cfg.userId,
                appointmentId: appt.id,
                phoneE164,
                providerMessageId: sendResult.providerMessageId,
                status: "SENT",
                direction: "OUTBOUND",
                bodyPreview,
                sentAt: now,
              },
            }),
            prisma.appointment.update({
              where: { id: appt.id },
              data: {
                confirmationStatus: "REMINDER_SENT",
                reminderSentAt: now,
              },
            }),
          ]);
        } else {
          failedCount += 1;
          await prisma.$transaction([
            prisma.whatsAppReminderLog.create({
              data: {
                userId: cfg.userId,
                appointmentId: appt.id,
                phoneE164,
                status: "FAILED",
                direction: "OUTBOUND",
                bodyPreview,
                errorMessage: sendResult.errorCode,
              },
            }),
            prisma.appointment.updateMany({
              where: { id: appt.id, confirmationStatus: "REMINDER_SENDING" },
              data: { confirmationStatus: "PENDING" },
            }),
          ]);
        }
      } catch (error) {
        failedCount += 1;
        await prisma.appointment
          .updateMany({
            where: { id: appt.id, confirmationStatus: "REMINDER_SENDING" },
            data: { confirmationStatus: "PENDING" },
          })
          .catch(() => null);
        logSafeError("dispatchDueWhatsAppReminders.sendReminder", error);
      }
    }
  }

  return {
    checkedClinics,
    eligibleAppointments,
    sentCount,
    failedCount,
    skippedNoPhone,
    skippedMaxRetries,
    recoveredStaleClaims,
    cloudApiConfigured,
  };
}
