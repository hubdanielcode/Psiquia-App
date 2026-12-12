import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { getFiscalPageDataForCurrentUser } from "@/actions/fiscal";
import { FiscalWorkspace } from "@/components/fiscal/fiscal-workspace";

export const dynamic = "force-dynamic";

export default async function FiscalPage() {
  const session = await auth();
  if (!session?.user) {
    redirect("/auth?mode=signin");
  }

  const data = await getFiscalPageDataForCurrentUser();
  if (!data) {
    redirect("/auth?mode=signin");
  }

  return <FiscalWorkspace data={data} />;
}
