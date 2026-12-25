"use client";

import * as React from "react";
import { BellRing, Bot, Crown, Sparkles, Wallet } from "lucide-react";
import { toast } from "sonner";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { formatDateISOKeyUTC3 } from "@/shared/datetime/date-utils";
import { computeFinancialSummary } from "@/modules/assistant/domain/assistant-utils";
import { computeProactiveCopilotInsights } from "@/modules/assistant/application/copilot-insights";
import type { PixSettingsDTO } from "@/modules/billing/domain/pix-brcode";
import type { WhatsAppVideoSettingsDTO } from "@/modules/integrations/domain/whatsapp-video";
import type { BlockedSlotDTO, ScheduleConfigDTO } from "@/modules/clinical/domain/clinic-utils";
import type { BillingInterval } from "@/modules/billing/domain/billing";
import {
  askAssistantCopilotAction,
  askAssistantCopilotWithAudioAction,
  type CopilotProposedAction,
} from "@/actions/assistant";
import type { AppointmentDTO } from "@/actions/appointments";
import { useAssistantDrawer } from "@/components/layout/assistant-context";
import { useVoiceRecorder, type CapturedVoiceAudio } from "@/hooks/use-voice-recorder";
import { MAX_VOICE_DURATION_SECONDS } from "@/modules/assistant/presentation/voice-utils";
import { AssistantUpgradeGate } from "@/components/dashboard/assistant-upgrade-gate";
import { AssistantCopilotTab, type AssistantChatMessageItem } from "@/components/dashboard/assistant-copilot-tab";
import { AssistantFinanceTab } from "@/components/dashboard/assistant-finance-tab";
import { AssistantRemindersTab } from "@/components/dashboard/assistant-reminders-tab";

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

type AssistantTab = "copilot" | "finance" | "reminders";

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

  const [chatMessages, setChatMessages] = React.useState<AssistantChatMessageItem[]>([]);
  const [chatInput, setChatInput] = React.useState("");
  const [isThinking, setIsThinking] = React.useState(false);
  const [isTranscribingVoice, setIsTranscribingVoice] = React.useState(false);
  const [executingActionMsgId, setExecutingActionMsgId] = React.useState<string | null>(null);
  const chatEndRef = React.useRef<HTMLDivElement | null>(null);
  const copyTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const chatMessagesRef = React.useRef<AssistantChatMessageItem[]>([]);
  chatMessagesRef.current = chatMessages;

  const { autoStartVoice, consumeAutoStartVoice } = useAssistantDrawer();

  const handleSendVoiceAudio = React.useCallback(
    async (audio: CapturedVoiceAudio) => {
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
            ...prev.map((m) => (m.id === userMsgId ? { ...m, content: "Comando de voz enviado" } : m)),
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
          ...prev.map((m) => (m.id === userMsgId ? { ...m, content: transcriptText } : m)),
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
          ...prev.map((m) => (m.id === userMsgId ? { ...m, content: "Comando de voz enviado" } : m)),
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
    },
    [isThinking],
  );

  const voiceRecorder = useVoiceRecorder({
    onAutoCaptured: (audio) => {
      toast.info(`Limite de ${MAX_VOICE_DURATION_SECONDS}s atingido. Enviando seu comando de voz...`);
      void handleSendVoiceAudio(audio);
    },
    onError: (msg) => {
      toast.error(msg);
    },
  });

  const { status: voiceStatus, startRecording: startVoiceRecording, cancelRecording: cancelVoiceRecording } = voiceRecorder;

  const handleStopAndSendVoice = async () => {
    const captured = await voiceRecorder.stopAndCapture();
    if (captured) {
      await handleSendVoiceAudio(captured);
    }
  };

  React.useEffect(() => {
    if (!open || activeTab !== "copilot") {
      if (voiceStatus === "recording" || voiceStatus === "requesting") {
        cancelVoiceRecording();
      }
    }
  }, [open, activeTab, voiceStatus, cancelVoiceRecording]);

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
  }, [open, autoStartVoice, activeTab, consumeAutoStartVoice, isPro, geminiConfigured, isThinking, voiceStatus, startVoiceRecording]);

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

    const userMsg: AssistantChatMessageItem = {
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

  const handleConfirmAction = async (msg: AssistantChatMessageItem) => {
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
                    ULTRA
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
          <AssistantUpgradeGate
            busyInterval={busyInterval}
            onUpgrade={onUpgrade}
            onClose={() => onOpenChange(false)}
          />
        ) : activeTab === "copilot" ? (
          <AssistantCopilotTab
            geminiConfigured={geminiConfigured}
            chatMessages={chatMessages}
            chatInput={chatInput}
            onChatInputChange={setChatInput}
            isThinking={isThinking}
            isTranscribingVoice={isTranscribingVoice}
            executingActionMsgId={executingActionMsgId}
            copiedId={copiedId}
            proactiveInsights={proactiveInsights}
            voiceRecorder={voiceRecorder}
            chatEndRef={chatEndRef}
            onSendChat={handleSendChat}
            onStopAndSendVoice={handleStopAndSendVoice}
            onConfirmAction={handleConfirmAction}
            onDismissAction={handleDismissAction}
            onCopyText={handleCopyText}
          />
        ) : activeTab === "finance" ? (
          <AssistantFinanceTab
            finance={finance}
            paymentReminders={paymentReminders}
            pixSettings={pixSettings}
            copiedId={copiedId}
            busyId={busyId}
            waOptionsFor={waOptionsFor}
            onCopyText={handleCopyText}
            onMarkPaidClick={handleMarkPaidClick}
          />
        ) : (
          <AssistantRemindersTab
            now={now}
            todayKey={todayKey}
            upcomingReminders={upcomingReminders}
            paymentReminders={paymentReminders}
            pixSettings={pixSettings}
            copiedId={copiedId}
            busyId={busyId}
            waOptionsFor={waOptionsFor}
            onCopyText={handleCopyText}
            onMarkPaidClick={handleMarkPaidClick}
            onSelectAppointment={onSelectAppointment}
            onCloseDrawer={() => onOpenChange(false)}
          />
        )}
      </SheetContent>
    </Sheet>
  );
}
