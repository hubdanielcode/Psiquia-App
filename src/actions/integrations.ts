"use server";

import { logSafeError } from "@/lib/log-safe-error";

import { revalidatePath } from "next/cache";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { requireProfessionalActionContext } from "@/lib/professional-access.server";
import { isProSubscription, isUltraSubscription } from "@/lib/billing";
import { getAppBaseUrl } from "@/lib/stripe";
import { getFriendlyErrorMessage } from "@/lib/friendly-errors";
import {
  confirmationStatusSchema,
  isWhatsAppCloudConfigured,
  isWhatsAppWebhookConfigured,
  whatsappSettingsSchema,
  type ConfirmationStatus,
} from "@/lib/whatsapp-cloud";
import { dispatchDueWhatsAppReminders, type ReminderDispatchSummary } from "@/lib/whatsapp-dispatcher";
import { whatsappErrorText } from "@/lib/whatsapp-errors";
import {
  GOOGLE_CALENDAR_ULTRA_REQUIRED_MESSAGE,
  googleCalendarSettingsSchema,
  isGoogleCalendarOAuthConfigured,
} from "@/lib/google-calendar";
import {
  deleteAppointmentFromGoogleCalendar,
  syncGoogleCalendarTwoWay,
  type GoogleTwoWaySyncSummary,
} from "@/lib/google-calendar-sync";
import { ACTIVE_PAYMENT_HOLD_BLOCK_MESSAGE, isActivePaymentHold } from "@/lib/payment-holds";
import type { ActionResult } from "@/actions/auth";

export interface WhatsAppLogDTO {
  id: string;
  appointmentId: string;
  patientName: string;
  appointmentDate: string;
  phoneE164: string;
  status: string;
  direction: string;
  bodyPreview: string | null;
  errorMessage: string | null;
  createdAt: string;
}

export interface IntegrationsOverviewDTO {
  isPro: boolean;
  isUltra: boolean;
  appBaseUrl: string;
  whatsapp: {
    cloudApiConfigured: boolean;
    webhookConfigured: boolean;
    webhookUrl: string;
    enabled: boolean;
    leadHours: number;
    templateName: string | null;
    neutralCopy: boolean;
    videoCallsEnabled: boolean;
    defaultCallLink: string | null;
    recentLogs: WhatsAppLogDTO[];
  };
  googleCalendar: {
    oauthConfigured: boolean;
    connected: boolean;
    accountEmail: string | null;
    calendarId: string;
    syncEnabled: boolean;
    autoCreateMeetLinks: boolean;
    lastSyncedAt: string | null;
    lastSyncError: string | null;
  };
}

async function requireUserId(): Promise<string | null> {
  const check = await requireProfessionalActionContext();
  return check.ok ? check.userId : null;
}

/**
 * Loads the integrations overview, including WhatsApp settings, recent logs, and Google sync state.
 *
 * @returns The overview, or `null` when there is no session.
 */
export async function getIntegrationsOverview(): Promise<IntegrationsOverviewDTO | null> {
  const profCheck = await requireProfessionalActionContext();
  if (!profCheck.ok) return null;
  const userId = profCheck.userId;

  const [subscription, scheduleConfig, googleIntegration, recentLogRows] = await Promise.all([
    prisma.subscription.findUnique({ where: { userId } }),
    prisma.clinicScheduleConfig.findUnique({ where: { userId } }),
    prisma.googleCalendarIntegration.findUnique({ where: { userId } }),
    prisma.whatsAppReminderLog.findMany({
      where: { userId },
      include: {
        appointment: {
          select: { name: true, date: true },
        },
      },
      orderBy: { created_at: "desc" },
      take: 25,
    }),
  ]);

  const appBaseUrl = getAppBaseUrl();

  return {
    isPro: profCheck.isAdmin || isProSubscription(subscription),
    isUltra: profCheck.isAdmin || isUltraSubscription(subscription),
    appBaseUrl,
    whatsapp: {
      cloudApiConfigured: isWhatsAppCloudConfigured(),
      webhookConfigured: isWhatsAppWebhookConfigured(),
      webhookUrl: `${appBaseUrl}/api/webhooks/whatsapp`,
      enabled: scheduleConfig?.whatsappRemindersEnabled ?? false,
      leadHours: scheduleConfig?.whatsappLeadHours ?? 24,
      templateName: scheduleConfig?.whatsappTemplateName ?? null,
      neutralCopy: scheduleConfig?.whatsappNeutralCopy ?? false,
      videoCallsEnabled: scheduleConfig?.whatsappVideoCallsEnabled ?? false,
      defaultCallLink: scheduleConfig?.defaultWhatsappCallLink ?? null,
      recentLogs: recentLogRows.map((row) => ({
        id: row.id,
        appointmentId: row.appointmentId,
        patientName: row.appointment.name,
        appointmentDate: row.appointment.date.toISOString(),
        phoneE164: row.phoneE164,
        status: row.status,
        direction: row.direction,
        bodyPreview: row.bodyPreview,
        errorMessage: whatsappErrorText(row.errorMessage),
        createdAt: row.created_at.toISOString(),
      })),
    },
    googleCalendar: {
      oauthConfigured: isGoogleCalendarOAuthConfigured(),
      connected: Boolean(googleIntegration),
      accountEmail: googleIntegration?.googleAccountEmail ?? null,
      calendarId: googleIntegration?.calendarId ?? "primary",
      syncEnabled: googleIntegration?.syncEnabled ?? true,
      autoCreateMeetLinks: googleIntegration?.autoCreateMeetLinks ?? true,
      lastSyncedAt: googleIntegration?.lastSyncedAt ? googleIntegration.lastSyncedAt.toISOString() : null,
      lastSyncError: googleIntegration?.lastSyncError ?? null,
    },
  };
}

