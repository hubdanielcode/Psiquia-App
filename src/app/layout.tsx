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
import { ThemeProvider } from "@/components/layout/theme-context";
import { PwaRegister } from "@/components/pwa/pwa-register";
import { PwaInstallBanner } from "@/components/pwa/pwa-install-banner";
import "./globals.css";

export const viewport: Viewport = {
  themeColor: "#005EFF",
  viewportFit: "cover",
};

export const metadata: Metadata = {
  title: "Psiquia — Psicólogos Verificados e Agenda Clínica Acolhedora",
  description:
    "Encontre psicólogos com CRP verificado e agende sua sessão online ou presencial, ou organize seu consultório com calma e clareza no Psiquia.",
  manifest: "/manifest.webmanifest",
  icons: {
    icon: [
      { url: "/images/icons/icon-192.png", type: "image/png", sizes: "192x192" },
      { url: "/images/icons/icon-512.png", type: "image/png", sizes: "512x512" },
      { url: "/images/icons/icon-192.svg", type: "image/svg+xml" },
    ],
    shortcut: "/images/icons/icon-192.png",
    apple: [{ url: "/images/icons/apple-touch-icon.png", sizes: "180x180", type: "image/png" }],
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "Psiquia",
  },
};

const THEME_INIT_SCRIPT = `(function(){try{var k="psiquia_theme";var s=window.localStorage.getItem(k);var d=s==="dark"||(s!=="light"&&window.matchMedia&&window.matchMedia("(prefers-color-scheme: dark)").matches);var r=document.documentElement;if(d){r.classList.add("dark");r.dataset.theme="dark";r.style.colorScheme="dark";}else{r.classList.remove("dark");r.dataset.theme="light";r.style.colorScheme="light";}}catch(e){}})();`;

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="pt-BR"
      data-scroll-behavior="smooth"
      suppressHydrationWarning
      className={plusJakartaSans.variable}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body className="min-h-screen bg-(--surface-canvas) text-(--text) font-sans transition-colors duration-200">
        <ThemeProvider>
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
                  background: "var(--surface)",
                  color: "var(--text)",
                  border: "1px solid var(--border)",
                  boxShadow: "var(--shadow-md)",
                },
              }}
            />
          </MotionProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
