"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Bell, CalendarDays, Eye, EyeOff, LogOut, Menu, Sparkles, User, Users } from "lucide-react";
import { BrandLogo } from "@/components/layout/brand-logo";
import { useAssistantDrawer } from "@/components/layout/assistant-context";
import { usePrivacyMode } from "@/components/layout/privacy-mode-context";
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

const NAV_LINKS = [
  { href: "/psicologos", label: "Psicólogos" },
  { href: "/#recursos", label: "Recursos" },
  { href: "/#assistente", label: "Assistente" },
  { href: "/#planos", label: "Planos" },
  { href: "/#como-funciona", label: "Começar" },
];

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

  const initials = (user?.name || user?.email || "M")
    .split(" ")
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("");

  return (
    <header className="sticky top-0 z-40 w-full border-b border-[#E4E2EE] bg-[#FFFFFF]/90 backdrop-blur-xl">
      <div className="mx-auto flex h-15 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
        <div className="flex items-center gap-2 landscape:gap-4 md:gap-8 md:landscape:gap-8">
          {/* Hambúrguer: só em telas pequenas na vertical */}
          {!isDashboard && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  aria-label="Abrir menu de navegação"
                  className="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-[10px] border border-[#E4E2EE] bg-[#FFFFFF] text-[#1E1B29] hover:bg-[#F6F5FA] focus:outline-none focus:ring-2 focus:ring-[#7A00AA]/30 landscape:hidden md:hidden"
                >
                  <Menu className="h-4 w-4" />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent
                align="start"
                className="w-56 landscape:hidden md:hidden"
              >
                {NAV_LINKS.map((link) => (
                  <DropdownMenuItem
                    key={link.href}
                    asChild
                  >
                    <Link
                      href={link.href}
                      className="w-full py-2.5"
                    >
                      {link.label}
                    </Link>
                  </DropdownMenuItem>
                ))}
                {!user && (
                  <>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem asChild>
                      <Link
                        href="/auth?mode=signin"
                        className="w-full py-2.5"
                      >
                        Entrar
                      </Link>
                    </DropdownMenuItem>
                  </>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          )}

          <BrandLogo href="/" />

          {!isDashboard && (
            <nav className="hidden items-center gap-3 landscape:flex md:flex md:gap-6">
              {NAV_LINKS.map((link) => (
                <Link
                  key={link.href}
                  href={link.href}
                  className="text-xs font-medium text-[#5B566E] transition-colors hover:text-[#7A00AA] md:text-sm"
                >
                  {link.label}
                </Link>
              ))}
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
                {isDiscreet ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5 text-[#5B566E]" />}
                <span className="hidden md:inline text-xs">{isDiscreet ? "Discreto ativo" : "Modo Discreto"}</span>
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
                // No mobile vertical, "Minha Agenda" já está no menu do usuário
                <Button
                  asChild
                  size="sm"
                  className="hidden h-9 px-4 landscape:inline-flex md:inline-flex"
                >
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
                    className="flex h-9 items-center gap-2 rounded-[10px] border border-[#E4E2EE] bg-[#FFFFFF] pl-1.5 pr-1.5 sm:pr-3 transition-colors hover:border-[#CFCBDD] hover:bg-[#F6F5FA] focus:outline-none focus:ring-2 focus:ring-[#7A00AA]/30 cursor-pointer"
                  >
                    <span className="flex h-6.5 w-6.5 shrink-0 items-center justify-center overflow-hidden rounded-[7px] bg-[#14101F] text-[11px] font-semibold text-[#FFFFFF]">
                      {user.image ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={user.image}
                          alt={user.name || "Foto de perfil"}
                          className="h-full w-full object-cover rounded-full"
                        />
                      ) : (
                        initials
                      )}
                    </span>
                    <span className="hidden max-w-34 truncate text-xs font-medium text-[#1E1B29] md:inline">{user.name || user.email}</span>
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent
                  align="end"
                  className="w-56"
                >
                  <DropdownMenuLabel className="font-normal">
                    <div className="flex flex-col space-y-0.5">
                      <p className="text-sm font-semibold text-[#1E1B29]">{user.name || "Profissional"}</p>
                      <p className="truncate text-xs text-[#5B566E]">{user.email}</p>
                    </div>
                  </DropdownMenuLabel>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem asChild>
                    <Link
                      href="/dashboard"
                      className="w-full"
                    >
                      <CalendarDays className="h-4 w-4 text-[#5B566E]" />
                      Minha Agenda
                    </Link>
                  </DropdownMenuItem>
                  <DropdownMenuItem asChild>
                    <Link
                      href="/patients"
                      className="w-full"
                    >
                      <Users className="h-4 w-4 text-[#5B566E]" />
                      Pacientes
                    </Link>
                  </DropdownMenuItem>
                  <DropdownMenuItem asChild>
                    <Link
                      href="/profile"
                      className="w-full"
                    >
                      <User className="h-4 w-4 text-[#5B566E]" />
                      Meu Perfil
                    </Link>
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
              <Button
                asChild
                variant="ghost"
                size="sm"
                className={`h-9 px-3.5 ${isDashboard ? "" : "hidden landscape:inline-flex md:inline-flex"}`}
              >
                <Link href="/auth?mode=signin">Entrar</Link>
              </Button>
              <Button
                asChild
                size="sm"
                className="h-9 px-4"
              >
                <Link href="/auth?mode=signup">Começar grátis</Link>
              </Button>
            </>
          )}
        </div>
      </div>
    </header>
  );
}