/**
 * Saves the WhatsApp reminder automation settings for a Pro professional.
 *
 * @param input - The enablement flags, lead hours, template, and call-link defaults.
 * @returns The saved settings on success, or a PT-BR failure message.
 */
export async function updateWhatsAppAutomationSettingsAction(input: {
  whatsappRemindersEnabled: boolean;
  whatsappLeadHours: number;
  whatsappTemplateName?: string | null;
  whatsappNeutralCopy?: boolean;
  whatsappVideoCallsEnabled?: boolean;
  defaultWhatsappCallLink?: string | null;
}): Promise<
  ActionResult<{
    enabled: boolean;
    leadHours: number;
    templateName: string | null;
    neutralCopy: boolean;
    videoCallsEnabled: boolean;
    defaultCallLink: string | null;
  }>
> {
  const profCheck = await requireProfessionalActionContext();
  if (!profCheck.ok) {
    return { success: false, message: profCheck.message };
  }
  const userId = profCheck.userId;

  const parsed = whatsappSettingsSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      message: parsed.error.issues[0]?.message ?? "Configuração de WhatsApp inválida.",
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }

  try {
    const subscription = await prisma.subscription.findUnique({
      where: { userId },
    });
    if (!profCheck.isAdmin && !isUltraSubscription(subscription) && parsed.data.whatsappRemindersEnabled) {
      return {
        success: false,
        message: "Lembretes automáticos no WhatsApp são exclusivos do Psiquia Ultra.",
      };
    }

    const updated = await prisma.clinicScheduleConfig.upsert({
      where: { userId },
      create: {
        userId,
        whatsappRemindersEnabled: parsed.data.whatsappRemindersEnabled,
        whatsappLeadHours: parsed.data.whatsappLeadHours,
        whatsappTemplateName: parsed.data.whatsappTemplateName,
        whatsappNeutralCopy: parsed.data.whatsappNeutralCopy,
        whatsappVideoCallsEnabled: parsed.data.whatsappVideoCallsEnabled,
        defaultWhatsappCallLink: parsed.data.defaultWhatsappCallLink,
      },
      update: {
        whatsappRemindersEnabled: parsed.data.whatsappRemindersEnabled,
        whatsappLeadHours: parsed.data.whatsappLeadHours,
        whatsappTemplateName: parsed.data.whatsappTemplateName,
        whatsappNeutralCopy: parsed.data.whatsappNeutralCopy,
        whatsappVideoCallsEnabled: parsed.data.whatsappVideoCallsEnabled,
        defaultWhatsappCallLink: parsed.data.defaultWhatsappCallLink,
      },
    });

    revalidatePath("/integracoes");
    revalidatePath("/painel");

    return {
      success: true,
      message: updated.whatsappRemindersEnabled
        ? `Lembretes automáticos ativados (${updated.whatsappLeadHours}h antes da sessão).`
        : updated.whatsappVideoCallsEnabled
          ? "Preferências de WhatsApp e chamada de vídeo salvas!"
          : updated.whatsappNeutralCopy
            ? "Preferências salvas (texto neutro CFP ativado)."
            : "Configurações de WhatsApp salvas.",
      data: {
        enabled: updated.whatsappRemindersEnabled,
        leadHours: updated.whatsappLeadHours,
        templateName: updated.whatsappTemplateName,
        neutralCopy: updated.whatsappNeutralCopy,
        videoCallsEnabled: updated.whatsappVideoCallsEnabled,
        defaultCallLink: updated.defaultWhatsappCallLink,
      },
    };
  } catch (error) {
    logSafeError("updateWhatsAppAutomationSettingsAction", error);
    return {
      success: false,
      message: getFriendlyErrorMessage(error, "Não foi possível salvar as configurações de WhatsApp."),
    };
  }
}

