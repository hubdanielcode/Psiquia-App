import { prisma } from "@/lib/prisma";
import { isProSubscription } from "@/lib/billing";
import { normalizeBrazilWhatsAppPhone } from "@/lib/assistant-utils";
import {
  buildMetaWhatsAppPayload,
  isAppointmentDueForReminder,
  isWhatsAppCloudConfigured,
  sendMetaWhatsAppMessage,
} from "@/lib/whatsapp-cloud";

export interface ReminderDispatchSummary {
  checkedClinics: number;
  eligibleAppointments: number;
  sentCount: number;
  failedCount: number;
  skippedNoPhone: number;
  cloudApiConfigured: boolean;
}

/**
 * Scans eligible Pro clinics with `whatsappRemindersEnabled = true` and dispatches
 * automatic Meta WhatsApp Cloud API reminders for upcoming appointments within the
 * configured lead window (default 24h), recording every attempt in `whatsapp_reminder_logs`.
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
    include: {
      user: {
        include: {
          subscription: true,
        },
      },
    },
  });

  let checkedClinics = 0;
  let eligibleAppointments = 0;
  let sentCount = 0;
  let failedCount = 0;
  let skippedNoPhone = 0;

  for (const cfg of configs) {
    if (!isProSubscription(cfg.user.subscription, now)) {
      continue;
    }
    checkedClinics += 1;

    const leadHours = cfg.whatsappLeadHours || 24;
    const windowEnd = new Date(
      now.getTime() + (leadHours + 1) * 60 * 60 * 1000
    );

    const candidates = await prisma.appointment.findMany({
      where: {
        userId: cfg.userId,
        reminderSentAt: null,
        confirmationStatus: "PENDING",
        date: {
          gt: now,
          lte: windowEnd,
        },
      },
      include: {
        patient: {
          select: { phone: true },
        },
      },
      orderBy: { date: "asc" },
      take: 100,
    });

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
        await prisma.whatsAppReminderLog.create({
          data: {
            userId: cfg.userId,
            appointmentId: appt.id,
            phoneE164,
            status: "FAILED",
            direction: "OUTBOUND",
            bodyPreview,
            errorMessage: sendResult.errorMessage,
          },
        });
      }
    }
  }

  return {
    checkedClinics,
    eligibleAppointments,
    sentCount,
    failedCount,
    skippedNoPhone,
    cloudApiConfigured,
  };
}
