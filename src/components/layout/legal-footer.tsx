import Link from "next/link";
import { BrandLogo } from "@/components/layout/brand-logo";
import { CookieSettingsButton } from "@/components/legal/cookie-consent-provider";
import { LEGAL_NAV_ITEMS } from "@/shared/content/legal";

export function LegalFooter() {
  return (
    <footer className="border-t border-[#DFE6F2] bg-[#FFFFFF] py-10">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col justify-between gap-6 md:flex-row md:items-center">
          <div className="space-y-1">
            <BrandLogo size="sm" />
            <p className="pt-2 text-xs text-[#51607A]">
              Conectando pacientes a psicólogos verificados com cuidado, clareza e privacidade.
            </p>
          </div>

          <nav
            aria-label="Links legais"
            className="flex flex-wrap items-center gap-x-3.5 gap-y-2 text-[11px] font-medium whitespace-nowrap text-[#51607A] md:flex-nowrap"
          >
            {LEGAL_NAV_ITEMS.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className="transition-colors hover:text-[#001B5E]"
              >
                {item.shortLabel}
              </Link>
            ))}
            <Link
              href="/faq"
              className="transition-colors hover:text-[#001B5E]"
            >
              FAQ
            </Link>
            <Link
              href="/privacidade#cookies"
              className="transition-colors hover:text-[#001B5E]"
            >
              Aviso de Cookies
            </Link>
            <CookieSettingsButton />
          </nav>
        </div>

        <div className="mt-6 flex flex-col justify-between gap-2 border-t border-[#DFE6F2] pt-5 text-[11px] text-[#51607A] sm:flex-row sm:items-center">
          <p>© {new Date().getFullYear()} Psiquia. Todos os direitos reservados.</p>
          <span className="flex space-x-1">
            <p>Pagamentos processados pelo Stripe</p> <p>•</p> <p>Dados protegidos conforme a LGPD.</p>
          </span>
        </div>
      </div>
    </footer>
  );
}
