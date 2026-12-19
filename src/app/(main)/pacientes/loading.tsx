'use client';

import { Loader2 } from "lucide-react";

/**
 * Skeleton shown while the patients list and clinical records are being fetched.
 */
export default function PacientesLoading() {
  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6" aria-busy="true" aria-live="polite">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-2">
          <div className="h-6 w-40 animate-pulse rounded-lg bg-[#E7EDF7]" />
          <div className="h-3.5 w-56 animate-pulse rounded bg-[#EDF1F8]" />
        </div>
        <div className="h-9 w-36 animate-pulse rounded-xl bg-[#E7EDF7]" />
      </div>

      <div className="mb-4 h-10 w-full animate-pulse rounded-xl bg-[#EDF1F8]" />

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <div key={i} className="rounded-2xl border border-[#DFE6F2] bg-white p-4">
            <div className="flex items-center gap-3">
              <div className="h-10 w-10 shrink-0 animate-pulse rounded-full bg-[#EDF1F8]" />
              <div className="flex-1 space-y-2">
                <div className="h-3.5 w-2/3 animate-pulse rounded bg-[#EDF1F8]" />
                <div className="h-3 w-1/2 animate-pulse rounded bg-[#F2F5FA]" />
              </div>
            </div>
            <div className="mt-4 h-3 w-full animate-pulse rounded bg-[#F2F5FA]" />
            <div className="mt-2 h-3 w-3/4 animate-pulse rounded bg-[#F2F5FA]" />
          </div>
        ))}
      </div>

      <p className="mt-6 flex items-center justify-center gap-2 text-xs text-[#51607A]">
        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
        Carregando seus pacientes...
      </p>
    </div>
  );
}
