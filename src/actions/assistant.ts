"use server";

import { logSafeError } from "@/lib/log-safe-error";

import { GoogleGenAI } from "@google/genai";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { getCurrentUserAccessContext, requireProfessionalActionContext } from "@/lib/professional-access.server";
import { isUltraSubscription } from "@/lib/billing";
import { isActiveAppointmentSlotOccupant } from "@/lib/stripe-connect-utils";
import { addDaysUTC3, formatDateDDMMYY, formatHourUTC3, getUTC3Parts } from "@/lib/date-utils";
import { computeFinancialSummary, formatBRL } from "@/lib/assistant-utils";
import { computeProactiveCopilotInsights } from "@/lib/copilot-insights";
import { checkRateLimit, formatRateLimitMessage } from "@/lib/rate-limit";
import { DEFAULT_SCHEDULE_CONFIG, formatMinutesToTimeLabel, type BlockedSlotDTO, type ScheduleConfigDTO } from "@/lib/clinic-utils";
import { computePublicAvailableSlots } from "@/lib/booking-utils";
import {
  copilotRequestSchema,
  copilotVoiceRequestSchema,
  getGeminiCandidateModels,
  isTransientGeminiError,
  rawCopilotResponseSchema,
  sanitizeCopilotProposedActionWithReason,
  type CopilotHistoryTurn,
  type CopilotProposedAction,
  type CopilotReplyDTO,
  type CopilotWhatsAppDraft,
} from "@/lib/assistant-copilot";
import type { SupportedVoiceMimeType } from "@/lib/voice-utils";
import { getFriendlyErrorMessage } from "@/lib/friendly-errors";
import { getServerGeminiApiKey } from "@/lib/gemini-env";
import { recordAiUsageLog } from "@/lib/ai-usage-logger";
import { getAppBaseUrl } from "@/lib/stripe";
import { formatLocationLabel } from "@/lib/directory-utils";
import type { ActionResult } from "@/actions/auth";

export type { CopilotHistoryTurn, CopilotProposedAction, CopilotReplyDTO, CopilotWhatsAppDraft };

