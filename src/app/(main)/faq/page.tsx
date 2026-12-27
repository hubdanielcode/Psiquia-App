import * as React from "react";
import type { Metadata } from "next";
import { LegalDocumentShell, LegalSection, type LegalTocItem } from "@/components/legal/legal-document-shell";
import { FaqSection } from "@/components/faq/faq-section";

export const metadata: Metadata = {
  title: "Perguntas Frequentes (FAQ) — Psiquia",
  description:
    "Tire dúvidas sobre verificação de CRP, planos Pro e Ultra, prontuário criptografado, documentos CFP, Vitrine e agendamentos para pacientes.",
};

const TOC: readonly LegalTocItem[] = [
  { id: "para-psicologos", label: "Para Psicólogos" },
  { id: "para-pacientes", label: "Para Pacientes" },
];

export default function FaqPage() {
  return (
    <LegalDocumentShell
      currentPath="/faq"
      badgeLabel="Perguntas Frequentes"
      title="Perguntas Frequentes (FAQ)"
      subtitle="Respostas diretas sobre verificação de CRP, planos, Vitrine, prontuário criptografado, documentos CFP e atendimentos no Psiquia."
      toc={TOC}
      showLastUpdated={false}
    >
      <LegalSection
        id="para-psicologos"
        number="01"
        title="Para Psicólogos"
      >
        <p>Dúvidas sobre cadastro, verificação de CRP, planos, Vitrine, prontuário, emissão fiscal e automações.</p>
        <div className="pt-2">
          <FaqSection
            showFilter={false}
            defaultFilter="psychologist"
          />
        </div>
      </LegalSection>

      <LegalSection
        id="para-pacientes"
        number="02"
        title="Para Pacientes"
      >
        <p>Dúvidas sobre gratuidade, segurança na escolha do profissional, agendamentos, teleconsultas e reembolsos.</p>
        <div className="pt-2">
          <FaqSection
            showFilter={false}
            defaultFilter="patient"
          />
        </div>
      </LegalSection>
    </LegalDocumentShell>
  );
}
