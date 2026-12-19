import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, ShieldAlert } from "lucide-react";
import { getAdminCrpQueueForCurrentUser } from "@/actions/admin-crp";
import { AdminCrpQueueClient } from "@/components/admin/admin-crp-queue-client";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Moderação de CRP | Psiquia",
};

export default async function AdminCrpPage() {
  const queue = await getAdminCrpQueueForCurrentUser();

  if (queue === null) {
    return (
      <div className="mx-auto max-w-xl px-4 py-16">
        <Card className="rounded-2xl border-[#DFE6F2] shadow-xs">
          <CardContent className="flex flex-col items-center py-10 text-center">
            <ShieldAlert className="h-10 w-10 text-amber-600" />
            <h1 className="mt-4 text-lg font-bold text-[#0F1D3A]">
              Acesso restrito a administradores
            </h1>
            <p className="mt-1.5 text-sm text-[#51607A]">
              Esta área é reservada à equipe de revisão de registros profissionais (CRP).
            </p>
            <Button asChild className="mt-6 rounded-xl bg-[#005EFF] text-white hover:bg-[#004AD4]">
              <Link href="/painel">Voltar para a agenda</Link>
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-5xl px-4 pt-6 sm:px-6 lg:px-8">
      <Button
        asChild
        variant="ghost"
        size="sm"
        className="mb-2 gap-1.5 rounded-xl text-xs font-semibold text-[#51607A] hover:text-[#005EFF]"
      >
        <Link href="/admin">
          <ArrowLeft className="h-3.5 w-3.5" />
          Voltar ao Painel Admin
        </Link>
      </Button>
      <AdminCrpQueueClient initialItems={queue} embedded />
    </div>
  );
}
