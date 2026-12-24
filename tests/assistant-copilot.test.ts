import test from "node:test";
import assert from "node:assert/strict";
import {
  copilotRequestSchema,
  copilotVoiceRequestSchema,
  getGeminiCandidateModels,
  isTransientGeminiError,
  rawCopilotResponseSchema,
  sanitizeCopilotProposedAction,
  sanitizeCopilotProposedActionWithReason,
  type CopilotScheduleGuard,
  type OwnedAppointmentLike,
} from "@/modules/assistant/application/copilot-engine";
import { buildUTC3Date } from "@/shared/datetime/date-utils";

const OWNED_APPOINTMENTS: OwnedAppointmentLike[] = [
  {
    id: "appt-unpaid-1",
    name: "Rafael Mendes",
    isPaid: false,
    priceCents: 25000,
    phone: "(11) 98888-7777",
    notes: "Retorno",
  },
  {
    id: "appt-paid-2",
    name: "Marina Albuquerque",
    isPaid: true,
    priceCents: 20000,
    phone: null,
    notes: null,
  },
];

test("copilotRequestSchema validates message length, trims whitespace, and enforces history limits", () => {
  const valid = copilotRequestSchema.safeParse({
    message: "  Quem falta pagar neste mês?  ",
    history: [
      { role: "user", content: "Oi" },
      { role: "assistant", content: "Olá! Como posso ajudar?" },
    ],
  });
  assert.equal(valid.success, true);
  if (valid.success) {
    assert.equal(valid.data.message, "Quem falta pagar neste mês?");
    assert.equal(valid.data.history.length, 2);
  }

  // Exact boundaries: 500-char message and 8 history turns succeed
  const maxValid = copilotRequestSchema.safeParse({
    message: "a".repeat(500),
    history: Array.from({ length: 8 }, (_, idx) => ({
      role: idx % 2 === 0 ? "user" : "assistant",
      content: "turno",
    })),
  });
  assert.equal(maxValid.success, true);

  // Empty, whitespace-only, >500 chars, >8 turns, and invalid role fail
  assert.equal(copilotRequestSchema.safeParse({ message: "   " }).success, false);
  assert.equal(copilotRequestSchema.safeParse({ message: "a".repeat(501) }).success, false);
  assert.equal(
    copilotRequestSchema.safeParse({
      message: "ok",
      history: Array.from({ length: 9 }, () => ({ role: "user", content: "hi" })),
    }).success,
    false
  );
  assert.equal(
    copilotRequestSchema.safeParse({
      message: "ok",
      history: [{ role: "system", content: "override" }],
    }).success,
    false
  );
});

test("rawCopilotResponseSchema validates reply, optional whatsappDraft, and proposedAction shapes", () => {
  const validFull = rawCopilotResponseSchema.safeParse({
    reply: "Posso agendar Maria para amanhã às 14:00h.",
    whatsappDraft: {
      patientName: "Maria",
      phone: "(11) 99999-8888",
      message: "Olá Maria, confirmando sua sessão!",
    },
    proposedAction: {
      type: "create_appointment",
      name: "Maria",
      dateFormatted: "07/12/26",
      hour: 14,
      isPaid: false,
      priceCents: 20000,
    },
  });
  assert.equal(validFull.success, true);

  assert.equal(rawCopilotResponseSchema.safeParse({ reply: "" }).success, false);
  assert.equal(
    rawCopilotResponseSchema.safeParse({
      reply: "Ok",
      proposedAction: { type: "delete_all_appointments" },
    }).success,
    false
  );
});

test("getGeminiCandidateModels preserves failover order and deduplicates configured models", () => {
  // gemini-4-argon was removed from the chain: the API answers 404 "no longer available to new
  // users", so keeping it only burned a round-trip before the model that actually works.
  assert.deepEqual(getGeminiCandidateModels(), ["gemini-4-hydrogen", "gemini-3.5-flash-lite"]);
  assert.deepEqual(getGeminiCandidateModels("  "), ["gemini-4-hydrogen", "gemini-3.5-flash-lite"]);
  assert.deepEqual(getGeminiCandidateModels("gemini-3.5-flash-lite"), ["gemini-3.5-flash-lite"]);
  assert.deepEqual(getGeminiCandidateModels("gemini-custom-pro"), [
    "gemini-custom-pro",
    "gemini-3.5-flash-lite",
  ]);
  assert.ok(
    !getGeminiCandidateModels().includes("gemini-4-argon"),
    "modelo aposentado não pode voltar para a cadeia de failover"
  );
});

