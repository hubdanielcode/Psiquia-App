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

const TOKEN_REGEX =
  /(\*\*[^*]+\*\*|\/(?:psicologos|fiscal|validar|consultas|reembolso|painel|pacientes|integracoes|planos|termos|privacidade|dpa|faq|perfil)(?![\w/-]))/g;

function renderFormattedParagraph(text: string): React.ReactNode {
  const parts = text.split(TOKEN_REGEX);
  return parts.map((part, index) => {
    if (part.startsWith("**") && part.endsWith("**")) {
      return (
        <strong
          key={`bold-${index}`}
          className="font-semibold text-foreground"
        >
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith("/")) {
      return (
        <Link
          key={`link-${index}`}
          href={part}
          className="font-semibold text-primary underline-offset-2 hover:underline"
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
  const [openId, setOpenId] = React.useState<string | null>(FAQ_ITEMS.find((item) => item.audience === defaultFilter)?.id ?? null);

  const visibleItems = React.useMemo(() => FAQ_ITEMS.filter((item) => item.audience === filter), [filter]);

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
                    ? "border-primary bg-primary text-primary-foreground shadow-xs"
                    : "border-border bg-card text-muted-foreground hover:border-primary/40 hover:text-foreground"
                }`}
              >
                {option.label}
              </button>
            );
          })}
        </div>
      )}

      <div className="mx-auto max-w-3xl divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card shadow-xs">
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
                className="flex w-full items-center justify-between gap-4 px-6 py-4.5 text-left transition-colors hover:bg-muted/60 cursor-pointer"
              >
                <div className="space-y-1">
                  <span
                    className={`inline-block rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${
                      item.audience === "psychologist"
                        ? "bg-[#EBF3FF] text-[#005EFF] dark:bg-[#3B82F6]/15 dark:text-[#60A5FA]"
                        : "bg-[#ECFDFB] text-[#0F766E] dark:bg-[#14B8A6]/15 dark:text-[#5EEAD4]"
                    }`}
                  >
                    {item.audience === "psychologist" ? "Psicólogos" : "Pacientes"}
                  </span>
                  <p className="text-sm font-semibold text-[#001B5E] dark:text-foreground sm:text-base">{item.question}</p>
                </div>
                <ChevronDown
                  className={`h-4 w-4 shrink-0 text-muted-foreground transition-transform duration-200 ${isOpen ? "rotate-180 text-primary" : ""}`}
                />
              </button>

              {isOpen && (
                <div
                  id={panelId}
                  role="region"
                  aria-labelledby={buttonId}
                  className="space-y-3 border-t border-border bg-muted/50 px-6 py-4 text-sm leading-relaxed text-muted-foreground"
                >
                  {item.answer.split("\n\n").map((paragraph, idx) => (
                    <p key={idx}>{renderFormattedParagraph(paragraph)}</p>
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
