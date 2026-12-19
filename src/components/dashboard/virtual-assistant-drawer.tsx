"use client";

import * as React from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  BellRing,
  Bot,
  CalendarClock,
  Check,
  CheckCircle2,
  Copy,
  CreditCard,
  Crown,
  Loader2,
  Lock,
  MessageCircle,
  Mic,
  QrCode,
  Send,
  Sparkles,
  TrendingUp,
  UserRoundX,
  Wallet,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Separator } from "@/components/ui/separator";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { describeRelativeTimeUTC3, formatDateDDMMYY, formatDateISOKeyUTC3, formatHourLabel, formatHourUTC3 } from "@/lib/date-utils";
import { buildWhatsAppMessage, buildWhatsAppUrl, computeFinancialSummary, formatBRL } from "@/lib/assistant-utils";
import { computeProactiveCopilotInsights } from "@/lib/copilot-insights";
import { generatePixBrCode, type PixSettingsDTO } from "@/lib/pix-brcode";
import type { WhatsAppVideoSettingsDTO } from "@/lib/whatsapp-video";
import type { BlockedSlotDTO, ScheduleConfigDTO } from "@/lib/clinic-utils";
import { BILLING_PLANS, type BillingInterval } from "@/lib/billing";
import {
  askAssistantCopilotAction,
  askAssistantCopilotWithAudioAction,
  type CopilotProposedAction,
  type CopilotWhatsAppDraft,
} from "@/actions/assistant";
import type { AppointmentDTO } from "@/actions/appointments";
import { useAssistantDrawer } from "@/components/layout/assistant-context";
import { useVoiceRecorder, type CapturedVoiceAudio } from "@/hooks/use-voice-recorder";
import { formatRecordingDuration, MAX_VOICE_DURATION_SECONDS } from "@/lib/voice-utils";

interface VirtualAssistantDrawerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  appointments: AppointmentDTO[];
  scheduleConfig?: ScheduleConfigDTO;
  blockedSlots?: BlockedSlotDTO[];
  pixSettings?: PixSettingsDTO;
  whatsappNeutralCopy?: boolean;
  whatsappVideoSettings?: WhatsAppVideoSettingsDTO;
  onMarkAsPaid: (appointment: AppointmentDTO) => Promise<void>;
  onSelectAppointment: (appointment: AppointmentDTO) => void;
  onExecuteProposedAction?: (action: CopilotProposedAction) => Promise<boolean>;
  isPro?: boolean;
  geminiConfigured?: boolean;
  busyInterval?: BillingInterval | null;
  onUpgrade?: (interval: BillingInterval) => Promise<void>;
}

interface ChatMessageItem {
  id: string;
  role: "user" | "assistant";
  content: string;
  viaVoice?: boolean;
  proposedAction?: CopilotProposedAction | null;
  actionState?: "pending" | "confirmed" | "dismissed";
  whatsappDraft?: CopilotWhatsAppDraft | null;
}

type AssistantTab = "copilot" | "finance" | "reminders";

const COPILOT_STARTERS = [
  "Quais horários livres eu tenho amanhã?",
  "Quais pacientes sumiram e como preencher meus horários vazios?",
  "Faça um resumo financeiro deste mês",
  "Escreva uma cobrança gentil no WhatsApp para o próximo pagamento pendente",
  "Crie uma bio ética (CFP) para meu Instagram com meu link de agendamento",
  "Escreva um roteiro educativo (CFP) de carrossel sobre ansiedade no dia a dia",
  "Escreva uma mensagem ética para divulgar meus horários livres desta semana no WhatsApp",
] as const;

