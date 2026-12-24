"use client";

import * as React from "react";
import { Download, Share, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useCookieConsent } from "@/components/legal/cookie-consent-provider";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
}

const DISMISS_STORAGE_KEY = "psiquia_pwa_install_dismissed_at";
const DISMISS_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

function isDismissedRecently(): boolean {
  try {
    const raw = window.localStorage.getItem(DISMISS_STORAGE_KEY);
    if (!raw) return false;
    const timestamp = Number(raw);
    return Number.isFinite(timestamp) && Date.now() - timestamp < DISMISS_TTL_MS;
  } catch {
    return false;
  }
}

function isRunningStandalone(): boolean {
  if (typeof window === "undefined") return false;
  const mediaStandalone = window.matchMedia?.("(display-mode: standalone)").matches ?? false;
  const iosStandalone = (window.navigator as Navigator & { standalone?: boolean }).standalone === true;
  return mediaStandalone || iosStandalone;
}

function isIosSafari(): boolean {
  if (typeof window === "undefined") return false;
  const ua = window.navigator.userAgent;
  const isIos = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const isOtherIosBrowser = /CriOS|FxiOS|EdgiOS|OPiOS/.test(ua);
  return isIos && !isOtherIosBrowser;
}

export function PwaInstallBanner() {
  const { consent } = useCookieConsent();
  const [deferredPrompt, setDeferredPrompt] = React.useState<BeforeInstallPromptEvent | null>(null);
  const [showIosTip, setShowIosTip] = React.useState(false);
  const [dismissed, setDismissed] = React.useState(true);
  const [installing, setInstalling] = React.useState(false);

  React.useEffect(() => {
    if (typeof window === "undefined") return;
    if (isRunningStandalone() || isDismissedRecently()) {
      setDismissed(true);
      return;
    }

    setDismissed(false);

    if (isIosSafari()) {
      setShowIosTip(true);
    }

    const handleBeforeInstallPrompt = (event: Event) => {
      event.preventDefault();
      setDeferredPrompt(event as BeforeInstallPromptEvent);
      setShowIosTip(false);
    };

    const handleAppInstalled = () => {
      setDeferredPrompt(null);
      setShowIosTip(false);
      setDismissed(true);
    };

    window.addEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
    window.addEventListener("appinstalled", handleAppInstalled);

    return () => {
      window.removeEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
      window.removeEventListener("appinstalled", handleAppInstalled);
    };
  }, []);

  const handleDismiss = React.useCallback(() => {
    setDismissed(true);
    setDeferredPrompt(null);
    setShowIosTip(false);
    try {
      window.localStorage.setItem(DISMISS_STORAGE_KEY, String(Date.now()));
    } catch {
      // ignore storage errors
    }
  }, []);

  const handleInstall = React.useCallback(async () => {
    if (!deferredPrompt) return;
    setInstalling(true);
    try {
      await deferredPrompt.prompt();
      const choice = await deferredPrompt.userChoice;
      if (choice.outcome === "accepted") {
        setDeferredPrompt(null);
        setDismissed(true);
      } else {
        handleDismiss();
      }
    } finally {
      setInstalling(false);
    }
  }, [deferredPrompt, handleDismiss]);

  // Wait until the cookie banner has been resolved so bottom banners never overlap
  if (!consent || dismissed || (!deferredPrompt && !showIosTip)) {
    return null;
  }

  return (
    <aside
      aria-label="Instalar aplicativo Psiquia"
      className="fixed inset-x-3 bottom-3 z-40 mx-auto max-w-md pb-[env(safe-area-inset-bottom)] sm:left-auto sm:right-4 sm:mx-0"
    >
      <div className="flex items-start gap-3 rounded-2xl border border-[#DFE6F2] bg-white/95 p-3.5 shadow-[0_14px_34px_-10px_rgba(0,27,94,0.18)] backdrop-blur-md">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/images/icons/icon-192.png"
          alt="Ícone do Psiquia"
          width={44}
          height={44}
          className="h-11 w-11 shrink-0 rounded-xl shadow-xs"
        />

        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <p className="text-sm font-semibold text-[#0F1D3A]">Instalar app Psiquia</p>
            <button
              type="button"
              onClick={handleDismiss}
              aria-label="Fechar aviso de instalação"
              className="-mr-1 -mt-1 flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-lg text-[#51607A] transition-colors hover:bg-[#F5F8FD] hover:text-[#0F1D3A]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {deferredPrompt ? (
            <>
              <p className="mt-0.5 text-xs leading-relaxed text-[#51607A]">
                Abra em tela cheia direto da tela inicial do seu celular, sem precisar da loja.
              </p>
              <div className="mt-2.5 flex items-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  onClick={handleInstall}
                  disabled={installing}
                  className="h-8 gap-1.5 rounded-lg px-3 text-xs"
                >
                  <Download className="h-3.5 w-3.5" />
                  {installing ? "Instalando..." : "Instalar agora"}
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={handleDismiss}
                  className="h-8 rounded-lg px-2.5 text-xs text-[#51607A]"
                >
                  Agora não
                </Button>
              </div>
            </>
          ) : (
            <p className="mt-0.5 text-xs leading-relaxed text-[#51607A]">
              No Safari, toque em{" "}
              <span className="inline-flex items-center gap-0.5 font-semibold text-[#0F1D3A]">
                <Share className="inline h-3.5 w-3.5 text-[#005EFF]" /> Compartilhar
              </span>{" "}
              e depois em <span className="font-semibold text-[#0F1D3A]">&ldquo;Adicionar à Tela de Início&rdquo;</span>.
            </p>
          )}
        </div>
      </div>
    </aside>
  );
}
