import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { getAppointmentsForCurrentUser } from "@/actions/appointments";
import { getBillingSummaryForCurrentUser } from "@/actions/billing";
import { getPatientsForCurrentUser } from "@/actions/patients";
import { getScheduleSettingsForCurrentUser } from "@/actions/schedule";
import { DashboardWorkspace } from "@/components/dashboard/dashboard-workspace";

export const dynamic = "force-dynamic";

interface DashboardPageProps {
  searchParams: Promise<{ billing?: string; session_id?: string }>;
}

export default async function DashboardPage({ searchParams }: DashboardPageProps) {
  const session = await auth();
  if (!session?.user) {
    redirect("/auth?mode=signin");
  }

  const [appointments, billing, patients, scheduleSettings, resolvedSearchParams] = await Promise.all([
    getAppointmentsForCurrentUser(),
    getBillingSummaryForCurrentUser(),
    getPatientsForCurrentUser(),
    getScheduleSettingsForCurrentUser(),
    searchParams,
  ]);

  if (!billing) {
    redirect("/auth?mode=signin");
  }

  const geminiConfigured = Boolean(
    (process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || "").trim()
  );

  return (
    <DashboardWorkspace
      userName={session.user.name || session.user.email || "Profissional"}
      initialAppointments={appointments}
      initialBilling={billing}
      initialPatients={patients}
      initialScheduleConfig={scheduleSettings.config}
      initialBlockedSlots={scheduleSettings.blockedSlots}
      geminiConfigured={geminiConfigured}
      checkoutSuccess={resolvedSearchParams.billing === "success"}
      checkoutSessionId={resolvedSearchParams.session_id}
    />
  );
}
