import crypto from "node:crypto";
import test from "node:test";
import assert from "node:assert/strict";
import {
  buildAutomatedReminderText,
  buildMetaWhatsAppPayload,
  extractMetaWebhookEvents,
  formatConfirmationStatusLabel,
  isAppointmentDueForReminder,
  normalizeConfirmationStatus,
  parsePatientConfirmationReply,
  verifyCronSecret,
  verifyMetaWebhookSignature,
  whatsappSettingsSchema,
} from "../whatsapp-cloud";
import {
  buildGoogleMeetHostUrl,
  buildGoogleMeetInviteUrl,
  buildWhatsAppCallInviteUrl,
  buildWhatsAppVideoCallLaunchUrl,
  isValidWhatsAppCallLink,
  normalizeWhatsAppCallLink,
} from "../whatsapp-video";
import {
  buildGoogleCalendarAuthUrl,
  buildGoogleEventBody,
  createSignedOAuthState,
  decryptGoogleTokens,
  encryptGoogleTokens,
  extractGoogleMeetLink,
  googleCalendarSettingsSchema,
  mapGoogleEventToMarcaiFields,
  verifySignedOAuthState,
} from "../google-calendar";
import { buildUTC3Date } from "../date-utils";

const TEST_CRYPTO_KEY =
  "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";

test("whatsappSettingsSchema validates lead hours, template naming, and confirmation status normalization", () => {
  const valid = whatsappSettingsSchema.safeParse({
    whatsappRemindersEnabled: true,
    whatsappLeadHours: 24,
    whatsappTemplateName: "lembrete_consulta_24h",
  });
  assert.equal(valid.success, true);
  if (valid.success) {
    assert.equal(valid.data.whatsappLeadHours, 24);
    assert.equal(valid.data.whatsappTemplateName, "lembrete_consulta_24h");
  }

  // Invalid lead hours & invalid template chars fail
  assert.equal(
    whatsappSettingsSchema.safeParse({
      whatsappRemindersEnabled: true,
      whatsappLeadHours: 10,
    }).success,
    false
  );
  assert.equal(
    whatsappSettingsSchema.safeParse({
      whatsappRemindersEnabled: true,
      whatsappLeadHours: 24,
      whatsappTemplateName: "Template Com Espaço!",
    }).success,
    false
  );

  assert.equal(normalizeConfirmationStatus("confirmed"), "CONFIRMED");
  assert.equal(normalizeConfirmationStatus("unknown"), "PENDING");
  assert.equal(formatConfirmationStatusLabel("CONFIRMED"), "Confirmado");
  assert.equal(formatConfirmationStatusLabel("REMINDER_SENT"), "Lembrete enviado");
  assert.equal(formatConfirmationStatusLabel("CANCELLED"), "Cancelado");
  assert.equal(formatConfirmationStatusLabel("RESCHEDULE_REQUESTED"), "Remarcação");
});

test("verifyMetaWebhookSignature and verifyCronSecret enforce HMAC-SHA256 and constant-time checks", () => {
  const secret = "meta-app-secret-test";
  const rawBody = JSON.stringify({ object: "whatsapp_business_account" });
  const validSig =
    "sha256=" +
    crypto.createHmac("sha256", secret).update(rawBody, "utf8").digest("hex");

  assert.equal(verifyMetaWebhookSignature(rawBody, validSig, secret), true);
  assert.equal(verifyMetaWebhookSignature(rawBody + " ", validSig, secret), false);
  assert.equal(verifyMetaWebhookSignature(rawBody, "sha256=deadbeef", secret), false);
  assert.equal(verifyMetaWebhookSignature(rawBody, null, secret), false);
  assert.equal(verifyMetaWebhookSignature(rawBody, validSig, ""), false);

  assert.equal(verifyCronSecret("Bearer super-secret-cron", "super-secret-cron"), true);
  assert.equal(verifyCronSecret("bearer super-secret-cron", "super-secret-cron"), true);
  assert.equal(verifyCronSecret("Bearer wrong-secret", "super-secret-cron"), false);
  assert.equal(verifyCronSecret("Basic abc", "super-secret-cron"), false);
  assert.equal(verifyCronSecret(null, "super-secret-cron"), false);
});