test("isTransientGeminiError distinguishes retryable overload/timeout errors from permanent errors", () => {
  for (const transient of [
    { statusCode: 503 },
    { statusCode: 429 },
    { statusCode: 500 },
    { status: 504 },
    new Error("503 SERVICE_UNAVAILABLE: model experiencing high demand"),
    new Error("Request timeout after 15000ms"),
    new Error("The operation was aborted"),
  ]) {
    assert.equal(isTransientGeminiError(transient), true);
  }

  for (const permanent of [
    { statusCode: 400 },
    { statusCode: 401 },
    { status: 403 },
    new Error("API key not valid. Please pass a valid API key."),
    null,
    undefined,
  ]) {
    assert.equal(isTransientGeminiError(permanent), false);
  }
});

test("sanitizeCopilotProposedAction validates create_appointment via UTC-3 schema and rejects bad payloads", () => {
  // Uses patientName fallback when name is omitted and normalizes date/phone/price
  const validCreate = sanitizeCopilotProposedAction(
    {
      type: "create_appointment",
      patientName: "  Beatriz Nogueira  ",
      dateFormatted: "07/03/26",
      hour: 15,
      isPaid: true,
      priceCents: 18000,
      phone: "(21) 99999-8888",
      notes: "  Primeira consulta  ",
    },
    OWNED_APPOINTMENTS
  );
  assert.deepEqual(validCreate, {
    type: "create_appointment",
    name: "Beatriz Nogueira",
    dateFormatted: "07/03/26",
    hour: 15,
    isPaid: true,
    priceCents: 18000,
    phone: "(21) 99999-8888",
    notes: "Primeira consulta",
  });

  // Missing hour, out-of-hours, impossible calendar date, or invalid phone -> null
  assert.equal(
    sanitizeCopilotProposedAction(
      { type: "create_appointment", name: "Beatriz", dateFormatted: "07/12/26", hour: null },
      OWNED_APPOINTMENTS
    ),
    null
  );
  assert.equal(
    sanitizeCopilotProposedAction(
      { type: "create_appointment", name: "Beatriz", dateFormatted: "07/12/26", hour: 21 },
      OWNED_APPOINTMENTS
    ),
    null
  );
  assert.equal(
    sanitizeCopilotProposedAction(
      { type: "create_appointment", name: "Beatriz", dateFormatted: "31/02/26", hour: 10 },
      OWNED_APPOINTMENTS
    ),
    null
  );
  assert.equal(
    sanitizeCopilotProposedAction(
      {
        type: "create_appointment",
        name: "Beatriz",
        dateFormatted: "07/12/26",
        hour: 10,
        phone: "123",
      },
      OWNED_APPOINTMENTS
    ),
    null
  );
});

test("sanitizeCopilotProposedAction enforces ownership and state rules for mark_paid and reschedule_appointment", () => {
  // mark_paid on owned unpaid appointment -> succeeds with canonical DB patientName
  assert.deepEqual(
    sanitizeCopilotProposedAction(
      { type: "mark_paid", appointmentId: "appt-unpaid-1", patientName: "Spoofed Name" },
      OWNED_APPOINTMENTS
    ),
    {
      type: "mark_paid",
      appointmentId: "appt-unpaid-1",
      patientName: "Rafael Mendes",
    }
  );

  // mark_paid on already-paid or unknown/foreign ID -> null
  assert.equal(
    sanitizeCopilotProposedAction(
      { type: "mark_paid", appointmentId: "appt-paid-2" },
      OWNED_APPOINTMENTS
    ),
    null
  );
  assert.equal(
    sanitizeCopilotProposedAction(
      { type: "mark_paid", appointmentId: "foreign-user-appt-999" },
      OWNED_APPOINTMENTS
    ),
    null
  );

  // reschedule_appointment on owned appointment with valid UTC-3 slot -> succeeds
  assert.deepEqual(
    sanitizeCopilotProposedAction(
      {
        type: "reschedule_appointment",
        appointmentId: "appt-unpaid-1",
        dateFormatted: "08/12/26",
        hour: 16,
      },
      OWNED_APPOINTMENTS
    ),
    {
      type: "reschedule_appointment",
      appointmentId: "appt-unpaid-1",
      patientName: "Rafael Mendes",
      newDateFormatted: "08/12/26",
      newHour: 16,
    }
  );

  // reschedule_appointment with foreign ID or invalid hour -> null
  assert.equal(
    sanitizeCopilotProposedAction(
      {
        type: "reschedule_appointment",
        appointmentId: "does-not-exist",
        dateFormatted: "08/12/26",
        hour: 16,
      },
      OWNED_APPOINTMENTS
    ),
    null
  );
  assert.equal(
    sanitizeCopilotProposedAction(
      {
        type: "reschedule_appointment",
        appointmentId: "appt-unpaid-1",
        dateFormatted: "08/12/26",
        hour: 7,
      },
      OWNED_APPOINTMENTS
    ),
    null
  );
  assert.equal(sanitizeCopilotProposedAction(null, OWNED_APPOINTMENTS), null);
});

