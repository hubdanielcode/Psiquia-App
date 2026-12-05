import type { Metadata } from "next";
import { Plus_Jakarta_Sans } from "next/font/google";
import { Toaster } from "sonner";
import "./globals.css";

const plusJakartaSans = Plus_Jakarta_Sans({
  subsets: ["latin"],
  variable: "--font-plus-jakarta",
  display: "swap",
  weight: ["400", "500", "600", "700", "800"],
});

export const metadata: Metadata = {
  title: "Marcaí — Agenda Inteligente com Assistente Virtual",
  description:
    "Organize seus atendimentos semanais, receba lembretes de sessões e nunca esqueça de cobrar seus pacientes com o Marcaí.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="pt-BR" data-scroll-behavior="smooth" className={plusJakartaSans.variable}>
      <body className="min-h-screen bg-[#FFFFFF] text-[#282828] font-sans">
        {children}
        <Toaster
          position="top-right"
          toastOptions={{
            style: {
              background: "#FFFFFF",
              color: "#282828",
              border: "1px solid #E5E5E5",
            },
          }}
        />
      </body>
    </html>
  );
}
