import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { getPatientsForCurrentUser } from "@/actions/patients";
import { getBillingSummaryForCurrentUser } from "@/actions/billing";
import { PatientsWorkspace } from "@/components/patients/patients-workspace";

export const dynamic = "force-dynamic";

export default async function PatientsPage() {
  const session = await auth();
  if (!session?.user) {
    redirect("/auth?mode=signin");
  }

  const [patients, billing] = await Promise.all([
    getPatientsForCurrentUser(),
    getBillingSummaryForCurrentUser(),
  ]);

  return (
    <PatientsWorkspace
      initialPatients={patients}
      isPro={Boolean(billing?.isPro)}
    />
  );
}
