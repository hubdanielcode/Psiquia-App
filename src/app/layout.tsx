import type { Metadata, Viewport } from "next";
import { Toaster } from "sonner";
import { MotionProvider } from "@/components/motion/motion-primitives";
import { CookieConsentProvider } from "@/components/legal/cookie-consent-provider";
import { PrivacyModeProvider } from "@/components/layout/privacy-mode-context";
import { PwaRegister } from "@/components/pwa/pwa-register";
import "./globals.css";

export const viewport: Viewport = {
  themeColor: "#005EFF",
};

export const metadata: Metadata = {
  title: "Psiquia — Psicólogos Verificados e Agenda Clínica Acolhedora",
  description: "Encontre psicólogos com CRP verificado e agende sua sessão online ou presencial, ou organize seu consultório com calma e clareza no Psiquia.",
  manifest: "/manifest.webmanifest",
  icons: {
    icon: [
      { url: "/icons/psiquia-icon.png", type: "image/png", sizes: "192x192" },
      { url: "/icons/icon-192.svg", type: "image/svg+xml" },
    ],
    shortcut: "/icons/psiquia-icon.png",
    apple: "/icons/psiquia-icon.png",
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "Psiquia",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="pt-BR"
      data-scroll-behavior="smooth"
    >
      <head>
        <link
          rel="preconnect"
          href="https://fonts.googleapis.com"
        />
        <link
          rel="preconnect"
          href="https://fonts.gstatic.com"
          crossOrigin=""
        />
        <link
          href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap"
          rel="stylesheet"
        />
      </head>
      <body className="min-h-screen bg-var(--surface-canvas) text-var(--text) font-sans">
        <MotionProvider>
          <PrivacyModeProvider>
            <CookieConsentProvider>
              <PwaRegister />
              {children}
            </CookieConsentProvider>
          </PrivacyModeProvider>
          <Toaster
            position="top-right"
            toastOptions={{
              style: {
                background: "#FFFFFF",
                color: "#0F1D3A",
                border: "1px solid #DFE6F2",
                boxShadow: "0 6px 18px -4px rgba(0, 27, 94, 0.08), 0 2px 6px -2px rgba(0, 27, 94, 0.04)",
              },
            }}
          />
        </MotionProvider>
      </body>
    </html>
  );
}
