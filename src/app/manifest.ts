import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Psiquia — Cuidado Psicológico & Agenda Clínica",
    short_name: "Psiquia",
    description: "Encontre psicólogos verificados com CRP ou organize sua rotina clínica com agenda inteligente, prontuário criptografado e Copiloto IA.",
    start_url: "/painel",
    display: "standalone",
    background_color: "#F5F8FD",
    theme_color: "#005EFF",
    lang: "pt-BR",
    orientation: "portrait-primary",
    icons: [
      {
        src: "/icons/icon-192.svg",
        sizes: "192x192",
        type: "image/svg+xml",
        purpose: "any",
      },
      {
        src: "/icons/icon-512.svg",
        sizes: "512x512",
        type: "image/svg+xml",
        purpose: "maskable",
      },
    ],
  };
}
