"use client";

import * as React from "react";
import {
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  Copy,
  Loader2,
  MessageCircle,
  Mic,
  Send,
  Sparkles,
  UserRoundX,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { formatHourLabel } from "@/shared/datetime/date-utils";
import { buildWhatsAppUrl, formatBRL } from "@/modules/assistant/domain/assistant-utils";
import type { ProactiveCopilotInsights } from "@/modules/assistant/application/copilot-insights";
import type { CopilotProposedAction, CopilotWhatsAppDraft } from "@/actions/assistant";
import { formatRecordingDuration, MAX_VOICE_DURATION_SECONDS } from "@/modules/assistant/presentation/voice-utils";

export interface AssistantChatMessageItem {
  id: string;
  role: "user" | "assistant";
  content: string;
  viaVoice?: boolean;
  proposedAction?: CopilotProposedAction | null;
  actionState?: "pending" | "confirmed" | "dismissed";
  whatsappDraft?: CopilotWhatsAppDraft | null;
}

const COPILOT_STARTERS = [
  "Quais horários livres eu tenho amanhã?",
  "Quais pacientes sumiram e como preencher meus horários vazios?",
  "Faça um resumo financeiro deste mês",
  "Escreva uma cobrança gentil no WhatsApp para o próximo pagamento pendente",
  "Crie uma bio ética (CFP) para meu Instagram com meu link de agendamento",
  "Escreva um roteiro educativo (CFP) de carrossel sobre ansiedade no dia a dia",
  "Escreva uma mensagem ética para divulgar meus horários livres desta semana no WhatsApp",
] as const;

interface VoiceRecorderControls {
  status: string;
  isSupported: boolean;
  elapsedSeconds: number;
  audioLevel: number;
  isSilentWarning: boolean;
  startRecording: () => Promise<boolean> | Promise<void>;
  cancelRecording: () => void;
}

interface AssistantCopilotTabProps {
  geminiConfigured: boolean;
  chatMessages: AssistantChatMessageItem[];
  chatInput: string;
  onChatInputChange: (value: string) => void;
  isThinking: boolean;
  isTranscribingVoice: boolean;
  executingActionMsgId: string | null;
  copiedId: string | null;
  proactiveInsights: ProactiveCopilotInsights;
  voiceRecorder: VoiceRecorderControls;
  chatEndRef: React.RefObject<HTMLDivElement | null>;
  onSendChat: (overrideText?: string) => void;
  onStopAndSendVoice: () => void;
  onConfirmAction: (msg: AssistantChatMessageItem) => void;
  onDismissAction: (msgId: string) => void;
  onCopyText: (key: string, text: string, successLabel?: string) => void;
}

export function AssistantCopilotTab({
  geminiConfigured,
  chatMessages,
  chatInput,
  onChatInputChange,
  isThinking,
  isTranscribingVoice,
  executingActionMsgId,
  copiedId,
  proactiveInsights,
  voiceRecorder,
  chatEndRef,
  onSendChat,
  onStopAndSendVoice,
  onConfirmAction,
  onDismissAction,
  onCopyText,
}: AssistantCopilotTabProps) {
  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-5">
        {!geminiConfigured && (
          <div className="flex items-start gap-2.5 rounded-xl border border-amber-300/70 bg-amber-50/75 p-3 text-xs text-amber-950">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
            <p>
              Para ativar o chat com IA, adicione <code className="rounded bg-amber-100 px-1 py-0.5 font-mono">GEMINI_API_KEY</code> no{" "}
              <code className="rounded bg-amber-100 px-1 py-0.5 font-mono">.env</code>. As abas <strong>Financeiro</strong> e{" "}
              <strong>Lembretes (WhatsApp)</strong> já estão funcionando normalmente.
            </p>
          </div>
        )}

        {chatMessages.length === 0 ? (
          <div className="space-y-4">
            <div className="grid grid-cols-1 auto-rows-fr gap-4">
              <div className="flex h-full flex-col justify-between gap-3 rounded-2xl border border-[#005EFF]/20 bg-[#005EFF]/4 p-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-[#005EFF]">
                    <Sparkles className="h-3.5 w-3.5" />
                    Copiloto IA • Gemini
                  </span>
                  <Badge
                    variant="blueSoft"
                    className="text-[10px]"
                  >
                    Ultra
                  </Badge>
                </div>
                <p className="text-xs leading-relaxed text-[#282828]">
                  Digite ou <strong>toque no microfone</strong> para <strong>agendar por voz</strong>, reagendar ou redigir cobranças no WhatsApp
                  (ex.: <em>&ldquo;Agenda Ana Paula amanhã às 15h&rdquo;</em>). Toda alteração pede sua confirmação em 1 toque antes de salvar.
                </p>
              </div>

              {(proactiveInsights.churnRisks.length > 0 || proactiveInsights.gapSuggestions.length > 0) && (
                <div className="flex h-full flex-col justify-between gap-3 rounded-2xl border border-[#99F6E4] bg-[#ECFDFB]/65 p-4">
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-[#0F766E]">
                      <Sparkles className="h-3.5 w-3.5" />
                      Insights Proativos da Agenda
                    </span>
                    <Badge
                      variant="teal"
                      className="text-[10px]"
                    >
                      {proactiveInsights.churnRisks.length} retorno(s)
                    </Badge>
                  </div>

                  {proactiveInsights.churnRisks.length > 0 && (
                    <div className="space-y-2">
                      <p className="flex items-center gap-1.5 text-[11px] font-bold text-[#0F1D3A]">
                        <UserRoundX className="h-3.5 w-3.5 text-amber-600" />
                        Risco de abandono (+3 semanas sem agendar)
                      </p>
                      {proactiveInsights.churnRisks.slice(0, 3).map((risk) => (
                        <div
                          key={risk.key}
                          className="flex items-center justify-between gap-2 rounded-xl border border-[#DFE6F2] bg-white px-3 py-2 text-xs"
                        >
                          <div className="min-w-0">
                            <p className="discreet-blur truncate font-bold text-[#0F1D3A]">{risk.patientName}</p>
                            <p className="text-[11px] text-[#51607A]">
                              Há {risk.daysSinceLastSession} dias (última: {risk.lastSessionDateFormatted})
                            </p>
                          </div>
                          <Button
                            asChild
                            size="sm"
                            variant="outline"
                            className="h-7 shrink-0 gap-1 rounded-lg border-emerald-200 bg-emerald-50/70 px-2 text-[11px] font-semibold text-emerald-800 hover:bg-emerald-100"
                          >
                            <a
                              href={buildWhatsAppUrl(risk.phone, risk.suggestedReengagementMessage)}
                              target="_blank"
                              rel="noopener noreferrer"
                            >
                              <MessageCircle className="h-3 w-3" />
                              Retomar
                            </a>
                          </Button>
                        </div>
                      ))}
                    </div>
                  )}

                  {proactiveInsights.gapSuggestions.length > 0 && (
                    <div className="space-y-1.5">
                      <p className="text-[11px] font-bold text-[#0F1D3A]">Lacunas livres para preencher:</p>
                      <div className="flex flex-wrap gap-1.5">
                        {proactiveInsights.gapSuggestions.slice(0, 3).map((gap) => (
                          <button
                            key={`${gap.isoKey}-${gap.slotLabel}`}
                            type="button"
                            disabled={isThinking}
                            onClick={() =>
                              onSendChat(
                                gap.suggestedPatientName
                                  ? `Redija uma mensagem de WhatsApp convidando ${gap.suggestedPatientName} para a vaga de ${gap.weekdayShort} (${gap.dateFormatted}) às ${gap.slotLabel}.`
                                  : `Como posso preencher o horário livre de ${gap.weekdayShort} (${gap.dateFormatted}) às ${gap.slotLabel}?`,
                              )
                            }
                            className="cursor-pointer rounded-lg border border-[#99F6E4] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#0F766E] transition-colors hover:bg-[#ECFDFB]"
                          >
                            {gap.weekdayShort} {gap.slotLabel}
                            {gap.isAdjacentGap ? " • lacuna" : ""}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="space-y-2">
              <p className="text-[11px] font-bold uppercase tracking-wider text-[#282828]/55">Sugestões rápidas</p>
              <div className="flex flex-col gap-2">
                {COPILOT_STARTERS.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    disabled={isThinking}
                    onClick={() => onSendChat(prompt)}
                    className="flex cursor-pointer items-center justify-between rounded-xl border border-[#E5E5E5] bg-[#FFFFFF] px-3.5 py-2.5 text-left text-xs font-semibold text-[#282828] transition-colors hover:border-[#005EFF]/40 hover:bg-[#005EFF]/4 hover:text-[#005EFF]"
                  >
                    <span>{prompt}</span>
                    <ArrowRight className="h-3.5 w-3.5 shrink-0 text-[#005EFF]" />
                  </button>
                ))}
              </div>
            </div>
          </div>
        ) : (
          <div className="space-y-3.5">
            {chatMessages.map((msg) => (
              <div
                key={msg.id}
                className={`flex flex-col gap-2 ${msg.role === "user" ? "items-end" : "items-start"}`}
              >
                <div
                  className={`discreet-blur max-w-[90%] whitespace-pre-wrap rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed selection:text-[#FFFFFF] ${
                    msg.role === "user"
                      ? "bg-[#005EFF] text-[#FFFFFF] selection:bg-[#07163B]"
                      : "border border-[#DFE6F2] bg-[#FFFFFF] text-[#0F1D3A] selection:bg-[#005EFF]"
                  }`}
                >
                  {msg.role === "user" && msg.viaVoice && (
                    <span className="mb-1 inline-flex items-center gap-1 rounded-full bg-white/15 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-white/95">
                      <Mic className="h-2.5 w-2.5" />
                      Voz
                    </span>
                  )}
                  <span className="block">{msg.content}</span>
                </div>

                {msg.proposedAction && (
                  <div className="w-full space-y-2.5 rounded-xl border border-[#005EFF]/30 bg-[#005EFF]/5 p-3.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#005EFF]">
                        {msg.proposedAction.type === "create_appointment"
                          ? "Novo agendamento sugerido"
                          : msg.proposedAction.type === "reschedule_appointment"
                            ? "Reagendamento sugerido"
                            : "Confirmar pagamento"}
                      </span>
                      {msg.actionState === "confirmed" && (
                        <Badge
                          variant="purpleSoft"
                          className="text-[10px]"
                        >
                          Aplicado
                        </Badge>
                      )}
                      {msg.actionState === "dismissed" && (
                        <Badge
                          variant="secondary"
                          className="text-[10px]"
                        >
                          Descartado
                        </Badge>
                      )}
                    </div>

                    <div className="space-y-0.5 text-xs text-[#282828]">
                      {msg.proposedAction.type === "create_appointment" && (
                        <>
                          <p className="discreet-blur font-bold">{msg.proposedAction.name}</p>
                          <p className="discreet-blur text-[#282828]/70">
                            {msg.proposedAction.dateFormatted} às {formatHourLabel(msg.proposedAction.hour)}
                            {typeof msg.proposedAction.priceCents === "number" && msg.proposedAction.priceCents > 0
                              ? ` • ${formatBRL(msg.proposedAction.priceCents)}`
                              : ""}
                            {` • ${msg.proposedAction.isPaid ? "Pago" : "Pagamento pendente"}`}
                          </p>
                        </>
                      )}
                      {msg.proposedAction.type === "reschedule_appointment" && (
                        <>
                          <p className="discreet-blur font-bold">{msg.proposedAction.patientName}</p>
                          <p className="text-[#282828]/70">
                            Novo horário: {msg.proposedAction.newDateFormatted} às {formatHourLabel(msg.proposedAction.newHour)}
                          </p>
                        </>
                      )}
                      {msg.proposedAction.type === "mark_paid" && (
                        <p>
                          Marcar sessão de <strong className="discreet-blur">{msg.proposedAction.patientName}</strong> como paga.
                        </p>
                      )}
                    </div>

                    {msg.actionState === "pending" && (
                      <div className="flex items-center gap-2 pt-1">
                        <Button
                          type="button"
                          size="sm"
                          disabled={executingActionMsgId === msg.id}
                          onClick={() => onConfirmAction(msg)}
                          className="h-8 flex-1 rounded-lg text-xs font-bold"
                        >
                          {executingActionMsgId === msg.id ? (
                            <>
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              Aplicando...
                            </>
                          ) : (
                            <>
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              Confirmar na agenda
                            </>
                          )}
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={executingActionMsgId === msg.id}
                          onClick={() => onDismissAction(msg.id)}
                          className="h-8 rounded-lg text-xs"
                        >
                          Descartar
                        </Button>
                      </div>
                    )}
                  </div>
                )}

                {msg.whatsappDraft && (
                  <div className="w-full space-y-2.5 rounded-xl border border-emerald-200 bg-emerald-50/60 p-3.5">
                    <div className="flex items-center justify-between">
                      <span className="flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-emerald-800">
                        <MessageCircle className="h-3.5 w-3.5" />
                        WhatsApp • <span className="discreet-blur">{msg.whatsappDraft.patientName}</span>
                      </span>
                    </div>
                    <p className="discreet-blur rounded-lg border border-emerald-100 bg-[#FFFFFF] p-2.5 text-xs leading-relaxed text-[#282828]">
                      {msg.whatsappDraft.message}
                    </p>
                    <div className="flex items-center gap-2">
                      <Button
                        asChild
                        size="sm"
                        className="h-8 flex-1 rounded-lg bg-emerald-600 text-xs font-bold text-[#FFFFFF] hover:bg-emerald-700"
                      >
                        <a
                          href={buildWhatsAppUrl(msg.whatsappDraft.phone, msg.whatsappDraft.message)}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          <MessageCircle className="h-3.5 w-3.5" />
                          Abrir no WhatsApp
                        </a>
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => onCopyText(`draft-${msg.id}`, msg.whatsappDraft!.message)}
                        className="h-8 rounded-lg text-xs"
                      >
                        {copiedId === `draft-${msg.id}` ? (
                          <>
                            <Check className="h-3.5 w-3.5 text-[#005EFF]" />
                            Copiado
                          </>
                        ) : (
                          <>
                            <Copy className="h-3.5 w-3.5" />
                            Copiar
                          </>
                        )}
                      </Button>
                    </div>
                  </div>
                )}
              </div>
            ))}

            {isThinking && (
              <div className="flex w-fit items-center gap-2 rounded-2xl border border-[#E5E5E5] bg-[#FFFFFF] px-3.5 py-2.5 text-xs font-medium text-[#282828]/70">
                <Loader2 className="h-3.5 w-3.5 animate-spin text-[#005EFF]" />
                {isTranscribingVoice ? "Ouvindo e analisando sua agenda..." : "Analisando sua agenda..."}
              </div>
            )}
            <div ref={chatEndRef} />
          </div>
        )}
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          onSendChat();
        }}
        className="shrink-0 border-t border-[#E5E5E5] bg-[#FFFFFF] p-4"
      >
        {voiceRecorder.status === "recording" || voiceRecorder.status === "stopping" ? (
          <div className="space-y-1.5">
            <div className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50/60 px-3 py-1.5">
              <span className="relative flex h-2.5 w-2.5 shrink-0">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-red-500 opacity-75" />
                <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-red-600" />
              </span>

              <div className="flex min-w-0 flex-1 items-center gap-2.5">
                <span className="text-xs font-bold tabular-nums text-red-700">
                  {formatRecordingDuration(voiceRecorder.elapsedSeconds)}
                  <span className="font-medium opacity-75"> / {formatRecordingDuration(MAX_VOICE_DURATION_SECONDS)}</span>
                </span>

                <div
                  className="flex h-5 flex-1 items-center gap-0.5 overflow-hidden"
                  aria-hidden="true"
                >
                  {[0.45, 0.75, 1, 0.85, 0.6, 0.95, 0.7, 0.5].map((weight, idx) => {
                    const heightPct = Math.max(20, Math.min(100, Math.round((0.18 + voiceRecorder.audioLevel * weight) * 100)));
                    return (
                      <span
                        key={idx}
                        className="w-1 rounded-full bg-red-500/80 transition-[height] duration-75"
                        style={{ height: `${heightPct}%` }}
                      />
                    );
                  })}
                </div>
              </div>

              <Button
                type="button"
                variant="ghost"
                size="icon"
                disabled={voiceRecorder.status === "stopping"}
                onClick={voiceRecorder.cancelRecording}
                aria-label="Cancelar gravação de voz"
                title="Cancelar gravação"
                className="h-8 w-8 shrink-0 rounded-lg text-red-700 hover:bg-red-50 hover:text-red-800"
              >
                <X className="h-4 w-4" />
              </Button>

              <Button
                type="button"
                size="sm"
                disabled={voiceRecorder.status === "stopping"}
                onClick={onStopAndSendVoice}
                aria-label="Parar gravação e enviar comando de voz"
                className="h-8 shrink-0 gap-1.5 rounded-lg bg-[#005EFF] px-3 text-xs font-bold text-[#FFFFFF] hover:bg-[#004ED6]"
              >
                {voiceRecorder.status === "stopping" ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <>
                    <Send className="h-3.5 w-3.5" />
                    Enviar
                  </>
                )}
              </Button>
            </div>

            {voiceRecorder.isSilentWarning && (
              <p className="px-1 text-[11px] font-medium text-amber-800">
                Sem som detectado — verifique se o microfone certo está selecionado no navegador ou se não está mutado.
              </p>
            )}
          </div>
        ) : (
          <div className="flex items-center gap-2">
            <Input
              value={chatInput}
              onChange={(e) => onChatInputChange(e.target.value)}
              placeholder="Digite ou toque no microfone para agendar..."
              disabled={isThinking || voiceRecorder.status === "requesting"}
              maxLength={500}
              className="h-10 rounded-xl text-sm"
            />
            {voiceRecorder.isSupported && (
              <Button
                type="button"
                variant="outline"
                size="icon"
                disabled={isThinking || !geminiConfigured || voiceRecorder.status === "requesting"}
                onClick={() => void voiceRecorder.startRecording()}
                aria-label="Gravar comando de voz"
                title="Agendar por voz"
                className="h-10 w-10 shrink-0 rounded-xl border-[#005EFF]/30 text-[#005EFF] hover:bg-[#005EFF]/8 hover:text-[#005EFF]"
              >
                {voiceRecorder.status === "requesting" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Mic className="h-4 w-4" />}
              </Button>
            )}
            <Button
              type="submit"
              size="icon"
              disabled={isThinking || !chatInput.trim()}
              aria-label="Enviar mensagem ao copiloto"
              className="h-10 w-10 shrink-0 rounded-xl"
            >
              {isThinking ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
            </Button>
          </div>
        )}
      </form>
    </div>
  );
}
