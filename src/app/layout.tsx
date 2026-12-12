import type { Metadata, Viewport } from "next";
import { Toaster } from "sonner";
import { MotionProvider } from "@/components/motion/motion-primitives";
import { CookieConsentProvider } from "@/components/legal/cookie-consent-provider";
import { PrivacyModeProvider } from "@/components/layout/privacy-mode-context";
import { PwaRegister } from "@/components/pwa/pwa-register";
import "./globals.css";

export const viewport: Viewport = {
  themeColor: "#7A00AA",
};

export const metadata: Metadata = {
  title: "Psiquia — Agenda Inteligente com Assistente Virtual",
  description: "Organize seus atendimentos semanais, receba lembretes de sessões e nunca esqueça de cobrar seus pacientes com o psiquia.",
  manifest: "/manifest.webmanifest",
  icons: ["/icons/agenda-icon.png"],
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
          href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700&display=swap"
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
                color: "#1E1B29",
                border: "1px solid #E4E2EE",
                boxShadow: "0 6px 18px -4px rgba(20, 16, 31, 0.08), 0 2px 6px -2px rgba(20, 16, 31, 0.04)",
              },
            }}
          />
        </MotionProvider>
      </body>
    </html>
  );
}
