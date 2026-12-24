import { requireProfessionalWorkspaceAccess } from "@/modules/authentication/application/professional-access.application";
import { getPatientsForCurrentUser } from "@/actions/patients";
import { getBillingSummaryForCurrentUser } from "@/actions/billing";
import { PatientsWorkspace } from "@/components/patients/patients-workspace";

export const dynamic = "force-dynamic";

export default async function PatientsPage() {
  await requireProfessionalWorkspaceAccess();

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
