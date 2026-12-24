import { z } from "zod";
import { appointmentInputSchema, flexibleAppointmentInputSchema } from "@/modules/appointments/presentation/schemas/appointment.schema";
import {
  estimateBase64DecodedBytes,
  MAX_VOICE_AUDIO_BYTES,
  MAX_VOICE_DURATION_SECONDS,
  MIN_VOICE_AUDIO_BYTES,
  MIN_VOICE_DURATION_SECONDS,
  normalizeAudioMimeType,
  type SupportedVoiceMimeType,
} from "@/modules/assistant/presentation/voice-utils";
import {
  checkScheduleAvailabilityForDate,
  findOverlappingAppointment,
  formatAppointmentConflictMessage,
  type BlockedSlotDTO,
  type ExistingAppointmentInterval,
  type ScheduleConfigDTO,
} from "@/modules/clinical/domain/clinic-utils";

export interface CopilotHistoryTurn {
  role: "user" | "assistant";
  content: string;
}

export type CopilotProposedAction =
  | {
      type: "create_appointment";
      name: string;
      dateFormatted: string;
      hour: number;
      isPaid: boolean;
      priceCents: number | null;
      phone: string | null;
      notes: string | null;
    }
  | {
      type: "mark_paid";
      appointmentId: string;
      patientName: string;
    }
  | {
      type: "reschedule_appointment";
      appointmentId: string;
      patientName: string;
      newDateFormatted: string;
      newHour: number;
    };

export interface CopilotWhatsAppDraft {
  patientName: string;
  phone: string | null;
  message: string;
}

export interface CopilotReplyDTO {
  reply: string;
  proposedAction: CopilotProposedAction | null;
  whatsappDraft: CopilotWhatsAppDraft | null;
  /** Cleaned PT-BR transcript returned when the turn originated from a voice recording. */
  transcript?: string | null;
}

export const DEFAULT_GEMINI_PRIMARY_MODEL = "gemini-4-hydrogen";
/**
 * Failover chain. `gemini-4-argon` is retired: the API answers 404 "no longer available to new
 * users" for every call, so it only burned a round-trip. `gemini-3.5-flash-lite` stays last on
 * purpose: it is the model that actually answers when the flagships are rate-limited or return
 * 503 "high demand", and it is the cheapest of the three.
 */
export const GEMINI_FALLBACK_MODELS = ["gemini-3.5-flash-lite"] as const;

const copilotHistorySchema = z
  .array(
    z.object({
      role: z.enum(["user", "assistant"]),
      content: z.string().trim().min(1).max(4000),
    })
  )
  .max(8)
  .optional()
  .default([]);

export const copilotRequestSchema = z.object({
  message: z
    .string()
    .trim()
    .min(1, "Digite uma mensagem para o assistente.")
    .max(500, "A mensagem deve ter no máximo 500 caracteres."),
  history: copilotHistorySchema,
});

export const copilotVoiceRequestSchema = z.object({
  audioBase64: z
    .string()
    .trim()
    .min(1, "Nenhum áudio foi capturado.")
    .superRefine((val, ctx) => {
      const bytes = estimateBase64DecodedBytes(val);
      if (bytes < 0) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Formato de áudio inválido.",
        });
        return;
      }
      if (bytes < MIN_VOICE_AUDIO_BYTES) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "O áudio ficou muito curto. Segure e fale um pouco mais perto do microfone.",
        });
        return;
      }
      if (bytes > MAX_VOICE_AUDIO_BYTES) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "O áudio excedeu o tamanho máximo permitido (1,5 MB). Tente um comando mais direto.",
        });
      }
    }),
  mimeType: z
    .string()
    .trim()
    .transform((raw, ctx): SupportedVoiceMimeType => {
      const normalized = normalizeAudioMimeType(raw);
      if (!normalized) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Formato de áudio não suportado pelo navegador.",
        });
        return z.NEVER;
      }
      return normalized;
    }),
  durationSeconds: z
    .number()
    .finite()
    .min(MIN_VOICE_DURATION_SECONDS, "O áudio ficou muito curto. Tente falar novamente.")
    .max(
      MAX_VOICE_DURATION_SECONDS + 2,
      `O comando de voz deve ter no máximo ${MAX_VOICE_DURATION_SECONDS} segundos.`
    )
    .optional(),
  history: copilotHistorySchema,
});

export const rawCopilotResponseSchema = z.object({
  reply: z.string().min(1),
  transcript: z.string().nullable().optional(),
  whatsappDraft: z
    .object({
      patientName: z.string().min(1),
      phone: z.string().nullable().optional(),
      message: z.string().min(1),
    })
    .nullable()
    .optional(),
  proposedAction: z
    .object({
      type: z.enum(["create_appointment", "mark_paid", "reschedule_appointment"]),
      appointmentId: z.string().nullable().optional(),
      name: z.string().nullable().optional(),
      patientName: z.string().nullable().optional(),
      dateFormatted: z.string().nullable().optional(),
      hour: z.number().int().nullable().optional(),
      minute: z.number().int().min(0).max(59).nullable().optional(),
      isPaid: z.boolean().nullable().optional(),
      priceCents: z.number().int().nullable().optional(),
      phone: z.string().nullable().optional(),
      notes: z.string().nullable().optional(),
    })
    .nullable()
    .optional(),
});

