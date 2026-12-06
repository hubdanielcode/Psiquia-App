import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { getIntegrationsOverview } from "@/actions/integrations";
import { IntegrationsWorkspace } from "@/components/integrations/integrations-workspace";

export const metadata = {
  title: "Integrações — WhatsApp & Google Meet | Marcaí",
  description:
    "Configure lembretes automáticos via WhatsApp Cloud API e sincronização bidirecional com Google Calendar e Google Meet.",
};

export default async function IntegrationsPage({
  searchParams,
}: {
  searchParams: Promise<{ google?: string }>;
}) {
  const session = await auth();
  if (!session?.user?.id) {
    redirect("/auth?mode=signin");
  }

  const [overview, params] = await Promise.all([
    getIntegrationsOverview(),
    searchParams,
  ]);

  if (!overview) {
    redirect("/auth?mode=signin");
  }

  return (
    <IntegrationsWorkspace
      initialOverview={overview}
      googleNotice={params.google ?? null}
    />
  );
}
