import { redirect } from "next/navigation";
import { requireProfessionalWorkspaceAccess } from "@/modules/authentication/application/professional-access.application";
import { getBillingSummaryForCurrentUser } from "@/actions/billing";
import { BillingPanel } from "@/components/billing/billing-panel";

export const dynamic = "force-dynamic";

interface BillingPageProps {
  searchParams: Promise<{ billing?: string }>;
}

export default async function BillingPage({ searchParams }: BillingPageProps) {
  await requireProfessionalWorkspaceAccess();

  const [billing, resolvedSearchParams] = await Promise.all([
    getBillingSummaryForCurrentUser(),
    searchParams,
  ]);

  if (!billing) {
    redirect("/entrar?modo=entrar&sessao=invalida");
  }

  return (
    <BillingPanel
      billing={billing}
      canceledCheckout={resolvedSearchParams.billing === "canceled"}
    />
  );
}
