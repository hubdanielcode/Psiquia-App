import { redirect } from "next/navigation";
import { getCurrentUserAccessContext } from "@/modules/authentication/application/professional-access.application";
import {
  getPatientPortalAppointmentsForCurrentUser,
  getPatientPortalDocumentsForCurrentUser,
} from "@/actions/patient-portal";
import { PatientPortalClient } from "@/components/patient-portal/patient-portal-client";

export const dynamic = "force-dynamic";

export default async function PatientAppointmentsPage() {
  const access = await getCurrentUserAccessContext();
  if (!access) {
    redirect("/entrar?modo=entrar&sessao=invalida");
  }

  const [appointments, documents] = await Promise.all([
    getPatientPortalAppointmentsForCurrentUser(),
    getPatientPortalDocumentsForCurrentUser(),
  ]);

  return (
    <PatientPortalClient
      userName={access.name || "Paciente"}
      canAccessProfessional={access.canAccessProfessional}
      appointments={appointments}
      documents={documents}
    />
  );
}
