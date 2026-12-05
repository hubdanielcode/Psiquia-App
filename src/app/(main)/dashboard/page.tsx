import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { getAppointmentsForCurrentUser } from "@/actions/appointments";
import { DashboardWorkspace } from "@/components/dashboard/dashboard-workspace";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const session = await auth();
  if (!session?.user) {
    redirect("/auth?mode=signin");
  }

  const appointments = await getAppointmentsForCurrentUser();

  return (
    <DashboardWorkspace
      userName={session.user.name || session.user.email || "Profissional"}
      initialAppointments={appointments}
    />
  );
}
