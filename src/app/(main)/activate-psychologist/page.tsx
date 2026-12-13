import { redirect } from "next/navigation";
import { getCurrentUserAccessContext } from "@/lib/professional-access.server";
import { ActivatePsychologistClient } from "@/components/psychologists/activate-psychologist-client";

export const dynamic = "force-dynamic";

export default async function ActivatePsychologistPage() {
  const access = await getCurrentUserAccessContext();
  if (!access) {
    redirect("/entrar?modo=cadastro");
  }
  if (access.canAccessProfessional) {
    redirect("/painel");
  }

  return <ActivatePsychologistClient />;
}
