import { prisma } from "@/shared/database/prisma";
import { hasUltraAccess } from "@/modules/billing/domain/billing";
import { checkScheduleAvailabilityForDate, findOverlappingAppointment } from "@/modules/clinical/domain/clinic-utils";
import { mapBlockedSlotRow, mapScheduleConfigRow } from "@/shared/schedule/schedule-mappers";
import {
  GOOGLE_CALENDAR_ULTRA_REQUIRED_MESSAGE,
  buildGoogleEventBody,
  decryptGoogleTokens,
  encryptGoogleTokens,
  extractGoogleMeetLink,
  getGoogleCalendarRedirectUri,
  mapGoogleEventTopsiquiaFields,
  type GoogleCalendarEventResource,
} from "@/modules/integrations/infrastructure/google-calendar";
import { classifyGoogleSyncError } from "@/modules/integrations/domain/google-sync-errors";
import { formatDateDDMMYY, formatHourLabel, getUTC3Parts } from "@/shared/datetime/date-utils";
import { isScheduleConflictDatabaseError } from "@/shared/errors";
import { logSafeError } from "@/shared/observability/log-safe-error";

const GOOGLE_TOKEN_ENDPOINT = "https://oauth2.googleapis.com/token";
const GOOGLE_USERINFO_ENDPOINT = "https://www.googleapis.com/oauth2/v2/userinfo";
const GOOGLE_CALENDAR_API_BASE = "https://www.googleapis.com/calendar/v3";

export interface GoogleTokenExchangeResult {
  accessToken: string;
  refreshToken: string;
  expiresAt: Date;
  email: string;
  grantedScopes: string[];
}

/**
 * Exchanges a Google OAuth 2.0 authorization code for access and refresh tokens and fetches the account email.
 *
 * @param code - Authorization code returned by Google's OAuth callback.
 * @returns Token pair, expiry timestamp, account email, and granted scopes.
 * @throws {Error} When Google OAuth env vars are missing or the token exchange fails.
 */
export async function exchangeGoogleAuthCode(code: string): Promise<GoogleTokenExchangeResult> {
  const clientId = process.env.GOOGLE_CLIENT_ID?.trim();
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim();
  if (!clientId || !clientSecret) {
    throw new Error("GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET não configurados.");
  }

  const tokenRes = await fetch(GOOGLE_TOKEN_ENDPOINT, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: clientId,
      client_secret: clientSecret,
      redirect_uri: getGoogleCalendarRedirectUri(),
      grant_type: "authorization_code",
    }),
    signal: AbortSignal.timeout(12_000),
  });

  const tokenJson = (await tokenRes.json().catch(() => null)) as {
    access_token?: string;
    refresh_token?: string;
    expires_in?: number;
    scope?: string;
    error_description?: string;
    error?: string;
  } | null;

  if (!tokenRes.ok || !tokenJson?.access_token) {
    throw new Error(tokenJson?.error_description ?? tokenJson?.error ?? "Não foi possível concluir a autenticação com o Google.");
  }

  const userInfoRes = await fetch(GOOGLE_USERINFO_ENDPOINT, {
    headers: { Authorization: `Bearer ${tokenJson.access_token}` },
    signal: AbortSignal.timeout(10_000),
  });
  const userInfo = (await userInfoRes.json().catch(() => null)) as {
    email?: string;
  } | null;

  const expiresInSec = Number(tokenJson.expires_in ?? 3600);
  const grantedScopes = typeof tokenJson.scope === "string" ? tokenJson.scope.split(/\s+/).filter(Boolean) : [];

  return {
    accessToken: tokenJson.access_token,
    refreshToken: tokenJson.refresh_token ?? "",
    expiresAt: new Date(Date.now() + expiresInSec * 1000),
    email: userInfo?.email ?? "conta-google",
    grantedScopes,
  };
}

/**
 * Returns a valid (non-expired) Google OAuth access token for the integration,
 * refreshing and persisting the re-encrypted access token if expiring within 5 minutes.
 */
