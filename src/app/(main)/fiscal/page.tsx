import { redirect } from "next/navigation";
import { requireProfessionalWorkspaceAccess } from "@/modules/authentication/application/professional-access.application";
import { getFiscalPageDataForCurrentUser } from "@/actions/tax";
import { FiscalWorkspace } from "@/components/tax/tax-workspace";

export const dynamic = "force-dynamic";

export default async function FiscalPage() {
  await requireProfessionalWorkspaceAccess();

  const data = await getFiscalPageDataForCurrentUser();
  if (!data) {
    redirect("/entrar?modo=entrar&sessao=invalida");
  }

  return <FiscalWorkspace data={data} />;
}