/**
 * Dispatches the due WhatsApp reminders for the signed-in professional immediately.
 *
 * @returns The dispatch counters on success, or a PT-BR failure message.
 */
export async function runWhatsAppRemindersNowAction(): Promise<ActionResult<ReminderDispatchSummary>> {
  const profCheck = await requireProfessionalActionContext();
  if (!profCheck.ok) {
    return { success: false, message: profCheck.message };
  }
  const userId = profCheck.userId;

  try {
    const subscription = await prisma.subscription.findUnique({
      where: { userId },
    });
    if (!profCheck.isAdmin && !isUltraSubscription(subscription)) {
      return {
        success: false,
        message: "Disparo automático de lembretes é exclusivo do Psiquia Ultra.",
      };
    }

    if (!isWhatsAppCloudConfigured()) {
      return {
        success: false,
        message: "O envio automático pelo WhatsApp está temporariamente indisponível. Tente novamente mais tarde.",
      };
    }

    const summary = await dispatchDueWhatsAppReminders({ userId });
    revalidatePath("/integracoes");
    revalidatePath("/painel");

    if (summary.eligibleAppointments === 0) {
      return {
        success: true,
        message:
          summary.skippedNoPhone > 0
            ? `Nenhum lembrete enviado (${summary.skippedNoPhone} sessão(ões) na janela sem WhatsApp cadastrado).`
            : "Nenhuma sessão pendente na janela de lembrete neste momento.",
        data: summary,
      };
    }

    if (summary.sentCount === 0 && summary.failedCount > 0) {
      return {
        success: false,
        message: `Não foi possível entregar ${summary.failedCount} lembrete(s) pelo WhatsApp automático. Confira o histórico abaixo ou envie manualmente pelo Assistente.`,
        data: summary,
      };
    }

    if (summary.sentCount === 0 && summary.failedCount === 0 && summary.skippedMaxRetries > 0) {
      return {
        success: false,
        message: `${summary.skippedMaxRetries} sessão(ões) já atingiu(ram) o limite de 3 tentativas sem entrega pelo WhatsApp. Confira o número no histórico abaixo ou envie manualmente pelo Assistente.`,
        data: summary,
      };
    }

    if (summary.failedCount > 0) {
      return {
        success: true,
        message: `${summary.sentCount} lembrete(s) enviado(s), mas ${summary.failedCount} falhou(aram). Veja os detalhes no histórico abaixo.`,
        data: summary,
      };
    }

    return {
      success: true,
      message: `Disparo concluído: ${summary.sentCount} lembrete(s) enviado(s) com sucesso.`,
      data: summary,
    };
  } catch (error) {
    logSafeError("runWhatsAppRemindersNowAction", error);
    return {
      success: false,
      message: getFriendlyErrorMessage(error, "Não foi possível enviar os lembretes agora. Tente novamente em instantes."),
    };
  }
}

/**
 * Saves the Google Calendar sync preferences for the signed-in professional.
 *
 * @param input - Whether sync and automatic Meet links are enabled.
 * @returns The saved preferences on success, or a PT-BR failure message.
 */
export async function updateGoogleCalendarSettingsAction(input: {
  syncEnabled: boolean;
  autoCreateMeetLinks: boolean;
}): Promise<ActionResult<{ syncEnabled: boolean; autoCreateMeetLinks: boolean }>> {
  const profCheck = await requireProfessionalActionContext();
  if (!profCheck.ok) {
    return { success: false, message: profCheck.message };
  }
  const userId = profCheck.userId;

  const parsed = googleCalendarSettingsSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      message: "Configuração do Google Calendar inválida.",
    };
  }

  try {
    const [subscription, existing] = await Promise.all([
      prisma.subscription.findUnique({ where: { userId } }),
      prisma.googleCalendarIntegration.findUnique({ where: { userId } }),
    ]);

    if (!profCheck.isAdmin && !isUltraSubscription(subscription)) {
      return {
        success: false,
        message: GOOGLE_CALENDAR_ULTRA_REQUIRED_MESSAGE,
      };
    }

    if (!existing) {
      return {
        success: false,
        message: "Conecte sua conta Google antes de alterar estas opções.",
      };
    }

    const updated = await prisma.googleCalendarIntegration.update({
      where: { userId },
      data: {
        syncEnabled: parsed.data.syncEnabled,
        autoCreateMeetLinks: parsed.data.autoCreateMeetLinks,
      },
    });

    revalidatePath("/integracoes");
    return {
      success: true,
      message: "Preferências do Google Calendar e Meet salvas.",
      data: {
        syncEnabled: updated.syncEnabled,
        autoCreateMeetLinks: updated.autoCreateMeetLinks,
      },
    };
  } catch (error) {
    logSafeError("updateGoogleCalendarSettingsAction", error);
    return {
      success: false,
      message: getFriendlyErrorMessage(error, "Não foi possível salvar as preferências do Google Calendar."),
    };
  }
}

