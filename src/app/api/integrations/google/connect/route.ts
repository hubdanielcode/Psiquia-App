import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/shared/database/prisma";
import { isUltraSubscription } from "@/modules/billing/domain/billing";
import { isAdminEmail } from "@/modules/admin/domain/admin-auth";
import { canAccessProfessionalWorkspace, isAdminAccount } from "@/modules/authentication/domain/professional-access";
import {
  GOOGLE_OAUTH_NONCE_COOKIE,
  buildGoogleCalendarAuthUrl,
  createSignedOAuthState,
  isGoogleCalendarOAuthConfigured,
} from "@/modules/integrations/infrastructure/google-calendar";
import { getAppBaseUrl } from "@/modules/billing/infrastructure/stripe";
import { logSafeError } from "@/shared/observability/log-safe-error";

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
    const [subscription, userRecord] = await Promise.all([
      prisma.subscription.findUnique({ where: { userId } }),
      prisma.user.findUnique({
        where: { id: userId },
        select: {
          role: true,
          email: true,
          scheduleConfig: { select: { crpCode: true, professionalRegistry: true, crpVerificationStatus: true } },
        },
      }),
    ]);

    const isAdmin = isAdminAccount({
      role: userRecord?.role,
      isAdmin: isAdminEmail(userRecord?.email ?? session?.user?.email),
    });

    if (
      !userRecord ||
      !canAccessProfessionalWorkspace({
        role: userRecord.role,
        isAdmin,
        crpCode: userRecord.scheduleConfig?.crpCode,
        professionalRegistry: userRecord.scheduleConfig?.professionalRegistry,
          crpVerificationStatus: userRecord.scheduleConfig?.crpVerificationStatus,
      })
    ) {
      return NextResponse.redirect(`${baseUrl}/consultas`);
    }

    if (!isAdmin && !isUltraSubscription(subscription)) {
      return NextResponse.redirect(`${baseUrl}/integracoes?google=pro_required`);
    }

    const nonce = crypto.randomBytes(16).toString("hex");
    const state = createSignedOAuthState(`${userId}:${nonce}`);
    const authUrl = buildGoogleCalendarAuthUrl(state);
    const response = NextResponse.redirect(authUrl);
    response.cookies.set(GOOGLE_OAUTH_NONCE_COOKIE, nonce, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/api/integrations/google/callback",
      maxAge: 10 * 60,
    });
    return response;
  } catch (error) {
    logSafeError("integrations/google/connect", error);
    return NextResponse.redirect(`${baseUrl}/integracoes?google=error`);
  }
}
