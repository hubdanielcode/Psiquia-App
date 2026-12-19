import type { Metadata } from "next";
import Link from "next/link";
import { ShieldAlert } from "lucide-react";
import { getAdminHubDataForCurrentUser } from "@/actions/admin";
import { AdminHubClient } from "@/components/admin/admin-hub-client";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Painel Admin | Psiquia",
};

export default async function AdminPage() {
  const data = await getAdminHubDataForCurrentUser();

  if (data === null) {
    return (
      <div className="mx-auto max-w-xl px-4 py-16">
        <Card className="rounded-2xl border-[#DFE6F2] shadow-xs">
          <CardContent className="flex flex-col items-center py-10 text-center">
            <ShieldAlert className="h-10 w-10 text-amber-600" />
            <h1 className="mt-4 text-lg font-bold text-[#0F1D3A]">
              Acesso restrito a administradores
            </h1>
            <p className="mt-1.5 text-sm text-[#51607A]">
              Esta área é reservada à administração da plataforma Psiquia.
            </p>
            <Button asChild className="mt-6 rounded-xl bg-[#005EFF] text-white hover:bg-[#004AD4]">
              <Link href="/painel">Voltar para a agenda</Link>
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  return <AdminHubClient initialData={data} />;
}
