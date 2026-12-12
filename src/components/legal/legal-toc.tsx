"use client";

import * as React from "react";
import { LEGAL_OPERATOR } from "@/lib/legal";

export interface LegalTocItem {
  id: string;
  label: string;
}

interface LegalTocProps {
  items: readonly LegalTocItem[];
}

export function LegalToc({ items }: LegalTocProps) {
  const [activeId, setActiveId] = React.useState<string>(items[0]?.id ?? "");

  React.useEffect(() => {
    if (typeof window === "undefined" || items.length === 0) return;

    const hashId = window.location.hash.replace(/^#/, "");
    if (hashId && items.some((i) => i.id === hashId)) {
      setActiveId(hashId);
    }

    const elements = items.map((item) => document.getElementById(item.id)).filter((el): el is HTMLElement => el !== null);

    if (elements.length === 0) return;

    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries.filter((entry) => entry.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (visible[0]?.target?.id) {
          setActiveId(visible[0].target.id);
        }
      },
      {
        rootMargin: "-96px 0px -60% 0px",
        threshold: 0,
      },
    );

    elements.forEach((el) => observer.observe(el));

    const handleHashChange = () => {
      const next = window.location.hash.replace(/^#/, "");
      if (next && items.some((i) => i.id === next)) {
        setActiveId(next);
      }
    };
    window.addEventListener("hashchange", handleHashChange);

    return () => {
      observer.disconnect();
      window.removeEventListener("hashchange", handleHashChange);
    };
  }, [items]);

  return (
    <div className="rounded-2xl border border-[#E4E2EE] bg-[#FFFFFF] p-5 shadow-var(--shadow-sm) lg:sticky lg:top-22">
      <p className="text-[11px] font-semibold uppercase tracking-wider text-[#5B566E]">Nesta página</p>

      <ol className="mt-3 space-y-1 border-l border-[#E4E2EE] text-xs">
        {items.map((entry, idx) => {
          const isActive = activeId === entry.id;
          return (
            <li key={entry.id}>
              <a
                href={`#${entry.id}`}
                onClick={() => setActiveId(entry.id)}
                aria-current={isActive ? "location" : undefined}
                className={`-ml-px flex items-start gap-2 border-l-2 py-1.5 pl-3 transition-colors ${
                  isActive
                    ? "border-[#7A00AA] font-semibold text-[#7A00AA]"
                    : "border-transparent text-[#5B566E] hover:border-[#CFCBDD] hover:text-[#1E1B29]"
                }`}
              >
                <span className={`tabular-nums ${isActive ? "text-[#7A00AA]" : "text-[#5B566E]/65"}`}>{String(idx + 1).padStart(2, "0")}.</span>
                <span className="leading-snug">{entry.label}</span>
              </a>
            </li>
          );
        })}
      </ol>

      <div className="mt-5 border-t border-[#E4E2EE] pt-4 text-[11px] leading-relaxed text-[#5B566E]">
        <p className="font-semibold text-[#1E1B29]">Dúvidas ou solicitações?</p>
        <p className="mt-1">
          Suporte:{" "}
          <a
            href={`mailto:${LEGAL_OPERATOR.supportEmail}`}
            className="font-medium text-[#7A00AA] hover:underline"
          >
            {LEGAL_OPERATOR.supportEmail}
          </a>
        </p>
        <p className="mt-0.5">
          Privacidade/DPO:{" "}
          <a
            href={`mailto:${LEGAL_OPERATOR.privacyEmail}`}
            className="font-medium text-[#7A00AA] hover:underline"
          >
            {LEGAL_OPERATOR.privacyEmail}
          </a>
        </p>
      </div>
    </div>
  );
}
