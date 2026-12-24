"use server";

import { revalidatePath } from "next/cache";
import { logSafeError } from "@/shared/observability/log-safe-error";
import { requireProfessionalActionContext } from "@/modules/authentication/application/professional-access.application";
import { getFriendlyErrorMessage } from "@/shared/errors/friendly-errors";
import {
  confirmationStatusSchema,
  whatsappSettingsSchema,
  type ConfirmationStatus,
} from "@/modules/integrations/infrastructure/whatsapp-cloud";
import type { ReminderDispatchSummary } from "@/modules/integrations/application/whatsapp-dispatcher.application";
import { googleCalendarSettingsSchema } from "@/modules/integrations/infrastructure/google-calendar";
import type { GoogleTwoWaySyncSummary } from "@/modules/integrations/application/google-calendar-sync.application";
import type { ActionResult } from "@/shared/contracts/action-result";
import {
  getIntegrationsOverviewForUser,
  type IntegrationsOverviewDTO,
  type WhatsAppLogDTO,
} from "@/modules/integrations/application/integrations-overview.application";
import {
  runWhatsAppRemindersNowForUser,
  updateAppointmentConfirmationStatusForUser,
  updateWhatsAppAutomationSettingsForUser,
} from "@/modules/integrations/application/whatsapp-automation.application";
import {
  disconnectGoogleCalendarForUser,
  syncGoogleCalendarNowForUser,
  updateGoogleCalendarSettingsForUser,
} from "@/modules/integrations/application/google-calendar.application";

export type { IntegrationsOverviewDTO, WhatsAppLogDTO };

/**
 * Loads the integrations overview, including WhatsApp settings, recent logs, and Google sync state.
 */
export async function getIntegrationsOverview(): Promise<IntegrationsOverviewDTO | null> {
  const profCheck = await requireProfessionalActionContext();
  if (!profCheck.ok) return null;
  return getIntegrationsOverviewForUser(profCheck.userId, profCheck.isAdmin);
}

/**
 * Saves the WhatsApp reminder automation settings for a Pro/Ultra professional.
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

  const parsed = whatsappSettingsSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      message: parsed.error.issues[0]?.message ?? "Configuração de WhatsApp inválida.",
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }

  try {
    const result = await updateWhatsAppAutomationSettingsForUser(
      profCheck.userId,
      profCheck.isAdmin,
      parsed.data
    );
    if (result.success) {
      revalidatePath("/integracoes");
      revalidatePath("/painel");
    }
    return result;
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
 */
export async function runWhatsAppRemindersNowAction(): Promise<ActionResult<ReminderDispatchSummary>> {
  const profCheck = await requireProfessionalActionContext();
  if (!profCheck.ok) {
    return { success: false, message: profCheck.message };
  }

  try {
    const result = await runWhatsAppRemindersNowForUser(profCheck.userId, profCheck.isAdmin);
    revalidatePath("/integracoes");
    revalidatePath("/painel");
    return result;
  } catch (error) {
    logSafeError("runWhatsAppRemindersNowAction", error);
    return {
      success: false,
      message: getFriendlyErrorMessage(
        error,
        "Não foi possível enviar os lembretes agora. Tente novamente em instantes."
      ),
    };
  }
}

/**
 * Saves the Google Calendar sync preferences for the signed-in professional.
 */
export async function updateGoogleCalendarSettingsAction(input: {
  syncEnabled: boolean;
  autoCreateMeetLinks: boolean;
}): Promise<ActionResult<{ syncEnabled: boolean; autoCreateMeetLinks: boolean }>> {
  const profCheck = await requireProfessionalActionContext();
  if (!profCheck.ok) {
    return { success: false, message: profCheck.message };
  }

  const parsed = googleCalendarSettingsSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      message: "Configuração do Google Calendar inválida.",
    };
  }

  try {
    const result = await updateGoogleCalendarSettingsForUser(
      profCheck.userId,
      profCheck.isAdmin,
      parsed.data
    );
    if (result.success) {
      revalidatePath("/integracoes");
    }
    return result;
  } catch (error) {
    logSafeError("updateGoogleCalendarSettingsAction", error);
    return {
      success: false,
      message: getFriendlyErrorMessage(
        error,
        "Não foi possível salvar as preferências do Google Calendar."
      ),
    };
  }
}

/**
 * Runs a two-way Google Calendar sync for the signed-in professional now.
 */
export async function syncGoogleCalendarNowAction(): Promise<ActionResult<GoogleTwoWaySyncSummary>> {
  const profCheck = await requireProfessionalActionContext();
  if (!profCheck.ok) {
    return { success: false, message: profCheck.message };
  }

  try {
    const result = await syncGoogleCalendarNowForUser(profCheck.userId, profCheck.isAdmin);
    if (result.success) {
      revalidatePath("/integracoes");
      revalidatePath("/painel");
    }
    return result;
  } catch (error) {
    logSafeError("syncGoogleCalendarNowAction", error);
    return {
      success: false,
      message: getFriendlyErrorMessage(
        error,
        "Não foi possível sincronizar com o Google Calendar agora."
      ),
    };
  }
}

/**
 * Removes the stored Google Calendar integration for the signed-in professional.
 */
export async function disconnectGoogleCalendarAction(): Promise<ActionResult<null>> {
  const profCheck = await requireProfessionalActionContext();
  if (!profCheck.ok) {
    return { success: false, message: "Sessão expirada. Faça login novamente." };
  }

  try {
    const result = await disconnectGoogleCalendarForUser(profCheck.userId);
    if (result.success) {
      revalidatePath("/integracoes");
    }
    return result;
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
 */
export async function updateAppointmentConfirmationStatusAction(
  appointmentId: string,
  status: ConfirmationStatus
): Promise<ActionResult<{ confirmationStatus: ConfirmationStatus }>> {
  const profCheck = await requireProfessionalActionContext();
  if (!profCheck.ok) {
    return { success: false, message: "Sessão expirada. Faça login novamente." };
  }

  const parsed = confirmationStatusSchema.safeParse(status);
  if (!parsed.success) {
    return { success: false, message: "Status de confirmação inválido." };
  }

  try {
    const result = await updateAppointmentConfirmationStatusForUser(
      profCheck.userId,
      appointmentId,
      parsed.data
    );
    if (result.success) {
      revalidatePath("/painel");
    }
    return result;
  } catch (error) {
    logSafeError("updateAppointmentConfirmationStatusAction", error);
    return {
      success: false,
      message: getFriendlyErrorMessage(error, "Não foi possível atualizar o status de confirmação."),
    };
  }
}
