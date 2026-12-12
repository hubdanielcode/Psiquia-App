import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { isProSubscription } from "@/lib/billing";
import {
  encryptGoogleTokens,
  verifySignedOAuthState,
} from "@/lib/google-calendar";
import {
  exchangeGoogleAuthCode,
  syncGoogleCalendarTwoWay,
} from "@/lib/google-calendar-sync";
import { getAppBaseUrl } from "@/lib/stripe";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const baseUrl = getAppBaseUrl();
  const { searchParams } = new URL(request.url);
  const code = searchParams.get("code");
  const state = searchParams.get("state");
  const errorParam = searchParams.get("error");

  if (errorParam) {
    return NextResponse.redirect(`${baseUrl}/integrations?google=cancelled`);
  }

  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) {
    return NextResponse.redirect(`${baseUrl}/auth?mode=signin`);
  }

  const verifiedUserId = verifySignedOAuthState(state);
  if (!verifiedUserId || verifiedUserId !== userId || !code) {
    return NextResponse.redirect(`${baseUrl}/integrations?google=invalid_state`);
  }

  const subscription = await prisma.subscription.findUnique({
    where: { userId },
  });
  if (!isProSubscription(subscription)) {
    return NextResponse.redirect(`${baseUrl}/integrations?google=pro_required`);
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
        `${baseUrl}/integrations?google=missing_calendar_scope`
      );
    }

    const existing = await prisma.googleCalendarIntegration.findUnique({
      where: { userId },
    });

    const refreshTokenToStore =
      exchanged.refreshToken ||
      (existing ? "" : "");

    if (!exchanged.refreshToken && !existing) {
      return NextResponse.redirect(`${baseUrl}/integrations?google=missing_refresh`);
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
      console.warn("[google-calendar] initial sync warning:", err);
    });

    return NextResponse.redirect(`${baseUrl}/integrations?google=connected`);
  } catch (error) {
    console.error("[google-calendar] OAuth callback error:", error);
    return NextResponse.redirect(`${baseUrl}/integrations?google=error`);
  }
}
