import type { Metadata } from "next";
import { requireProfessionalWorkspaceAccess } from "@/modules/authentication/application/professional-access.application";
import { getMarketingDashboardForCurrentUser } from "@/actions/directory";
import { MarketingDashboardClient } from "@/components/marketing/marketing-dashboard-client";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Divulgar meu consultório | Psiquia",
  description: "Gerencie seu perfil na Vitrine de Psicólogos, compartilhe sua agenda online e acompanhe novos pacientes.",
};

export default async function MarketingPage({
  searchParams,
}: {
  searchParams: Promise<{ connect?: string }>;
}) {
  await requireProfessionalWorkspaceAccess();
  const [data, sp] = await Promise.all([getMarketingDashboardForCurrentUser(), searchParams]);
  return <MarketingDashboardClient initialData={data} connectNotice={sp.connect ?? null} />;
}
