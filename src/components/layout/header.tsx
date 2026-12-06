"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Bell, CalendarDays, CreditCard, FileText, Home, LogOut, Sparkles, Users } from "lucide-react";
import { BrandLogo } from "@/components/layout/brand-logo";
import { useAssistantDrawer } from "@/components/layout/assistant-context";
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

  const initials = (user?.name || user?.email || "M")
    .split(" ")
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("");

  return (
    <header className="sticky top-0 z-40 w-full border-b border-[#7A00AA]/10 bg-[#FFFFFF]/80 backdrop-blur-xl">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
        <div className="flex items-center gap-8">
          <BrandLogo href="/" />

          {!isDashboard && (
            <nav className="hidden items-center gap-6 md:flex">
              <Link
                href="/#recursos"
                className="text-sm font-medium text-[#282828]/75 transition-colors hover:text-[#7A00AA]"
              >
                Recursos
              </Link>
              <Link
                href="/#assistente"
                className="text-sm font-medium text-[#282828]/75 transition-colors hover:text-[#7A00AA]"
              >
                Assistente Virtual
              </Link>
              <Link
                href="/#planos"
                className="text-sm font-medium text-[#282828]/75 transition-colors hover:text-[#7A00AA]"
              >
                Planos
              </Link>
              <Link
                href="/#como-funciona"
                className="text-sm font-medium text-[#282828]/75 transition-colors hover:text-[#7A00AA]"
              >
                Como funciona
              </Link>
            </nav>
          )}
        </div>

        <div className="flex items-center gap-2.5 sm:gap-3">
          {user ? (
            <>
              {isDashboard ? (
                <Button
                  type="button"
                  variant="outline"
                  onClick={toggleOpen}
                  className="relative h-10 gap-2 rounded-xl border-[#E5E5E5] bg-[#FFFFFF] px-3.5 text-[#282828] hover:border-[#7A00AA]/40 hover:bg-[#7A00AA]/5 hover:text-[#7A00AA]"
                >
                  <Sparkles className="h-4 w-4 text-[#7A00AA]" />
                  <span className="hidden sm:inline">Assistente</span>
                  <Bell className="h-3.5 w-3.5 text-[#282828]/60 sm:hidden" />
                  {pendingCount > 0 && (
                    <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-[#7A00AA] px-1.5 text-[11px] font-bold text-[#FFFFFF]">
                      {pendingCount > 99 ? "99+" : pendingCount}
                    </span>
                  )}
                </Button>
              ) : (
                <Button
                  asChild
                  size="sm"
                  className="h-9 rounded-xl"
                >
                  <Link href="/dashboard">
                    <CalendarDays className="h-4 w-4" />
                    Abrir Agenda
                  </Link>
                </Button>
              )}

              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button
                    type="button"
                    aria-label="Menu do usuário"
                    className="flex h-10 items-center gap-2.5 rounded-xl border border-[#E5E5E5] bg-[#FFFFFF] pl-1.5 pr-3 transition-colors hover:border-[#7A00AA]/40 focus:outline-none focus:ring-2 focus:ring-[#7A00AA] cursor-pointer"
                  >
                    <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#7A00AA] text-xs font-bold text-[#FFFFFF]">
                      {initials}
                    </span>
                    <span className="hidden max-w-35 truncate text-sm font-semibold text-[#282828] sm:inline">{user.name || user.email}</span>
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent
                  align="end"
                  className="w-56"
                >
                  <DropdownMenuLabel className="font-normal">
                    <div className="flex flex-col space-y-0.5">
                      <p className="text-sm font-semibold text-[#282828]">{user.name || "Profissional"}</p>
                      <p className="truncate text-xs text-[#282828]/60">{user.email}</p>
                    </div>
                  </DropdownMenuLabel>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem asChild>
                    <Link
                      href="/dashboard"
                      className="w-full"
                    >
                      <CalendarDays className="h-4 w-4" />
                      Minha Agenda
                    </Link>
                  </DropdownMenuItem>
                  <DropdownMenuItem asChild>
                    <Link
                      href="/patients"
                      className="w-full"
                    >
                      <Users className="h-4 w-4" />
                      Pacientes
                    </Link>
                  </DropdownMenuItem>
                  <DropdownMenuItem asChild>
                    <Link
                      href="/fiscal"
                      className="w-full"
                    >
                      <FileText className="h-4 w-4" />
                      Recibos e Link Público
                    </Link>
                  </DropdownMenuItem>
                  <DropdownMenuItem asChild>
                    <Link
                      href="/billing"
                      className="w-full"
                    >
                      <CreditCard className="h-4 w-4" />
                      Plano e Cobrança
                    </Link>
                  </DropdownMenuItem>
                  <DropdownMenuItem asChild>
                    <Link
                      href="/"
                      className="w-full"
                    >
                      <Home className="h-4 w-4" />
                      Página Inicial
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
                className="text-[#282828]"
              >
                <Link href="/auth?mode=signin">Entrar</Link>
              </Button>
              <Button
                asChild
                className="rounded-xl"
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
