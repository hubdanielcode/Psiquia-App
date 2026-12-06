"use client";

import * as React from "react";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  React.useEffect(() => {
    console.error("[Marcaí] Erro global:", error);
  }, [error]);

  return (
    <html lang="pt-BR">
      <body className="flex min-h-screen items-center justify-center bg-[#F6F5FA] px-4 text-[#1E1B29] font-sans">
        <div className="w-full max-w-md rounded-2xl border border-[#E5E5E5] bg-[#FFFFFF] p-8 text-center shadow-lg">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#7A00AA]/10 text-xl font-extrabold text-[#7A00AA]">
            !
          </div>
          <h1 className="mt-5 text-xl font-extrabold text-[#282828]">
            Ops! Algo não saiu como esperado
          </h1>
          <p className="mt-2.5 text-sm leading-relaxed text-[#282828]/70">
            Tivemos um problema temporário ao abrir o Marcaí. Clique no botão
            abaixo para tentar novamente.
          </p>
          <div className="mt-6 flex justify-center gap-3">
            <button
              type="button"
              onClick={() => reset()}
              className="rounded-xl bg-[#7A00AA] px-5 py-2.5 text-sm font-bold text-[#FFFFFF] transition-colors hover:bg-[#64008C] cursor-pointer"
            >
              Tentar novamente
            </button>
            <a
              href="/"
              className="rounded-xl border border-[#E5E5E5] bg-[#FFFFFF] px-5 py-2.5 text-sm font-semibold text-[#282828] transition-colors hover:bg-[#E5E5E5]/40"
            >
              Ir para o início
            </a>
          </div>
        </div>
      </body>
    </html>
  );
}
