'use client';

import { Loader2 } from "lucide-react";

/**
 * Skeleton shown while the fiscal/financial workspace is being fetched.
 */
export default function FiscalLoading() {
  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6" aria-busy="true" aria-live="polite">
      <div className="mb-6 space-y-2">
        <div className="h-6 w-44 animate-pulse rounded-lg bg-[#E7EDF7]" />
        <div className="h-3.5 w-64 animate-pulse rounded bg-[#EDF1F8]" />
      </div>

      <div className="mb-5 grid gap-3 sm:grid-cols-3">
        {[0, 1, 2].map((i) => (
          <div key={i} className="rounded-2xl border border-[#DFE6F2] bg-white p-4">
            <div className="h-3 w-24 animate-pulse rounded bg-[#EDF1F8]" />
            <div className="mt-3 h-7 w-28 animate-pulse rounded bg-[#E7EDF7]" />
          </div>
        ))}
      </div>

      <div className="rounded-2xl border border-[#DFE6F2] bg-white p-4 sm:p-5">
        <div className="mb-4 h-4 w-36 animate-pulse rounded bg-[#E7EDF7]" />
        <div className="space-y-2.5">
          {[0, 1, 2, 3, 4].map((i) => (
            <div key={i} className="flex items-center gap-3">
              <div className="h-3.5 flex-1 animate-pulse rounded bg-[#EDF1F8]" />
              <div className="h-3.5 w-20 animate-pulse rounded bg-[#F2F5FA]" />
              <div className="h-3.5 w-16 animate-pulse rounded bg-[#F2F5FA]" />
            </div>
          ))}
        </div>
      </div>

      <p className="mt-6 flex items-center justify-center gap-2 text-xs text-[#51607A]">
        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
        Carregando seus dados fiscais...
      </p>
    </div>
  );
}
