import Link from "next/link";
import { BrandLogo } from "@/components/layout/brand-logo";
import { CookieSettingsButton } from "@/components/legal/cookie-consent-provider";
import { LEGAL_NAV_ITEMS } from "@/lib/legal";

export function LegalFooter() {
  return (
    <footer className="border-t border-[#E4E2EE] bg-[#FFFFFF] py-10">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col justify-between gap-6 md:flex-row md:items-center">
          <div className="space-y-1">
            <BrandLogo size="sm" />
            <p className="text-xs text-[#5B566E] pt-2">Agenda e gestão clínica em horário oficial de Brasília (UTC-3).</p>
          </div>

          <nav
            aria-label="Links legais"
            className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs font-medium text-[#5B566E]"
          >
            {LEGAL_NAV_ITEMS.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className="transition-colors hover:text-[#1E1B29]"
              >
                {item.shortLabel}
              </Link>
            ))}
            <Link
              href="/privacidade#cookies"
              className="transition-colors hover:text-[#1E1B29]"
            >
              Aviso de Cookies
            </Link>
            <CookieSettingsButton />
          </nav>
        </div>

        <div className="mt-6 flex flex-col justify-between gap-2 border-t border-[#E4E2EE] pt-5 text-[11px] text-[#5B566E] sm:flex-row sm:items-center">
          <p>© {new Date().getFullYear()} Marcaí. Todos os direitos reservados.</p>
          <span className="flex space-x-1">
            <p>Pagamentos processados pelo Stripe</p> <p>•</p> <p>Dados protegidos conforme a LGPD.</p>
          </span>
        </div>
      </div>
    </footer>
  );
}