async function getValidGoogleAccessToken(integration: {
  id: string;
  userId: string;
  encryptedAccessToken: string;
  accessTokenIv: string;
  accessTokenAuthTag: string;
  encryptedRefreshToken: string;
  refreshTokenIv: string;
  refreshTokenAuthTag: string;
  tokenExpiresAt: Date;
}): Promise<string> {
  const { accessToken, refreshToken } = decryptGoogleTokens(integration.userId, integration);

  const fiveMinutesMs = 5 * 60_000;
  if (integration.tokenExpiresAt.getTime() > Date.now() + fiveMinutesMs) {
    return accessToken;
  }

  const clientId = process.env.GOOGLE_CLIENT_ID?.trim();
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim();
  if (!clientId || !clientSecret || !refreshToken) {
    const authErr = new Error("Google OAuth refresh token missing; reconnection required.");
    (authErr as Error & { status?: number }).status = 401;
    throw authErr;
  }

  const res = await fetch(GOOGLE_TOKEN_ENDPOINT, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      refresh_token: refreshToken,
      grant_type: "refresh_token",
    }),
    signal: AbortSignal.timeout(12_000),
  });

  const json = (await res.json().catch(() => null)) as {
    access_token?: string;
    expires_in?: number;
    error_description?: string;
  } | null;

  if (!res.ok || !json?.access_token) {
    const tokenError = new Error("Google Calendar token refresh failed.");
    (tokenError as Error & { status?: number }).status = res.status;
    throw tokenError;
  }

  const newExpiresAt = new Date(Date.now() + Number(json.expires_in ?? 3600) * 1000);
  const reEncrypted = encryptGoogleTokens(integration.userId, json.access_token, refreshToken);

  await prisma.googleCalendarIntegration.update({
    where: { id: integration.id },
    data: {
      encryptedAccessToken: reEncrypted.encryptedAccessToken,
      accessTokenIv: reEncrypted.accessTokenIv,
      accessTokenAuthTag: reEncrypted.accessTokenAuthTag,
      tokenExpiresAt: newExpiresAt,
      lastSyncError: null,
    },
  });

  return json.access_token;
}

/**
 * Outbound sync: pushes a created or updated Psiquia appointment to Google Calendar
 * and persists the resulting `googleEventId` and `meetLink` back onto the appointment.
 * Fails gracefully by recording a safe error code on the integration so local booking is never blocked.
 *
 * @param userId - Authenticated professional's user ID.
 * @param appointment - Appointment details to create or patch in Google Calendar.
 * @returns Updated `{ googleEventId, meetLink }` (or the existing values if sync is disabled or fails).
 */
