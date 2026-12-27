"use client";

import * as React from "react";
import Link from "next/link";
import { ChevronDown } from "lucide-react";
import { FAQ_ITEMS, type FaqAudience } from "@/shared/content/faq";

type FilterValue = FaqAudience;

interface FaqSectionProps {
  showFilter?: boolean;
  defaultFilter?: FilterValue;
}

const CLICKABLE_ROUTE_REGEX = /(\/(?:psicologos|fiscal|validar|consultas|reembolso|painel|pacientes|integracoes|planos|termos|privacidade|dpa|faq|perfil))(?![\w/-])/g;

function renderTextWithRouteLinks(text: string): React.ReactNode {
  const parts = text.split(CLICKABLE_ROUTE_REGEX);
  return parts.map((part, index) => {
    if (index % 2 === 1) {
      return (
        <Link
          key={`${part}-${index}`}
          href={part}
          className="font-semibold text-[#005EFF] underline-offset-2 hover:underline"
        >
          {part}
        </Link>
      );
    }
    return part;
  });
}

const FILTER_OPTIONS: ReadonlyArray<{ value: FilterValue; label: string }> = [
  { value: "psychologist", label: "Para psicólogos" },
  { value: "patient", label: "Para pacientes" },
];

export function FaqSection({ showFilter = true, defaultFilter = "psychologist" }: FaqSectionProps) {
  const [filter, setFilter] = React.useState<FilterValue>(defaultFilter);
  const [openId, setOpenId] = React.useState<string | null>(
    FAQ_ITEMS.find((item) => item.audience === defaultFilter)?.id ?? null,
  );

  const visibleItems = React.useMemo(
    () => FAQ_ITEMS.filter((item) => item.audience === filter),
    [filter],
  );

  return (
    <div className="space-y-6">
      {showFilter && (
        <div
          role="group"
          aria-label="Filtrar perguntas frequentes por público"
          className="flex flex-wrap justify-center gap-2"
        >
          {FILTER_OPTIONS.map((option) => {
            const active = filter === option.value;
            return (
              <button
                key={option.value}
                type="button"
                aria-pressed={active}
                onClick={() => {
                  setFilter(option.value);
                  const firstMatch = FAQ_ITEMS.find((item) => item.audience === option.value)?.id;
                  setOpenId(firstMatch ?? null);
                }}
                className={`rounded-full border px-4 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                  active
                    ? "border-[#005EFF] bg-[#005EFF] text-[#FFFFFF] shadow-xs"
                    : "border-[#DFE6F2] bg-[#FFFFFF] text-[#51607A] hover:border-[#005EFF]/40 hover:text-[#001B5E]"
                }`}
              >
                {option.label}
              </button>
            );
          })}
        </div>
      )}

      <div className="mx-auto max-w-3xl divide-y divide-[#DFE6F2] overflow-hidden rounded-2xl border border-[#DFE6F2] bg-[#FFFFFF] shadow-xs">
        {visibleItems.map((item) => {
          const isOpen = openId === item.id;
          const panelId = `faq-panel-${item.id}`;
          const buttonId = `faq-button-${item.id}`;
          return (
            <div key={item.id}>
              <button
                id={buttonId}
                type="button"
                aria-expanded={isOpen}
                aria-controls={panelId}
                onClick={() => setOpenId(isOpen ? null : item.id)}
                className="flex w-full items-center justify-between gap-4 px-6 py-4.5 text-left transition-colors hover:bg-[#F8FAFD] cursor-pointer"
              >
                <div className="space-y-1">
                  <span
                    className={`inline-block rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${
                      item.audience === "psychologist"
                        ? "bg-[#EBF3FF] text-[#005EFF]"
                        : "bg-[#ECFDFB] text-[#0F766E]"
                    }`}
                  >
                    {item.audience === "psychologist" ? "Psicólogos" : "Pacientes"}
                  </span>
                  <p className="text-sm font-semibold text-[#001B5E] sm:text-base">{item.question}</p>
                </div>
                <ChevronDown
                  className={`h-4 w-4 shrink-0 text-[#51607A] transition-transform duration-200 ${
                    isOpen ? "rotate-180 text-[#005EFF]" : ""
                  }`}
                />
              </button>

              {isOpen && (
                <div
                  id={panelId}
                  role="region"
                  aria-labelledby={buttonId}
                  className="space-y-2.5 border-t border-[#F1F5F9] bg-[#F8FAFD]/60 px-6 py-4 text-sm leading-relaxed text-[#51607A]"
                >
                  {item.highlight && (
                    <p className="inline-block rounded-lg border border-[#99F6E4] bg-[#ECFDFB] px-3 py-1.5 text-xs font-bold text-[#0F766E]">
                      {item.highlight}
                    </p>
                  )}
                  {item.answer.split("\n\n").map((paragraph, idx) => (
                    <p key={idx}>{renderTextWithRouteLinks(paragraph)}</p>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
