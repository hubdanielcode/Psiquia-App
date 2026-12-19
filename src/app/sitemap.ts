import type { MetadataRoute } from "next";
import { prisma } from "@/lib/prisma";
import { getAppBaseUrl } from "@/lib/stripe";

export const dynamic = "force-dynamic";
export const revalidate = 3600;

/**
 * Public sitemap for the marketplace.
 *
 * Only marketing and public booking pages are listed. Authenticated areas
 * (`/painel`, `/pacientes`, `/fiscal`, `/admin`, ...) and the patient portal are
 * intentionally excluded: they require a session and must never be indexed.
 *
 * @returns Sitemap entries with absolute URLs and last-modified hints.
 */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const baseUrl = getAppBaseUrl().replace(/\/+$/, "");
  const now = new Date();

  const staticEntries: MetadataRoute.Sitemap = [
    { url: `${baseUrl}/`, lastModified: now, changeFrequency: "weekly", priority: 1 },
    { url: `${baseUrl}/psicologos`, lastModified: now, changeFrequency: "daily", priority: 0.9 },
    { url: `${baseUrl}/planos`, lastModified: now, changeFrequency: "monthly", priority: 0.6 },
    { url: `${baseUrl}/termos`, lastModified: now, changeFrequency: "yearly", priority: 0.2 },
    { url: `${baseUrl}/privacidade`, lastModified: now, changeFrequency: "yearly", priority: 0.2 },
    { url: `${baseUrl}/dpa`, lastModified: now, changeFrequency: "yearly", priority: 0.2 },
    { url: `${baseUrl}/reembolso`, lastModified: now, changeFrequency: "yearly", priority: 0.2 },
  ];

  try {
    const professionals = await prisma.clinicScheduleConfig.findMany({
      where: {
        directoryListed: true,
        bookingEnabled: true,
        bookingSlug: { not: null },
        crpVerificationStatus: "VERIFIED",
      },
      select: { bookingSlug: true, updated_at: true },
      orderBy: { updated_at: "desc" },
      take: 5_000,
    });

    const bookingEntries: MetadataRoute.Sitemap = professionals
      .filter((row): row is { bookingSlug: string; updated_at: Date } => Boolean(row.bookingSlug))
      .map((row) => ({
        url: `${baseUrl}/agendar/${row.bookingSlug}`,
        lastModified: row.updated_at,
        changeFrequency: "weekly",
        priority: 0.8,
      }));

    return [...staticEntries, ...bookingEntries];
  } catch {
    // Never fail the sitemap because of a transient database error.
    return staticEntries;
  }
}
