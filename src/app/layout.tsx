import type { Metadata, Viewport } from "next";
import { Plus_Jakarta_Sans } from "next/font/google";
import { Toaster } from "sonner";

const plusJakartaSans = Plus_Jakarta_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800"],
  variable: "--font-plus-jakarta",
  display: "swap",
});
import { MotionProvider } from "@/components/motion/motion-primitives";
import { CookieConsentProvider } from "@/components/legal/cookie-consent-provider";
import { PrivacyModeProvider } from "@/components/layout/privacy-mode-context";
import { PwaRegister } from "@/components/pwa/pwa-register";
import { PwaInstallBanner } from "@/components/pwa/pwa-install-banner";
import "./globals.css";

export const viewport: Viewport = {
  themeColor: "#005EFF",
  viewportFit: "cover",
};

export const metadata: Metadata = {
  title: "Psiquia — Psicólogos Verificados e Agenda Clínica Acolhedora",
  description: "Encontre psicólogos com CRP verificado e agende sua sessão online ou presencial, ou organize seu consultório com calma e clareza no Psiquia.",
  manifest: "/manifest.webmanifest",
  icons: {
    icon: [
      { url: "/icons/icon-192.png", type: "image/png", sizes: "192x192" },
      { url: "/icons/icon-512.png", type: "image/png", sizes: "512x512" },
      { url: "/icons/icon-192.svg", type: "image/svg+xml" },
    ],
    shortcut: "/icons/icon-192.png",
    apple: [{ url: "/icons/apple-touch-icon.png", sizes: "180x180", type: "image/png" }],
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
      className={plusJakartaSans.variable}
    >
      <body className="min-h-screen bg-(--surface-canvas) text-(--text) font-sans">
        <MotionProvider>
          <PrivacyModeProvider>
            <CookieConsentProvider>
              <PwaRegister />
              <PwaInstallBanner />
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
