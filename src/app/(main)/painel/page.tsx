import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { requireProfessionalWorkspaceAccess } from "@/lib/professional-access.server";
import { getDashboardAppointmentsForCurrentUser } from "@/actions/appointments";
import { getBillingSummaryForCurrentUser } from "@/actions/billing";
import { getPatientsForCurrentUser } from "@/actions/patients";
import { getScheduleSettingsForCurrentUser } from "@/actions/schedule";
import { isServerGeminiConfigured } from "@/lib/gemini-env";
import { DashboardWorkspace } from "@/components/dashboard/dashboard-workspace";

export const dynamic = "force-dynamic";

interface DashboardPageProps {
  searchParams: Promise<{ billing?: string; session_id?: string }>;
}

export default async function DashboardPage({ searchParams }: DashboardPageProps) {
  const access = await requireProfessionalWorkspaceAccess();

  const [
    appointmentWindow,
    billing,
    patients,
    scheduleSettings,
    clinicPrefs,
    googleIntegration,
    resolvedSearchParams,
  ] = await Promise.all([
    getDashboardAppointmentsForCurrentUser(),
    getBillingSummaryForCurrentUser(),
    getPatientsForCurrentUser(),
    getScheduleSettingsForCurrentUser(),
    prisma.clinicScheduleConfig.findUnique({
      where: { userId: access.userId },
      select: {
        pixKey: true,
        pixReceiverName: true,
        pixCity: true,
        clinicName: true,
        whatsappNeutralCopy: true,
        whatsappVideoCallsEnabled: true,
        defaultWhatsappCallLink: true,
      },
    }),
    prisma.googleCalendarIntegration.findUnique({
      where: { userId: access.userId },
      select: { syncEnabled: true, googleAccountEmail: true },
    }),
    searchParams,
  ]);

  if (!billing) {
    redirect("/entrar?modo=entrar&sessao=invalida");
  }

  const geminiConfigured = isServerGeminiConfigured();

  return (
    <DashboardWorkspace
      userName={access.name || access.email || "Profissional"}
      initialAppointments={appointmentWindow.appointments}
      initialHasMoreHistorical={appointmentWindow.hasMoreHistorical}
      initialBilling={billing}
      initialPatients={patients}
      initialScheduleConfig={scheduleSettings.config}
      initialBlockedSlots={scheduleSettings.blockedSlots}
      pixSettings={{
        pixKey: clinicPrefs?.pixKey ?? null,
        pixReceiverName:
          clinicPrefs?.pixReceiverName ??
          clinicPrefs?.clinicName ??
          access.name ??
          null,
        pixCity: clinicPrefs?.pixCity ?? null,
      }}
      whatsappNeutralCopy={Boolean(clinicPrefs?.whatsappNeutralCopy)}
      whatsappVideoSettings={{
        enabled: Boolean(clinicPrefs?.whatsappVideoCallsEnabled),
        defaultCallLink: clinicPrefs?.defaultWhatsappCallLink ?? null,
      }}
      googleCalendarConnected={Boolean(googleIntegration?.syncEnabled)}
      googleCalendarEmail={googleIntegration?.googleAccountEmail ?? null}
      geminiConfigured={geminiConfigured}
      checkoutSuccess={resolvedSearchParams.billing === "success"}
      checkoutSessionId={resolvedSearchParams.session_id}
    />
  );
}
