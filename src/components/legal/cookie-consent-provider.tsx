"use client";

import * as React from "react";
import Link from "next/link";
import { ChevronDown, Cookie, ShieldCheck } from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { MOTION_EASE_OUT } from "@/components/motion/motion-primitives";
import { LEGAL_COOKIES } from "@/shared/content/legal";
import {
  COOKIE_CONSENT_COOKIE_NAME,
  COOKIE_CONSENT_STORAGE_KEY,
  buildConsentDocumentCookie,
  createAcceptAllConsent,
  createCustomConsent,
  createRejectNonEssentialConsent,
  parseCookieConsent,
  serializeCookieConsent,
  type CookieConsentPreferences,
} from "@/shared/privacy/cookie-consent";

interface CookieConsentContextValue {
  consent: CookieConsentPreferences | null;
  openSettings: () => void;
}

const CookieConsentContext = React.createContext<CookieConsentContextValue | null>(null);

/**
 * Reads LGPD cookie consent preferences and the settings modal trigger from {@link CookieConsentProvider}.
 *
 * @returns Current {@link CookieConsentPreferences} (or `null` before selection) and `openSettings`.
 * @throws {Error} When called outside of `CookieConsentProvider`.
 */
export function useCookieConsent() {
  const ctx = React.useContext(CookieConsentContext);
  if (!ctx) {
    throw new Error("useCookieConsent must be used within CookieConsentProvider");
  }
  return ctx;
}

function readStoredConsent(): CookieConsentPreferences | null {
  if (typeof window === "undefined") return null;

  try {
    const fromStorage = parseCookieConsent(window.localStorage.getItem(COOKIE_CONSENT_STORAGE_KEY));
    if (fromStorage) return fromStorage;
  } catch {
    // localStorage may be unavailable in restricted contexts
  }

  try {
    const prefix = `${COOKIE_CONSENT_COOKIE_NAME}=`;
    const cookiePart = document.cookie
      .split(";")
      .map((c) => c.trim())
      .find((c) => c.startsWith(prefix));
    if (cookiePart) {
      return parseCookieConsent(decodeURIComponent(cookiePart.slice(prefix.length)));
    }
  } catch {
    // ignore malformed cookie
  }

  return null;
}

function persistConsent(next: CookieConsentPreferences): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(COOKIE_CONSENT_STORAGE_KEY, serializeCookieConsent(next));
  } catch {
    // ignore storage quota errors
  }
  try {
    document.cookie = buildConsentDocumentCookie(next);
  } catch {
    // ignore cookie errors
  }
}