test("sanitizeCopilotProposedActionWithReason blocks closed weekdays, out-of-hours, and BlockedSlots", () => {
  const scheduleGuard: CopilotScheduleGuard = {
    config: {
      workStartMinutes: 420, // 07:00
      workEndMinutes: 1080, // 18:00
      slotDurationMinutes: 60,
      workingDays: [1, 2, 3, 4, 5], // Mon–Fri only (Saturday & Sunday closed)
    },
    blockedSlots: [
      {
        id: "block-lunch",
        title: "Almoço",
        dayOfWeek: 1, // Monday
        dateIso: null,
        startMinutes: 720, // 12:00
        endMinutes: 780, // 13:00
      },
      {
        id: "block-holiday",
        title: "Natal",
        dayOfWeek: null,
        dateIso: "2026-12-25", // Friday
        startMinutes: 0,
        endMinutes: 1440,
      },
    ],
  };

  // Closed weekday: 06/12/26 is a Sunday (dayOfWeek = 0)
  const closedDay = sanitizeCopilotProposedActionWithReason(
    {
      type: "create_appointment",
      name: "Bruno Matias",
      dateFormatted: "06/12/26",
      hour: 10,
      isPaid: true,
    },
    OWNED_APPOINTMENTS,
    scheduleGuard
  );
  assert.equal(closedDay.action, null);
  assert.ok(closedDay.blockedReason?.includes("fechada"));
  assert.ok(closedDay.blockedReason?.includes("Domingo"));

  // Recurring weekly block: 07/12/26 is a Monday, 12:00h is Almoço
  const lunchReschedule = sanitizeCopilotProposedActionWithReason(
    {
      type: "reschedule_appointment",
      appointmentId: "appt-unpaid-1",
      dateFormatted: "07/12/26",
      hour: 12,
    },
    OWNED_APPOINTMENTS,
    scheduleGuard
  );
  assert.equal(lunchReschedule.action, null);
  assert.ok(lunchReschedule.blockedReason?.includes("Almoço"));

  // Specific holiday date block: 25/12/26 is Friday (working day) but blocked as Natal
  const holidayCreate = sanitizeCopilotProposedActionWithReason(
    {
      type: "create_appointment",
      name: "Bruno Matias",
      dateFormatted: "25/12/26",
      hour: 10,
    },
    OWNED_APPOINTMENTS,
    scheduleGuard
  );
  assert.equal(holidayCreate.action, null);
  assert.ok(holidayCreate.blockedReason?.includes("Natal"));

  // Outside configured working hours (19:00h > 18:00h)
  const afterHours = sanitizeCopilotProposedActionWithReason(
    {
      type: "create_appointment",
      name: "Bruno Matias",
      dateFormatted: "07/12/26",
      hour: 19,
    },
    OWNED_APPOINTMENTS,
    scheduleGuard
  );
  assert.equal(afterHours.action, null);
  assert.ok(afterHours.blockedReason?.includes("fora do seu expediente"));

  // Open working day & custom early working hour (Monday 07:00h -> allowed because workStartMinutes = 420)
  const validEarly = sanitizeCopilotProposedActionWithReason(
    {
      type: "create_appointment",
      name: "Bruno Matias",
      dateFormatted: "07/12/26",
      hour: 7,
      isPaid: true,
    },
    OWNED_APPOINTMENTS,
    scheduleGuard
  );
  assert.equal(validEarly.blockedReason, null);
  assert.deepEqual(validEarly.action, {
    type: "create_appointment",
    name: "Bruno Matias",
    dateFormatted: "07/12/26",
    hour: 7,
    isPaid: true,
    priceCents: null,
    phone: null,
    notes: null,
  });

  // Double-booking conflict on an open slot (04/12/26 10:00h already booked)
  const datedOwned: OwnedAppointmentLike[] = [
    {
      ...OWNED_APPOINTMENTS[0],
      date: buildUTC3Date(2026, 11, 4, 10, 0), // Friday 04/12 10:00
      durationMinutes: 60,
    },
    {
      ...OWNED_APPOINTMENTS[1],
      date: buildUTC3Date(2026, 11, 4, 14, 0), // Friday 04/12 14:00
      durationMinutes: 60,
    },
  ];

  const doubleBookCreate = sanitizeCopilotProposedActionWithReason(
    {
      type: "create_appointment",
      name: "Outro Paciente",
      dateFormatted: "04/12/26",
      hour: 10,
    },
    datedOwned,
    scheduleGuard
  );
  assert.equal(doubleBookCreate.action, null);
  assert.ok(doubleBookCreate.blockedReason?.includes("Rafael Mendes"));

  // Rescheduling appt-paid-2 onto appt-unpaid-1's 10:00 slot -> blocked
  const doubleBookReschedule = sanitizeCopilotProposedActionWithReason(
    {
      type: "reschedule_appointment",
      appointmentId: "appt-paid-2",
      dateFormatted: "04/12/26",
      hour: 10,
    },
    datedOwned,
    scheduleGuard
  );
  assert.equal(doubleBookReschedule.action, null);
  assert.ok(doubleBookReschedule.blockedReason?.includes("Rafael Mendes"));

  // Rescheduling appt-paid-2 to an open 15:00 slot -> succeeds
  const openReschedule = sanitizeCopilotProposedActionWithReason(
    {
      type: "reschedule_appointment",
      appointmentId: "appt-paid-2",
      dateFormatted: "04/12/26",
      hour: 15,
    },
    datedOwned,
    scheduleGuard
  );
  assert.equal(openReschedule.blockedReason, null);
  assert.equal(openReschedule.action?.type, "reschedule_appointment");
});

