"use client";

import Link from "next/link";
import { RefreshCw, WifiOff } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function OfflinePage() {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center bg-[#F5F8FD] px-6 py-12 text-center">
      <div className="w-full max-w-sm rounded-2xl border border-[#DFE6F2] bg-white p-8 shadow-sm">
        <div className="mx-auto mb-5 flex h-14 w-14 items-center justify-center rounded-2xl bg-[#EBF3FF] text-[#005EFF]">
          <WifiOff className="h-7 w-7" />
        </div>
        <h1 className="text-xl font-bold text-[#0F1D3A]">Você está sem conexão</h1>
        <p className="mt-2 text-sm leading-relaxed text-[#51607A]">
          Não foi possível carregar os dados do Psiquia agora. Verifique sua internet e tente novamente.
        </p>
        <div className="mt-6 flex flex-col gap-2.5">
          <Button
            type="button"
            className="w-full gap-2"
            onClick={() => window.location.reload()}
          >
            <RefreshCw className="h-4 w-4" />
            Tentar novamente
          </Button>
          <Button
            asChild
            variant="outline"
            className="w-full"
          >
            <Link href="/painel">Voltar para a Agenda</Link>
          </Button>
        </div>
      </div>
    </main>
  );
}
