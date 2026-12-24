import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "Psiquia — Cuidado Psicológico & Agenda Clínica",
    short_name: "Psiquia",
    description:
      "Encontre psicólogos verificados com CRP ou organize sua rotina clínica com agenda inteligente, prontuário criptografado e Copiloto IA.",
    // "/" routes by role: patients land on /consultas, professionals on /painel.
    // Pinning "/painel" sent every patient who installed the PWA into a redirect.
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#F5F8FD",
    theme_color: "#005EFF",
    lang: "pt-BR",
    orientation: "portrait-primary",
    categories: ["medical", "health", "productivity"],
    icons: [
      {
        src: "/images/icons/icon-192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/images/icons/icon-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/images/icons/icon-maskable-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
      {
        src: "/images/icons/icon-192.svg",
        sizes: "192x192",
        type: "image/svg+xml",
        purpose: "any",
      },
    ],
    shortcuts: [
      {
        name: "Minha Agenda",
        short_name: "Agenda",
        description: "Abrir sua agenda clínica semanal",
        url: "/painel",
        icons: [{ src: "/images/icons/icon-192.png", sizes: "192x192", type: "image/png" }],
      },
      {
        name: "Pacientes",
        short_name: "Pacientes",
        description: "Acessar cadastro de pacientes e prontuários",
        url: "/pacientes",
        icons: [{ src: "/images/icons/icon-192.png", sizes: "192x192", type: "image/png" }],
      },
      {
        name: "Minhas Consultas",
        short_name: "Consultas",
        description: "Ver suas consultas agendadas",
        url: "/consultas",
        icons: [{ src: "/images/icons/icon-192.png", sizes: "192x192", type: "image/png" }],
      },
    ],
  };
}