export async function pushAppointmentToGoogleCalendar(
  userId: string,
  appointment: {
    id: string;
    name: string;
    date: Date;
    durationMinutes: number;
    isPaid: boolean;
    notes: string | null;
    phone: string | null;
    patientId?: string | null;
    patientEmail?: string | null;
    googleEventId: string | null;
    meetLink: string | null;
  },
): Promise<{ googleEventId: string | null; meetLink: string | null }> {
  const [integration, subscription, user, linkedPatient] = await Promise.all([
    prisma.googleCalendarIntegration.findUnique({ where: { userId } }),
    prisma.subscription.findUnique({ where: { userId } }),
    prisma.user.findUnique({ where: { id: userId }, select: { role: true, email: true } }),
    !appointment.patientEmail && appointment.patientId
      ? prisma.patient.findFirst({
          where: { id: appointment.patientId, userId },
          select: { email: true },
        })
      : Promise.resolve(null),
  ]);

  if (!integration || !integration.syncEnabled || !hasUltraAccess(subscription, user)) {
    return {
      googleEventId: appointment.googleEventId,
      meetLink: appointment.meetLink,
    };
  }

  try {
    const accessToken = await getValidGoogleAccessToken(integration);
    const shouldRequestMeet = integration.autoCreateMeetLinks && !appointment.meetLink;
    const resolvedPatientEmail = appointment.patientEmail ?? linkedPatient?.email ?? null;
    const body = buildGoogleEventBody(
      { ...appointment, patientEmail: resolvedPatientEmail },
      {
        autoCreateMeetLinks: shouldRequestMeet,
      },
    );

    const calendarPath = encodeURIComponent(integration.calendarId || "primary");
    const queryParams = new URLSearchParams({ sendUpdates: "none" });
    if (shouldRequestMeet) {
      queryParams.set("conferenceDataVersion", "1");
    }
    const queryString = `?${queryParams.toString()}`;

    const isUpdate = Boolean(appointment.googleEventId);
    const url = isUpdate
      ? `${GOOGLE_CALENDAR_API_BASE}/calendars/${calendarPath}/events/${encodeURIComponent(appointment.googleEventId!)}${queryString}`
      : `${GOOGLE_CALENDAR_API_BASE}/calendars/${calendarPath}/events${queryString}`;

    const res = await fetch(url, {
      method: isUpdate ? "PATCH" : "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(12_000),
    });

    if (!res.ok) {
      const apiError = new Error("Google Calendar event write failed.");
      (apiError as Error & { status?: number }).status = res.status;
      throw apiError;
    }

    const event = (await res.json()) as GoogleCalendarEventResource;
    const nextGoogleEventId = event.id ?? appointment.googleEventId;
    let nextMeetLink = extractGoogleMeetLink(event) ?? appointment.meetLink;

    // Google Calendar sometimes provisions Meet rooms asynchronously (conferenceData pending) — poll once briefly
    if (shouldRequestMeet && !nextMeetLink && nextGoogleEventId) {
      await new Promise((resolve) => setTimeout(resolve, 650));
      const followUpRes = await fetch(`${GOOGLE_CALENDAR_API_BASE}/calendars/${calendarPath}/events/${encodeURIComponent(nextGoogleEventId)}`, {
        headers: { Authorization: `Bearer ${accessToken}` },
        signal: AbortSignal.timeout(8_000),
      }).catch(() => null);

      if (followUpRes?.ok) {
        const refreshedEvent = (await followUpRes.json()) as GoogleCalendarEventResource;
        nextMeetLink = extractGoogleMeetLink(refreshedEvent) ?? nextMeetLink;
      }
    }

    if (nextGoogleEventId !== appointment.googleEventId || nextMeetLink !== appointment.meetLink) {
      await prisma.appointment.update({
        where: { id: appointment.id },
        data: {
          googleEventId: nextGoogleEventId,
          meetLink: nextMeetLink,
        },
      });
    }

    await prisma.googleCalendarIntegration.update({
      where: { id: integration.id },
      data: { lastSyncedAt: new Date(), lastSyncError: null },
    });

    return {
      googleEventId: nextGoogleEventId,
      meetLink: nextMeetLink,
    };
  } catch (error) {
    logSafeError("pushAppointmentToGoogleCalendar", error);
    const errorCode = classifyGoogleSyncError(error);
    await prisma.googleCalendarIntegration.update({
      where: { id: integration.id },
      data: { lastSyncError: errorCode },
    });
    return {
      googleEventId: appointment.googleEventId,
      meetLink: appointment.meetLink,
    };
  }
}

/**
 * Deletes a previously synced event from Google Calendar when cancelled or deleted in Psiquia.
 * Intentionally runs even after a downgrade away from Ultra so stale events are cleaned up
 * whenever an integration is still connected; failures are logged safely and never block local changes.
 *
 * @param userId - Authenticated professional's user ID.
 * @param googleEventId - Google Calendar event ID to remove, or null/undefined to no-op.
 */