const COPILOT_JSON_SCHEMA = {
  type: "object",
  properties: {
    reply: {
      type: "string",
      description: "Resposta clara, natural e objetiva em Português do Brasil (PT-BR) para o profissional.",
    },
    transcript: {
      type: "string",
      nullable: true,
      description:
        "Quando a entrada contiver áudio, preencha com a transcrição limpa e pontuada em Português do Brasil do que o profissional falou. Em mensagens de texto, retorne null.",
    },
    whatsappDraft: {
      type: "object",
      nullable: true,
      description: "Preencha apenas se o profissional pedir para redigir uma mensagem de confirmação, cobrança ou reagendamento para WhatsApp.",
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
        "Preencha apenas se o profissional pediu explicitamente para criar um agendamento, reagendar um agendamento existente ou dar baixa em um pagamento. Nunca invente IDs — use apenas IDs reais da lista de agendamentos fornecida.",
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
          description: "Data exata no formato DD/MM/YY (ex: 07/12/26).",
        },
        hour: {
          type: "integer",
          nullable: true,
          description: "Hora inteira entre 6 e 22 (dentro do expediente configurado em UTC-3).",
        },
        isPaid: {
          type: "boolean",
          nullable: true,
          description: "True se o profissional informou que o paciente já pagou a sessão; false caso contrário.",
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

const WEEKDAY_NAMES_PT_BR = ["Domingo", "Segunda-feira", "Terça-feira", "Quarta-feira", "Quinta-feira", "Sexta-feira", "Sábado"] as const;

function getGeminiApiKey(): string | null {
  return getServerGeminiApiKey();
}

type CopilotTurnPayload =
  | {
      kind: "text";
      message: string;
      history: CopilotHistoryTurn[];
    }
  | {
      kind: "voice";
      audioBase64: string;
      mimeType: SupportedVoiceMimeType;
      history: CopilotHistoryTurn[];
    };

async function executeCopilotTurn(
  userId: string,
  payload: CopilotTurnPayload,
): Promise<ActionResult<CopilotReplyDTO>> {
  const rateCheck = checkRateLimit(`copilot:${userId}`, {
    limit: 20,
    windowMs: 10 * 60_000,
  });
  if (!rateCheck.allowed) {
    return {
      success: false,
      message: formatRateLimitMessage(rateCheck.retryAfterSeconds),
    };
  }

  const apiKey = getGeminiApiKey();
  if (!apiKey) {
    return {
      success: false,
      message: "Configure GEMINI_API_KEY no arquivo .env para ativar o chat inteligente com Gemini.",
    };
  }

  const [subscription, access] = await Promise.all([
    prisma.subscription.findUnique({ where: { userId } }),
    getCurrentUserAccessContext(),
  ]);
  if (!access?.isAdmin && !isUltraSubscription(subscription)) {
    return {
      success: false,
      message: "O Copiloto IA é exclusivo para assinantes do Psiquia Ultra.",
    };
  }

  const now = new Date();
  const recentWindowStart = addDaysUTC3(now, -60);
  const churnWindowStart = addDaysUTC3(now, -180);

  const [recentAndUpcoming, olderUnpaid, churnHistory, scheduleRow, blockRows, patientRows] = await Promise.all([
    prisma.appointment.findMany({
      where: {
        userId,
        date: { gte: recentWindowStart },
      },
      orderBy: { date: "asc" },
      take: 150,
    }),
    prisma.appointment.findMany({
      where: {
        userId,
        isPaid: false,
        date: { lt: recentWindowStart },
      },
      orderBy: { date: "desc" },
      take: 100,
    }),
    prisma.appointment.findMany({
      where: {
        userId,
        date: { gte: churnWindowStart },
      },
      select: {
        id: true,
        name: true,
        patientId: true,
        phone: true,
        date: true,
        durationMinutes: true,
        confirmationStatus: true,
      },
      orderBy: { date: "desc" },
      take: 400,
    }),
    prisma.clinicScheduleConfig.findUnique({
      where: { userId },
      select: {
        workStartMinutes: true,
        workEndMinutes: true,
        slotDurationMinutes: true,
        workingDays: true,
        whatsappNeutralCopy: true,
        bookingEnabled: true,
        bookingSlug: true,
        clinicName: true,
        professionalTitle: true,
        professionalRegistry: true,
        approach: true,
        specialties: true,
        city: true,
        state: true,
        modality: true,
      },
    }),
    prisma.blockedSlot.findMany({ where: { userId } }),
    // LGPD/CFP data minimization: NEVER select CPF, email, or clinical notes for Gemini
    prisma.patient.findMany({
      where: { userId },
      select: {
        name: true,
        defaultPriceCents: true,
        phone: true,
      },
      orderBy: { name: "asc" },
      take: 200,
    }),
  ]);

  // Deduplicate recent/upcoming + older unpaid and exclude expired unpaid checkout holds
  const apptMap = new Map<string, (typeof recentAndUpcoming)[number]>();
  for (const a of olderUnpaid) {
    if (isActiveAppointmentSlotOccupant(a, now)) apptMap.set(a.id, a);
  }
  for (const a of recentAndUpcoming) {
    if (isActiveAppointmentSlotOccupant(a, now)) apptMap.set(a.id, a);
  }
  const appointments = Array.from(apptMap.values()).sort((a, b) => a.date.getTime() - b.date.getTime());

  const nowParts = getUTC3Parts(now);
  const finance = computeFinancialSummary(appointments, now);
  const neutralCopyEnabled = Boolean(scheduleRow?.whatsappNeutralCopy);
  const scheduleConfig: ScheduleConfigDTO = scheduleRow
    ? {
        workStartMinutes: scheduleRow.workStartMinutes,
        workEndMinutes: scheduleRow.workEndMinutes,
        slotDurationMinutes: scheduleRow.slotDurationMinutes,
        workingDays: scheduleRow.workingDays.length > 0 ? scheduleRow.workingDays : DEFAULT_SCHEDULE_CONFIG.workingDays,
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

  const freeSlots = computePublicAvailableSlots(scheduleConfig, blockedSlots, appointments, now, 7, 0);

  // LGPD/CFP data minimization: NEVER forward raw appointment clinical notes to Gemini
  const compactAppointments = recentAndUpcoming.map((a) => ({
    id: a.id,
    name: a.name,
    dateFormatted: formatDateDDMMYY(a.date),
    hour: getUTC3Parts(a.date).hour,
    hourLabel: formatHourUTC3(a.date),
    durationMinutes: a.durationMinutes,
    isPaid: a.isPaid,
    confirmationStatus: a.confirmationStatus,
    priceBRL: typeof a.priceCents === "number" ? formatBRL(a.priceCents) : null,
    phone: a.phone,
    hasNotes: Boolean(a.notes),
  }));

  const compactPatients = patientRows.map((p) => ({
    name: p.name,
    defaultPriceCents: p.defaultPriceCents,
    phone: p.phone,
  }));

  const proactiveInsights = computeProactiveCopilotInsights({
    appointments: churnHistory,
    scheduleConfig,
    blockedSlots,
    now,
    neutralCopy: neutralCopyEnabled,
  });

  const compactFreeSlots = freeSlots.map((d) => ({
    day: `${d.weekdayShort} (${d.dateFormatted})`,
    freeHours: d.slots.map((s) => s.label),
  }));

  const workStartLabel = formatMinutesToTimeLabel(scheduleConfig.workStartMinutes);
  const workEndLabel = formatMinutesToTimeLabel(scheduleConfig.workEndMinutes);
  const openWeekdays = [0, 1, 2, 3, 4, 5, 6].filter((d) => scheduleConfig.workingDays.includes(d)).map((d) => WEEKDAY_NAMES_PT_BR[d]);
  const closedWeekdays = [0, 1, 2, 3, 4, 5, 6].filter((d) => !scheduleConfig.workingDays.includes(d)).map((d) => WEEKDAY_NAMES_PT_BR[d]);

  const compactBlockedSlots = blockedSlots.map((b) => ({
    title: b.title,
    when: b.dateIso ? `Data ${b.dateIso}` : b.dayOfWeek !== null ? `Toda ${WEEKDAY_NAMES_PT_BR[b.dayOfWeek]}` : "Bloqueio",
    interval: `${formatMinutesToTimeLabel(b.startMinutes)}–${formatMinutesToTimeLabel(b.endMinutes)}`,
  }));

  const publicBookingUrl =
    scheduleRow?.bookingEnabled && scheduleRow.bookingSlug ? `${getAppBaseUrl()}/agendar/${scheduleRow.bookingSlug}?src=direct` : null;

  const professionalProfileSummary = [
    scheduleRow?.clinicName ? `Nome/Clínica: ${scheduleRow.clinicName}` : null,
    scheduleRow?.professionalTitle ? `Título: ${scheduleRow.professionalTitle}` : null,
    scheduleRow?.professionalRegistry ? `Registro (CRP): ${scheduleRow.professionalRegistry}` : null,
    scheduleRow?.approach ? `Abordagem: ${scheduleRow.approach}` : null,
    scheduleRow?.specialties && scheduleRow.specialties.length > 0 ? `Especialidades: ${scheduleRow.specialties.join(", ")}` : null,
    `Atendimento: ${formatLocationLabel(scheduleRow?.city, scheduleRow?.state, scheduleRow?.modality)}`,
    publicBookingUrl ? `Link público de agendamento: ${publicBookingUrl}` : null,
  ]
    .filter(Boolean)
    .join(" | ");

  const systemInstruction = [
    "Você é o Copiloto IA do Psiquia Ultra, assistente clínico de agenda, financeiro e divulgação ética para profissionais brasileiros.",
    "Regras obrigatórias:",
    "- Responda sempre em Português do Brasil (PT-BR), de forma cordial, direta e útil.",
    "- Todas as datas e horários são estritamente no fuso horário de Brasília (UTC-3), mas NÃO mencione a sigla 'UTC-3' nas respostas ao profissional (escreva datas e horários naturalmente).",
    `- Expediente configurado do profissional: das ${workStartLabel} até ${workEndLabel} (duração padrão: ${scheduleConfig.slotDurationMinutes} min).`,
    `- Dias de atendimento (agenda aberta): ${openWeekdays.join(", ")}.`,
    `- Dias SEM atendimento (agenda fechada): ${closedWeekdays.length > 0 ? closedWeekdays.join(", ") : "Nenhum (atendimento todos os dias)"}.`,
    `- Bloqueios ativos (almoço, feriados, pausas): ${compactBlockedSlots.length > 0 ? JSON.stringify(compactBlockedSlots) : "Nenhum bloqueio configurado"}.`,
    "- REGRA CRÍTICA DE DISPONIBILIDADE: NUNCA proponha agendar (create_appointment) ou reagendar (reschedule_appointment) em um dia em que a agenda está fechada (fora dos dias de atendimento), fora do expediente configurado, em um horário bloqueado ou em um horário que já tenha outro agendamento (conflito de horário). Se o profissional pedir um dia fechado, horário bloqueado ou já ocupado (mesmo sem informar a hora quando o dia inteiro estiver fechado), informe claramente o motivo, deixe proposedAction como null e sugira horários livres disponíveis.",
    "- Formato de data obrigatório em proposedAction.dateFormatted: DD/MM/YY (ex: 07/12/26).",
    "- Nunca invente pacientes, valores ou IDs que não estejam no contexto fornecido. Se o profissional citar um paciente que consta na lista de pacientes cadastrados, use a grafia exata do nome cadastrado e aproveite automaticamente o valor padrão (defaultPriceCents) e o telefone (phone) caso o profissional não tenha informado outros valores.",
    `- Se o profissional pedir para agendar ou reagendar em um dia ABERTO sem informar o horário (dentro do expediente ${workStartLabel}–${workEndLabel}), NÃO chute o horário: pergunte qual horário ele prefere (sugerindo horários livres disponíveis na data) e deixe proposedAction como null até ele informar.`,
    "- Para ações que alteram a agenda (create_appointment, mark_paid, reschedule_appointment) quando todos os dados obrigatórios (paciente, data aberta e hora disponível) estiverem claros, preencha proposedAction (incluindo isPaid=true se o paciente já pagou) e explique no campo reply o que será feito ao clicar em Confirmar.",
    "- Se o profissional pedir para redigir uma mensagem de cobrança, confirmação ou reagendamento, preencha whatsappDraft com a mensagem pronta e informe o telefone do paciente caso esteja cadastrado. Em qualquer mensagem de lembrete, aviso ou cobrança em whatsappDraft, use SEMPRE apenas o primeiro nome da pessoa para soar mais pessoal.",
    "- COMANDOS DE VOZ: Quando receber um áudio do profissional, transcreva exatamente o pedido de forma limpa e pontuada em PT-BR no campo `transcript` (corrigindo nomes próprios com base nos pacientes cadastrados quando houver correspondência clara). Se o áudio estiver mudo, inaudível ou incompreensível, retorne `transcript` como null, `proposedAction` como null e peça gentilmente em `reply` para o profissional repetir.",
    "- DIVULGAÇÃO ÉTICA (CFP): Quando o profissional pedir bio do Instagram, roteiro de post/carrossel educativo ou texto de divulgação de horários abertos, siga estritamente o Código de Ética Profissional do Psicólogo (CFP): use tom informativo e psicoeducativo, inclua o registro (CRP) e o link público de agendamento quando disponíveis no perfil abaixo, e NUNCA faça promessa de cura, resultados garantidos, sensacionalismo, urgência comercial ou descontos/promoções de preço.",
    neutralCopyEnabled
      ? "- MODO NEUTRO CFP ATIVO: Ao redigir qualquer mensagem em whatsappDraft, use linguagem estritamente neutra ('compromisso' ou 'horário agendado'), nunca mencione 'sessão', 'terapia', 'consulta clínica' ou nome de especialidade."
      : "- Mantenha mensagens de WhatsApp cordiais, respeitosas e objetivas.",
    "",
    `Perfil público do profissional: ${professionalProfileSummary}`,
    `Agora (UTC-3): ${WEEKDAY_NAMES_PT_BR[nowParts.dayOfWeek]}, ${formatDateDDMMYY(now)}, ${String(nowParts.hour).padStart(2, "0")}:${String(nowParts.minute).padStart(2, "0")}h.`,
    `Resumo financeiro do mês atual: recebido=${formatBRL(finance.monthReceivedCents)} (${finance.monthPaidCount} pagas), pendente no mês=${formatBRL(finance.monthPendingCents)} (${finance.monthUnpaidCount} pendentes), total pendente geral=${formatBRL(finance.totalPendingCents)} (${finance.totalUnpaidCount} pendentes).`,
    `Insights proativos da agenda (risco de abandono e lacunas): ${proactiveInsights.promptSummary}`,
    `Pacientes cadastrados (use para grafia correta, valor padrão e WhatsApp): ${compactPatients.length > 0 ? JSON.stringify(compactPatients) : "Nenhum paciente cadastrado ainda"}`,
    `Horários livres nos próximos 7 dias (UTC-3; dias não listados estão fechados ou sem vagas): ${JSON.stringify(compactFreeSlots)}`,
    `Agendamentos recentes e futuros do profissional (últimos 60 dias e próximos): ${JSON.stringify(compactAppointments)}`,
  ].join("\n");

  const conversationTranscript = payload.history
    .slice(-6)
    .map((t) => `${t.role === "user" ? "Profissional" : "Assistente"}: ${t.content}`)
    .join("\n");

  const interactionInput =
    payload.kind === "text"
      ? conversationTranscript
        ? `Histórico recente:\n${conversationTranscript}\n\nMensagem atual do profissional:\n${payload.message}`
        : payload.message
      : [
          {
            type: "text" as const,
            text: conversationTranscript
              ? `Histórico recente:\n${conversationTranscript}\n\nOuça o áudio enviado pelo profissional, preencha o campo "transcript" com a transcrição limpa em PT-BR e responda ao pedido.`
              : "Ouça o áudio enviado pelo profissional, preencha o campo \"transcript\" com a transcrição limpa em PT-BR e responda ao pedido.",
          },
          {
            type: "audio" as const,
            data: payload.audioBase64,
            mime_type: payload.mimeType,
          },
        ];

  const feature = payload.kind === "voice" ? "COPILOT_VOICE" : "COPILOT";
  const timeoutMs = payload.kind === "voice" ? 20_000 : 15_000;

  try {
    const ai = new GoogleGenAI({ apiKey });
    const candidateModels = getGeminiCandidateModels(process.env.GEMINI_MODEL);

    let rawText = "";
    let lastError: unknown = null;

    for (const candidateModel of candidateModels) {
      const startedAt = Date.now();
      try {
        const interaction = await ai.interactions.create(
          {
            model: candidateModel,
            system_instruction: systemInstruction,
            input: interactionInput,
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
            timeout_ms: timeoutMs,
            retries: { strategy: "none" },
          },
        );

        const latencyMs = Date.now() - startedAt;
        const text = interaction.output_text?.trim() ?? "";

        void recordAiUsageLog({
          userId,
          feature,
          model: candidateModel,
          usage: interaction.usage,
          latencyMs,
          success: Boolean(text),
          errorCode: text ? null : "EMPTY_RESPONSE",
        });

        if (text) {
          rawText = text;
          break;
        }
      } catch (modelError) {
        const latencyMs = Date.now() - startedAt;
        lastError = modelError;
        const isTransient = isTransientGeminiError(modelError);
        const errorCode =
          modelError && typeof modelError === "object" && "status" in modelError
            ? `HTTP_${String((modelError as { status?: unknown }).status ?? "ERR")}`
            : isTransient
              ? "TRANSIENT_ERROR"
              : "GEMINI_ERROR";

        void recordAiUsageLog({
          userId,
          feature,
          model: candidateModel,
          latencyMs,
          success: false,
          errorCode,
        });

        console.warn(
          `[assistant] Model ${candidateModel} failed (feature=${feature}, transient=${isTransient})`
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
          message: "O serviço de IA está com alta demanda no momento. Aguarde alguns segundos e tente novamente.",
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
          transcript: null,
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
          transcript: null,
        },
      };
    }

    // Validate proposedAction strictly against user's real appointments, UTC-3 schema,
    // working days, working hours, and blocked slots.
    const sanitized = sanitizeCopilotProposedActionWithReason(validated.data.proposedAction, appointments, {
      config: scheduleConfig,
      blockedSlots,
    });

    const safeAction = sanitized.action;
    const finalReply = sanitized.blockedReason
      ? `Não é possível confirmar esse agendamento: ${sanitized.blockedReason} Escolha um dia e horário de atendimento aberto ou ajuste sua disponibilidade em Horários.`
      : validated.data.reply;

    const whatsappDraft: CopilotWhatsAppDraft | null = validated.data.whatsappDraft
      ? {
          patientName: validated.data.whatsappDraft.patientName,
          phone: validated.data.whatsappDraft.phone ?? null,
          message: validated.data.whatsappDraft.message,
        }
      : null;

    const cleanTranscript =
      payload.kind === "voice" ? (validated.data.transcript?.trim() || null) : null;

    return {
      success: true,
      message: "Resposta gerada com sucesso.",
      data: {
        reply: finalReply,
        proposedAction: safeAction,
        whatsappDraft,
        transcript: cleanTranscript,
      },
    };
  } catch (error) {
    logSafeError(payload.kind === "voice" ? "askAssistantCopilotWithAudioAction" : "askAssistantCopilotAction", error);
    return {
      success: false,
      message: getFriendlyErrorMessage(error, "Não foi possível consultar o Copiloto IA agora. Tente novamente em instantes."),
    };
  }
}

/**
 * Answers a Copilot text message for an Ultra professional, with rate limiting and Gemini failover.
 *
 * @param input - The message and the recent conversation history.
 * @returns The assistant reply on success, or a PT-BR failure message.
 */
export async function askAssistantCopilotAction(input: {
  message: string;
  history?: CopilotHistoryTurn[];
}): Promise<ActionResult<CopilotReplyDTO>> {
  const profCheck = await requireProfessionalActionContext();
  if (!profCheck.ok) {
    return { success: false, message: profCheck.message };
  }

  const parsed = copilotRequestSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      message: parsed.error.issues[0]?.message ?? "Mensagem inválida.",
    };
  }

  return executeCopilotTurn(profCheck.userId, {
    kind: "text",
    message: parsed.data.message,
    history: parsed.data.history,
  });
}

/**
 * Answers a Copilot voice command for an Ultra professional in a single multimodal Gemini call:
 * transcribes PT-BR speech and extracts structured scheduling actions with full schedule validation.
 * Audio is processed transiently (`store: false`) and never persisted.
 *
 * @param input - Base64-encoded audio clip, MIME type, optional duration, and recent chat history.
 * @returns The assistant reply + cleaned transcript + optional sanitized action, or a PT-BR failure message.
 */
export async function askAssistantCopilotWithAudioAction(input: {
  audioBase64: string;
  mimeType: string;
  durationSeconds?: number;
  history?: CopilotHistoryTurn[];
}): Promise<ActionResult<CopilotReplyDTO>> {
  const profCheck = await requireProfessionalActionContext();
  if (!profCheck.ok) {
    return { success: false, message: profCheck.message };
  }

  const parsed = copilotVoiceRequestSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      message: parsed.error.issues[0]?.message ?? "Áudio inválido. Tente gravar novamente.",
    };
  }

  return executeCopilotTurn(profCheck.userId, {
    kind: "voice",
    audioBase64: parsed.data.audioBase64,
    mimeType: parsed.data.mimeType,
    history: parsed.data.history,
  });
}
