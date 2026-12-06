import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { isProSubscription } from "@/lib/billing";
import {
  buildGoogleCalendarAuthUrl,
  createSignedOAuthState,
  isGoogleCalendarOAuthConfigured,
} from "@/lib/google-calendar";
import { getAppBaseUrl } from "@/lib/stripe";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const baseUrl = getAppBaseUrl();
  const session = await auth();
  const userId = session?.user?.id;

  if (!userId) {
    return NextResponse.redirect(`${baseUrl}/auth?mode=signin`);
  }

  if (!isGoogleCalendarOAuthConfigured()) {
    return NextResponse.redirect(`${baseUrl}/integrations?google=unconfigured`);
  }

  const subscription = await prisma.subscription.findUnique({
    where: { userId },
  });
  if (!isProSubscription(subscription)) {
    return NextResponse.redirect(`${baseUrl}/integrations?google=pro_required`);
  }

  const state = createSignedOAuthState(userId);
  const authUrl = buildGoogleCalendarAuthUrl(state);
  return NextResponse.redirect(authUrl);
}
