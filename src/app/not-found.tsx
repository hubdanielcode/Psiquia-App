import Link from "next/link";
import { AlertCircle, ArrowLeft } from "lucide-react";
import { BrandLogo } from "@/components/layout/brand-logo";

export default function NotFoundPage() {
  return (
    <div className="flex min-h-screen w-full flex-col items-center justify-center bg-transparent px-4 py-12 text-[#282828]">
      <div className="w-full max-w-md rounded-2xl border border-[#E5E5E5] bg-[#FFFFFF] p-8 text-center shadow-[0_12px_36px_rgba(40,40,40,0.06)]">
        <div className="mb-6 flex justify-center">
          <BrandLogo
            href="/"
            size="sm"
          />
        </div>

        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#7A00AA]/10 text-[#7A00AA]">
          <AlertCircle className="h-6 w-6" />
        </div>

        <h1 className="mt-5 text-xl font-extrabold tracking-tight text-[#282828]">Página não encontrada</h1>

        <p className="mt-2.5 text-sm leading-relaxed text-[#282828]/70">
          Não conseguimos encontrar o endereço que você tentou acessar. Ele pode ter mudado de lugar ou não existir mais.
        </p>

        <div className="mt-6 flex justify-center">
          <Link
            href="/"
            className="inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-[#7A00AA] px-5 text-sm font-bold text-[#FFFFFF] shadow-sm transition-colors hover:bg-[#64008C]"
          >
            <ArrowLeft className="h-4 w-4" />
            Voltar para o psiquia
          </Link>
        </div>
      </div>
    </div>
  );
}