test("isAppointmentDueForReminder enforces lead window, lookahead minimum, and idempotency", () => {
  const now = buildUTC3Date(2026, 11, 6, 10, 0); // Dec 6 10:00 UTC-3
  const in20Hours = buildUTC3Date(2026, 11, 7, 6, 0);
  const in30Hours = buildUTC3Date(2026, 11, 7, 16, 0);
  const in5Minutes = new Date(now.getTime() + 5 * 60_000);
  const inPast = new Date(now.getTime() - 60_000);

  assert.equal(isAppointmentDueForReminder(in20Hours, now, 24, null), true);
  // Already sent -> never resend
  assert.equal(isAppointmentDueForReminder(in20Hours, now, 24, now), false);
  // Outside 24h window -> false, inside 48h window -> true
  assert.equal(isAppointmentDueForReminder(in30Hours, now, 24, null), false);
  assert.equal(isAppointmentDueForReminder(in30Hours, now, 48, null), true);
  // Too close (<15m) or in the past -> false
  assert.equal(isAppointmentDueForReminder(in5Minutes, now, 24, null), false);
  assert.equal(isAppointmentDueForReminder(inPast, now, 24, null), false);
});

test("parsePatientConfirmationReply classifies PT-BR confirmation, cancellation, and reschedule replies", () => {
  for (const text of ["1", "Sim!", "Confirmo presença", "Vou sim, obrigado", "Ok", "Combinado"]) {
    assert.equal(
      parsePatientConfirmationReply(text),
      "CONFIRMED",
      `Expected "${text}" -> CONFIRMED`
    );
  }

  for (const text of ["2", "Não", "Quero cancelar", "Desmarcar por favor", "Não vou conseguir"]) {
    assert.equal(
      parsePatientConfirmationReply(text),
      "CANCELLED",
      `Expected "${text}" -> CANCELLED`
    );
  }

  for (const text of ["3", "Preciso remarcar", "Podemos reagendar?", "Quero trocar horário"]) {
    assert.equal(
      parsePatientConfirmationReply(text),
      "RESCHEDULE_REQUESTED",
      `Expected "${text}" -> RESCHEDULE_REQUESTED`
    );
  }

  assert.equal(parsePatientConfirmationReply("Qual o endereço da clínica?"), null);
  assert.equal(parsePatientConfirmationReply("   "), null);
});

test("buildMetaWhatsAppPayload supports template and text modes and extractMetaWebhookEvents parses replies and statuses", () => {
  const apptDate = buildUTC3Date(2026, 11, 7, 14, 0);
  const reminderText = buildAutomatedReminderText({
    patientName: "Marina Albuquerque",
    date: apptDate,
    clinicName: "Clínica Equilíbrio",
  });
  assert.ok(reminderText.includes("Marina"));
  assert.ok(reminderText.includes("07/12/26"));
  assert.ok(reminderText.includes("14:00h"));
  assert.ok(reminderText.includes("Clínica Equilíbrio"));

  const textBuilt = buildMetaWhatsAppPayload({
    phoneE164: "5511999998888",
    patientName: "Marina Albuquerque",
    date: apptDate,
  });
  assert.equal(textBuilt.payload.type, "text");
  assert.equal(textBuilt.payload.to, "5511999998888");

  const tplBuilt = buildMetaWhatsAppPayload({
    phoneE164: "5511999998888",
    patientName: "Marina Albuquerque",
    date: apptDate,
    templateName: "lembrete_24h",
  });
  assert.equal(tplBuilt.payload.type, "template");
  assert.equal(tplBuilt.payload.template?.name, "lembrete_24h");
  assert.equal(tplBuilt.payload.template?.components[0].parameters[0].text, "Marina");

  const webhookPayload = {
    entry: [
      {
        changes: [
          {
            value: {
              messages: [
                {
                  id: "wamid.in.1",
                  from: "5511999998888",
                  text: { body: "1 - Confirmo!" },
                  context: { id: "wamid.out.1" },
                },
                {
                  id: "wamid.in.2",
                  from: "5521988887777",
                  interactive: { button_reply: { id: "btn_3", title: "Remarcar" } },
                },
              ],
              statuses: [
                { id: "wamid.out.1", status: "delivered" },
                {
                  id: "wamid.out.2",
                  status: "failed",
                  errors: [{ title: "Recipient phone not on WhatsApp" }],
                },
              ],
            },
          },
        ],
      },
    ],
  };

  const extracted = extractMetaWebhookEvents(webhookPayload);
  assert.equal(extracted.inboundMessages.length, 2);
  assert.equal(extracted.inboundMessages[0].fromPhoneE164, "5511999998888");
  assert.equal(extracted.inboundMessages[0].contextMessageId, "wamid.out.1");
  assert.equal(extracted.inboundMessages[1].text, "Remarcar");
  assert.equal(extracted.statusUpdates.length, 2);
  assert.equal(extracted.statusUpdates[0].status, "DELIVERED");
  assert.equal(extracted.statusUpdates[1].status, "FAILED");
  assert.equal(
    extracted.statusUpdates[1].errorMessage,
    "Recipient phone not on WhatsApp"
  );
});

