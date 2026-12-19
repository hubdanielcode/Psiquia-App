import type { MetadataRoute } from "next";
import { getAppBaseUrl } from "@/lib/stripe";

/**
 * Robots policy for the Psiquia marketplace.
 *
 * Authenticated and transactional areas are disallowed so search engines never
 * index patient or clinical surfaces. The sitemap is advertised for the public
 * marketing pages and the psychologist directory.
 *
 * @returns The `robots.txt` route payload.
 */
export default function robots(): MetadataRoute.Robots {
  const baseUrl = getAppBaseUrl().replace(/\/+$/, "");

  const privatePaths = [
    "/painel",
    "/pacientes",
    "/consultas",
    "/fiscal",
    "/integracoes",
    "/divulgacao",
    "/perfil",
    "/admin",
    "/validar",
    "/ativar-psicologo",
    "/api/",
  ];

  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        disallow: privatePaths,
      },
    ],
    sitemap: `${baseUrl}/sitemap.xml`,
    host: baseUrl,
  };
}