export type RawCopilotProposedAction = NonNullable<
  z.infer<typeof rawCopilotResponseSchema>["proposedAction"]
>;

export interface OwnedAppointmentLike {
  id: string;
  name: string;
  date?: Date | string;
  durationMinutes?: number | null;
  isPaid: boolean;
  priceCents: number | null;
  phone: string | null;
  notes: string | null;
}

/**
 * Returns the deduplicated Gemini model failover chain:
 * configured primary (default `gemini-4-hydrogen`) followed by fallback models.
 *
 * @param configuredModel - Optional model name configured via environment variable.
 * @returns Ordered, deduplicated list of Gemini model identifiers to attempt.
 */
export function getGeminiCandidateModels(
  configuredModel?: string | null
): string[] {
  const primary = configuredModel?.trim() || DEFAULT_GEMINI_PRIMARY_MODEL;
  return Array.from(new Set([primary, ...GEMINI_FALLBACK_MODELS]));
}

/**
 * Classifies whether a Gemini SDK error is transient (503/429/500/504, high demand, timeout)
 * and eligible for immediate failover to the next candidate model.
 *
 * @param modelError - Caught error value thrown by the Gemini SDK call.
 * @returns `true` when the failure is transient and failover should be attempted.
 */
export function isTransientGeminiError(modelError: unknown): boolean {
  const statusCode =
    typeof modelError === "object" && modelError !== null && "statusCode" in modelError
      ? Number((modelError as { statusCode?: unknown }).statusCode)
      : typeof modelError === "object" && modelError !== null && "status" in modelError
        ? Number((modelError as { status?: unknown }).status)
        : NaN;

  const errMsg = modelError instanceof Error ? modelError.message.toLowerCase() : "";

  return (
    statusCode === 503 ||
    statusCode === 429 ||
    statusCode === 500 ||
    statusCode === 504 ||
    errMsg.includes("high demand") ||
    errMsg.includes("service_unavailable") ||
    errMsg.includes("timeout") ||
    errMsg.includes("aborted") ||
    // Per-model daily quota on the free tier ("limit: 0 requests per day on Free Tier").
    // It is a limit of that model, not of the account, so the next candidate is tried.
    errMsg.includes("rate limit exceeded") ||
    errMsg.includes("resource_exhausted")
  );
}

export interface CopilotScheduleGuard {
  config: ScheduleConfigDTO;
  blockedSlots: BlockedSlotDTO[];
}

export interface SanitizedCopilotActionResult {
  action: CopilotProposedAction | null;
  blockedReason: string | null;
}

/**
 * Validates and sanitizes an AI-proposed action against the user's real owned appointments,
 * the strict UTC-3 schema, and (when provided) the clinic's working days, hours, and blocked slots.
 *
 * @param rawAction - Untrusted action object proposed by the Gemini Copilot.
 * @param ownedAppointments - Appointments owned by the authenticated user for ownership and conflict checks.
 * @param scheduleGuard - Optional clinic schedule configuration and blocked slots to enforce availability.
 * @returns Object with the sanitized `action` (or `null`) and an optional PT-BR `blockedReason`.
 */
