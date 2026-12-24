"use client";

import * as React from "react";
import { LEGAL_OPERATOR } from "@/shared/content/legal";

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
    <div className="rounded-2xl border border-[#DFE6F2] bg-[#FFFFFF] p-5 shadow-var(--shadow-sm) lg:sticky lg:top-22">
      <p className="text-[11px] font-semibold uppercase tracking-wider text-[#51607A]">Nesta página</p>

      <ol className="mt-3 space-y-1 border-l border-[#DFE6F2] text-xs">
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
                    ? "border-[#005EFF] font-semibold text-[#005EFF]"
                    : "border-transparent text-[#51607A] hover:border-[#C2D1E8] hover:text-[#0F1D3A]"
                }`}
              >
                <span className={`tabular-nums ${isActive ? "text-[#005EFF]" : "text-[#51607A]/65"}`}>{String(idx + 1).padStart(2, "0")}.</span>
                <span className="leading-snug">{entry.label}</span>
              </a>
            </li>
          );
        })}
      </ol>

      <div className="mt-5 border-t border-[#DFE6F2] pt-4 text-[11px] leading-relaxed text-[#51607A]">
        <p className="font-semibold text-[#0F1D3A]">Dúvidas ou solicitações?</p>
        <p className="mt-1">
          Suporte:{" "}
          <a
            href={`mailto:${LEGAL_OPERATOR.supportEmail}`}
            className="font-medium text-[#005EFF] hover:underline"
          >
            {LEGAL_OPERATOR.supportEmail}
          </a>
        </p>
        <p className="mt-0.5">
          Privacidade/DPO:{" "}
          <a
            href={`mailto:${LEGAL_OPERATOR.privacyEmail}`}
            className="font-medium text-[#005EFF] hover:underline"
          >
            {LEGAL_OPERATOR.privacyEmail}
          </a>
        </p>
      </div>
    </div>
  );
}
