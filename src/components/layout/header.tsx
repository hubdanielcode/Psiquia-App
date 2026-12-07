"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Bell,
  CalendarDays,
  Cookie,
  CreditCard,
  Eye,
  EyeOff,
  FileText,
  Home,
  LogOut,
  Plug,
  Sparkles,
  Users,
} from "lucide-react";
import { BrandLogo } from "@/components/layout/brand-logo";
import { useAssistantDrawer } from "@/components/layout/assistant-context";
import { usePrivacyMode } from "@/components/layout/privacy-mode-context";
import { useCookieConsent } from "@/components/legal/cookie-consent-provider";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { signOutAction } from "@/actions/auth";

interface HeaderProps {
  user?: {
    name?: string | null;
    email?: string | null;
    image?: string | null;
  } | null;
}

export function Header({ user }: HeaderProps) {
  const pathname = usePathname();
  const isDashboard = pathname?.startsWith("/dashboard");
  const { toggleOpen, pendingCount } = useAssistantDrawer();
  const { isDiscreet, toggleDiscreet } = usePrivacyMode();
  const { openSettings: openCookieSettings } = useCookieConsent();

  const initials = (user?.name || user?.email || "M")
    .split(" ")
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("");

  return (
    <header className="sticky top-0 z-40 w-full border-b border-[#E4E2EE] bg-[#FFFFFF]/90 backdrop-blur-xl">
      <div className="mx-auto flex h-15 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
        <div className="flex items-center gap-8">
          <BrandLogo href="/" />

          {!isDashboard && (
            <nav className="hidden items-center gap-6 md:flex">
              <Link
                href="/#recursos"
                className="text-sm font-medium text-[#5B566E] transition-colors hover:text-[#1E1B29]"
              >
                Recursos
              </Link>
              <Link
                href="/#assistente"
                className="text-sm font-medium text-[#5B566E] transition-colors hover:text-[#1E1B29]"
              >
                Assistente
              </Link>
              <Link
                href="/#planos"
                className="text-sm font-medium text-[#5B566E] transition-colors hover:text-[#1E1B29]"
              >
                Planos
              </Link>
              <Link
                href="/#como-funciona"
                className="text-sm font-medium text-[#5B566E] transition-colors hover:text-[#1E1B29]"
              >
                Começar
              </Link>
            </nav>
          )}
        </div>

        <div className="flex items-center gap-2.5">
          {user ? (
            <>
              <Button
                type="button"
                variant={isDiscreet ? "default" : "outline"}
                size="sm"
                onClick={toggleDiscreet}
                title="Modo Discreto (Alt+D): oculta nomes de pacientes e valores em R$"
                aria-pressed={isDiscreet}
                className="h-9 gap-1.5 rounded-[10px] px-3"
              >
                {isDiscreet ? (
                  <EyeOff className="h-3.5 w-3.5" />
                ) : (
                  <Eye className="h-3.5 w-3.5 text-[#5B566E]" />
                )}
                <span className="hidden md:inline text-xs">
                  {isDiscreet ? "Discreto ativo" : "Modo Discreto"}
                </span>
              </Button>

              {isDashboard ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={toggleOpen}
                  className="relative h-9 gap-2 rounded-[10px] px-3.5 text-[#1E1B29]"
                >
                  <Sparkles className="h-3.5 w-3.5 text-[#7A00AA]" />
                  <span className="hidden sm:inline">Assistente</span>
                  <Bell className="h-3.5 w-3.5 text-[#5B566E] sm:hidden" />
                  {pendingCount > 0 && (
                    <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-[#7A00AA] px-1.5 text-[10px] font-semibold text-[#FFFFFF]">
                      {pendingCount > 99 ? "99+" : pendingCount}
                    </span>
                  )}
                </Button>
              ) : (
                <Button asChild size="sm" className="h-9 px-4">
                  <Link href="/dashboard">
                    <CalendarDays className="h-3.5 w-3.5" />
                    Abrir Agenda
                  </Link>
                </Button>
              )}

              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button
                    type="button"
                    aria-label="Menu do usuário"
                    className="flex h-9 items-center gap-2 rounded-[10px] border border-[#E4E2EE] bg-[#FFFFFF] pl-1.5 pr-3 transition-colors hover:border-[#CFCBDD] hover:bg-[#F6F5FA] focus:outline-none focus:ring-2 focus:ring-[#7A00AA]/30 cursor-pointer"
                  >
                    <span className="flex h-6.5 w-6.5 items-center justify-center rounded-[7px] bg-[#14101F] text-[11px] font-semibold text-[#FFFFFF]">
                      {initials}
                    </span>
                    <span className="hidden max-w-34 truncate text-xs font-medium text-[#1E1B29] sm:inline">
                      {user.name || user.email}
                    </span>
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-56">
                  <DropdownMenuLabel className="font-normal">
                    <div className="flex flex-col space-y-0.5">
                      <p className="text-sm font-semibold text-[#1E1B29]">
                        {user.name || "Profissional"}
                      </p>
                      <p className="truncate text-xs text-[#5B566E]">
                        {user.email}
                      </p>
                    </div>
                  </DropdownMenuLabel>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem asChild>
                    <Link href="/dashboard" className="w-full">
                      <CalendarDays className="h-4 w-4 text-[#5B566E]" />
                      Minha Agenda
                    </Link>
                  </DropdownMenuItem>
                  <DropdownMenuItem asChild>
                    <Link href="/patients" className="w-full">
                      <Users className="h-4 w-4 text-[#5B566E]" />
                      Pacientes
                    </Link>
                  </DropdownMenuItem>
                  <DropdownMenuItem asChild>
                    <Link href="/fiscal" className="w-full">
                      <FileText className="h-4 w-4 text-[#5B566E]" />
                      Recibos e Link Público
                    </Link>
                  </DropdownMenuItem>
                  <DropdownMenuItem asChild>
                    <Link href="/integrations" className="w-full">
                      <Plug className="h-4 w-4 text-[#5B566E]" />
                      Integrações (WhatsApp & Meet)
                    </Link>
                  </DropdownMenuItem>
                  <DropdownMenuItem asChild>
                    <Link href="/billing" className="w-full">
                      <CreditCard className="h-4 w-4 text-[#5B566E]" />
                      Plano e Cobrança
                    </Link>
                  </DropdownMenuItem>
                  <DropdownMenuItem asChild>
                    <Link href="/" className="w-full">
                      <Home className="h-4 w-4 text-[#5B566E]" />
                      Página Inicial
                    </Link>
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={openCookieSettings}>
                    <Cookie className="h-4 w-4 text-[#5B566E]" />
                    Configurar cookies
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    onClick={() => signOutAction()}
                    className="text-[#C62828] focus:bg-red-50 focus:text-[#C62828]"
                  >
                    <LogOut className="h-4 w-4" />
                    Sair da conta
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </>
          ) : (
            <>
              <Button asChild variant="ghost" size="sm" className="h-9 px-3.5">
                <Link href="/auth?mode=signin">Entrar</Link>
              </Button>
              <Button asChild size="sm" className="h-9 px-4">
                <Link href="/auth?mode=signup">Começar grátis</Link>
              </Button>
            </>
          )}
        </div>
      </div>
    </header>
  );
}