test("Google Calendar OAuth state signing and AES-256-GCM token encryption reject tampering and cross-user decryption", () => {
  const nowMs = 1_700_000_000_000;
  const state = createSignedOAuthState("user-uuid-1", nowMs, "state-secret");
  assert.equal(verifySignedOAuthState(state, nowMs + 60_000, 600_000, "state-secret"), "user-uuid-1");
  // Expired state -> null
  assert.equal(verifySignedOAuthState(state, nowMs + 700_000, 600_000, "state-secret"), null);
  // Tampered state -> null
  assert.equal(verifySignedOAuthState(`${state}x`, nowMs + 1000, 600_000, "state-secret"), null);

  const authUrl = buildGoogleCalendarAuthUrl(
    state,
    "client-id-123",
    "https://marcai.app/api/integrations/google/callback"
  );
  assert.ok(authUrl.includes("access_type=offline"));
  assert.ok(authUrl.includes("calendar.events"));
  assert.ok(authUrl.includes("client_id=client-id-123"));

  const encrypted = encryptGoogleTokens(
    "user-uuid-1",
    "ya29.access-token",
    "1//refresh-token",
    TEST_CRYPTO_KEY
  );
  assert.notEqual(encrypted.encryptedAccessToken, "ya29.access-token");
  assert.notEqual(encrypted.encryptedRefreshToken, "1//refresh-token");

  const decrypted = decryptGoogleTokens("user-uuid-1", encrypted, TEST_CRYPTO_KEY);
  assert.equal(decrypted.accessToken, "ya29.access-token");
  assert.equal(decrypted.refreshToken, "1//refresh-token");

  // Cross-user AAD tampering throws
  assert.throws(() =>
    decryptGoogleTokens("different-user-uuid", encrypted, TEST_CRYPTO_KEY)
  );

  assert.equal(
    googleCalendarSettingsSchema.safeParse({
      syncEnabled: true,
      autoCreateMeetLinks: false,
    }).success,
    true
  );
});

