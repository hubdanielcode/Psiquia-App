"use server";

import { GoogleGenAI } from "@google/genai";
import { z } from "zod";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { isProSubscription } from "@/lib/billing";
import {
  formatDateDDMMMMYYYY,
  formatHourLabel,
  formatHourUTC3,
  getUTC3Parts,
} from "@/lib/date-utils";
import {
  computeFinancialSummary,
  findFreeSlotsInRange,
  formatBRL,
} from "@/lib/assistant-utils";
import { appointmentInputSchema } from "@/lib/validations";
import { getFriendlyErrorMessage } from "@/lib/friendly-errors";
import type { ActionResult } from "@/actions/auth";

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

const copilotRequestSchema = z.object({
  message: z
    .string()
    .trim()
    .min(1, "Digite uma mensagem para o assistente.")
    .max(500, "A mensagem deve ter no máximo 500 caracteres."),
  history: z
    .array(
      z.object({
        role: z.enum(["user", "assistant"]),
        content: z.string().trim().min(1).max(600),
      })
    )
    .max(8)
    .optional()
    .default([]),
});

const rawCopilotResponseSchema = z.object({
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
      priceCents: z.number().int().nullable().optional(),
      phone: z.string().nullable().optional(),
      notes: z.string().nullable().optional(),
    })
    .nullable()
    .optional(),
});

const COPILOT_JSON_SCHEMA = {
  type: "object",
  properties: {
    reply: {
      type: "string",
      description:
        "Resposta clara, natural e objetiva em Português do Brasil (PT-BR) para o profissional.",
    },
    whatsappDraft: {
      type: "object",
      nullable: true,
      description:
        "Preencha apenas se o profissional pedir para redigir uma mensagem de confirmação, cobrança ou reagendamento para WhatsApp.",
      properties: {
        patientName: { type: "string" },
        phone: { type: "string", nullable: true },
        message: { type: "string" },
      },
      required: ["patientName", "message"],
    },
    proposedAction: {
      type: "object",
      nullable: true,
      description:
        "Preencha apenas se o profissional pediu explicitamente para criar um agendamento, remarcar um agendamento existente ou dar baixa em um pagamento. Nunca invente IDs — use apenas IDs reais da lista de agendamentos fornecida.",
      properties: {
        type: {
          type: "string",
          enum: ["create_appointment", "mark_paid", "reschedule_appointment"],
        },
        appointmentId: { type: "string", nullable: true },
        name: { type: "string", nullable: true },
        patientName: { type: "string", nullable: true },
        dateFormatted: {
          type: "string",
          nullable: true,
          description: "Data exata no formato DD/MMMM/YYYY em PT-BR (ex: 07/Dezembro/2026).",
        },
        hour: {
          type: "integer",
          nullable: true,
          description: "Hora inteira entre 8 e 20 (horário comercial UTC-3).",
        },
        priceCents: {
          type: "integer",
          nullable: true,
          description: "Valor da sessão em centavos de BRL (ex: 20000 para R$ 200,00).",
        },
        phone: { type: "string", nullable: true },
        notes: { type: "string", nullable: true },
      },
      required: ["type"],
    },
  },
  required: ["reply"],
};

const WEEKDAY_NAMES_PT_BR = [
  "Domingo",
  "Segunda-feira",
  "Terça-feira",
  "Quarta-feira",
  "Quinta-feira",
  "Sexta-feira",
  "Sábado",
] as const;

function getGeminiApiKey(): string | null {
  const key = (process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || "").trim();
  return key.length > 0 ? key : null;
}

