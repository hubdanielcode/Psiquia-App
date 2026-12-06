import { notFound } from "next/navigation";
import { getPublicBookingPageData } from "@/actions/booking";
import { PublicBookingClient } from "@/components/booking/public-booking-client";

export const dynamic = "force-dynamic";

interface PublicBookingPageProps {
  params: Promise<{ slug: string }>;
}

export default async function PublicBookingPage({ params }: PublicBookingPageProps) {
  const { slug } = await params;
  const data = await getPublicBookingPageData(slug);

  if (!data) {
    notFound();
  }

  return <PublicBookingClient data={data} />;
}
