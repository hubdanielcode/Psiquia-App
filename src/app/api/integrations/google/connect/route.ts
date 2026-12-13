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
import { logSafeError } from "@/lib/log-safe-error";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Initiates the Google Calendar OAuth 2.0 consent flow for an authenticated Pro clinician.
 *
 * @returns Redirect response to Google's consent URL, or to `/entrar` / `/integracoes` / `/planos` if ineligible.
 */
export async function GET() {
  const baseUrl = getAppBaseUrl();
  const session = await auth();
  const userId = session?.user?.id;

  if (!userId) {
    return NextResponse.redirect(`${baseUrl}/entrar?modo=entrar`);
  }

  if (!isGoogleCalendarOAuthConfigured()) {
    return NextResponse.redirect(`${baseUrl}/integracoes?google=unconfigured`);
  }

  try {
    const subscription = await prisma.subscription.findUnique({
      where: { userId },
    });
    if (!isProSubscription(subscription)) {
      return NextResponse.redirect(`${baseUrl}/integracoes?google=pro_required`);
    }

    const state = createSignedOAuthState(userId);
    const authUrl = buildGoogleCalendarAuthUrl(state);
    return NextResponse.redirect(authUrl);
  } catch (error) {
    logSafeError("integrations/google/connect", error);
    return NextResponse.redirect(`${baseUrl}/integracoes?google=error`);
  }
}