export async function deleteAppointmentFromGoogleCalendar(userId: string, googleEventId: string | null | undefined): Promise<void> {
  if (!googleEventId) return;

  const integration = await prisma.googleCalendarIntegration.findUnique({ where: { userId } });

  if (!integration || !integration.syncEnabled) {
    return;
  }

  try {
    const accessToken = await getValidGoogleAccessToken(integration);
    const calendarPath = encodeURIComponent(integration.calendarId || "primary");
    const res = await fetch(`${GOOGLE_CALENDAR_API_BASE}/calendars/${calendarPath}/events/${encodeURIComponent(googleEventId)}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${accessToken}` },
      signal: AbortSignal.timeout(10_000),
    });

    // 204/200/404/410 are all safe terminal outcomes for deletion
    if (!res.ok && res.status !== 404 && res.status !== 410) {
      const deleteError = new Error("Google Calendar event delete failed.");
      (deleteError as Error & { status?: number }).status = res.status;
      throw deleteError;
    }
  } catch (error) {
    logSafeError("deleteAppointmentFromGoogleCalendar", error);
  }
}

export interface GoogleSyncConflictItem {
  dateFormatted: string;
  timeLabel: string;
  title?: string;
}

export interface GoogleTwoWaySyncSummary {
  importedCount: number;
  updatedCount: number;
  cancelledCount: number;
  pushedCount: number;
  skippedCount: number;
  conflictSkipped?: GoogleSyncConflictItem[];
}

/**
 * Runs a full two-way incremental sync between Psiquia and the clinician's Google Calendar:
 * pulls incremental changes using `syncToken`, updates or imports timed events within
 * schedule guards, and pushes upcoming local appointments missing a `googleEventId`.
 *
 * @param userId - Authenticated professional's user ID.
 * @returns {@link GoogleTwoWaySyncSummary} with imported, updated, cancelled, pushed, and skipped counts.
 * @throws {Error} When Google Calendar is not connected, the subscription is not Pro, or Google API sync fails.
 */
