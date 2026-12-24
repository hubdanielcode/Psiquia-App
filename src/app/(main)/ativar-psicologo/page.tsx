import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getCurrentUserAccessContext } from "@/modules/authentication/application/professional-access.application";
import { ActivatePsychologistClient } from "@/components/psychologists/activate-psychologist-client";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Ativar Conta de Psicólogo | Psiquia",
};

export default async function AtivarPsicologoPage() {
  const access = await getCurrentUserAccessContext();
  if (!access) {
    redirect("/entrar?modo=cadastro");
  }
  if (access.canAccessProfessional) {
    redirect("/painel");
  }
  if (access.professionalDenial === "CRP_PENDING") {
    redirect("/crp-em-analise");
  }
  if (access.professionalDenial === "CRP_REJECTED") {
    redirect("/crp-em-analise?estado=rejeitado");
  }

  return <ActivatePsychologistClient />;
}