export function sanitizeCopilotProposedActionWithReason(
  rawAction: RawCopilotProposedAction | null | undefined,
  ownedAppointments: OwnedAppointmentLike[],
  scheduleGuard?: CopilotScheduleGuard
): SanitizedCopilotActionResult {
  if (!rawAction) return { action: null, blockedReason: null };

  if (rawAction.type === "create_appointment") {
    if (scheduleGuard) {
      const check = flexibleAppointmentInputSchema.safeParse({
        name: rawAction.name ?? rawAction.patientName ?? "",
        dateFormatted: rawAction.dateFormatted ?? "",
        hour: rawAction.hour ?? -1,
        minute: rawAction.minute ?? 0,
        durationMinutes: scheduleGuard.config.slotDurationMinutes,
        isPaid: Boolean(rawAction.isPaid),
        priceCents: rawAction.priceCents ?? null,
        phone: rawAction.phone ?? null,
        notes: rawAction.notes ?? null,
      });
      if (!check.success) return { action: null, blockedReason: null };

      const blockedReason = checkScheduleAvailabilityForDate(
        check.data.date,
        check.data.durationMinutes,
        scheduleGuard.config,
        scheduleGuard.blockedSlots
      );
      if (blockedReason) {
        return { action: null, blockedReason };
      }

      const datedOwned = ownedAppointments.filter(
        (a): a is OwnedAppointmentLike & ExistingAppointmentInterval =>
          a.date !== undefined
      );
      const conflict = findOverlappingAppointment(
        check.data.date,
        check.data.durationMinutes,
        datedOwned
      );
      if (conflict) {
        return {
          action: null,
          blockedReason: formatAppointmentConflictMessage(conflict),
        };
      }

      return {
        action: {
          type: "create_appointment",
          name: check.data.name,
          dateFormatted: check.data.dateFormatted,
          hour: check.data.hour,
          isPaid: check.data.isPaid,
          priceCents: check.data.priceCents,
          phone: check.data.phone,
          notes: check.data.notes,
        },
        blockedReason: null,
      };
    }

    const check = appointmentInputSchema.safeParse({
      name: rawAction.name ?? rawAction.patientName ?? "",
      dateFormatted: rawAction.dateFormatted ?? "",
      hour: rawAction.hour ?? -1,
      isPaid: Boolean(rawAction.isPaid),
      priceCents: rawAction.priceCents ?? null,
      phone: rawAction.phone ?? null,
      notes: rawAction.notes ?? null,
    });
    if (!check.success) return { action: null, blockedReason: null };

    return {
      action: {
        type: "create_appointment",
        name: check.data.name,
        dateFormatted: check.data.dateFormatted,
        hour: check.data.hour,
        isPaid: check.data.isPaid,
        priceCents: check.data.priceCents,
        phone: check.data.phone,
        notes: check.data.notes,
      },
      blockedReason: null,
    };
  }

  if (rawAction.type === "mark_paid" && rawAction.appointmentId) {
    const target = ownedAppointments.find((a) => a.id === rawAction.appointmentId);
    if (!target || target.isPaid) return { action: null, blockedReason: null };

    return {
      action: {
        type: "mark_paid",
        appointmentId: target.id,
        patientName: target.name,
      },
      blockedReason: null,
    };
  }

  if (rawAction.type === "reschedule_appointment" && rawAction.appointmentId) {
    const target = ownedAppointments.find((a) => a.id === rawAction.appointmentId);
    if (!target) return { action: null, blockedReason: null };

    if (scheduleGuard) {
      const targetDuration =
        typeof target.durationMinutes === "number" && target.durationMinutes > 0
          ? target.durationMinutes
          : scheduleGuard.config.slotDurationMinutes;
      const check = flexibleAppointmentInputSchema.safeParse({
        name: target.name,
        dateFormatted: rawAction.dateFormatted ?? "",
        hour: rawAction.hour ?? -1,
        minute: rawAction.minute ?? 0,
        durationMinutes: targetDuration,
        priceCents: target.priceCents,
        phone: target.phone,
        notes: target.notes,
      });
      if (!check.success) return { action: null, blockedReason: null };

      const blockedReason = checkScheduleAvailabilityForDate(
        check.data.date,
        check.data.durationMinutes,
        scheduleGuard.config,
        scheduleGuard.blockedSlots
      );
      if (blockedReason) {
        return { action: null, blockedReason };
      }

      const datedOwned = ownedAppointments.filter(
        (a): a is OwnedAppointmentLike & ExistingAppointmentInterval =>
          a.date !== undefined
      );
      const conflict = findOverlappingAppointment(
        check.data.date,
        check.data.durationMinutes,
        datedOwned,
        target.id
      );
      if (conflict) {
        return {
          action: null,
          blockedReason: formatAppointmentConflictMessage(conflict),
        };
      }

      return {
        action: {
          type: "reschedule_appointment",
          appointmentId: target.id,
          patientName: target.name,
          newDateFormatted: check.data.dateFormatted,
          newHour: check.data.hour,
        },
        blockedReason: null,
      };
    }

    const check = appointmentInputSchema.safeParse({
      name: target.name,
      dateFormatted: rawAction.dateFormatted ?? "",
      hour: rawAction.hour ?? -1,
      priceCents: target.priceCents,
      phone: target.phone,
      notes: target.notes,
    });
    if (!check.success) return { action: null, blockedReason: null };

    return {
      action: {
        type: "reschedule_appointment",
        appointmentId: target.id,
        patientName: target.name,
        newDateFormatted: check.data.dateFormatted,
        newHour: check.data.hour,
      },
      blockedReason: null,
    };
  }

  return { action: null, blockedReason: null };
}

/**
 * Validates and sanitizes an AI-proposed action against the user's real owned appointments
 * and the strict UTC-3 schema (plus optional clinic schedule guard).
 *
 * @param rawAction - Untrusted action object proposed by the Gemini Copilot.
 * @param ownedAppointments - Appointments owned by the authenticated user.
 * @param scheduleGuard - Optional clinic schedule configuration and blocked slots.
 * @returns Sanitized {@link CopilotProposedAction}, or `null` if any validation or guard fails.
 */
export function sanitizeCopilotProposedAction(
  rawAction: RawCopilotProposedAction | null | undefined,
  ownedAppointments: OwnedAppointmentLike[],
  scheduleGuard?: CopilotScheduleGuard
): CopilotProposedAction | null {
  return sanitizeCopilotProposedActionWithReason(
    rawAction,
    ownedAppointments,
    scheduleGuard
  ).action;
}
