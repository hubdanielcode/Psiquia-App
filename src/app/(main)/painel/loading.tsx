'use client';

import Link from "next/link";
import { Loader2 } from "lucide-react";

/**
 * Skeleton shown while the dashboard's server data is being fetched.
 * Mirrors the real dashboard layout closely enough that nothing jumps on hydration.
 */
export default function PainelLoading() {
  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6" aria-busy="true" aria-live="polite">
      <div className="mb-6 flex items-center justify-between gap-3">
        <div className="space-y-2">
          <div className="h-6 w-48 animate-pulse rounded-lg bg-[#E7EDF7]" />
          <div className="h-3.5 w-64 animate-pulse rounded bg-[#EDF1F8]" />
        </div>
        <div className="h-9 w-32 animate-pulse rounded-xl bg-[#E7EDF7]" />
      </div>

      <div className="mb-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="rounded-2xl border border-[#DFE6F2] bg-white p-4">
            <div className="h-3 w-20 animate-pulse rounded bg-[#EDF1F8]" />
            <div className="mt-3 h-6 w-24 animate-pulse rounded bg-[#E7EDF7]" />
          </div>
        ))}
      </div>

      <div className="rounded-2xl border border-[#DFE6F2] bg-white p-4 sm:p-5">
        <div className="mb-4 h-4 w-40 animate-pulse rounded bg-[#E7EDF7]" />
        <div className="space-y-2.5">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <div key={i} className="flex items-center gap-3 rounded-xl border border-[#EDF1F8] p-3">
              <div className="h-9 w-9 shrink-0 animate-pulse rounded-full bg-[#EDF1F8]" />
              <div className="flex-1 space-y-2">
                <div className="h-3.5 w-1/3 animate-pulse rounded bg-[#EDF1F8]" />
                <div className="h-3 w-1/4 animate-pulse rounded bg-[#F2F5FA]" />
              </div>
              <div className="h-7 w-16 animate-pulse rounded-lg bg-[#F2F5FA]" />
            </div>
          ))}
        </div>
      </div>

      <p className="mt-6 flex items-center justify-center gap-2 text-xs text-[#51607A]">
        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
        Carregando sua agenda...
      </p>

      <p className="mt-2 text-center text-[11px] text-[#8A97AC]">
        Está demorando?{" "}
        <Link href="/consultas" className="underline underline-offset-2 hover:text-[#005EFF]">
          Ir para Minhas Consultas
        </Link>
      </p>
    </div>
  );
}
