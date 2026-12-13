import { redirect } from "next/navigation";
import { requireProfessionalWorkspaceAccess } from "@/lib/professional-access.server";
import { getFiscalPageDataForCurrentUser } from "@/actions/fiscal";
import { FiscalWorkspace } from "@/components/fiscal/fiscal-workspace";

export const dynamic = "force-dynamic";

export default async function FiscalPage() {
  await requireProfessionalWorkspaceAccess();

  const data = await getFiscalPageDataForCurrentUser();
  if (!data) {
    redirect("/entrar?modo=entrar");
  }

  return <FiscalWorkspace data={data} />;
}
