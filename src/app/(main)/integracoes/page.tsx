import { redirect } from "next/navigation";
import { requireProfessionalWorkspaceAccess } from "@/modules/authentication/application/professional-access.application";
import { getIntegrationsOverview } from "@/actions/integrations";
import { IntegrationsWorkspace } from "@/components/integrations/integrations-workspace";

export const metadata = {
  title: "Integrações — WhatsApp & Google Meet | Psiquia",
  description: "Configure lembretes automáticos via WhatsApp Cloud API e sincronização bidirecional com Google Calendar e Google Meet.",
};

export default async function IntegrationsPage({ searchParams }: { searchParams: Promise<{ google?: string }> }) {
  await requireProfessionalWorkspaceAccess();

  const [overview, params] = await Promise.all([getIntegrationsOverview(), searchParams]);

  if (!overview) {
    redirect("/entrar?modo=entrar&sessao=invalida");
  }

  return (
    <IntegrationsWorkspace
      initialOverview={overview}
      googleNotice={params.google ?? null}
    />
  );
}
