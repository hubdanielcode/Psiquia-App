import { prisma } from "@/shared/database/prisma";
import { isUltraSubscription } from "@/modules/billing/domain/billing";
import { GOOGLE_CALENDAR_ULTRA_REQUIRED_MESSAGE } from "@/modules/integrations/infrastructure/google-calendar";
import {
  syncGoogleCalendarTwoWay,
  type GoogleTwoWaySyncSummary,
} from "@/modules/integrations/application/google-calendar-sync.application";
import type { ActionResult } from "@/shared/contracts/action-result";

export async function updateGoogleCalendarSettingsForUser(
  userId: string,
  isAdmin: boolean,
  data: { syncEnabled: boolean; autoCreateMeetLinks: boolean }
): Promise<ActionResult<{ syncEnabled: boolean; autoCreateMeetLinks: boolean }>> {
  const [subscription, existing] = await Promise.all([
    prisma.subscription.findUnique({ where: { userId } }),
    prisma.googleCalendarIntegration.findUnique({ where: { userId } }),
  ]);

  if (!isAdmin && !isUltraSubscription(subscription)) {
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
      syncEnabled: data.syncEnabled,
      autoCreateMeetLinks: data.autoCreateMeetLinks,
    },
  });

  return {
    success: true,
    message: "Preferências do Google Calendar e Meet salvas.",
    data: {
      syncEnabled: updated.syncEnabled,
      autoCreateMeetLinks: updated.autoCreateMeetLinks,
    },
  };
}

export async function syncGoogleCalendarNowForUser(
  userId: string,
  isAdmin: boolean
): Promise<ActionResult<GoogleTwoWaySyncSummary>> {
  const subscription = await prisma.subscription.findUnique({
    where: { userId },
  });
  if (!isAdmin && !isUltraSubscription(subscription)) {
    return {
      success: false,
      message: GOOGLE_CALENDAR_ULTRA_REQUIRED_MESSAGE,
    };
  }

  const summary = await syncGoogleCalendarTwoWay(userId);
  const conflicts = summary.conflictSkipped ?? [];
  const baseMessage = `Sincronização concluída: ${summary.importedCount} importado(s), ${summary.updatedCount} atualizado(s), ${summary.pushedCount} enviado(s) ao Google.`;

  if (conflicts.length > 0) {
    const listed = conflicts
      .slice(0, 5)
      .map((item) => `${item.dateFormatted} às ${item.timeLabel}`)
      .join(", ");
    const extra = conflicts.length > 5 ? ` e mais ${conflicts.length - 5}` : "";
    return {
      success: true,
      message: `${baseMessage} Aviso: ${conflicts.length} evento(s) ignorado(s) por conflito de horário (${listed}${extra}).`,
      data: summary,
    };
  }

  return {
    success: true,
    message: baseMessage,
    data: summary,
  };
}

export async function disconnectGoogleCalendarForUser(
  userId: string
): Promise<ActionResult<null>> {
  await prisma.googleCalendarIntegration.deleteMany({
    where: { userId },
  });

  return {
    success: true,
    message: "Google Calendar desconectado com sucesso.",
    data: null,
  };
}
