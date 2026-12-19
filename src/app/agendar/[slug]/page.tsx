import { cache } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { after } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { getPublicBookingPageData, recordPublicProfileView } from "@/actions/booking";
import { getPublicReviewsByBookingSlug } from "@/actions/reviews";
import { PublicBookingClient } from "@/components/booking/public-booking-client";
import { buildProfessionalJsonLd, formatLocationLabel, normalizeAcquisitionSource, serializeJsonLd } from "@/lib/directory-utils";
import { getAppBaseUrl } from "@/lib/stripe";

export const dynamic = "force-dynamic";

const getCachedPublicBookingPageData = cache((slug: string) => getPublicBookingPageData(slug));

interface PublicBookingPageProps {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ origem?: string; src?: string; pagamento?: string; payment?: string }>;
}

export async function generateMetadata({ params }: PublicBookingPageProps): Promise<Metadata> {
  const { slug } = await params;
  const data = await getCachedPublicBookingPageData(slug);

  if (!data) {
    return {
      title: "Agenda não encontrada | Psiquia",
      robots: { index: false, follow: false },
    };
  }

  const registryPart = data.professionalRegistry ? ` (${data.professionalRegistry})` : "";
  const locationPart = formatLocationLabel(data.city, data.state, data.modality);
  const specialtiesPart = data.specialties.length > 0 ? ` • ${data.specialties.slice(0, 3).join(", ")}` : "";

  const title = `${data.displayName}${registryPart} — Agendar Sessão | Psiquia`;
  const description =
    data.bookingDescription?.trim() || `Agende sua sessão com ${data.displayName}${registryPart}. ${locationPart}${specialtiesPart}.`;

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

export default async function PublicBookingPage({ params, searchParams }: PublicBookingPageProps) {
  const [{ slug }, sp, session] = await Promise.all([params, searchParams, auth()]);
  const [data, bookingUser, reviewsSummary] = await Promise.all([
    getCachedPublicBookingPageData(slug),
    session?.user?.id
      ? prisma.user.findUnique({
          where: { id: session.user.id },
          select: { name: true, email: true },
        })
      : Promise.resolve(null),
    getPublicReviewsByBookingSlug(slug),
  ]);

  if (!data) {
    notFound();
  }

  const rawSource = sp.origem ?? sp.src;
  const acquisitionSource = normalizeAcquisitionSource(rawSource, "DIRECT_LINK");
  const rawPayment = sp.pagamento ?? sp.payment;
  const paymentStatus =
    rawPayment === "sucesso" || rawPayment === "success"
      ? "success"
      : rawPayment === "cancelado" || rawPayment === "cancelled"
        ? "cancelled"
        : null;
  after(() => recordPublicProfileView(data.slug));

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
      <PublicBookingClient
        data={data}
        reviewsSummary={reviewsSummary}
        acquisitionSource={acquisitionSource}
        authenticatedUser={bookingUser ? { name: bookingUser.name, email: bookingUser.email } : null}
        srcParam={rawSource ?? null}
        paymentStatus={paymentStatus}
      />
    </>
  );
}