test("Google Calendar event mapping builds Meet payloads, extracts video links, and normalizes inbound events", () => {
  const startDate = buildUTC3Date(2026, 11, 7, 15, 0); // 15:00 UTC-3
  const bodyWithMeet = buildGoogleEventBody(
    {
      id: "appt-123",
      name: "Bruno Matias",
      date: startDate,
      durationMinutes: 50,
      isPaid: true,
      notes: "Retorno quinzenal",
      phone: "(00) 90000-0000",
      patientEmail: "bruno@example.com",
    },
    { autoCreateMeetLinks: true, requestId: "req-1" }
  );

  assert.equal(bodyWithMeet.summary, "Consulta — Bruno Matias");
  assert.equal(bodyWithMeet.start.timeZone, "America/Sao_Paulo");
  assert.deepEqual(bodyWithMeet.attendees, [
    { email: "bruno@example.com", displayName: "Bruno Matias" },
  ]);
  assert.equal(bodyWithMeet.guestsCanSeeOtherGuests, false);
  assert.equal(bodyWithMeet.extendedProperties.private.marcaiAppointmentId, "appt-123");
  assert.equal(bodyWithMeet.conferenceData?.createRequest.requestId, "req-1");
  assert.equal(
    new Date(bodyWithMeet.end.dateTime).getTime() -
      new Date(bodyWithMeet.start.dateTime).getTime(),
    50 * 60_000
  );

  // Extract Meet link from conferenceData fallback when hangoutLink is absent
  assert.equal(
    extractGoogleMeetLink({
      conferenceData: {
        entryPoints: [
          { entryPointType: "phone", uri: "tel:+5511" },
          { entryPointType: "video", uri: "https://meet.google.com/abc-defg-hij" },
        ],
      },
    }),
    "https://meet.google.com/abc-defg-hij"
  );

  // Map timed inbound Google event
  const mapped = mapGoogleEventToMarcaiFields({
    id: "g-evt-1",
    status: "confirmed",
    summary: "Consulta — Clara Mendes",
    start: { dateTime: "2026-12-08T14:00:00-03:00" },
    end: { dateTime: "2026-12-08T14:45:00-03:00" },
    hangoutLink: "https://meet.google.com/xyz-1234-abc",
    description: "Sessão online",
  });
  assert.ok(mapped);
  assert.equal(mapped.name, "Clara Mendes");
  assert.equal(mapped.durationMinutes, 45);
  assert.equal(mapped.meetLink, "https://meet.google.com/xyz-1234-abc");
  assert.equal(mapped.cancelled, false);

  // Skip all-day Google events
  assert.equal(
    mapGoogleEventToMarcaiFields({
      id: "g-allday",
      status: "confirmed",
      summary: "Feriado",
      start: { date: "2026-12-25" },
      end: { date: "2026-12-26" },
    }),
    null
  );

  // Preserve cancelled events so local linked appointments can be updated
  const cancelled = mapGoogleEventToMarcaiFields({
    id: "g-evt-cancel",
    status: "cancelled",
  });
  assert.equal(cancelled?.cancelled, true);
  assert.equal(cancelled?.googleEventId, "g-evt-cancel");
});

