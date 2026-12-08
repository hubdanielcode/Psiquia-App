import type { Metadata } from "next";
import { getMarketingDashboardForCurrentUser } from "@/actions/directory";
import { MarketingDashboardClient } from "@/components/marketing/marketing-dashboard-client";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Divulgar meu consultório | Marcaí",
  description:
    "Gerencie seu perfil na Vitrine de Psicólogos, compartilhe sua agenda online e acompanhe novos pacientes.",
};

export default async function MarketingPage() {
  const data = await getMarketingDashboardForCurrentUser();
  return <MarketingDashboardClient initialData={data} />;
}
