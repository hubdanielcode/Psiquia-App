import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Marcaí — Agenda Clínica Inteligente",
    short_name: "Marcaí",
    description:
      "Agenda semanal em UTC-3 com Copiloto IA, Pix Copia e Cola, prontuário criptografado e acesso offline à agenda do dia.",
    start_url: "/dashboard",
    display: "standalone",
    background_color: "#F6F5FA",
    theme_color: "#7A00AA",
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
