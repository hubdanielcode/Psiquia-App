import * as React from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, HelpCircle, Search } from "lucide-react";
import { FaqSection } from "@/components/faq/faq-section";
import { LegalFooter } from "@/components/layout/legal-footer";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = {
  title: "Perguntas Frequentes (FAQ) — Psiquia",
  description:
    "Tire dúvidas sobre verificação de CRP, planos Pro e Ultra, prontuário criptografado, documentos CFP, Vitrine e agendamentos para pacientes.",
};

export default function FaqPage() {
  return (
    <div className="min-h-screen bg-[#F5F8FD] text-[#001B5E]">
      <main className="mx-auto max-w-5xl px-4 py-14 sm:px-6 sm:py-20 lg:px-8">
        <div className="mx-auto mb-10 max-w-2xl text-center">
          <Badge
            variant="secondary"
            className="mb-3 gap-1.5 px-3 py-1 text-xs font-semibold"
          >
            <HelpCircle className="h-3.5 w-3.5 text-[#005EFF]" />
            Perguntas Frequentes
          </Badge>
          <h1 className="text-3xl font-bold tracking-tight text-[#001B5E] sm:text-4xl">
            Tudo o que você precisa saber sobre o Psiquia
          </h1>
          <p className="mt-3 text-sm leading-relaxed text-[#51607A] sm:text-base">
            Respostas diretas para psicólogos que querem organizar o consultório e para pacientes que buscam atendimento com segurança.
          </p>
        </div>

        <FaqSection />

        <div className="mx-auto mt-12 flex max-w-3xl flex-col items-center justify-between gap-4 rounded-2xl border border-[#DFE6F2] bg-[#FFFFFF] p-6 text-center sm:flex-row sm:text-left">
          <div>
            <h2 className="text-base font-bold text-[#001B5E]">Ainda ficou com alguma dúvida?</h2>
            <p className="mt-1 text-sm text-[#51607A]">
              Explore a Vitrine de Psicólogos ou crie sua conta gratuita para conhecer a plataforma por dentro.
            </p>
          </div>
          <div className="flex shrink-0 flex-wrap justify-center gap-2.5">
            <Button
              asChild
              variant="outline"
              size="sm"
            >
              <Link href="/psicologos">
                <Search className="h-3.5 w-3.5" />
                Ver Vitrine
              </Link>
            </Button>
            <Button
              asChild
              size="sm"
            >
              <Link href="/entrar?modo=cadastro">
                Começar grátis
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </Button>
          </div>
        </div>
      </main>

      <LegalFooter />
    </div>
  );
}
