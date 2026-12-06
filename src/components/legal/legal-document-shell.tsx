import Link from "next/link";
import { ArrowLeft, Calendar, FileText, ShieldCheck } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { LegalFooter } from "@/components/layout/legal-footer";
import {
  LEGAL_LAST_UPDATED,
  LEGAL_NAV_ITEMS,
  LEGAL_OPERATOR,
  LEGAL_VERSION,
} from "@/lib/legal";

export interface LegalTocItem {
  id: string;
  label: string;
}

interface LegalDocumentShellProps {
  currentPath: string;
  badgeLabel: string;
  title: string;
  subtitle: string;
  toc: readonly LegalTocItem[];
  children: React.ReactNode;
}

export function LegalDocumentShell({
  currentPath,
  badgeLabel,
  title,
  subtitle,
  toc,
  children,
}: LegalDocumentShellProps) {
  return (
    <div className="flex min-h-full flex-col bg-[#FFFFFF] text-[#282828]">
      {/* Top Banner */}
      <section className="border-b border-[#E5E5E5] bg-[#FFFFFF]">
        <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6 lg:px-8">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-xs font-bold text-[#7A00AA] hover:underline"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Voltar ao início
          </Link>

          <div className="mt-4 flex flex-wrap items-center gap-2.5">
            <Badge variant="purpleSoft" className="gap-1.5 px-3 py-1">
              <ShieldCheck className="h-3.5 w-3.5" />
              {badgeLabel}
            </Badge>
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#282828]/60">
              <Calendar className="h-3.5 w-3.5 text-[#7A00AA]" />
              Última atualização: {LEGAL_LAST_UPDATED} (UTC-3) • Versão{" "}
              {LEGAL_VERSION}
            </span>
          </div>

          <h1 className="mt-4 text-3xl font-extrabold tracking-tight text-[#282828] sm:text-4xl">
            {title}
          </h1>
          <p className="mt-3 max-w-3xl text-base leading-relaxed text-[#282828]/70">
            {subtitle}
          </p>

          {/* Legal Navigation Pills */}
          <nav
            aria-label="Central Legal do Marcaí"
            className="mt-7 flex flex-wrap gap-2"
          >
            {LEGAL_NAV_ITEMS.map((item) => {
              const isActive = currentPath === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-bold transition-colors ${
                    isActive
                      ? "border-[#7A00AA] bg-[#7A00AA] text-[#FFFFFF] shadow-xs"
                      : "border-[#E5E5E5] bg-[#FFFFFF] text-[#282828]/80 hover:border-[#7A00AA]/40 hover:text-[#7A00AA]"
                  }`}
                >
                  <FileText className="h-3.5 w-3.5" />
                  {item.label}
                </Link>
              );
            })}
          </nav>
        </div>
      </section>

      {/* Body Grid: Sticky TOC + Content */}
      <div className="mx-auto grid w-full max-w-6xl flex-1 grid-cols-1 gap-10 px-4 py-10 sm:px-6 lg:grid-cols-12 lg:px-8">
        {/* Table of Contents */}
        <aside className="lg:col-span-3">
          <div className="rounded-2xl border border-[#E5E5E5] bg-[#FFFFFF] p-5 lg:sticky lg:top-24">
            <p className="text-[11px] font-extrabold uppercase tracking-wider text-[#7A00AA]">
              Nesta página
            </p>
            <ol className="mt-3 space-y-2 text-xs">
              {toc.map((entry, idx) => (
                <li key={entry.id}>
                  <a
                    href={`#${entry.id}`}
                    className="flex items-start gap-2 rounded-lg py-1 text-[#282828]/75 transition-colors hover:text-[#7A00AA]"
                  >
                    <span className="font-bold tabular-nums text-[#7A00AA]/80">
                      {String(idx + 1).padStart(2, "0")}.
                    </span>
                    <span className="leading-snug">{entry.label}</span>
                  </a>
                </li>
              ))}
            </ol>

            <div className="mt-5 border-t border-[#E5E5E5] pt-4 text-[11px] leading-relaxed text-[#282828]/60">
              <p className="font-bold text-[#282828]">Dúvidas ou solicitações?</p>
              <p className="mt-1">
                Suporte:{" "}
                <a
                  href={`mailto:${LEGAL_OPERATOR.supportEmail}`}
                  className="font-semibold text-[#7A00AA] hover:underline"
                >
                  {LEGAL_OPERATOR.supportEmail}
                </a>
              </p>
              <p className="mt-0.5">
                Privacidade/DPO:{" "}
                <a
                  href={`mailto:${LEGAL_OPERATOR.privacyEmail}`}
                  className="font-semibold text-[#7A00AA] hover:underline"
                >
                  {LEGAL_OPERATOR.privacyEmail}
                </a>
              </p>
            </div>
          </div>
        </aside>

        {/* Main Document Prose */}
        <article className="space-y-8 lg:col-span-9">
          {children}

          {/* Operator Identification Card */}
          <section className="rounded-2xl border border-[#E5E5E5] bg-[#E5E5E5]/25 p-5 text-xs leading-relaxed text-[#282828]/75">
            <p className="font-bold text-[#282828]">
              Identificação do Operador da Plataforma
            </p>
            <p className="mt-1">
              <strong>{LEGAL_OPERATOR.companyName}</strong> • CNPJ:{" "}
              {LEGAL_OPERATOR.cnpj} • Sede: {LEGAL_OPERATOR.address}.
            </p>
            <p className="mt-1">
              Contato geral:{" "}
              <a
                href={`mailto:${LEGAL_OPERATOR.supportEmail}`}
                className="font-semibold text-[#7A00AA] hover:underline"
              >
                {LEGAL_OPERATOR.supportEmail}
              </a>{" "}
              • Canal do Encarregado (LGPD):{" "}
              <a
                href={`mailto:${LEGAL_OPERATOR.privacyEmail}`}
                className="font-semibold text-[#7A00AA] hover:underline"
              >
                {LEGAL_OPERATOR.privacyEmail}
              </a>
              .
            </p>
          </section>
        </article>
      </div>

      <LegalFooter />
    </div>
  );
}

export function LegalSection({
  id,
  number,
  title,
  children,
}: {
  id: string;
  number: string;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section
      id={id}
      className="scroll-mt-24 rounded-2xl border border-[#E5E5E5] bg-[#FFFFFF] p-6 sm:p-7"
    >
      <div className="flex items-baseline gap-2.5 border-b border-[#E5E5E5] pb-3.5">
        <span className="rounded-lg bg-[#7A00AA]/10 px-2 py-0.5 text-xs font-extrabold tabular-nums text-[#7A00AA]">
          {number}
        </span>
        <h2 className="text-lg font-extrabold tracking-tight text-[#282828] sm:text-xl">
          {title}
        </h2>
      </div>
      <div className="mt-4 space-y-3.5 text-sm leading-relaxed text-[#282828]/80">
        {children}
      </div>
    </section>
  );
}
