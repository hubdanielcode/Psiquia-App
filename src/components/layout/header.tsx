"use client";

import type { MouseEvent } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Bell, CalendarDays, Eye, EyeOff, LogOut, Menu, Moon, ShieldCheck, Sparkles, Sun, User, Users } from "lucide-react";
import { BrandLogo } from "@/components/layout/brand-logo";
import { useAssistantDrawer } from "@/components/layout/assistant-context";
import { usePrivacyMode } from "@/components/layout/privacy-mode-context";
import { useTheme } from "@/components/layout/theme-context";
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
import { getUserInitials } from "@/modules/directory/domain/profile-utils";

const NAV_LINKS = [
  { href: "/psicologos", label: "Encontrar Psicólogo" },
  { href: "/#para-pacientes", label: "Para Pacientes" },
  { href: "/#para-psicologos", label: "Para Psicólogos" },
  { href: "/#planos", label: "Planos" },
];

interface HeaderProps {
  user?: {
    name?: string | null;
    email?: string | null;
    image?: string | null;
  } | null;
  isAdmin?: boolean;
  canAccessProfessional?: boolean;
}

export function Header({ user, isAdmin = false, canAccessProfessional = false }: HeaderProps) {
  const pathname = usePathname();
  const isDashboard = pathname?.startsWith("/painel");
  const { toggleOpen, pendingCount } = useAssistantDrawer();
  const { isDiscreet, toggleDiscreet } = usePrivacyMode();
  const { isDark, toggleTheme } = useTheme();

  const hasProfessionalAccess = canAccessProfessional || isAdmin;
  const isLoggedInPatient = Boolean(user && !hasProfessionalAccess);
  const visibleNavLinks = isLoggedInPatient
    ? [{ href: "/psicologos", label: "Encontrar Psicólogo" }]
    : NAV_LINKS;

  const handleAnchorClick = (event: MouseEvent<HTMLAnchorElement>, href: string) => {
    if (pathname !== "/" || !href.startsWith("/#")) return;

    const targetId = href.slice(2);
    const target = document.getElementById(targetId);
    if (!target) return;

    event.preventDefault();
    target.scrollIntoView({ behavior: "smooth", block: "start" });
    window.history.replaceState(null, "", href);
  };

  const initials = getUserInitials(user?.name, user?.email, "P");

  return (
    <header className="sticky top-0 z-40 w-full border-b border-[#DFE6F2] bg-[#FFFFFF]/90 backdrop-blur-xl">
      <div className="mx-auto flex h-15 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
        <div className="flex items-center gap-2 landscape:gap-4 md:gap-8 md:landscape:gap-8">
          {/* Hambúrguer: só em telas pequenas na vertical */}
          {!isDashboard && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  aria-label="Abrir menu de navegação"
                  className="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-[10px] border border-[#DFE6F2] bg-[#FFFFFF] text-[#0F1D3A] hover:bg-[#F5F8FD] focus:outline-none focus:ring-2 focus:ring-[#005EFF]/30 landscape:hidden md:hidden"
                >
                  <Menu className="h-4 w-4" />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent
                align="start"
                className="w-56 landscape:hidden md:hidden"
              >
                {visibleNavLinks.map((link) => (
                  <DropdownMenuItem
                    key={link.href}
                    asChild
                  >
                    <Link
                      href={link.href}
                      onClick={(event) => handleAnchorClick(event, link.href)}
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
                        href="/entrar?modo=entrar"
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
              {visibleNavLinks.map((link) => (
                <Link
                  key={link.href}
                  href={link.href}
                  onClick={(event) => handleAnchorClick(event, link.href)}
                  className="text-xs font-medium text-[#51607A] transition-colors hover:text-[#005EFF] md:text-sm"
                >
                  {link.label}
                </Link>
              ))}
            </nav>
          )}
        </div>

        <div className="flex items-center gap-2.5">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={toggleTheme}
            title={isDark ? "Mudar para tema claro" : "Mudar para tema escuro"}
            aria-label={isDark ? "Mudar para tema claro" : "Mudar para tema escuro"}
            aria-pressed={isDark}
            className="h-9 w-9 shrink-0 rounded-[10px] p-0"
          >
            {isDark ? <Sun className="h-4 w-4 text-amber-400" /> : <Moon className="h-4 w-4 text-[#51607A]" />}
          </Button>

          {user ? (
            <>
              {hasProfessionalAccess && (
                <Button
                  type="button"
                  variant={isDiscreet ? "default" : "outline"}
                  size="sm"
                  onClick={toggleDiscreet}
                  title="Modo Discreto (Alt+D): oculta nomes de pacientes e valores em R$"
                  aria-pressed={isDiscreet}
                  className="h-9 gap-1.5 rounded-[10px] px-3"
                >
                  {isDiscreet ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5 text-[#51607A]" />}
                  <span className="hidden md:inline text-xs">{isDiscreet ? "Discreto ativo" : "Modo Discreto"}</span>
                </Button>
              )}

              {hasProfessionalAccess && isDashboard ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={toggleOpen}
                  className="relative h-9 gap-2 rounded-[10px] px-3.5 text-[#0F1D3A]"
                >
                  <Sparkles className="h-3.5 w-3.5 text-[#005EFF]" />
                  <span className="hidden sm:inline">Assistente</span>
                  <Bell className="h-3.5 w-3.5 text-[#51607A] sm:hidden" />
                  {pendingCount > 0 && (
                    <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-[#005EFF] px-1.5 text-[10px] font-semibold text-[#FFFFFF]">
                      {pendingCount > 99 ? "99+" : pendingCount}
                    </span>
                  )}
                </Button>
              ) : (
                <Button
                  asChild
                  size="sm"
                  className={
                    hasProfessionalAccess
                      ? "hidden h-9 px-4 landscape:inline-flex md:inline-flex"
                      : "inline-flex h-9 px-3 sm:px-4"
                  }
                >
                  <Link href={hasProfessionalAccess ? "/painel" : "/consultas"}>
                    <CalendarDays className="h-3.5 w-3.5" />
                    {hasProfessionalAccess ? (
                      "Abrir Agenda"
                    ) : (
                      <>
                        <span className="hidden sm:inline">Minhas Consultas</span>
                        <span className="sm:hidden">Consultas</span>
                      </>
                    )}
                  </Link>
                </Button>
              )}

              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button
                    type="button"
                    aria-label="Menu do usuário"
                    className="flex h-9 items-center gap-2 rounded-[10px] border border-[#DFE6F2] bg-[#FFFFFF] pl-1.5 pr-1.5 sm:pr-3 transition-colors hover:border-[#C2D1E8] hover:bg-[#F5F8FD] focus:outline-none focus:ring-2 focus:ring-[#005EFF]/30 cursor-pointer"
                  >
                    <span className="flex h-6.5 w-6.5 shrink-0 items-center justify-center overflow-hidden rounded-full bg-[#001B5E] text-[11px] font-semibold text-[#FFFFFF]">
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
                    <span className="hidden max-w-34 truncate text-xs font-medium text-[#0F1D3A] md:inline">{user.name || user.email}</span>
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent
                  align="end"
                  className="w-56"
                >
                  <DropdownMenuLabel className="font-normal">
                    <div className="flex flex-col space-y-0.5">
                      <p className="text-sm font-semibold text-[#0F1D3A]">{user.name || (hasProfessionalAccess ? "Profissional" : "Paciente")}</p>
                      <p className="truncate text-xs text-[#51607A]">{user.email}</p>
                    </div>
                  </DropdownMenuLabel>
                  <DropdownMenuSeparator />
                  {hasProfessionalAccess && (
                    <>
                      <DropdownMenuItem asChild>
                        <Link
                          href="/painel"
                          className="w-full"
                        >
                          <CalendarDays className="h-4 w-4 text-[#51607A]" />
                          Minha Agenda
                        </Link>
                      </DropdownMenuItem>
                      <DropdownMenuItem asChild>
                        <Link
                          href="/pacientes"
                          className="w-full"
                        >
                          <Users className="h-4 w-4 text-[#51607A]" />
                          Pacientes
                        </Link>
                      </DropdownMenuItem>
                    </>
                  )}
                  <DropdownMenuItem asChild>
                    <Link
                      href="/perfil"
                      className="w-full"
                    >
                      <User className="h-4 w-4 text-[#51607A]" />
                      Meu Perfil
                    </Link>
                  </DropdownMenuItem>
                  {isAdmin && (
                    <DropdownMenuItem asChild>
                      <Link
                        href="/admin"
                        className="w-full font-semibold text-[#005EFF] focus:bg-[#EBF3FF] focus:text-[#004AD4]"
                      >
                        <ShieldCheck className="h-4 w-4 text-[#005EFF]" />
                        Painel Admin
                      </Link>
                    </DropdownMenuItem>
                  )}
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    onClick={async () => {
                      // Wipe the shared service-worker caches before the session ends, so a
                      // shared computer never shows the previous account's shell.
                      try {
                        const registration = await navigator.serviceWorker?.getRegistration();
                        registration?.active?.postMessage("psiquia:clear-caches");
                        await caches?.keys?.().then((keys) => Promise.all(keys.map((key) => caches.delete(key))));
                      } catch {
                        // CacheStorage is unavailable in some private modes; logout must still proceed.
                      }
                      await signOutAction();
                    }}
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
                <Link href="/entrar?modo=entrar">Entrar</Link>
              </Button>
              <Button
                asChild
                size="sm"
                className="h-9 px-4"
              >
                <Link href="/entrar?modo=cadastro">Criar conta</Link>
              </Button>
            </>
          )}
        </div>
      </div>
    </header>
  );
}
