import type { Metadata } from "next";
import { notFound } from "next/navigation";
import {
  getPublicBookingPageData,
  recordPublicProfileView,
} from "@/actions/booking";
import { PublicBookingClient } from "@/components/booking/public-booking-client";
import {
  buildProfessionalJsonLd,
  formatLocationLabel,
  normalizeAcquisitionSource,
  serializeJsonLd,
} from "@/lib/directory-utils";
import { getAppBaseUrl } from "@/lib/stripe";

export const dynamic = "force-dynamic";

interface PublicBookingPageProps {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ src?: string }>;
}

export async function generateMetadata({
  params,
}: PublicBookingPageProps): Promise<Metadata> {
  const { slug } = await params;
  const data = await getPublicBookingPageData(slug);

  if (!data) {
    return {
      title: "Agenda não encontrada | Marcaí",
      robots: { index: false, follow: false },
    };
  }

  const registryPart = data.professionalRegistry
    ? ` (${data.professionalRegistry})`
    : "";
  const locationPart = formatLocationLabel(data.city, data.state, data.modality);
  const specialtiesPart =
    data.specialties.length > 0
      ? ` • ${data.specialties.slice(0, 3).join(", ")}`
      : "";

  const title = `${data.displayName}${registryPart} — Agendar Sessão | Marcaí`;
  const description =
    data.bookingDescription?.trim() ||
    `Agende sua sessão com ${data.displayName}${registryPart}. ${locationPart}${specialtiesPart}.`;

  const canonicalUrl = `${getAppBaseUrl()}/agendar/${data.slug}`;

  return {
    title,
    description,
    alternates: {
      canonical: canonicalUrl,
    },
    openGraph: {
      title,
      description,
      url: canonicalUrl,
      type: "profile",
    },
  };
}

export default async function PublicBookingPage({
  params,
  searchParams,
}: PublicBookingPageProps) {
  const [{ slug }, sp] = await Promise.all([params, searchParams]);
  const data = await getPublicBookingPageData(slug);

  if (!data) {
    notFound();
  }

  const acquisitionSource = normalizeAcquisitionSource(sp.src, "DIRECT_LINK");
  await recordPublicProfileView(data.slug);

  const jsonLd = buildProfessionalJsonLd({
    displayName: data.displayName,
    professionalTitle: data.professionalTitle,
    professionalRegistry: data.professionalRegistry,
    description: data.bookingDescription,
    url: `${getAppBaseUrl()}/agendar/${data.slug}`,
    city: data.city,
    state: data.state,
    modality: data.modality,
    priceCents: data.defaultBookingPriceCents,
    specialties: data.specialties,
  });

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(jsonLd) }}
      />
      <PublicBookingClient data={data} acquisitionSource={acquisitionSource} />
    </>
  );
}
