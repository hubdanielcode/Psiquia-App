import { z } from "zod";
import { appointmentInputSchema } from "./validations";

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
}

export const DEFAULT_GEMINI_PRIMARY_MODEL = "gemini-4-hydrogen";
export const GEMINI_FALLBACK_MODELS = [
  "gemini-3.5-flash-lite",
  "gemini-4-argon",
] as const;

export const copilotRequestSchema = z.object({
  message: z
    .string()
    .trim()
    .min(1, "Digite uma mensagem para o assistente.")
    .max(500, "A mensagem deve ter no máximo 500 caracteres."),
  history: z
    .array(
      z.object({
        role: z.enum(["user", "assistant"]),
        content: z.string().trim().min(1).max(4000),
      })
    )
    .max(8)
    .optional()
    .default([]),
});

export const rawCopilotResponseSchema = z.object({
  reply: z.string().min(1),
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
  isPaid: boolean;
  priceCents: number | null;
  phone: string | null;
  notes: string | null;
}

/**
 * Returns the deduplicated Gemini model failover chain per Learned Rule #4:
 * configured primary (default gemini-4-hydrogen) -> gemini-3.5-flash-lite -> gemini-4-argon.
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
    errMsg.includes("aborted")
  );
}

/**
 * Validates and sanitizes an AI-proposed action against the user's real owned appointments
 * and the strict UTC-3 appointmentInputSchema. Returns null if any check fails.
 */
export function sanitizeCopilotProposedAction(
  rawAction: RawCopilotProposedAction | null | undefined,
  ownedAppointments: OwnedAppointmentLike[]
): CopilotProposedAction | null {
  if (!rawAction) return null;

  if (rawAction.type === "create_appointment") {
    const check = appointmentInputSchema.safeParse({
      name: rawAction.name ?? rawAction.patientName ?? "",
      dateFormatted: rawAction.dateFormatted ?? "",
      hour: rawAction.hour ?? -1,
      isPaid: Boolean(rawAction.isPaid),
      priceCents: rawAction.priceCents ?? null,
      phone: rawAction.phone ?? null,
      notes: rawAction.notes ?? null,
    });
    if (!check.success) return null;

    return {
      type: "create_appointment",
      name: check.data.name,
      dateFormatted: check.data.dateFormatted,
      hour: check.data.hour,
      isPaid: check.data.isPaid,
      priceCents: check.data.priceCents,
      phone: check.data.phone,
      notes: check.data.notes,
    };
  }

  if (rawAction.type === "mark_paid" && rawAction.appointmentId) {
    const target = ownedAppointments.find((a) => a.id === rawAction.appointmentId);
    if (!target || target.isPaid) return null;

    return {
      type: "mark_paid",
      appointmentId: target.id,
      patientName: target.name,
    };
  }

  if (rawAction.type === "reschedule_appointment" && rawAction.appointmentId) {
    const target = ownedAppointments.find((a) => a.id === rawAction.appointmentId);
    if (!target) return null;

    const check = appointmentInputSchema.safeParse({
      name: target.name,
      dateFormatted: rawAction.dateFormatted ?? "",
      hour: rawAction.hour ?? -1,
      priceCents: target.priceCents,
      phone: target.phone,
      notes: target.notes,
    });
    if (!check.success) return null;

    return {
      type: "reschedule_appointment",
      appointmentId: target.id,
      patientName: target.name,
      newDateFormatted: check.data.dateFormatted,
      newHour: check.data.hour,
    };
  }

  return null;
}
