import { prisma } from "@/shared/database/prisma";
import { isUltraSubscription } from "@/modules/billing/domain/billing";
import { isWhatsAppCloudConfigured, type ConfirmationStatus } from "@/modules/integrations/infrastructure/whatsapp-cloud";
import {
  dispatchDueWhatsAppReminders,
  type ReminderDispatchSummary,
} from "@/modules/integrations/application/whatsapp-dispatcher.application";
import { deleteAppointmentFromGoogleCalendar } from "@/modules/integrations/application/google-calendar-sync.application";
import { ACTIVE_PAYMENT_HOLD_BLOCK_MESSAGE, isActivePaymentHold } from "@/modules/booking/domain/payment-hold-policy";
import { getFriendlyErrorMessage, isScheduleConflictDatabaseError } from "@/shared/errors";
import type { ActionResult } from "@/shared/contracts/action-result";

export interface WhatsAppSettingsData {
  enabled: boolean;
  leadHours: number;
  templateName: string | null;
  neutralCopy: boolean;
  videoCallsEnabled: boolean;
  defaultCallLink: string | null;
}

export async function updateWhatsAppAutomationSettingsForUser(
  userId: string,
  isAdmin: boolean,
  data: {
    whatsappRemindersEnabled: boolean;
    whatsappLeadHours: number;
    whatsappTemplateName: string | null;
    whatsappNeutralCopy: boolean;
    whatsappVideoCallsEnabled: boolean;
    defaultWhatsappCallLink: string | null;
  }
): Promise<ActionResult<WhatsAppSettingsData>> {
  const subscription = await prisma.subscription.findUnique({
    where: { userId },
  });
  if (!isAdmin && !isUltraSubscription(subscription) && data.whatsappRemindersEnabled) {
    return {
      success: false,
      message: "Lembretes automáticos no WhatsApp são exclusivos do Psiquia Ultra.",
    };
  }

  const updated = await prisma.clinicScheduleConfig.upsert({
    where: { userId },
    create: {
      userId,
      whatsappRemindersEnabled: data.whatsappRemindersEnabled,
      whatsappLeadHours: data.whatsappLeadHours,
      whatsappTemplateName: data.whatsappTemplateName,
      whatsappNeutralCopy: data.whatsappNeutralCopy,
      whatsappVideoCallsEnabled: data.whatsappVideoCallsEnabled,
      defaultWhatsappCallLink: data.defaultWhatsappCallLink,
    },
    update: {
      whatsappRemindersEnabled: data.whatsappRemindersEnabled,
      whatsappLeadHours: data.whatsappLeadHours,
      whatsappTemplateName: data.whatsappTemplateName,
      whatsappNeutralCopy: data.whatsappNeutralCopy,
      whatsappVideoCallsEnabled: data.whatsappVideoCallsEnabled,
      defaultWhatsappCallLink: data.defaultWhatsappCallLink,
    },
  });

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
}

export async function runWhatsAppRemindersNowForUser(
  userId: string,
  isAdmin: boolean
): Promise<ActionResult<ReminderDispatchSummary>> {
  const subscription = await prisma.subscription.findUnique({
    where: { userId },
  });
  if (!isAdmin && !isUltraSubscription(subscription)) {
    return {
      success: false,
      message: "Disparo automático de lembretes é exclusivo do Psiquia Ultra.",
    };
  }

  if (!isWhatsAppCloudConfigured()) {
    return {
      success: false,
      message:
        "O envio automático pelo WhatsApp está temporariamente indisponível. Tente novamente mais tarde.",
    };
  }

  const summary = await dispatchDueWhatsAppReminders({ userId });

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
}

export async function updateAppointmentConfirmationStatusForUser(
  userId: string,
  appointmentId: string,
  status: ConfirmationStatus
): Promise<ActionResult<{ confirmationStatus: ConfirmationStatus }>> {
  const existing = await prisma.appointment.findFirst({
    where: { id: appointmentId, userId },
  });
  if (!existing) {
    return { success: false, message: "Agendamento não encontrado." };
  }

  if (isActivePaymentHold(existing)) {
    return { success: false, message: ACTIVE_PAYMENT_HOLD_BLOCK_MESSAGE };
  }

  try {
    await prisma.appointment.update({
      where: { id: existing.id },
      data: {
        confirmationStatus: status,
        ...(status === "CONFIRMED" ? { confirmedAt: new Date() } : {}),
      },
    });
  } catch (error) {
    if (isScheduleConflictDatabaseError(error)) {
      return { success: false, message: getFriendlyErrorMessage(error) };
    }
    throw error;
  }

  if (status === "CANCELLED" && existing.googleEventId) {
    await deleteAppointmentFromGoogleCalendar(userId, existing.googleEventId);
  }

  return {
    success: true,
    message: "Status de confirmação atualizado.",
    data: { confirmationStatus: status },
  };
}
