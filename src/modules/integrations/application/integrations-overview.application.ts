import { prisma } from "@/shared/database/prisma";
import { isProSubscription, isUltraSubscription } from "@/modules/billing/domain/billing";
import { getAppBaseUrl } from "@/shared/config/app-url";
import { isWhatsAppCloudConfigured, isWhatsAppWebhookConfigured } from "@/modules/integrations/infrastructure/whatsapp-cloud";
import { whatsappErrorText } from "@/modules/integrations/domain/whatsapp-errors";
import { isGoogleCalendarOAuthConfigured } from "@/modules/integrations/infrastructure/google-calendar";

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

export async function getIntegrationsOverviewForUser(
  userId: string,
  isAdmin: boolean
): Promise<IntegrationsOverviewDTO> {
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
    isPro: isAdmin || isProSubscription(subscription),
    isUltra: isAdmin || isUltraSubscription(subscription),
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
      lastSyncedAt: googleIntegration?.lastSyncedAt
        ? googleIntegration.lastSyncedAt.toISOString()
        : null,
      lastSyncError: googleIntegration?.lastSyncError ?? null,
    },
  };
}
