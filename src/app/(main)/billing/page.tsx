import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { getBillingSummaryForCurrentUser } from "@/actions/billing";
import { BillingPanel } from "@/components/billing/billing-panel";

export const dynamic = "force-dynamic";

interface BillingPageProps {
  searchParams: Promise<{ billing?: string }>;
}

export default async function BillingPage({ searchParams }: BillingPageProps) {
  const session = await auth();
  if (!session?.user) {
    redirect("/auth?mode=signin");
  }

  const [billing, resolvedSearchParams] = await Promise.all([
    getBillingSummaryForCurrentUser(),
    searchParams,
  ]);

  if (!billing) {
    redirect("/auth?mode=signin");
  }

  return (
    <BillingPanel
      billing={billing}
      canceledCheckout={resolvedSearchParams.billing === "canceled"}
    />
  );
}
