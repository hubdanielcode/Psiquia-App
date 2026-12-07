import { prisma } from "@/lib/prisma";
import { isProSubscription } from "@/lib/billing";
import {
  DEFAULT_SCHEDULE_CONFIG,
  checkScheduleAvailabilityForDate,
  findOverlappingAppointment,
  type BlockedSlotDTO,
  type ScheduleConfigDTO,
} from "@/lib/clinic-utils";
import {
  buildGoogleEventBody,
  decryptGoogleTokens,
  encryptGoogleTokens,
  extractGoogleMeetLink,
  getGoogleCalendarRedirectUri,
  mapGoogleEventToMarcaiFields,
  type GoogleCalendarEventResource,
} from "@/lib/google-calendar";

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
 * Exchanges an OAuth 2.0 authorization code for access + refresh tokens and fetches account email.
 */
export async function exchangeGoogleAuthCode(
  code: string
): Promise<GoogleTokenExchangeResult> {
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
    throw new Error(
      tokenJson?.error_description ??
        tokenJson?.error ??
        "Não foi possível concluir a autenticação com o Google."
    );
  }

  const userInfoRes = await fetch(GOOGLE_USERINFO_ENDPOINT, {
    headers: { Authorization: `Bearer ${tokenJson.access_token}` },
    signal: AbortSignal.timeout(10_000),
  });
  const userInfo = (await userInfoRes.json().catch(() => null)) as {
    email?: string;
  } | null;

  const expiresInSec = Number(tokenJson.expires_in ?? 3600);
  const grantedScopes =
    typeof tokenJson.scope === "string"
      ? tokenJson.scope.split(/\s+/).filter(Boolean)
      : [];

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
  let accessToken: string;
  let refreshToken: string;

  try {
    const decrypted = decryptGoogleTokens(integration.userId, integration);
    accessToken = decrypted.accessToken;
    refreshToken = decrypted.refreshToken;
  } catch (primaryErr) {
    // Seamless migration if tokens were encrypted with AUTH_SECRET before CLINICAL_NOTES_ENCRYPTION_KEY was added
    const legacySecret = process.env.AUTH_SECRET?.trim();
    const dedicatedKey = process.env.CLINICAL_NOTES_ENCRYPTION_KEY?.trim();
    if (legacySecret && dedicatedKey) {
      const migrated = decryptGoogleTokens(
        integration.userId,
        integration,
        legacySecret
      );
      accessToken = migrated.accessToken;
      refreshToken = migrated.refreshToken;

      const reEncrypted = encryptGoogleTokens(
        integration.userId,
        accessToken,
        refreshToken
      );
      await prisma.googleCalendarIntegration.update({
        where: { id: integration.id },
        data: {
          encryptedAccessToken: reEncrypted.encryptedAccessToken,
          accessTokenIv: reEncrypted.accessTokenIv,
          accessTokenAuthTag: reEncrypted.accessTokenAuthTag,
          encryptedRefreshToken: reEncrypted.encryptedRefreshToken,
          refreshTokenIv: reEncrypted.refreshTokenIv,
          refreshTokenAuthTag: reEncrypted.refreshTokenAuthTag,
          lastSyncError: null,
        },
      });
    } else {
      throw primaryErr;
    }
  }

  const fiveMinutesMs = 5 * 60_000;
  if (integration.tokenExpiresAt.getTime() > Date.now() + fiveMinutesMs) {
    return accessToken;
  }

  const clientId = process.env.GOOGLE_CLIENT_ID?.trim();
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim();
  if (!clientId || !clientSecret || !refreshToken) {
    return accessToken;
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
    throw new Error(
      json?.error_description ??
        "Token do Google Calendar expirado. Reconecte sua conta em Integrações."
    );
  }

  const newExpiresAt = new Date(
    Date.now() + Number(json.expires_in ?? 3600) * 1000
  );
  const reEncrypted = encryptGoogleTokens(
    integration.userId,
    json.access_token,
    refreshToken
  );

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
 * Outbound sync: pushes a created or updated Marcaí appointment to Google Calendar
 * and persists the resulting `googleEventId` + `meetLink` back onto the appointment.
 * Fails gracefully (logs error on integration) so local booking is never blocked.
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
  }
): Promise<{ googleEventId: string | null; meetLink: string | null }> {
  const [integration, subscription, linkedPatient] = await Promise.all([
    prisma.googleCalendarIntegration.findUnique({ where: { userId } }),
    prisma.subscription.findUnique({ where: { userId } }),
    !appointment.patientEmail && appointment.patientId
      ? prisma.patient.findFirst({
          where: { id: appointment.patientId, userId },
          select: { email: true },
        })
      : Promise.resolve(null),
  ]);

  if (
    !integration ||
    !integration.syncEnabled ||
    !isProSubscription(subscription)
  ) {
    return {
      googleEventId: appointment.googleEventId,
      meetLink: appointment.meetLink,
    };
  }

  try {
    const accessToken = await getValidGoogleAccessToken(integration);
    const shouldRequestMeet =
      integration.autoCreateMeetLinks && !appointment.meetLink;
    const resolvedPatientEmail =
      appointment.patientEmail ?? linkedPatient?.email ?? null;
    const body = buildGoogleEventBody(
      { ...appointment, patientEmail: resolvedPatientEmail },
      {
        autoCreateMeetLinks: shouldRequestMeet,
      }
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
      const errText = await res.text().catch(() => `HTTP ${res.status}`);
      throw new Error(`Google Calendar API (${res.status}): ${errText.slice(0, 200)}`);
    }

    const event = (await res.json()) as GoogleCalendarEventResource;
    const nextGoogleEventId = event.id ?? appointment.googleEventId;
    let nextMeetLink = extractGoogleMeetLink(event) ?? appointment.meetLink;

    // Google Calendar sometimes provisions Meet rooms asynchronously (conferenceData pending) — poll once briefly
    if (shouldRequestMeet && !nextMeetLink && nextGoogleEventId) {
      await new Promise((resolve) => setTimeout(resolve, 650));
      const followUpRes = await fetch(
        `${GOOGLE_CALENDAR_API_BASE}/calendars/${calendarPath}/events/${encodeURIComponent(nextGoogleEventId)}`,
        {
          headers: { Authorization: `Bearer ${accessToken}` },
          signal: AbortSignal.timeout(8_000),
        }
      ).catch(() => null);

      if (followUpRes?.ok) {
        const refreshedEvent = (await followUpRes.json()) as GoogleCalendarEventResource;
        nextMeetLink = extractGoogleMeetLink(refreshedEvent) ?? nextMeetLink;
      }
    }

    if (
      nextGoogleEventId !== appointment.googleEventId ||
      nextMeetLink !== appointment.meetLink
    ) {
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
    const msg =
      error instanceof Error ? error.message : "Erro ao sincronizar evento.";
    console.warn("[google-calendar] pushAppointmentToGoogleCalendar error:", msg);
    await prisma.googleCalendarIntegration
      .update({
        where: { id: integration.id },
        data: { lastSyncError: msg.slice(0, 400) },
      })
      .catch(() => {});
    return {
      googleEventId: appointment.googleEventId,
      meetLink: appointment.meetLink,
    };
  }
}

/**
 * Deletes a previously synced event from Google Calendar when deleted in Marcaí.
 */
export async function deleteAppointmentFromGoogleCalendar(
  userId: string,
  googleEventId: string | null | undefined
): Promise<void> {
  if (!googleEventId) return;

  const [integration, subscription] = await Promise.all([
    prisma.googleCalendarIntegration.findUnique({ where: { userId } }),
    prisma.subscription.findUnique({ where: { userId } }),
  ]);

  if (
    !integration ||
    !integration.syncEnabled ||
    !isProSubscription(subscription)
  ) {
    return;
  }

  try {
    const accessToken = await getValidGoogleAccessToken(integration);
    const calendarPath = encodeURIComponent(integration.calendarId || "primary");
    const res = await fetch(
      `${GOOGLE_CALENDAR_API_BASE}/calendars/${calendarPath}/events/${encodeURIComponent(googleEventId)}`,
      {
        method: "DELETE",
        headers: { Authorization: `Bearer ${accessToken}` },
        signal: AbortSignal.timeout(10_000),
      }
    );

    // 204/200/404/410 are all safe terminal outcomes for deletion
    if (!res.ok && res.status !== 404 && res.status !== 410) {
      throw new Error(`HTTP ${res.status}`);
    }
  } catch (error) {
    console.warn(
      "[google-calendar] deleteAppointmentFromGoogleCalendar warning:",
      error instanceof Error ? error.message : error
    );
  }
}

export interface GoogleTwoWaySyncSummary {
  importedCount: number;
  updatedCount: number;
  cancelledCount: number;
  pushedCount: number;
  skippedCount: number;
}

/**
 * Full two-way incremental sync between Marcaí and the clinician's Google Calendar:
 * 1. Pulls incremental Google Calendar changes using `syncToken` (or recent window on first sync / 410 reset).
 * 2. Updates existing linked appointments, marks remotely cancelled events as CANCELLED,
 *    and imports new timed Google events that pass Marcaí's schedule availability & overlap guards.
 * 3. Pushes upcoming local Marcaí appointments that do not yet have a `googleEventId`.
 */
export async function syncGoogleCalendarTwoWay(
  userId: string
): Promise<GoogleTwoWaySyncSummary> {
  const [integration, subscription, scheduleRow, blockRows] = await Promise.all([
    prisma.googleCalendarIntegration.findUnique({ where: { userId } }),
    prisma.subscription.findUnique({ where: { userId } }),
    prisma.clinicScheduleConfig.findUnique({ where: { userId } }),
    prisma.blockedSlot.findMany({ where: { userId } }),
  ]);

  if (!integration) {
    throw new Error("Google Calendar não está conectado.");
  }
  if (!isProSubscription(subscription)) {
    throw new Error("A sincronização com Google Calendar é exclusiva do Marcaí Pro.");
  }

  const scheduleConfig: ScheduleConfigDTO = scheduleRow
    ? {
        workStartMinutes: scheduleRow.workStartMinutes,
        workEndMinutes: scheduleRow.workEndMinutes,
        slotDurationMinutes: scheduleRow.slotDurationMinutes,
        workingDays:
          scheduleRow.workingDays.length > 0
            ? scheduleRow.workingDays
            : DEFAULT_SCHEDULE_CONFIG.workingDays,
      }
    : DEFAULT_SCHEDULE_CONFIG;

  const blockedSlots: BlockedSlotDTO[] = blockRows.map((b) => ({
    id: b.id,
    title: b.title,
    dayOfWeek: b.dayOfWeek,
    dateIso: b.dateIso,
    startMinutes: b.startMinutes,
    endMinutes: b.endMinutes,
  }));

  const accessToken = await getValidGoogleAccessToken(integration);
  const calendarPath = encodeURIComponent(integration.calendarId || "primary");

  let activeSyncToken = integration.syncToken;
  let allEvents: GoogleCalendarEventResource[] = [];
  let nextSyncToken: string | null = activeSyncToken;

  const fetchListPage = async (useSyncToken: string | null) => {
    const events: GoogleCalendarEventResource[] = [];
    let pageToken: string | undefined;
    let finalSyncToken: string | null = null;

    do {
      const url = new URL(
        `${GOOGLE_CALENDAR_API_BASE}/calendars/${calendarPath}/events`
      );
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
        const txt = await res.text().catch(() => `HTTP ${res.status}`);
        throw new Error(`Erro ao consultar Google Calendar: ${txt.slice(0, 200)}`);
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
    } while (pageToken);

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

    const existingAppointments = await prisma.appointment.findMany({
      where: { userId },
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

    let importedCount = 0;
    let updatedCount = 0;
    let cancelledCount = 0;
    let skippedCount = 0;
    let pushedCount = 0;

    for (const rawEvent of allEvents) {
      const mapped = mapGoogleEventToMarcaiFields(rawEvent);
      if (!mapped) {
        skippedCount += 1;
        continue;
      }

      const matched = existingAppointments.find(
        (a) =>
          a.googleEventId === mapped.googleEventId ||
          (mapped.marcaiAppointmentId !== null &&
            a.id === mapped.marcaiAppointmentId)
      );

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
        const dateChanged =
          matched.date.getTime() !== mapped.date.getTime() ||
          matched.durationMinutes !== mapped.durationMinutes;
        const meetChanged = Boolean(
          mapped.meetLink && mapped.meetLink !== matched.meetLink
        );
        const linkMissing = !matched.googleEventId;

        if (!dateChanged && !meetChanged && !linkMissing) {
          continue;
        }

        if (dateChanged) {
          const conflict = findOverlappingAppointment(
            mapped.date,
            mapped.durationMinutes,
            existingAppointments,
            matched.id
          );
          if (conflict) {
            skippedCount += 1;
            continue;
          }
        }

        await prisma.appointment.update({
          where: { id: matched.id },
          data: {
            date: mapped.date,
            durationMinutes: mapped.durationMinutes,
            googleEventId: mapped.googleEventId,
            meetLink: mapped.meetLink ?? matched.meetLink,
          },
        });
        matched.date = mapped.date;
        matched.durationMinutes = mapped.durationMinutes;
        matched.googleEventId = mapped.googleEventId;
        matched.meetLink = mapped.meetLink ?? matched.meetLink;
        updatedCount += 1;
      } else {
        // Inbound new event from Google Calendar -> enforce schedule availability + overlap guards
        const availabilityError = checkScheduleAvailabilityForDate(
          mapped.date,
          mapped.durationMinutes,
          scheduleConfig,
          blockedSlots
        );
        if (availabilityError) {
          skippedCount += 1;
          continue;
        }

        const conflict = findOverlappingAppointment(
          mapped.date,
          mapped.durationMinutes,
          existingAppointments
        );
        if (conflict) {
          skippedCount += 1;
          continue;
        }

        const created = await prisma.appointment.create({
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

    // Outbound catch-up: push upcoming local Marcaí appointments missing googleEventId
    const now = new Date();
    const unsyncedUpcoming = existingAppointments.filter(
      (a) =>
        !a.googleEventId &&
        a.date.getTime() >= now.getTime() - 24 * 60 * 60 * 1000 &&
        a.confirmationStatus !== "CANCELLED"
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
    };
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Erro na sincronização com Google Calendar.";
    await prisma.googleCalendarIntegration.update({
      where: { id: integration.id },
      data: { lastSyncError: message.slice(0, 400) },
    });
    throw error;
  }
}