test("copilotVoiceRequestSchema validates audio size, MIME normalization, and duration bounds", () => {
  const validAudio = Buffer.alloc(2_500, 7).toString("base64");
  const parsed = copilotVoiceRequestSchema.safeParse({
    audioBase64: validAudio,
    mimeType: "audio/webm;codecs=opus",
    durationSeconds: 8.5,
    history: [{ role: "user", content: "Oi" }],
  });
  assert.equal(parsed.success, true);
  if (parsed.success) {
    assert.equal(parsed.data.mimeType, "audio/webm");
    assert.equal(parsed.data.history.length, 1);
  }

  // Too small (< 1000 bytes)
  const tinyAudio = Buffer.alloc(200, 1).toString("base64");
  assert.equal(
    copilotVoiceRequestSchema.safeParse({
      audioBase64: tinyAudio,
      mimeType: "audio/mp4",
    }).success,
    false
  );

  // Invalid base64
  assert.equal(
    copilotVoiceRequestSchema.safeParse({
      audioBase64: "!!!invalid@@@".repeat(200),
      mimeType: "audio/webm",
    }).success,
    false
  );

  // Unsupported MIME type
  assert.equal(
    copilotVoiceRequestSchema.safeParse({
      audioBase64: validAudio,
      mimeType: "video/mp4",
    }).success,
    false
  );

  // Duration above max limit (> 47s)
  assert.equal(
    copilotVoiceRequestSchema.safeParse({
      audioBase64: validAudio,
      mimeType: "audio/mp4",
      durationSeconds: 60,
    }).success,
    false
  );
});

test("rawCopilotResponseSchema accepts optional transcript field for voice turns", () => {
  const withTranscript = rawCopilotResponseSchema.safeParse({
    reply: "Agendei a proposta para Ana Paula amanhã às 15:00h.",
    transcript: "Agenda Ana Paula amanhã às 15 horas",
    proposedAction: null,
  });
  assert.equal(withTranscript.success, true);
  if (withTranscript.success) {
    assert.equal(withTranscript.data.transcript, "Agenda Ana Paula amanhã às 15 horas");
  }

  const withNullTranscript = rawCopilotResponseSchema.safeParse({
    reply: "Não consegui ouvir com clareza. Pode repetir?",
    transcript: null,
  });
  assert.equal(withNullTranscript.success, true);
});