export async function syncGoogleCalendarTwoWay(userId: string): Promise<GoogleTwoWaySyncSummary> {
  const [integration, subscription, user, scheduleRow, blockRows] = await Promise.all([
    prisma.googleCalendarIntegration.findUnique({ where: { userId } }),
    prisma.subscription.findUnique({ where: { userId } }),
    prisma.user.findUnique({ where: { id: userId }, select: { role: true, email: true } }),
    prisma.clinicScheduleConfig.findUnique({ where: { userId } }),
    prisma.blockedSlot.findMany({ where: { userId } }),
  ]);

  if (!integration) {
    throw new Error("Google Calendar não está conectado.");
  }
  if (!hasUltraAccess(subscription, user)) {
    throw new Error(GOOGLE_CALENDAR_ULTRA_REQUIRED_MESSAGE);
  }

  const scheduleConfig = mapScheduleConfigRow(scheduleRow);

  const blockedSlots = blockRows.map(mapBlockedSlotRow);

  const accessToken = await getValidGoogleAccessToken(integration);
  const calendarPath = encodeURIComponent(integration.calendarId || "primary");

  let activeSyncToken = integration.syncToken;
  let allEvents: GoogleCalendarEventResource[] = [];
  let nextSyncToken: string | null = activeSyncToken;

  const MAX_GOOGLE_PAGES = 10;
  const fetchListPage = async (useSyncToken: string | null) => {
    const events: GoogleCalendarEventResource[] = [];
    let pageToken: string | undefined;
    let finalSyncToken: string | null = null;
    let pagesFetched = 0;

    do {
      pagesFetched += 1;
      const url = new URL(`${GOOGLE_CALENDAR_API_BASE}/calendars/${calendarPath}/events`);
      url.searchParams.set("singleEvents", "true");
      url.searchParams.set("maxResults", "100");
      if (useSyncToken) {
        url.searchParams.set("syncToken", useSyncToken);
      } else {
        const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
        url.searchParams.set("timeMin", sevenDaysAgo.toISOString());
      }
      if (pageToken) {
        url.searchParams.set("pageToken", pageToken);
      }

      const res = await fetch(url.toString(), {
        headers: { Authorization: `Bearer ${accessToken}` },
        signal: AbortSignal.timeout(15_000),
      });

      if (res.status === 410 && useSyncToken) {
        return { resetRequired: true as const, events: [], syncToken: null };
      }

      if (!res.ok) {
        const listError = new Error("Google Calendar event list failed.");
        (listError as Error & { status?: number }).status = res.status;
        throw listError;
      }

      const json = (await res.json()) as {
        items?: GoogleCalendarEventResource[];
        nextPageToken?: string;
        nextSyncToken?: string;
      };

      if (Array.isArray(json.items)) {
        events.push(...json.items);
      }
      pageToken = json.nextPageToken;
      if (json.nextSyncToken) {
        finalSyncToken = json.nextSyncToken;
      }
    } while (pageToken && pagesFetched < MAX_GOOGLE_PAGES);

    return { resetRequired: false as const, events, syncToken: finalSyncToken };
  };

  try {
    let pageResult = await fetchListPage(activeSyncToken);
    if (pageResult.resetRequired) {
      activeSyncToken = null;
      pageResult = await fetchListPage(null);
    }

    allEvents = pageResult.events;
    nextSyncToken = pageResult.syncToken ?? nextSyncToken;

    const syncWindowStart = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    const syncWindowEnd = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000);
    const incomingGoogleIds = allEvents.map((e) => e.id).filter((id): id is string => Boolean(id));

    const existingAppointments = await prisma.appointment.findMany({
      where: {
        userId,
        OR: [
          { date: { gte: syncWindowStart, lte: syncWindowEnd } },
          ...(incomingGoogleIds.length > 0 ? [{ googleEventId: { in: incomingGoogleIds } }] : []),
        ],
      },
      select: {
        id: true,
        name: true,
        date: true,
        durationMinutes: true,
        isPaid: true,
        notes: true,
        phone: true,
        googleEventId: true,
        meetLink: true,
        confirmationStatus: true,
      },
    });

    const byGoogleEventId = new Map<string, (typeof existingAppointments)[number]>();
    const byAppointmentId = new Map<string, (typeof existingAppointments)[number]>();
    for (const appt of existingAppointments) {
      byAppointmentId.set(appt.id, appt);
      if (appt.googleEventId) {
        byGoogleEventId.set(appt.googleEventId, appt);
      }
    }

    let importedCount = 0;
    let updatedCount = 0;
    let cancelledCount = 0;
    let skippedCount = 0;
    let pushedCount = 0;
    const conflictSkipped: GoogleSyncConflictItem[] = [];
    const recordConflict = (date: Date, title?: string) => {
      const utc3 = getUTC3Parts(date);
      conflictSkipped.push({
        dateFormatted: formatDateDDMMYY(date),
        timeLabel: formatHourLabel(utc3.hour, utc3.minute),
        ...(title ? { title } : {}),
      });
    };

    for (const rawEvent of allEvents) {
      const mapped = mapGoogleEventTopsiquiaFields(rawEvent);
      if (!mapped) {
        skippedCount += 1;
        continue;
      }

      const matched =
        byGoogleEventId.get(mapped.googleEventId) ?? (mapped.psiquiaAppointmentId ? byAppointmentId.get(mapped.psiquiaAppointmentId) : undefined);

      if (mapped.cancelled) {
        if (matched && matched.confirmationStatus !== "CANCELLED") {
          await prisma.appointment.update({
            where: { id: matched.id },
            data: { confirmationStatus: "CANCELLED" },
          });
          matched.confirmationStatus = "CANCELLED";
          cancelledCount += 1;
        }
        continue;
      }

      if (!mapped.date) {
        skippedCount += 1;
        continue;
      }

      if (matched) {
        const dateChanged = matched.date.getTime() !== mapped.date.getTime() || matched.durationMinutes !== mapped.durationMinutes;
        const meetChanged = Boolean(mapped.meetLink && mapped.meetLink !== matched.meetLink);
        const linkMissing = !matched.googleEventId;

        if (!dateChanged && !meetChanged && !linkMissing) {
          continue;
        }

        if (dateChanged) {
          const conflict = findOverlappingAppointment(mapped.date, mapped.durationMinutes, existingAppointments, matched.id);
          if (conflict) {
            skippedCount += 1;
            recordConflict(mapped.date, mapped.name);
            continue;
          }
        }

        try {
          await prisma.appointment.update({
            where: { id: matched.id },
            data: {
              date: mapped.date,
              durationMinutes: mapped.durationMinutes,
              googleEventId: mapped.googleEventId,
              meetLink: mapped.meetLink ?? matched.meetLink,
            },
          });
        } catch (error) {
          if (isScheduleConflictDatabaseError(error)) {
            skippedCount += 1;
            recordConflict(mapped.date, mapped.name);
            continue;
          }
          throw error;
        }
        matched.date = mapped.date;
        matched.durationMinutes = mapped.durationMinutes;
        matched.googleEventId = mapped.googleEventId;
        matched.meetLink = mapped.meetLink ?? matched.meetLink;
        updatedCount += 1;
      } else {
        // Inbound new event from Google Calendar -> enforce schedule availability + overlap guards
        const availabilityError = checkScheduleAvailabilityForDate(mapped.date, mapped.durationMinutes, scheduleConfig, blockedSlots);
        if (availabilityError) {
          skippedCount += 1;
          continue;
        }

        const conflict = findOverlappingAppointment(mapped.date, mapped.durationMinutes, existingAppointments);
        if (conflict) {
          skippedCount += 1;
          recordConflict(mapped.date, mapped.name);
          continue;
        }

        let created;
        try {
          created = await prisma.appointment.create({
            data: {
              userId,
              name: mapped.name,
              date: mapped.date,
              durationMinutes: mapped.durationMinutes,
              googleEventId: mapped.googleEventId,
              meetLink: mapped.meetLink,
              notes: mapped.notes,
              isPaid: false,
              confirmationStatus: "PENDING",
            },
          });
        } catch (error) {
          if (isScheduleConflictDatabaseError(error)) {
            skippedCount += 1;
            recordConflict(mapped.date, mapped.name);
            continue;
          }
          throw error;
        }

        existingAppointments.push({
          id: created.id,
          name: created.name,
          date: created.date,
          durationMinutes: created.durationMinutes,
          isPaid: created.isPaid,
          notes: created.notes,
          phone: created.phone,
          googleEventId: created.googleEventId,
          meetLink: created.meetLink,
          confirmationStatus: created.confirmationStatus,
        });
        importedCount += 1;
      }
    }

    // Outbound catch-up: push upcoming local Psiquia appointments missing googleEventId
    const now = new Date();
    const unsyncedUpcoming = existingAppointments.filter(
      (a) => !a.googleEventId && a.date.getTime() >= now.getTime() - 24 * 60 * 60 * 1000 && a.confirmationStatus !== "CANCELLED",
    );

    for (const appt of unsyncedUpcoming.slice(0, 25)) {
      const pushed = await pushAppointmentToGoogleCalendar(userId, appt);
      if (pushed.googleEventId) {
        pushedCount += 1;
      }
    }

    await prisma.googleCalendarIntegration.update({
      where: { id: integration.id },
      data: {
        syncToken: nextSyncToken,
        lastSyncedAt: new Date(),
        lastSyncError: null,
      },
    });

    return {
      importedCount,
      updatedCount,
      cancelledCount,
      pushedCount,
      skippedCount,
      conflictSkipped,
    };
  } catch (error) {
    await prisma.googleCalendarIntegration.update({
      where: { id: integration.id },
      data: { lastSyncError: classifyGoogleSyncError(error) },
    });
    throw error;
  }
}
