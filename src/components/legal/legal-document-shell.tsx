import Link from "next/link";
import { ArrowLeft, Calendar, FileText, ShieldCheck } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { LegalFooter } from "@/components/layout/legal-footer";
import { LegalToc, type LegalTocItem } from "@/components/legal/legal-toc";
import { getLegalOperatorIdentity, LEGAL_LAST_UPDATED, LEGAL_NAV_ITEMS, LEGAL_OPERATOR, LEGAL_VERSION } from "@/shared/content/legal";

export type { LegalTocItem };

interface LegalDocumentShellProps {
  currentPath: string;
  badgeLabel: string;
  title: string;
  subtitle: string;
  toc: readonly LegalTocItem[];
  children: React.ReactNode;
}

export function LegalDocumentShell({ currentPath, badgeLabel, title, subtitle, toc, children }: LegalDocumentShellProps) {
  const operatorIdentity = getLegalOperatorIdentity();

  return (
    <div className="flex min-h-full flex-col bg-[#F5F8FD] text-[#0F1D3A]">
      {/* Top Banner */}
      <section className="border-b border-[#DFE6F2] bg-[#FFFFFF]">
        <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6 lg:px-8">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[#51607A] transition-colors hover:text-[#0F1D3A]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Voltar ao início
          </Link>

          <div className="mt-4 flex flex-wrap items-center gap-3">
            <Badge
              variant="teal"
              className="gap-1.5 px-3 py-0.5"
            >
              <ShieldCheck className="h-3 w-3" />
              {badgeLabel}
            </Badge>
            <span className="inline-flex items-center gap-1.5 text-xs text-[#51607A]">
              <Calendar className="h-3.5 w-3.5 text-[#51607A]" />
              Última atualização: {LEGAL_LAST_UPDATED} · Versão {LEGAL_VERSION}
            </span>
          </div>

          <h1 className="mt-4 text-3xl font-bold tracking-tight text-[#0F1D3A] sm:text-4xl">{title}</h1>
          <p className="mt-3 max-w-[70ch] text-sm leading-relaxed text-[#51607A] sm:text-base">{subtitle}</p>

          {/* Legal Navigation Pills */}
          <nav
            aria-label="Central Legal do Psiquia"
            className="mt-7 flex flex-wrap gap-2"
          >
            {LEGAL_NAV_ITEMS.map((item) => {
              const isActive = currentPath === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={isActive ? "page" : undefined}
                  className={`inline-flex items-center gap-1.5 rounded-[10px] border px-3.5 py-2 text-xs font-semibold transition-colors ${
                    isActive
                      ? "border-[#005EFF] bg-[#005EFF] text-[#FFFFFF] shadow-[0_1px_2px_rgba(0,94,255,0.25)]"
                      : "border-[#DFE6F2] bg-[#FFFFFF] text-[#51607A] hover:border-[#C2D1E8] hover:bg-[#F5F8FD] hover:text-[#0F1D3A]"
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

      {/* Body Grid: Sticky Active TOC + 70ch Comfortable Reading Card */}
      <div className="mx-auto grid w-full max-w-6xl flex-1 grid-cols-1 gap-8 px-4 py-10 sm:px-6 lg:grid-cols-12 lg:px-8">
        <aside className="lg:col-span-3">
          <LegalToc items={toc} />
        </aside>

        <article className="lg:col-span-9">
          <div className="rounded-2xl border border-[#DFE6F2] bg-[#FFFFFF] p-6 shadow-var(--shadow-sm) sm:p-9">
            <div className="mx-auto max-w-[70ch] divide-y divide-[#DFE6F2]">
              {children}

              {/* Operator Identification Strip */}
              <section className="pt-8 text-xs leading-relaxed text-[#51607A]">
                <p className="font-semibold text-[#0F1D3A]">Identificação do Operador da Plataforma</p>
                <p className="mt-1">
                  <strong className="font-semibold text-[#0F1D3A]">{operatorIdentity.name}</strong> · {operatorIdentity.documentLabel}:{" "}
                  {operatorIdentity.documentValue} · {operatorIdentity.locationLabel}: {operatorIdentity.address}.
                </p>
                <p className="mt-1">
                  Contato geral:{" "}
                  <a
                    href={`mailto:${LEGAL_OPERATOR.supportEmail}`}
                    className="font-medium text-[#005EFF] hover:underline"
                  >
                    {LEGAL_OPERATOR.supportEmail}
                  </a>{" "}
                  · Canal do Encarregado (LGPD):{" "}
                  <a
                    href={`mailto:${LEGAL_OPERATOR.privacyEmail}`}
                    className="font-medium text-[#005EFF] hover:underline"
                  >
                    {LEGAL_OPERATOR.privacyEmail}
                  </a>
                  .
                </p>
              </section>
            </div>
          </div>
        </article>
      </div>

      <LegalFooter />
    </div>
  );
}

export function LegalSection({ id, number, title, children }: { id: string; number: string; title: string; children: React.ReactNode }) {
  return (
    <section
      id={id}
      className="scroll-mt-24 py-7 first:pt-0"
    >
      <div className="flex items-baseline gap-2.5">
        <span className="rounded-md bg-[#EBF0F8] px-2 py-0.5 text-[11px] font-semibold tabular-nums text-[#51607A]">{number}</span>
        <h2 className="text-lg font-semibold tracking-[-0.02em] text-[#0F1D3A] sm:text-[19px]">{title}</h2>
      </div>
      <div className="mt-3.5 space-y-3.5 text-sm leading-7 text-[#0F1D3A]/85">{children}</div>
    </section>
  );
}
