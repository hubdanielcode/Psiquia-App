"use server";

import { GoogleGenAI } from "@google/genai";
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
  formatBRL,
} from "@/lib/assistant-utils";
import {
  DEFAULT_SCHEDULE_CONFIG,
  type BlockedSlotDTO,
  type ScheduleConfigDTO,
} from "@/lib/clinic-utils";
import { computePublicAvailableSlots } from "@/lib/booking-utils";
import {
  copilotRequestSchema,
  getGeminiCandidateModels,
  isTransientGeminiError,
  rawCopilotResponseSchema,
  sanitizeCopilotProposedAction,
  type CopilotHistoryTurn,
  type CopilotProposedAction,
  type CopilotReplyDTO,
  type CopilotWhatsAppDraft,
} from "@/lib/assistant-copilot";
import { getFriendlyErrorMessage } from "@/lib/friendly-errors";
import type { ActionResult } from "@/actions/auth";

export type {
  CopilotHistoryTurn,
  CopilotProposedAction,
  CopilotReplyDTO,
  CopilotWhatsAppDraft,
};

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
        isPaid: {
          type: "boolean",
          nullable: true,
          description:
            "True se o profissional informou que o paciente já pagou a sessão; false caso contrário.",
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

  const [subscription, appointments, scheduleRow, blockRows] = await Promise.all([
    prisma.subscription.findUnique({ where: { userId } }),
    prisma.appointment.findMany({
      where: { userId },
      orderBy: { date: "asc" },
      take: 150,
    }),
    prisma.clinicScheduleConfig.findUnique({ where: { userId } }),
    prisma.blockedSlot.findMany({ where: { userId } }),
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

  const freeSlots = computePublicAvailableSlots(
    scheduleConfig,
    blockedSlots,
    appointments,
    now,
    7,
    0
  );

  const compactAppointments = appointments.map((a) => ({
    id: a.id,
    name: a.name,
    dateFormatted: formatDateDDMMMMYYYY(a.date),
    hour: getUTC3Parts(a.date).hour,
    hourLabel: formatHourUTC3(a.date),
    durationMinutes: a.durationMinutes,
    isPaid: a.isPaid,
    priceBRL: typeof a.priceCents === "number" ? formatBRL(a.priceCents) : null,
    phone: a.phone,
    notes: a.notes,
  }));

  const compactFreeSlots = freeSlots.map((d) => ({
    day: `${d.weekdayShort} (${d.dateFormatted})`,
    freeHours: d.slots.map((s) => s.label),
  }));

  const systemInstruction = [
    "Você é o Copiloto IA do Marcaí Pro, assistente clínico de agenda e financeiro para profissionais brasileiros.",
    "Regras obrigatórias:",
    "- Responda sempre em Português do Brasil (PT-BR), de forma cordial, direta e útil.",
    "- Todas as datas e horários são estritamente no fuso horário de Brasília (UTC-3).",
    "- Horário comercial válido para agendamentos: horas inteiras de 08:00h (8) até 20:00h (20).",
    "- Formato de data obrigatório em proposedAction.dateFormatted: DD/MMMM/YYYY com mês em português (ex: 07/Dezembro/2026).",
    "- Nunca invente pacientes, valores ou IDs que não estejam no contexto fornecido.",
    "- Se o profissional pedir para agendar ou remarcar SEM informar o horário (hora entre 08:00h e 20:00h), NÃO chute o horário: pergunte qual horário ele prefere (sugerindo horários livres disponíveis na data) e deixe proposedAction como null até ele informar.",
    "- Para ações que alteram a agenda (create_appointment, mark_paid, reschedule_appointment) quando todos os dados obrigatórios (paciente, data e hora) estiverem claros, preencha proposedAction (incluindo isPaid=true se o paciente já pagou) e explique no campo reply o que será feito ao clicar em Confirmar.",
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
    const candidateModels = getGeminiCandidateModels(process.env.GEMINI_MODEL);

    let rawText = "";
    let lastError: unknown = null;

    for (const candidateModel of candidateModels) {
      try {
        const interaction = await ai.interactions.create(
          {
            model: candidateModel,
            system_instruction: systemInstruction,
            input: userPrompt,
            store: false,
            response_format: {
              type: "text",
              mime_type: "application/json",
              schema: COPILOT_JSON_SCHEMA,
            },
            generation_config: {
              max_output_tokens: 2048,
              thinking_level: "low",
            },
          },
          {
            timeout_ms: 15_000,
            retries: { strategy: "none" },
          }
        );

        const text = interaction.output_text?.trim() ?? "";
        if (text) {
          rawText = text;
          break;
        }
      } catch (modelError) {
        lastError = modelError;
        const isTransient = isTransientGeminiError(modelError);

        console.warn(
          `[assistant] Model ${candidateModel} failed (transient=${isTransient}):`,
          modelError instanceof Error ? modelError.message : modelError
        );

        if (!isTransient) {
          throw modelError;
        }
      }
    }

    if (!rawText) {
      if (lastError) {
        return {
          success: false,
          message:
            "O serviço de IA está com alta demanda no momento. Aguarde alguns segundos e tente novamente.",
        };
      }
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
    const safeAction = sanitizeCopilotProposedAction(
      validated.data.proposedAction,
      appointments
    );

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
