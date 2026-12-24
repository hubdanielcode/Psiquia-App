import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { auth } from "@/auth";
import { prisma } from "@/shared/database/prisma";
import { isUltraSubscription } from "@/modules/billing/domain/billing";
import { isAdminEmail } from "@/modules/admin/domain/admin-auth";
import { canAccessProfessionalWorkspace, isAdminAccount } from "@/modules/authentication/domain/professional-access";
import { safeEqualStrings } from "@/shared/security/safe-compare";
import {
  GOOGLE_OAUTH_NONCE_COOKIE,
  encryptGoogleTokens,
  verifySignedOAuthState,
} from "@/modules/integrations/infrastructure/google-calendar";
import {
  exchangeGoogleAuthCode,
  syncGoogleCalendarTwoWay,
} from "@/modules/integrations/application/google-calendar-sync.application";
import { getAppBaseUrl } from "@/modules/billing/infrastructure/stripe";
import { logSafeError } from "@/shared/observability/log-safe-error";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Handles the Google Calendar OAuth 2.0 callback, verifies the signed `state` token,
 * encrypts and persists the OAuth tokens, and triggers an initial two-way sync.
 *
 * @param request - Incoming OAuth callback request with `code`, `state`, or `error` query params.
 * @returns Redirect response to `/integracoes` with a fixed status query code (never raw error text).
 */
export async function GET(request: Request) {
  const baseUrl = getAppBaseUrl();
  const { searchParams } = new URL(request.url);
  const code = searchParams.get("code");
  const state = searchParams.get("state");
  const errorParam = searchParams.get("error");

  const cookieStore = await cookies();
  const cookieNonce = cookieStore.get(GOOGLE_OAUTH_NONCE_COOKIE)?.value ?? "";
  const clearNonceCookie = (res: NextResponse) => {
    res.cookies.set(GOOGLE_OAUTH_NONCE_COOKIE, "", {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/api/integrations/google/callback",
      maxAge: 0,
    });
    return res;
  };

  if (errorParam) {
    return clearNonceCookie(NextResponse.redirect(`${baseUrl}/integracoes?google=cancelled`));
  }

  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) {
    return clearNonceCookie(NextResponse.redirect(`${baseUrl}/entrar?modo=entrar`));
  }

  const verifiedSubject = verifySignedOAuthState(state);
  const [verifiedUserId, verifiedNonce] = (verifiedSubject ?? "").split(":");
  if (
    !verifiedUserId ||
    verifiedUserId !== userId ||
    !verifiedNonce ||
    !cookieNonce ||
    !safeEqualStrings(verifiedNonce, cookieNonce) ||
    !code
  ) {
    return clearNonceCookie(NextResponse.redirect(`${baseUrl}/integracoes?google=invalid_state`));
  }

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
    return clearNonceCookie(NextResponse.redirect(`${baseUrl}/consultas`));
  }
  if (!isAdmin && !isUltraSubscription(subscription)) {
    return clearNonceCookie(NextResponse.redirect(`${baseUrl}/integracoes?google=pro_required`));
  }

  try {
    const exchanged = await exchangeGoogleAuthCode(code);

    const hasCalendarScope = exchanged.grantedScopes.some(
      (s) =>
        s === "https://www.googleapis.com/auth/calendar.events" ||
        s === "https://www.googleapis.com/auth/calendar"
    );
    if (!hasCalendarScope) {
      return NextResponse.redirect(
        `${baseUrl}/integracoes?google=missing_calendar_scope`
      );
    }

    const existing = await prisma.googleCalendarIntegration.findUnique({
      where: { userId },
    });

    const refreshTokenToStore =
      exchanged.refreshToken ||
      (existing ? "" : "");

    if (!exchanged.refreshToken && !existing) {
      return NextResponse.redirect(`${baseUrl}/integracoes?google=missing_refresh`);
    }

    const encrypted = encryptGoogleTokens(
      userId,
      exchanged.accessToken,
      refreshTokenToStore || "preserve-existing"
    );

    if (existing) {
      await prisma.googleCalendarIntegration.update({
        where: { userId },
        data: {
          googleAccountEmail: exchanged.email,
          encryptedAccessToken: encrypted.encryptedAccessToken,
          accessTokenIv: encrypted.accessTokenIv,
          accessTokenAuthTag: encrypted.accessTokenAuthTag,
          ...(exchanged.refreshToken
            ? {
                encryptedRefreshToken: encrypted.encryptedRefreshToken,
                refreshTokenIv: encrypted.refreshTokenIv,
                refreshTokenAuthTag: encrypted.refreshTokenAuthTag,
              }
            : {}),
          tokenExpiresAt: exchanged.expiresAt,
          syncEnabled: true,
          lastSyncError: null,
        },
      });
    } else {
      await prisma.googleCalendarIntegration.create({
        data: {
          userId,
          googleAccountEmail: exchanged.email,
          calendarId: "primary",
          encryptedAccessToken: encrypted.encryptedAccessToken,
          accessTokenIv: encrypted.accessTokenIv,
          accessTokenAuthTag: encrypted.accessTokenAuthTag,
          encryptedRefreshToken: encrypted.encryptedRefreshToken,
          refreshTokenIv: encrypted.refreshTokenIv,
          refreshTokenAuthTag: encrypted.refreshTokenAuthTag,
          tokenExpiresAt: exchanged.expiresAt,
          syncEnabled: true,
          autoCreateMeetLinks: true,
        },
      });
    }

    // Best-effort initial two-way sync right after connecting
    await syncGoogleCalendarTwoWay(userId).catch((err) => {
      logSafeError("googleCallback.initialSync", err);
    });

    return clearNonceCookie(NextResponse.redirect(`${baseUrl}/integracoes?google=connected`));
  } catch (error) {
    logSafeError("googleCallback.exchangeTokens", error);
    return clearNonceCookie(NextResponse.redirect(`${baseUrl}/integracoes?google=error`));
  }
}