test("WhatsApp Video Call helpers validate call.whatsapp.com URLs, build launch/invite links, and embed in reminders", () => {
  assert.equal(
    normalizeWhatsAppCallLink("https://call.whatsapp.com/video/AbCdEf123456/"),
    "https://call.whatsapp.com/video/AbCdEf123456"
  );
  assert.equal(
    isValidWhatsAppCallLink("https://call.whatsapp.com/voice/XyZ987654321"),
    true
  );
  // Reject non-HTTPS, foreign hosts, and malformed paths
  assert.equal(isValidWhatsAppCallLink("http://call.whatsapp.com/video/AbCdEf123456"), false);
  assert.equal(isValidWhatsAppCallLink("https://evil.example.com/video/AbCdEf123456"), false);
  assert.equal(isValidWhatsAppCallLink("javascript:alert(1)"), false);

  // Explicit per-appointment call link takes priority
  const callLinkLaunch = buildWhatsAppVideoCallLaunchUrl({
    whatsappCallLink: "https://call.whatsapp.com/video/AbCdEf123456",
    videoCallsEnabled: false,
    phone: "(00) 90000-0000",
    patientName: "Marina Silva",
  });
  assert.deepEqual(callLinkLaunch, {
    href: "https://call.whatsapp.com/video/AbCdEf123456",
    mode: "call_link",
  });

  // Fallback to clinic default call link when enabled
  const defaultLaunch = buildWhatsAppVideoCallLaunchUrl({
    whatsappCallLink: null,
    defaultWhatsappCallLink: "https://call.whatsapp.com/video/ClinicDefault99",
    videoCallsEnabled: true,
    phone: null,
    patientName: "Marina Silva",
  });
  assert.deepEqual(defaultLaunch, {
    href: "https://call.whatsapp.com/video/ClinicDefault99",
    mode: "call_link",
  });

  // Direct WhatsApp chat launch when enabled with patient phone and no call link
  const directLaunch = buildWhatsAppVideoCallLaunchUrl({
    whatsappCallLink: null,
    defaultWhatsappCallLink: null,
    videoCallsEnabled: true,
    phone: "(11) 99999-8888",
    patientName: "Marina Silva",
    neutralCopy: true,
  });
  assert.equal(directLaunch?.mode, "direct_chat");
  assert.ok(directLaunch?.href.startsWith("https://wa.me/5511999998888?text="));
  assert.equal(directLaunch?.href.includes("sess%C3%A3o"), false);

  // Disabled with no explicit call link -> null
  assert.equal(
    buildWhatsAppVideoCallLaunchUrl({
      whatsappCallLink: null,
      videoCallsEnabled: false,
      phone: "(11) 99999-8888",
      patientName: "Marina Silva",
    }),
    null
  );

  const apptDate = buildUTC3Date(2026, 11, 7, 15, 0);
  const inviteUrl = buildWhatsAppCallInviteUrl({
    whatsappCallLink: "https://call.whatsapp.com/video/AbCdEf123456",
    phone: "(11) 99999-8888",
    patientName: "Marina Silva",
    date: apptDate,
  });
  assert.ok(inviteUrl.startsWith("https://wa.me/5511999998888?text="));
  assert.ok(decodeURIComponent(inviteUrl).includes("https://call.whatsapp.com/video/AbCdEf123456"));

  const meetInviteUrl = buildGoogleMeetInviteUrl({
    meetLink: "https://meet.google.com/hou-rzsd-jhw",
    phone: "(11) 99999-8888",
    patientName: "Marina Silva",
    date: apptDate,
    neutralCopy: true,
  });
  assert.ok(meetInviteUrl.startsWith("https://wa.me/5511999998888?text="));
  assert.ok(decodeURIComponent(meetInviteUrl).includes("https://meet.google.com/hou-rzsd-jhw"));
  assert.ok(decodeURIComponent(meetInviteUrl).includes("compromisso"));
  assert.equal(decodeURIComponent(meetInviteUrl).includes("authuser"), false);

  // Host URL appends ?authuser=<organizerEmail> for Google Meet only (never foreign hosts or invalid URLs)
  assert.equal(
    buildGoogleMeetHostUrl("https://meet.google.com/hou-rzsd-jhw", "doc@gmail.com"),
    "https://meet.google.com/hou-rzsd-jhw?authuser=doc%40gmail.com"
  );
  assert.equal(
    buildGoogleMeetHostUrl("https://meet.google.com/hou-rzsd-jhw", null),
    "https://meet.google.com/hou-rzsd-jhw"
  );
  assert.equal(
    buildGoogleMeetHostUrl("https://evil.example.com/hou-rzsd-jhw", "doc@gmail.com"),
    "https://evil.example.com/hou-rzsd-jhw"
  );
  assert.equal(
    buildGoogleMeetHostUrl("not-a-valid-url", "doc@gmail.com"),
    "not-a-valid-url"
  );

  // alwaysAllowDirectChat ensures every patient can still launch WhatsApp even without phone/toggle
  const universalWa = buildWhatsAppVideoCallLaunchUrl({
    whatsappCallLink: null,
    videoCallsEnabled: false,
    phone: null,
    patientName: "Paciente Sem Telefone",
    alwaysAllowDirectChat: true,
  });
  assert.equal(universalWa?.mode, "direct_chat");
  assert.ok(universalWa?.href.startsWith("https://wa.me/?text="));

  // Automated reminder embeds WhatsApp video call link when present
  const reminderWithCall = buildAutomatedReminderText({
    patientName: "Marina Silva",
    date: apptDate,
    whatsappCallLink: "https://call.whatsapp.com/video/AbCdEf123456",
  });
  assert.ok(reminderWithCall.includes("https://call.whatsapp.com/video/AbCdEf123456"));

  // Settings schema validates defaultWhatsappCallLink
  assert.equal(
    whatsappSettingsSchema.safeParse({
      whatsappRemindersEnabled: false,
      whatsappLeadHours: 24,
      whatsappVideoCallsEnabled: true,
      defaultWhatsappCallLink: "https://call.whatsapp.com/video/AbCdEf123456",
    }).success,
    true
  );
  assert.equal(
    whatsappSettingsSchema.safeParse({
      whatsappRemindersEnabled: false,
      whatsappLeadHours: 24,
      whatsappVideoCallsEnabled: true,
      defaultWhatsappCallLink: "https://not-whatsapp.com/video/123",
    }).success,
    false
  );
});
