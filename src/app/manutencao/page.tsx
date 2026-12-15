import type { Metadata } from "next";
import { BrandLogo } from "@/components/layout/brand-logo";
import { ShieldCheck, Sparkles, Clock } from "lucide-react";

export const metadata: Metadata = {
  title: "Psiquia — Em manutenção",
  description: "Estamos preparando novidades no Psiquia. Voltamos em breve.",
  robots: { index: false, follow: false },
};

export default function MaintenancePage() {
  return (
    <main className="relative flex min-h-screen flex-col items-center justify-center overflow-hidden bg-gradient-to-b from-[#F5F8FD] via-white to-[#EEF4FF] px-4 py-16 text-[#0F1D3A]">
      <div className="pointer-events-none absolute -top-32 left-1/2 h-96 w-96 -translate-x-1/2 rounded-full bg-[#005EFF]/10 blur-3xl" />

      <div className="relative z-10 w-full max-w-lg rounded-3xl border border-[#DFE6F2] bg-white/95 p-8 text-center shadow-lg shadow-[#001B5E]/5 backdrop-blur sm:p-10">
        <div className="mb-6 flex justify-center">
          <BrandLogo href="/manutencao" />
        </div>

        <div className="mx-auto mb-5 inline-flex items-center gap-2 rounded-full border border-[#005EFF]/20 bg-[#EBF3FF] px-3.5 py-1.5 text-xs font-semibold text-[#005EFF]">
          <Sparkles className="h-3.5 w-3.5" />
          Manutenção programada
        </div>

        <h1 className="text-2xl font-bold tracking-tight text-[#0F1D3A] sm:text-3xl">
          Estamos preparando novidades no Psiquia
        </h1>

        <p className="mt-3 text-sm leading-relaxed text-[#51607A] sm:text-base">
          Nosso ambiente de produção está temporariamente fora do ar enquanto finalizamos testes e melhorias de
          segurança e experiência. Voltamos em breve!
        </p>

        <div className="mt-7 grid grid-cols-1 gap-3 text-left sm:grid-cols-2">
          <div className="flex items-start gap-2.5 rounded-2xl border border-[#DFE6F2] bg-[#F5F8FD]/70 p-3.5">
            <Clock className="mt-0.5 h-4 w-4 shrink-0 text-[#005EFF]" />
            <div>
              <p className="text-xs font-semibold text-[#0F1D3A]">Retorno em breve</p>
              <p className="mt-0.5 text-[11px] text-[#51607A]">
                Estamos finalizando a validação completa da plataforma.
              </p>
            </div>
          </div>

          <div className="flex items-start gap-2.5 rounded-2xl border border-[#DFE6F2] bg-[#F5F8FD]/70 p-3.5">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#0D9488]" />
            <div>
              <p className="text-xs font-semibold text-[#0F1D3A]">Ambiente protegido</p>
              <p className="mt-0.5 text-[11px] text-[#51607A]">
                Criptografia ponta a ponta e sigilo clínico preservados.
              </p>
            </div>
          </div>
        </div>

        <p className="mt-7 text-xs text-[#51607A]">
          Psiquia — Psicólogos Verificados e Agenda Clínica Acolhedora
        </p>
      </div>
    </main>
  );
}
