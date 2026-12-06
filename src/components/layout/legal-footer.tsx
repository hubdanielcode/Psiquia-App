import Link from "next/link";
import { BrandLogo } from "@/components/layout/brand-logo";
import { LEGAL_NAV_ITEMS } from "@/lib/legal";

export function LegalFooter() {
  return (
    <footer className="border-t border-[#7A00AA]/10 bg-[#FFFFFF]/80 backdrop-blur-sm py-10">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col justify-between gap-6 md:flex-row md:items-center">
          <div className="space-y-1.5">
            <BrandLogo size="sm" />
            <p className="text-xs text-[#282828]/55">
              Agenda inteligente em horário oficial de Brasília (UTC-3).
            </p>
          </div>

          <nav
            aria-label="Links legais"
            className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs font-medium text-[#282828]/70"
          >
            {LEGAL_NAV_ITEMS.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className="transition-colors hover:text-[#7A00AA] hover:underline"
              >
                {item.shortLabel}
              </Link>
            ))}
            <Link
              href="/privacidade#cookies"
              className="transition-colors hover:text-[#7A00AA] hover:underline"
            >
              Cookies
            </Link>
          </nav>
        </div>

        <div className="mt-6 flex flex-col justify-between gap-2 border-t border-[#E5E5E5] pt-6 text-xs text-[#282828]/50 sm:flex-row sm:items-center">
          <p>© {new Date().getFullYear()} Marcaí. Todos os direitos reservados.</p>
          <p>
            Pagamentos processados pelo Stripe • Dados protegidos conforme a LGPD.
          </p>
        </div>
      </div>
    </footer>
  );
}