export function VirtualAssistantDrawer({
  open,
  onOpenChange,
  appointments,
  scheduleConfig,
  blockedSlots,
  pixSettings,
  whatsappNeutralCopy = false,
  whatsappVideoSettings,
  onMarkAsPaid,
  onSelectAppointment,
  onExecuteProposedAction,
  isPro = true,
  geminiConfigured = true,
  busyInterval = null,
  onUpgrade,
}: VirtualAssistantDrawerProps) {
  const [now, setNow] = React.useState(() => new Date());
  const [activeTab, setActiveTab] = React.useState<AssistantTab>("copilot");
  const [copiedId, setCopiedId] = React.useState<string | null>(null);
  const [busyId, setBusyId] = React.useState<string | null>(null);

  // Gemini Copilot chat state
  const [chatMessages, setChatMessages] = React.useState<ChatMessageItem[]>([]);
  const [chatInput, setChatInput] = React.useState("");
  const [isThinking, setIsThinking] = React.useState(false);
  const [isTranscribingVoice, setIsTranscribingVoice] = React.useState(false);
  const [executingActionMsgId, setExecutingActionMsgId] = React.useState<string | null>(null);
  const chatEndRef = React.useRef<HTMLDivElement | null>(null);
  const copyTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const chatMessagesRef = React.useRef<ChatMessageItem[]>([]);
  chatMessagesRef.current = chatMessages;

  const { autoStartVoice, consumeAutoStartVoice } = useAssistantDrawer();

  const handleSendVoiceAudio = React.useCallback(async (audio: CapturedVoiceAudio) => {
    if (isThinking) return;

    const userMsgId = `u-voice-${Date.now()}`;
    const historyForApi = chatMessagesRef.current.slice(-6).map((m) => ({
      role: m.role,
      content: m.content.slice(0, 3500),
    }));

    setChatMessages((prev) => [
      ...prev,
      {
        id: userMsgId,
        role: "user",
        content: "Transcrevendo comando de voz...",
        viaVoice: true,
      },
    ]);
    setIsThinking(true);
    setIsTranscribingVoice(true);

    try {
      const res = await askAssistantCopilotWithAudioAction({
        audioBase64: audio.audioBase64,
        mimeType: audio.mimeType,
        durationSeconds: audio.durationSeconds,
        history: historyForApi,
      });

      if (!res.success || !res.data) {
        setChatMessages((prev) => [
          ...prev.map((m) =>
            m.id === userMsgId ? { ...m, content: "Comando de voz enviado" } : m
          ),
          {
            id: `a-err-${Date.now()}`,
            role: "assistant",
            content: res.message,
          },
        ]);
        return;
      }

      const transcriptText = res.data.transcript?.trim() || "Comando de voz enviado";

      setChatMessages((prev) => [
        ...prev.map((m) =>
          m.id === userMsgId ? { ...m, content: transcriptText } : m
        ),
        {
          id: `a-${Date.now()}`,
          role: "assistant",
          content: res.data!.reply,
          proposedAction: res.data!.proposedAction,
          actionState: res.data!.proposedAction ? "pending" : undefined,
          whatsappDraft: res.data!.whatsappDraft,
        },
      ]);
    } catch {
      setChatMessages((prev) => [
        ...prev.map((m) =>
          m.id === userMsgId ? { ...m, content: "Comando de voz enviado" } : m
        ),
        {
          id: `a-fail-${Date.now()}`,
          role: "assistant",
          content: "Não consegui processar seu comando de voz agora. Tente novamente em instantes.",
        },
      ]);
    } finally {
      setIsThinking(false);
      setIsTranscribingVoice(false);
    }
  }, [isThinking]);

  const voiceRecorder = useVoiceRecorder({
    onAutoCaptured: (audio) => {
      toast.info(`Limite de ${MAX_VOICE_DURATION_SECONDS}s atingido. Enviando seu comando de voz...`);
      void handleSendVoiceAudio(audio);
    },
    onError: (msg) => {
      toast.error(msg);
    },
  });

  const {
    status: voiceStatus,
    startRecording: startVoiceRecording,
    cancelRecording: cancelVoiceRecording,
  } = voiceRecorder;

  const handleStopAndSendVoice = async () => {
    const captured = await voiceRecorder.stopAndCapture();
    if (captured) {
      await handleSendVoiceAudio(captured);
    }
  };

  // Stop microphone immediately if the drawer is closed or user switches away from Copilot tab
  React.useEffect(() => {
    if (!open || activeTab !== "copilot") {
      if (voiceStatus === "recording" || voiceStatus === "requesting") {
        cancelVoiceRecording();
      }
    }
  }, [open, activeTab, voiceStatus, cancelVoiceRecording]);

  // Auto-start voice capture when triggered from the Dashboard quick voice button
  React.useEffect(() => {
    if (!open || !autoStartVoice) return;
    if (!isPro) {
      consumeAutoStartVoice();
      return;
    }
    if (activeTab !== "copilot") {
      setActiveTab("copilot");
      return;
    }
    consumeAutoStartVoice();
    if (!geminiConfigured) {
      toast.error("Configure GEMINI_API_KEY para usar o agendamento por voz com IA.");
      return;
    }
    if (!isThinking && voiceStatus === "idle") {
      void startVoiceRecording();
    }
  }, [
    open,
    autoStartVoice,
    activeTab,
    consumeAutoStartVoice,
    isPro,
    geminiConfigured,
    isThinking,
    voiceStatus,
    startVoiceRecording,
  ]);

  React.useEffect(() => {
    if (!open) return;
    setNow(new Date());
    const interval = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(interval);
  }, [open]);

  React.useEffect(() => {
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

  React.useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [chatMessages, isThinking]);

  const todayKey = formatDateISOKeyUTC3(now);

  const upcomingReminders = React.useMemo(() => {
    const windowStart = now.getTime() - 30 * 60 * 1000;
    const windowEnd = now.getTime() + 7 * 24 * 60 * 60 * 1000;
    return appointments
      .filter((a) => {
        const ts = new Date(a.date).getTime();
        return ts >= windowStart && ts <= windowEnd;
      })
      .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
  }, [appointments, now]);

  const paymentReminders = React.useMemo(() => {
    return appointments.filter((a) => !a.isPaid).sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
  }, [appointments]);

  const finance = React.useMemo(() => computeFinancialSummary(appointments, now), [appointments, now]);

  const proactiveInsights = React.useMemo(
    () =>
      computeProactiveCopilotInsights({
        appointments,
        scheduleConfig,
        blockedSlots,
        now,
        neutralCopy: whatsappNeutralCopy,
      }),
    [appointments, scheduleConfig, blockedSlots, now, whatsappNeutralCopy],
  );

  const waOptionsFor = React.useCallback(
    (appt: { id: string; whatsappCallLink?: string | null }) => ({
      neutralCopy: whatsappNeutralCopy,
      pixKey: pixSettings?.pixKey ?? null,
      pixReceiverName: pixSettings?.pixReceiverName ?? null,
      pixCity: pixSettings?.pixCity ?? null,
      appointmentId: appt.id,
      whatsappCallLink: appt.whatsappCallLink ?? (whatsappVideoSettings?.enabled ? whatsappVideoSettings.defaultCallLink : null),
    }),
    [whatsappNeutralCopy, pixSettings, whatsappVideoSettings],
  );

  const handleCopyText = async (key: string, text: string, successLabel = "Mensagem copiada!") => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(key);
      toast.success(successLabel);
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      copyTimerRef.current = setTimeout(() => setCopiedId(null), 2000);
    } catch {
      toast.error("Não foi possível copiar para a área de transferência.");
    }
  };

  const handleMarkPaidClick = async (appt: AppointmentDTO) => {
    setBusyId(appt.id);
    try {
      await onMarkAsPaid(appt);
    } finally {
      setBusyId(null);
    }
  };

  const handleSendChat = async (overrideText?: string) => {
    const text = (overrideText ?? chatInput).trim();
    if (!text || isThinking) return;

    const userMsg: ChatMessageItem = {
      id: `u-${Date.now()}`,
      role: "user",
      content: text,
    };

    const historyForApi = chatMessages.slice(-6).map((m) => ({
      role: m.role,
      content: m.content.slice(0, 3500),
    }));

    setChatMessages((prev) => [...prev, userMsg]);
    if (!overrideText) setChatInput("");
    setIsThinking(true);

    try {
      const res = await askAssistantCopilotAction({
        message: text,
        history: historyForApi,
      });

      if (!res.success || !res.data) {
        setChatMessages((prev) => [
          ...prev,
          {
            id: `a-err-${Date.now()}`,
            role: "assistant",
            content: res.message,
          },
        ]);
        return;
      }

      setChatMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: "assistant",
          content: res.data!.reply,
          proposedAction: res.data!.proposedAction,
          actionState: res.data!.proposedAction ? "pending" : undefined,
          whatsappDraft: res.data!.whatsappDraft,
        },
      ]);
    } catch {
      setChatMessages((prev) => [
        ...prev,
        {
          id: `a-fail-${Date.now()}`,
          role: "assistant",
          content: "Não consegui falar com o Copiloto IA agora. Tente novamente em instantes.",
        },
      ]);
    } finally {
      setIsThinking(false);
    }
  };

  const handleConfirmAction = async (msg: ChatMessageItem) => {
    if (!msg.proposedAction || !onExecuteProposedAction) return;
    setExecutingActionMsgId(msg.id);
    try {
      const ok = await onExecuteProposedAction(msg.proposedAction);
      if (ok) {
        setChatMessages((prev) => prev.map((item) => (item.id === msg.id ? { ...item, actionState: "confirmed" } : item)));
      }
    } finally {
      setExecutingActionMsgId(null);
    }
  };

  const handleDismissAction = (msgId: string) => {
    setChatMessages((prev) => prev.map((item) => (item.id === msgId ? { ...item, actionState: "dismissed" } : item)));
  };

  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
    >
      <SheetContent className="flex flex-col p-0 sm:max-w-lg">
        <SheetHeader className="bg-[#FFFFFF] pb-3">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#005EFF] text-[#FFFFFF] shadow-sm">
              <Sparkles className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <SheetTitle className="text-base font-extrabold">Assistente Psiquia Ultra</SheetTitle>
                {isPro && (
                  <Badge
                    variant="purpleSoft"
                    className="gap-1 text-[10px]"
                  >
                    <Crown className="h-3 w-3" />
                    PRO
                  </Badge>
                )}
              </div>
              <SheetDescription className="text-xs">Copiloto IA, Financeiro em R$ e WhatsApp em 1 clique</SheetDescription>
            </div>
          </div>

          {isPro && (
            <Tabs
              value={activeTab}
              onValueChange={(v) => setActiveTab(v as AssistantTab)}
              className="mt-3 w-full"
            >
              <TabsList className="grid w-full grid-cols-3">
                <TabsTrigger
                  value="copilot"
                  className="gap-1.5 text-xs"
                >
                  <Bot className="h-3.5 w-3.5" />
                  Copiloto IA
                </TabsTrigger>
                <TabsTrigger
                  value="finance"
                  className="gap-1.5 text-xs"
                >
                  <Wallet className="h-3.5 w-3.5" />
                  Financeiro
                </TabsTrigger>
                <TabsTrigger
                  value="reminders"
                  className="gap-1.5 text-xs"
                >
                  <BellRing className="h-3.5 w-3.5" />
                  Lembretes
                </TabsTrigger>
              </TabsList>
            </Tabs>
          )}
        </SheetHeader>

        {!isPro ? (
          <div className="flex-1 overflow-y-auto p-6">
            <div className="flex flex-col items-center justify-center rounded-2xl border border-[#005EFF]/25 bg-[#005EFF]/4 p-6 text-center">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#005EFF] text-[#FFFFFF] shadow-sm">
                <Lock className="h-5 w-5" />
              </div>

              <Badge
                variant="purpleSoft"
                className="mt-4 gap-1"
              >
                <Crown className="h-3.5 w-3.5" />
                Exclusivo Psiquia Ultra
              </Badge>

              <h3 className="mt-3 text-lg font-extrabold text-[#282828]">Desbloqueie seu Copiloto IA</h3>
              <p className="mt-2 text-sm leading-relaxed text-[#282828]/70">
                No plano <strong>Psiquia Ultra</strong>, você agenda por conversa com IA, recebe alertas de evasão e automatiza lembretes no WhatsApp
                e Google Meet.
              </p>

              <ul className="mt-5 w-full space-y-2.5 text-left text-xs font-medium text-[#282828]">
                <li className="flex items-center gap-2 rounded-xl border border-[#E5E5E5] bg-[#FFFFFF] px-3 py-2.5">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-[#005EFF]" />
                  <span>Copiloto IA (Gemini) por texto ou voz para agendar, reagendar e consultar horários</span>
                </li>
                <li className="flex items-center gap-2 rounded-xl border border-[#E5E5E5] bg-[#FFFFFF] px-3 py-2.5">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-[#005EFF]" />
                  <span>Confirmações e cobranças Pix no WhatsApp em 1 clique</span>
                </li>
                <li className="flex items-center gap-2 rounded-xl border border-[#E5E5E5] bg-[#FFFFFF] px-3 py-2.5">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-[#005EFF]" />
                  <span>Resumo financeiro em R$ (recebido no mês e a receber)</span>
                </li>
                <li className="flex items-center gap-2 rounded-xl border border-[#E5E5E5] bg-[#FFFFFF] px-3 py-2.5">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-[#005EFF]" />
                  <span>Agendamentos ilimitados (sem limite de 25)</span>
                </li>
              </ul>

              <div className="mt-6 flex w-full flex-col gap-2.5">
                <Button
                  type="button"
                  disabled={busyInterval !== null}
                  onClick={() => onUpgrade?.("monthly")}
                  className="h-11 w-full rounded-xl font-bold"
                >
                  {busyInterval === "monthly" ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Abrindo Stripe...
                    </>
                  ) : (
                    <>
                      Assinar Ultra Mensal ({BILLING_PLANS.ULTRA.monthly.priceLabel}/mês)
                      <ArrowRight className="h-4 w-4" />
                    </>
                  )}
                </Button>

                <Button
                  type="button"
                  variant="outline"
                  disabled={busyInterval !== null}
                  onClick={() => onUpgrade?.("yearly")}
                  className="h-11 w-full rounded-xl border-[#005EFF]/35 text-[#005EFF] hover:bg-[#005EFF]/5 hover:text-[#005EFF]"
                >
                  {busyInterval === "yearly" ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Abrindo Stripe...
                    </>
                  ) : (
                    <>
                      Assinar Ultra Anual ({BILLING_PLANS.ULTRA.yearly.priceLabel}/ano • {BILLING_PLANS.ULTRA.yearly.savingsBadge})
                    </>
                  )}
                </Button>

                <Link
                  href="/planos"
                  onClick={() => onOpenChange(false)}
                  className="pt-1 text-xs font-semibold text-[#282828]/65 hover:text-[#005EFF] hover:underline"
                >
                  Ver detalhes dos planos e cobrança
                </Link>
              </div>
            </div>
          </div>
        ) : activeTab === "copilot" ? (
          /* TAB 1: GEMINI AI COPILOT */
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
                        Digite ou <strong>toque no microfone</strong> para <strong>agendar por voz</strong>, reagendar ou redigir cobranças no
                        WhatsApp (ex.: <em>&ldquo;Agenda Ana Paula amanhã às 15h&rdquo;</em>). Toda alteração pede sua confirmação em 1 toque antes de
                        salvar.
                      </p>
                    </div>

                    {/* Proactive Insights: Patient Drop-Off & Gap-Filling */}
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
                                  handleSendChat(
                                    gap.suggestedPatientName
                                      ? `Redija uma mensagem de WhatsApp convidando ${gap.suggestedPatientName} para a vaga de ${gap.weekdayShort} (${gap.dateFormatted}) às ${gap.slotLabel}.`
                                      : `Como posso preencher o horário livre de ${gap.weekdayShort} (${gap.dateFormatted}) às ${gap.slotLabel}?`,
                                  )
                                }
                                className="rounded-lg border border-[#99F6E4] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#0F766E] transition-colors hover:bg-[#ECFDFB] cursor-pointer"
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
                          onClick={() => handleSendChat(prompt)}
                          className="flex items-center justify-between rounded-xl border border-[#E5E5E5] bg-[#FFFFFF] px-3.5 py-2.5 text-left text-xs font-semibold text-[#282828] transition-colors hover:border-[#005EFF]/40 hover:bg-[#005EFF]/4 hover:text-[#005EFF] cursor-pointer"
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
                        className={`discreet-blur max-w-[90%] rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed whitespace-pre-wrap selection:text-[#FFFFFF] ${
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

                      {/* Proposed Safe Action Card */}
                      {msg.proposedAction && (
                        <div className="w-full rounded-xl border border-[#005EFF]/30 bg-[#005EFF]/5 p-3.5 space-y-2.5">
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

                          <div className="text-xs text-[#282828] space-y-0.5">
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
                                onClick={() => handleConfirmAction(msg)}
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
                                onClick={() => handleDismissAction(msg.id)}
                                className="h-8 rounded-lg text-xs"
                              >
                                Descartar
                              </Button>
                            </div>
                          )}
                        </div>
                      )}

                      {/* WhatsApp Draft Card */}
                      {msg.whatsappDraft && (
                        <div className="w-full rounded-xl border border-emerald-200 bg-emerald-50/60 p-3.5 space-y-2.5">
                          <div className="flex items-center justify-between">
                            <span className="flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-emerald-800">
                              <MessageCircle className="h-3.5 w-3.5" />
                              WhatsApp • <span className="discreet-blur">{msg.whatsappDraft.patientName}</span>
                            </span>
                          </div>
                          <p className="discreet-blur rounded-lg bg-[#FFFFFF] p-2.5 text-xs leading-relaxed text-[#282828] border border-emerald-100">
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
                              onClick={() => handleCopyText(`draft-${msg.id}`, msg.whatsappDraft!.message)}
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
                    <div className="flex items-center gap-2 rounded-2xl border border-[#E5E5E5] bg-[#FFFFFF] px-3.5 py-2.5 text-xs font-medium text-[#282828]/70 w-fit">
                      <Loader2 className="h-3.5 w-3.5 animate-spin text-[#005EFF]" />
                      {isTranscribingVoice ? "Ouvindo e analisando sua agenda..." : "Analisando sua agenda..."}
                    </div>
                  )}
                  <div ref={chatEndRef} />
                </div>
              )}
            </div>

            {/* Chat Composer (Text + Voice Recording) */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleSendChat();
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
                      onClick={handleStopAndSendVoice}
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
                    onChange={(e) => setChatInput(e.target.value)}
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
                      {voiceRecorder.status === "requesting" ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Mic className="h-4 w-4" />
                      )}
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
        ) : activeTab === "finance" ? (
          /* TAB 2: BRL FINANCIAL SUMMARY */
          <div className="flex-1 space-y-5 overflow-y-auto p-6">
            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-2xl border border-[#E5E5E5] bg-[#FFFFFF] p-4">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-[#282828]/60">
                  <TrendingUp className="h-3.5 w-3.5 text-emerald-600" />
                  Recebido no mês
                </div>
                <p className="discreet-blur mt-1.5 text-xl font-extrabold tabular-nums text-[#282828]">{formatBRL(finance.monthReceivedCents)}</p>
                <p className="mt-0.5 text-[11px] text-[#282828]/55">
                  {finance.monthPaidCount} {finance.monthPaidCount === 1 ? "sessão paga" : "sessões pagas"}
                </p>
              </div>

              <div className="rounded-2xl border border-[#E5E5E5] bg-[#FFFFFF] p-4">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-[#282828]/60">
                  <Wallet className="h-3.5 w-3.5 text-[#005EFF]" />A receber no mês
                </div>
                <p className="discreet-blur mt-1.5 text-xl font-extrabold tabular-nums text-[#005EFF]">{formatBRL(finance.monthPendingCents)}</p>
                <p className="mt-0.5 text-[11px] text-[#282828]/55">
                  {finance.monthUnpaidCount} {finance.monthUnpaidCount === 1 ? "pendente" : "pendentes"}
                </p>
              </div>
            </div>

            <div className="flex items-center justify-between gap-3 rounded-2xl border border-[#005EFF]/20 bg-[#005EFF]/4 p-4">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[#282828]/80">Total pendente geral</p>
                <p className="discreet-blur mt-0.5 text-xl font-extrabold tabular-nums">{formatBRL(finance.totalPendingCents)}</p>
              </div>
              <Badge
                variant="purpleSoft"
                className="bg-[#005EFF] text-[#FFFFFF]"
              >
                {finance.totalUnpaidCount} {finance.totalUnpaidCount === 1 ? "cobrança" : "cobranças"}
              </Badge>
            </div>

            {finance.monthUnpricedCount > 0 && (
              <p className="rounded-xl border border-[#005EFF]/20 bg-[#005EFF]/4 px-3.5 py-2.5 text-xs text-[#282828]/80">
                Dica: {finance.monthUnpricedCount}{" "}
                {finance.monthUnpricedCount === 1 ? "agendamento deste mês está sem valor" : "agendamentos deste mês estão sem valor"}. Clique em
                qualquer sessão na agenda para informar o valor em R$.
              </p>
            )}

            <Separator />

            <section className="space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-[#282828]/70">
                  <CreditCard className="h-4 w-4 text-[#005EFF]" />
                  Valores em aberto
                </h3>
                <Badge variant={paymentReminders.length > 0 ? "dark" : "secondary"}>{paymentReminders.length}</Badge>
              </div>

              {paymentReminders.length === 0 ? (
                <div className="flex items-center gap-2.5 rounded-xl border border-[#E5E5E5] bg-[#FFFFFF] p-4 text-xs font-medium text-[#282828]/70">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-[#005EFF]" />
                  Tudo em dia! Nenhuma cobrança pendente no momento.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {paymentReminders.map((appt) => {
                    const dateObj = new Date(appt.date);
                    const waMessage = buildWhatsAppMessage("payment", appt, waOptionsFor(appt));
                    const pixCode = pixSettings?.pixKey
                      ? generatePixBrCode({
                          pixKey: pixSettings.pixKey,
                          receiverName: pixSettings.pixReceiverName,
                          city: pixSettings.pixCity,
                          amountCents: appt.priceCents,
                          txid: `Psiquia${appt.id.replace(/[^A-Za-z0-9]/g, "").slice(0, 12)}`,
                        })
                      : null;
                    return (
                      <div
                        key={appt.id}
                        className="rounded-xl border border-[#E5E5E5] bg-[#FFFFFF] p-3.5 space-y-2.5"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="discreet-blur truncate text-sm font-bold text-[#282828]">{appt.name}</p>
                            <p className="text-xs text-[#282828]/60 tabular-nums">
                              {formatDateDDMMYY(dateObj)} às {formatHourUTC3(dateObj)}
                            </p>
                          </div>
                          <span className="discreet-blur shrink-0 text-sm font-extrabold tabular-nums text-[#005EFF]">
                            {typeof appt.priceCents === "number" && appt.priceCents > 0 ? formatBRL(appt.priceCents) : "Sem valor"}
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <Button
                            asChild
                            size="sm"
                            className="h-8 flex-1 rounded-lg bg-emerald-600 text-xs font-bold text-[#FFFFFF] hover:bg-emerald-700"
                          >
                            <a
                              href={buildWhatsAppUrl(appt.phone, waMessage)}
                              target="_blank"
                              rel="noopener noreferrer"
                            >
                              <MessageCircle className="h-3.5 w-3.5" />
                              {pixCode ? "Cobrar + Pix" : "Cobrar"}
                            </a>
                          </Button>
                          {pixCode && (
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() => handleCopyText(`pix-fin-${appt.id}`, pixCode, "Pix Copia e Cola copiado!")}
                              className="h-8 gap-1 rounded-lg border-[#99F6E4] bg-[#ECFDFB]/60 text-xs font-semibold text-[#0F766E] hover:bg-[#ECFDFB]"
                            >
                              {copiedId === `pix-fin-${appt.id}` ? <Check className="h-3.5 w-3.5" /> : <QrCode className="h-3.5 w-3.5" />}
                              Pix
                            </Button>
                          )}
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={busyId === appt.id}
                            onClick={() => handleMarkPaidClick(appt)}
                            className="h-8 rounded-lg text-xs"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5 text-[#005EFF]" />
                            {busyId === appt.id ? "..." : "Pago"}
                          </Button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          </div>
        ) : (
          /* TAB 3: REMINDERS + 1-CLICK WHATSAPP */
          <div className="flex-1 space-y-6 overflow-y-auto p-6">
            {/* Session Confirmations */}
            <section className="space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-[#282828]/70">
                  <CalendarClock className="h-4 w-4 text-[#005EFF]" />
                  Próximas Sessões (7 dias)
                </h3>
                <Badge variant="purpleSoft">{upcomingReminders.length}</Badge>
              </div>

              {upcomingReminders.length === 0 ? (
                <div className="rounded-xl border border-[#E5E5E5] p-4 text-center text-xs text-[#282828]/60">
                  Nenhuma sessão agendada para os próximos 7 dias.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {upcomingReminders.map((appt) => {
                    const dateObj = new Date(appt.date);
                    const confirmMsg = buildWhatsAppMessage("confirm", appt, waOptionsFor(appt));
                    return (
                      <div
                        key={appt.id}
                        className="rounded-xl border border-[#E5E5E5] bg-[#FFFFFF] p-3.5 space-y-2.5"
                      >
                        <button
                          type="button"
                          onClick={() => {
                            onOpenChange(false);
                            onSelectAppointment(appt);
                          }}
                          className="flex w-full items-start justify-between gap-3 text-left cursor-pointer"
                        >
                          <div className="min-w-0 space-y-0.5">
                            <p className="discreet-blur truncate text-sm font-bold text-[#282828]">{appt.name}</p>
                            <p className="flex items-center gap-1.5 text-xs font-semibold text-[#005EFF]">
                              <BellRing className="h-3.5 w-3.5 shrink-0" />
                              {describeRelativeTimeUTC3(dateObj, now)}
                            </p>
                            <p className="text-[11px] text-[#282828]/55 tabular-nums">
                              {formatDateDDMMYY(dateObj)} • {formatHourUTC3(dateObj)}
                              {typeof appt.priceCents === "number" && appt.priceCents > 0 ? (
                                <span className="discreet-blur">{` • ${formatBRL(appt.priceCents)}`}</span>
                              ) : (
                                ""
                              )}
                            </p>
                          </div>
                          <Badge variant={appt.isPaid ? "purpleSoft" : "secondary"}>{appt.isPaid ? "Pago" : "Pendente"}</Badge>
                        </button>

                        <div className="flex items-center gap-2">
                          <Button
                            asChild
                            size="sm"
                            className="h-8 flex-1 rounded-lg bg-emerald-600 text-xs font-bold text-[#FFFFFF] hover:bg-emerald-700"
                          >
                            <a
                              href={buildWhatsAppUrl(appt.phone, confirmMsg)}
                              target="_blank"
                              rel="noopener noreferrer"
                            >
                              <MessageCircle className="h-3.5 w-3.5" />
                              Confirmar no WhatsApp
                            </a>
                          </Button>
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => handleCopyText(`confirm-${appt.id}`, confirmMsg, "Confirmação copiada!")}
                            className="h-8 rounded-lg text-xs"
                          >
                            {copiedId === `confirm-${appt.id}` ? (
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
                    );
                  })}
                </div>
              )}
            </section>

            <Separator />

            {/* Payment Collection Reminders */}
            <section className="space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-[#282828]/70">
                  <CreditCard className="h-4 w-4 text-[#005EFF]" />
                  Cobranças Pendentes
                </h3>
                <Badge variant={paymentReminders.length > 0 ? "dark" : "secondary"}>{paymentReminders.length}</Badge>
              </div>

              {paymentReminders.length === 0 ? (
                <div className="flex items-center gap-2.5 rounded-xl border border-[#E5E5E5] bg-[#FFFFFF] p-4 text-xs font-medium text-[#282828]/70">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-[#005EFF]" />
                  Tudo em dia! Nenhuma cobrança pendente no momento.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {paymentReminders.map((appt) => {
                    const dateObj = new Date(appt.date);
                    const isPastOrToday = dateObj.getTime() <= now.getTime() || formatDateISOKeyUTC3(dateObj) === todayKey;
                    const paymentMsg = buildWhatsAppMessage("payment", appt, waOptionsFor(appt));
                    const pixCode = pixSettings?.pixKey
                      ? generatePixBrCode({
                          pixKey: pixSettings.pixKey,
                          receiverName: pixSettings.pixReceiverName,
                          city: pixSettings.pixCity,
                          amountCents: appt.priceCents,
                          txid: `Psiquia${appt.id.replace(/[^A-Za-z0-9]/g, "").slice(0, 12)}`,
                        })
                      : null;

                    return (
                      <div
                        key={appt.id}
                        className="rounded-xl border border-[#E5E5E5] bg-[#FFFFFF] p-3.5 space-y-3"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="discreet-blur truncate text-sm font-bold text-[#282828]">{appt.name}</p>
                            <p className="mt-0.5 text-xs text-[#282828]/60 tabular-nums">
                              Sessão: {formatDateDDMMYY(dateObj)} às {formatHourUTC3(dateObj)}
                              {typeof appt.priceCents === "number" && appt.priceCents > 0 ? (
                                <span className="discreet-blur">{` • ${formatBRL(appt.priceCents)}`}</span>
                              ) : (
                                ""
                              )}
                            </p>
                          </div>
                          {isPastOrToday && (
                            <Badge
                              variant="dark"
                              className="shrink-0 text-[10px]"
                            >
                              Cobrar agora
                            </Badge>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <Button
                            asChild
                            size="sm"
                            className="h-8 flex-1 rounded-lg bg-emerald-600 text-xs font-bold text-[#FFFFFF] hover:bg-emerald-700"
                          >
                            <a
                              href={buildWhatsAppUrl(appt.phone, paymentMsg)}
                              target="_blank"
                              rel="noopener noreferrer"
                            >
                              <MessageCircle className="h-3.5 w-3.5" />
                              WhatsApp
                            </a>
                          </Button>
                          {pixCode && (
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() => handleCopyText(`pix-rem-${appt.id}`, pixCode, "Pix Copia e Cola copiado!")}
                              className="h-8 gap-1 rounded-lg border-[#99F6E4] bg-[#ECFDFB]/60 text-xs font-semibold text-[#0F766E] hover:bg-[#ECFDFB]"
                            >
                              {copiedId === `pix-rem-${appt.id}` ? <Check className="h-3.5 w-3.5" /> : <QrCode className="h-3.5 w-3.5" />}
                              Pix
                            </Button>
                          )}
                          <Button
                            type="button"
                            size="sm"
                            disabled={busyId === appt.id}
                            onClick={() => handleMarkPaidClick(appt)}
                            className="h-8 rounded-lg text-xs"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            {busyId === appt.id ? "..." : "Pago"}
                          </Button>
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => handleCopyText(`pay-${appt.id}`, paymentMsg, "Mensagem de cobrança copiada!")}
                            className="h-8 rounded-lg text-xs"
                          >
                            {copiedId === `pay-${appt.id}` ? <Check className="h-3.5 w-3.5 text-[#005EFF]" /> : <Copy className="h-3.5 w-3.5" />}
                          </Button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}