/**
 * Runs a two-way Google Calendar sync for the signed-in professional now.
 *
 * @returns The sync counters on success, or a PT-BR failure message.
 */
export async function syncGoogleCalendarNowAction(): Promise<ActionResult<GoogleTwoWaySyncSummary>> {
  const profCheck = await requireProfessionalActionContext();
  if (!profCheck.ok) {
    return { success: false, message: profCheck.message };
  }
  const userId = profCheck.userId;

  try {
    const subscription = await prisma.subscription.findUnique({
      where: { userId },
    });
    if (!profCheck.isAdmin && !isUltraSubscription(subscription)) {
      return {
        success: false,
        message: GOOGLE_CALENDAR_ULTRA_REQUIRED_MESSAGE,
      };
    }

    const summary = await syncGoogleCalendarTwoWay(userId);
    revalidatePath("/integracoes");
    revalidatePath("/painel");

    return {
      success: true,
      message: `Sincronização concluída: ${summary.importedCount} importado(s), ${summary.updatedCount} atualizado(s), ${summary.pushedCount} enviado(s) ao Google.`,
      data: summary,
    };
  } catch (error) {
    logSafeError("syncGoogleCalendarNowAction", error);
    return {
      success: false,
      message: getFriendlyErrorMessage(error, "Não foi possível sincronizar com o Google Calendar agora."),
    };
  }
}

/**
 * Removes the stored Google Calendar integration for the signed-in professional.
 *
 * @returns A PT-BR success or failure message.
 */
export async function disconnectGoogleCalendarAction(): Promise<ActionResult<null>> {
  const userId = await requireUserId();
  if (!userId) {
    return { success: false, message: "Sessão expirada. Faça login novamente." };
  }

  try {
    await prisma.googleCalendarIntegration.deleteMany({
      where: { userId },
    });

    revalidatePath("/integracoes");
    return {
      success: true,
      message: "Google Calendar desconectado com sucesso.",
      data: null,
    };
  } catch (error) {
    logSafeError("disconnectGoogleCalendarAction", error);
    return {
      success: false,
      message: getFriendlyErrorMessage(error, "Não foi possível desconectar o Google Calendar."),
    };
  }
}

/**
 * Updates the confirmation status of an owned appointment.
 *
 * @param appointmentId - The appointment to update.
 * @param status - The new confirmation status.
 * @returns The saved status on success, or a PT-BR failure message.
 */
export async function updateAppointmentConfirmationStatusAction(
  appointmentId: string,
  status: ConfirmationStatus,
): Promise<ActionResult<{ confirmationStatus: ConfirmationStatus }>> {
  const userId = await requireUserId();
  if (!userId) {
    return { success: false, message: "Sessão expirada. Faça login novamente." };
  }

  const parsed = confirmationStatusSchema.safeParse(status);
  if (!parsed.success) {
    return { success: false, message: "Status de confirmação inválido." };
  }

  try {
    const existing = await prisma.appointment.findFirst({
      where: { id: appointmentId, userId },
    });
    if (!existing) {
      return { success: false, message: "Agendamento não encontrado." };
    }

    if (isActivePaymentHold(existing)) {
      return { success: false, message: ACTIVE_PAYMENT_HOLD_BLOCK_MESSAGE };
    }

    await prisma.appointment.update({
      where: { id: existing.id },
      data: {
        confirmationStatus: parsed.data,
        ...(parsed.data === "CONFIRMED" ? { confirmedAt: new Date() } : {}),
      },
    });

    if (parsed.data === "CANCELLED" && existing.googleEventId) {
      await deleteAppointmentFromGoogleCalendar(userId, existing.googleEventId);
    }

    revalidatePath("/painel");
    return {
      success: true,
      message: "Status de confirmação atualizado.",
      data: { confirmationStatus: parsed.data },
    };
  } catch (error) {
    logSafeError("updateAppointmentConfirmationStatusAction", error);
    return {
      success: false,
      message: getFriendlyErrorMessage(error, "Não foi possível atualizar o status de confirmação."),
    };
  }
}