export function CookieConsentProvider({ children }: { children: React.ReactNode }) {
  const prefersReduced = useReducedMotion();
  const [hydrated, setHydrated] = React.useState(false);
  const [consent, setConsent] = React.useState<CookieConsentPreferences | null>(null);
  const [settingsOpen, setSettingsOpen] = React.useState(false);
  const [showDetails, setShowDetails] = React.useState(false);

  // Draft switches inside Cookie Settings dialog
  const [draftPreferences, setDraftPreferences] = React.useState(false);
  const [draftAnalytics, setDraftAnalytics] = React.useState(false);

  React.useEffect(() => {
    const stored = readStoredConsent();
    setConsent(stored);
    if (stored) {
      setDraftPreferences(stored.preferences);
      setDraftAnalytics(stored.analytics);
    }
    setHydrated(true);
  }, []);

  const openSettings = React.useCallback(() => {
    setDraftPreferences(consent?.preferences ?? false);
    setDraftAnalytics(consent?.analytics ?? false);
    setSettingsOpen(true);
  }, [consent]);

  const applyConsent = React.useCallback((next: CookieConsentPreferences, feedback?: string) => {
    persistConsent(next);
    setConsent(next);
    setDraftPreferences(next.preferences);
    setDraftAnalytics(next.analytics);
    setSettingsOpen(false);
    if (feedback) {
      toast.success(feedback);
    }
  }, []);

  const handleAcceptAll = React.useCallback(() => {
    applyConsent(createAcceptAllConsent(), "Preferências salvas: todos os cookies foram aceitos.");
  }, [applyConsent]);

  const handleRejectNonEssential = React.useCallback(() => {
    applyConsent(createRejectNonEssentialConsent(), "Preferências salvas: apenas cookies essenciais estão ativos.");
  }, [applyConsent]);

  const handleSaveCustom = React.useCallback(() => {
    applyConsent(
      createCustomConsent({
        preferences: draftPreferences,
        analytics: draftAnalytics,
      }),
      "Suas configurações de cookies foram salvas.",
    );
  }, [applyConsent, draftPreferences, draftAnalytics]);

  const showBanner = hydrated && consent === null && !settingsOpen;

  const ctxValue = React.useMemo(() => ({ consent, openSettings }), [consent, openSettings]);

  return (
    <CookieConsentContext.Provider value={ctxValue}>
      {children}

      {/* Bottom Cookie Consent Bar */}
      <AnimatePresence>
        {showBanner && (
          <motion.aside
            role="region"
            aria-label="Aviso e consentimento de cookies"
            initial={{ opacity: 0, y: prefersReduced ? 0 : 20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: prefersReduced ? 0 : 16 }}
            transition={{ duration: 0.22, ease: MOTION_EASE_OUT }}
            className="fixed inset-x-0 bottom-0 z-50 border-t border-[#DFE6F2] bg-[#FFFFFF]/96 shadow-var(--shadow-lg) backdrop-blur-xl"
          >
            <div className="mx-auto flex max-w-7xl flex-col gap-4 px-4 py-4 sm:px-6 lg:flex-row lg:items-center lg:justify-between lg:px-8">
              <div className="flex items-start gap-3">
                <div className="mt-0.5 hidden h-8 w-8 shrink-0 items-center justify-center rounded-[10px] border border-[#DFE6F2] bg-[#F5F8FD] text-[#51607A] sm:flex">
                  <Cookie className="h-4 w-4" />
                </div>
                <p className="max-w-3xl text-xs leading-relaxed text-[#0F1D3A]/85 sm:text-[13px]">
                  Usamos cookies essenciais para manter sua agenda segura e cookies opcionais para melhorar sua experiência. Você pode aceitar todos,
                  rejeitar os não essenciais ou personalizar suas preferências. Saiba mais em nossa{" "}
                  <Link
                    href="/privacidade"
                    className="font-semibold text-[#005EFF] underline-offset-2 hover:underline"
                  >
                    Política de Privacidade
                  </Link>
                  .
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 sm:justify-end lg:shrink-0">
                <button
                  type="button"
                  onClick={openSettings}
                  className="px-2.5 py-2 text-xs font-medium text-[#51607A] underline underline-offset-4 transition-colors hover:text-[#0F1D3A] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#005EFF]/35 rounded-lg cursor-pointer"
                >
                  Configurar cookies
                </button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleRejectNonEssential}
                  className="h-9 px-3.5"
                >
                  Rejeitar não essenciais
                </Button>
                <Button
                  type="button"
                  size="sm"
                  onClick={handleAcceptAll}
                  className="h-9 px-4"
                >
                  Aceitar todos
                </Button>
              </div>
            </div>
          </motion.aside>
        )}
      </AnimatePresence>

      {/* Cookie Settings Modal */}
      <Dialog
        open={settingsOpen}
        onOpenChange={setSettingsOpen}
      >
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <div className="mb-1 flex items-center gap-2">
              <div className="flex h-8 w-8 items-center justify-center rounded-[10px] border border-[#99F6E4] bg-[#ECFDFB] text-[#0F766E]">
                <ShieldCheck className="h-4 w-4" />
              </div>
              <DialogTitle>Configurações de Cookies</DialogTitle>
            </div>
            <DialogDescription>
              Gerencie suas preferências de privacidade conforme a LGPD. Cookies estritamente necessários não podem ser desativados por garantirem
              autenticação e segurança.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 py-1">
            {/* Strictly Necessary */}
            <div className="rounded-[12px] border border-[#DFE6F2] bg-[#F5F8FD]/70 p-4">
              <div className="flex items-start justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-sm font-semibold text-[#0F1D3A]">Estritamente necessários</p>
                    <Badge
                      variant="teal"
                      className="text-[10px]"
                    >
                      Sempre ativo
                    </Badge>
                  </div>
                  <p className="text-xs leading-relaxed text-[#51607A]">
                    Essenciais para login seguro (Auth.js JWT), proteção contra ataques CSRF e processamento de pagamentos no Stripe.
                  </p>
                </div>
                <Switch
                  checked
                  disabled
                  aria-label="Cookies estritamente necessários sempre ativos"
                />
              </div>

              <button
                type="button"
                onClick={() => setShowDetails((prev) => !prev)}
                aria-expanded={showDetails}
                className="mt-3 inline-flex items-center gap-1 text-[11px] font-semibold text-[#005EFF] hover:underline cursor-pointer"
              >
                <span>{showDetails ? "Ocultar detalhes técnicos" : `Ver ${LEGAL_COOKIES.length} cookies utilizados`}</span>
                <ChevronDown className={`h-3.5 w-3.5 transition-transform duration-150 ${showDetails ? "rotate-180" : ""}`} />
              </button>

              {showDetails && (
                <div className="mt-2.5 space-y-2 border-t border-[#DFE6F2] pt-2.5">
                  {LEGAL_COOKIES.map((cookie) => (
                    <div
                      key={cookie.name}
                      className="rounded-lg border border-[#DFE6F2] bg-[#FFFFFF] p-2.5 text-[11px]"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono font-semibold text-[#0F1D3A]">{cookie.name}</span>
                        <span className="shrink-0 text-[#51607A]">{cookie.provider}</span>
                      </div>
                      <p className="mt-1 text-[#51607A]">{cookie.purpose}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* UI Preferences */}
            <div className="flex items-start justify-between gap-3 rounded-[12px] border border-[#DFE6F2] bg-[#FFFFFF] p-4">
              <div className="space-y-1">
                <p className="text-sm font-semibold text-[#0F1D3A]">Preferências de interface</p>
                <p className="text-xs leading-relaxed text-[#51607A]">
                  Lembra escolhas de exibição no navegador para deixar sua rotina na agenda mais rápida.
                </p>
              </div>
              <Switch
                checked={draftPreferences}
                onCheckedChange={setDraftPreferences}
                aria-label="Ativar cookies de preferências de interface"
              />
            </div>

            {/* Performance & Diagnostics */}
            <div className="flex items-start justify-between gap-3 rounded-[12px] border border-[#DFE6F2] bg-[#FFFFFF] p-4">
              <div className="space-y-1">
                <p className="text-sm font-semibold text-[#0F1D3A]">Desempenho e diagnósticos</p>
                <p className="text-xs leading-relaxed text-[#51607A]">
                  Métricas anônimas de estabilidade e carregamento para melhorar o aplicativo. Nunca usamos cookies de publicidade.
                </p>
              </div>
              <Switch
                checked={draftAnalytics}
                onCheckedChange={setDraftAnalytics}
                aria-label="Ativar cookies de desempenho e diagnósticos"
              />
            </div>

            <p className="pt-1 text-[11px] text-[#51607A]">
              Consulte a lista completa no nosso{" "}
              <Link
                href="/privacidade#cookies"
                onClick={() => setSettingsOpen(false)}
                className="font-medium text-[#005EFF] hover:underline"
              >
                Aviso de Cookies
              </Link>
              .
            </p>
          </div>

          <DialogFooter className="flex-col gap-2 pt-2 sm:flex-row sm:items-center sm:justify-between">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleRejectNonEssential}
              className="h-9"
            >
              Rejeitar não essenciais
            </Button>
            <div className="flex flex-col-reverse gap-2 sm:flex-row">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={handleSaveCustom}
                className="h-9"
              >
                Salvar preferências
              </Button>
              <Button
                type="button"
                size="sm"
                onClick={handleAcceptAll}
                className="h-9"
              >
                Aceitar todos
              </Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </CookieConsentContext.Provider>
  );
}

/**
 * Reusable trigger button to open the Cookie Settings dialog from anywhere
 * (e.g., LegalFooter and the Privacy Policy #cookies section).
 */
export function CookieSettingsButton({
  variant = "link",
  label = "Configurar cookies",
  className,
}: {
  variant?: "link" | "button";
  label?: string;
  className?: string;
}) {
  const { openSettings } = useCookieConsent();

  if (variant === "button") {
    return (
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={openSettings}
        className={className}
      >
        <Cookie className="h-3.5 w-3.5 text-[#51607A]" />
        {label}
      </Button>
    );
  }

  return (
    <button
      type="button"
      onClick={openSettings}
      className={className ?? "transition-colors hover:text-[#0F1D3A] cursor-pointer text-left"}
    >
      {label}
    </button>
  );
}
