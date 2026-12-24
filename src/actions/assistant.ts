"use server";

import { requireProfessionalActionContext } from "@/modules/authentication/application/professional-access.application";
import {
  copilotRequestSchema,
  copilotVoiceRequestSchema,
  type CopilotHistoryTurn,
  type CopilotProposedAction,
  type CopilotReplyDTO,
  type CopilotWhatsAppDraft,
} from "@/modules/assistant/application/copilot-engine";
import type { ActionResult } from "@/shared/contracts/action-result";
import { executeCopilotTurn } from "@/modules/assistant/application/copilot.application";

export type {
  CopilotHistoryTurn,
  CopilotProposedAction,
  CopilotReplyDTO,
  CopilotWhatsAppDraft,
};

/**
 * Answers a Copilot text message for an Ultra professional, with rate limiting and Gemini failover.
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
 * Answers a Copilot voice command for an Ultra professional in a single multimodal Gemini call.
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