export async function askAssistantCopilotAction(input: {
  message: string;
  history?: CopilotHistoryTurn[];
}): Promise<ActionResult<CopilotReplyDTO>> {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) {
    return { success: false, message: "Sessão expirada. Faça login novamente." };
  }

  const parsed = copilotRequestSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      message: parsed.error.issues[0]?.message ?? "Mensagem inválida.",
    };
  }

  const [subscription, appointments] = await Promise.all([
    prisma.subscription.findUnique({ where: { userId } }),
    prisma.appointment.findMany({
      where: { userId },
      orderBy: { date: "asc" },
      take: 150,
    }),
  ]);

  if (!isProSubscription(subscription)) {
    return {
      success: false,
      message: "O Copiloto IA é exclusivo para assinantes do Marcaí Pro.",
    };
  }

  const apiKey = getGeminiApiKey();
  if (!apiKey) {
    return {
      success: false,
      message:
        "Configure GEMINI_API_KEY no arquivo .env para ativar o chat inteligente com Gemini.",
    };
  }

  const now = new Date();
  const nowParts = getUTC3Parts(now);
  const finance = computeFinancialSummary(appointments, now);
  const freeSlots = findFreeSlotsInRange(appointments, now, 7);

  const compactAppointments = appointments.map((a) => ({
    id: a.id,
    name: a.name,
    dateFormatted: formatDateDDMMMMYYYY(a.date),
    hour: getUTC3Parts(a.date).hour,
    hourLabel: formatHourUTC3(a.date),
    isPaid: a.isPaid,
    priceBRL: typeof a.priceCents === "number" ? formatBRL(a.priceCents) : null,
    phone: a.phone,
    notes: a.notes,
  }));

  const compactFreeSlots = freeSlots.map((d) => ({
    day: `${d.weekdayShort} (${d.dateFormatted})`,
    freeHours: d.freeHours.map((h) => formatHourLabel(h)),
  }));

  const systemInstruction = [
    "Você é o Copiloto IA do Marcaí Pro, assistente clínico de agenda e financeiro para profissionais brasileiros.",
    "Regras obrigatórias:",
    "- Responda sempre em Português do Brasil (PT-BR), de forma cordial, direta e útil.",
    "- Todas as datas e horários são estritamente no fuso horário de Brasília (UTC-3).",
    "- Horário comercial válido para agendamentos: horas inteiras de 08:00h (8) até 20:00h (20).",
    "- Formato de data obrigatório em proposedAction.dateFormatted: DD/MMMM/YYYY com mês em português (ex: 07/Dezembro/2026).",
    "- Nunca invente pacientes, valores ou IDs que não estejam no contexto fornecido.",
    "- Para ações que alteram a agenda (create_appointment, mark_paid, reschedule_appointment), preencha proposedAction e explique no campo reply o que será feito ao clicar em Confirmar.",
    "- Se o profissional pedir para redigir uma mensagem de cobrança, confirmação ou reagendamento, preencha whatsappDraft com a mensagem pronta e informe o telefone do paciente caso esteja cadastrado.",
    "",
    `Agora (UTC-3): ${WEEKDAY_NAMES_PT_BR[nowParts.dayOfWeek]}, ${formatDateDDMMMMYYYY(now)}, ${String(nowParts.hour).padStart(2, "0")}:${String(nowParts.minute).padStart(2, "0")}h.`,
    `Resumo financeiro do mês atual: recebido=${formatBRL(finance.monthReceivedCents)} (${finance.monthPaidCount} pagas), pendente no mês=${formatBRL(finance.monthPendingCents)} (${finance.monthUnpaidCount} pendentes), total pendente geral=${formatBRL(finance.totalPendingCents)} (${finance.totalUnpaidCount} pendentes).`,
    `Horários livres nos próximos 7 dias (UTC-3): ${JSON.stringify(compactFreeSlots)}`,
    `Agendamentos do profissional: ${JSON.stringify(compactAppointments)}`,
  ].join("\n");

  const conversationTranscript = parsed.data.history
    .slice(-6)
    .map((t) => `${t.role === "user" ? "Profissional" : "Assistente"}: ${t.content}`)
    .join("\n");

  const userPrompt = conversationTranscript
    ? `Histórico recente:\n${conversationTranscript}\n\nMensagem atual do profissional:\n${parsed.data.message}`
    : parsed.data.message;

  try {
    const ai = new GoogleGenAI({ apiKey });
    const model = process.env.GEMINI_MODEL?.trim() || "gemini-4-hydrogen";

    const interaction = await ai.interactions.create({
      model,
      system_instruction: systemInstruction,
      input: userPrompt,
      store: false,
      response_format: {
        type: "text",
        mime_type: "application/json",
        schema: COPILOT_JSON_SCHEMA,
      },
      generation_config: {
        max_output_tokens: 900,
      },
    });

    const rawText = interaction.output_text?.trim();
    if (!rawText) {
      return {
        success: false,
        message: "O assistente não retornou resposta desta vez. Tente novamente.",
      };
    }

    let parsedJson: unknown;
    try {
      parsedJson = JSON.parse(rawText);
    } catch {
      return {
        success: true,
        message: "Resposta recebida.",
        data: {
          reply: rawText,
          proposedAction: null,
          whatsappDraft: null,
        },
      };
    }

    const validated = rawCopilotResponseSchema.safeParse(parsedJson);
    if (!validated.success) {
      return {
        success: true,
        message: "Resposta recebida.",
        data: {
          reply: rawText,
          proposedAction: null,
          whatsappDraft: null,
        },
      };
    }

    // Validate proposedAction strictly against user's real appointments and UTC-3 schema
    let safeAction: CopilotProposedAction | null = null;
    const rawAction = validated.data.proposedAction;

    if (rawAction?.type === "create_appointment") {
      const check = appointmentInputSchema.safeParse({
        name: rawAction.name ?? rawAction.patientName ?? "",
        dateFormatted: rawAction.dateFormatted ?? "",
        hour: rawAction.hour ?? -1,
        priceCents: rawAction.priceCents ?? null,
        phone: rawAction.phone ?? null,
        notes: rawAction.notes ?? null,
      });
      if (check.success) {
        safeAction = {
          type: "create_appointment",
          name: check.data.name,
          dateFormatted: check.data.dateFormatted,
          hour: check.data.hour,
          priceCents: check.data.priceCents,
          phone: check.data.phone,
          notes: check.data.notes,
        };
      }
    } else if (rawAction?.type === "mark_paid" && rawAction.appointmentId) {
      const target = appointments.find((a) => a.id === rawAction.appointmentId);
      if (target && !target.isPaid) {
        safeAction = {
          type: "mark_paid",
          appointmentId: target.id,
          patientName: target.name,
        };
      }
    } else if (
      rawAction?.type === "reschedule_appointment" &&
      rawAction.appointmentId
    ) {
      const target = appointments.find((a) => a.id === rawAction.appointmentId);
      if (target) {
        const check = appointmentInputSchema.safeParse({
          name: target.name,
          dateFormatted: rawAction.dateFormatted ?? "",
          hour: rawAction.hour ?? -1,
          priceCents: target.priceCents,
          phone: target.phone,
          notes: target.notes,
        });
        if (check.success) {
          safeAction = {
            type: "reschedule_appointment",
            appointmentId: target.id,
            patientName: target.name,
            newDateFormatted: check.data.dateFormatted,
            newHour: check.data.hour,
          };
        }
      }
    }

    const whatsappDraft: CopilotWhatsAppDraft | null = validated.data.whatsappDraft
      ? {
          patientName: validated.data.whatsappDraft.patientName,
          phone: validated.data.whatsappDraft.phone ?? null,
          message: validated.data.whatsappDraft.message,
        }
      : null;

    return {
      success: true,
      message: "Resposta gerada com sucesso.",
      data: {
        reply: validated.data.reply,
        proposedAction: safeAction,
        whatsappDraft,
      },
    };
  } catch (error) {
    console.error("askAssistantCopilotAction error:", error);
    return {
      success: false,
      message: getFriendlyErrorMessage(
        error,
        "Não foi possível consultar o Copiloto IA agora. Tente novamente em instantes."
      ),
    };
  }
}
