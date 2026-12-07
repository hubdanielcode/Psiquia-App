"use client";

import * as React from "react";
import Link from "next/link";
import { toast } from "sonner";
import {
  AlertCircle,
  ArrowLeft,
  CalendarSync,
  CheckCircle2,
  Clock,
  Crown,
  ExternalLink,
  Loader2,
  MessageSquare,
  Plug,
  RefreshCw,
  Send,
  ShieldCheck,
  Unplug,
  Video,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  disconnectGoogleCalendarAction,
  runWhatsAppRemindersNowAction,
  syncGoogleCalendarNowAction,
  updateGoogleCalendarSettingsAction,
  updateWhatsAppAutomationSettingsAction,
  type IntegrationsOverviewDTO,
} from "@/actions/integrations";
import { formatDateDDMMYY, formatHourUTC3 } from "@/lib/date-utils";
import { masks } from "@/lib/masks";

interface IntegrationsWorkspaceProps {
  initialOverview: IntegrationsOverviewDTO;
  googleNotice?: string | null;
}

const GOOGLE_NOTICE_MESSAGES: Record<
  string,
  { type: "success" | "error"; text: string }
> = {
  connected: {
    type: "success",
    text: "Google Calendar conectado e sincronizado com sucesso!",
  },
  cancelled: {
    type: "error",
    text: "A conexão com sua conta Google foi cancelada.",
  },
  invalid_state: {
    type: "error",
    text: "A sessão de conexão expirou. Tente conectar novamente.",
  },
  pro_required: {
    type: "error",
    text: "A sincronização com o Google Calendar e Google Meet é exclusiva do Marcaí Pro.",
  },
  unconfigured: {
    type: "error",
    text: "A conexão com o Google Calendar está temporariamente indisponível.",
  },
  missing_refresh: {
    type: "error",
    text: "Não foi possível manter a conexão ativa. Remova o acesso anterior na sua conta Google e tente conectar novamente.",
  },
  missing_calendar_scope: {
    type: "error",
    text: "Permissão do Google Calendar não concedida. Marque a permissão de agenda na tela do Google para concluir.",
  },
  error: {
    type: "error",
    text: "Não foi possível finalizar a conexão com o Google Calendar. Tente novamente.",
  },
};

const LOG_STATUS_LABELS: Record<string, string> = {
  QUEUED: "Aguardando envio",
  SENT: "Enviado",
  DELIVERED: "Entregue",
  READ: "Visualizado",
  REPLIED: "Respondido",
  FAILED: "Não entregue",
};

export function IntegrationsWorkspace({
  initialOverview,
  googleNotice,
}: IntegrationsWorkspaceProps) {
  const [overview, setOverview] = React.useState(initialOverview);

  // WhatsApp settings state
  const [waEnabled, setWaEnabled] = React.useState(overview.whatsapp.enabled);
  const [waLeadHours, setWaLeadHours] = React.useState(
    String(overview.whatsapp.leadHours)
  );
  const [waNeutralCopy, setWaNeutralCopy] = React.useState(
    overview.whatsapp.neutralCopy
  );
  const [waVideoEnabled, setWaVideoEnabled] = React.useState(
    overview.whatsapp.videoCallsEnabled
  );
  const [waDefaultCallLink, setWaDefaultCallLink] = React.useState(
    overview.whatsapp.defaultCallLink ?? ""
  );
  const [savingWa, setSavingWa] = React.useState(false);
  const [runningWa, setRunningWa] = React.useState(false);

  // Google Calendar settings state
  const [googleSyncEnabled, setGoogleSyncEnabled] = React.useState(
    overview.googleCalendar.syncEnabled
  );
  const [autoMeet, setAutoMeet] = React.useState(
    overview.googleCalendar.autoCreateMeetLinks
  );
  const [savingGoogle, setSavingGoogle] = React.useState(false);
  const [syncingGoogle, setSyncingGoogle] = React.useState(false);
  const [disconnectingGoogle, setDisconnectingGoogle] = React.useState(false);

  React.useEffect(() => {
    if (!googleNotice) return;
    const notice = GOOGLE_NOTICE_MESSAGES[googleNotice];
    if (!notice) return;
    if (notice.type === "success") {
      toast.success(notice.text);
    } else {
      toast.error(notice.text);
    }
  }, [googleNotice]);

  const handleSaveWhatsApp = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingWa(true);
    try {
      const res = await updateWhatsAppAutomationSettingsAction({
        whatsappRemindersEnabled: waEnabled,
        whatsappLeadHours: Number(waLeadHours),
        whatsappTemplateName: overview.whatsapp.templateName ?? null,
        whatsappNeutralCopy: waNeutralCopy,
        whatsappVideoCallsEnabled: waVideoEnabled,
        defaultWhatsappCallLink: waDefaultCallLink.trim() || null,
      });
      if (!res.success || !res.data) {
        toast.error(res.message);
        return;
      }
      setOverview((prev) => ({
        ...prev,
        whatsapp: {
          ...prev.whatsapp,
          enabled: res.data!.enabled,
          leadHours: res.data!.leadHours,
          templateName: res.data!.templateName,
          neutralCopy: res.data!.neutralCopy,
          videoCallsEnabled: res.data!.videoCallsEnabled,
          defaultCallLink: res.data!.defaultCallLink,
        },
      }));
      setWaDefaultCallLink(res.data.defaultCallLink ?? "");
      toast.success(res.message);
    } finally {
      setSavingWa(false);
    }
  };

  const handleRunWhatsAppNow = async () => {
    setRunningWa(true);
    try {
      const res = await runWhatsAppRemindersNowAction();
      if (!res.success) {
        toast.error(res.message);
        return;
      }
      toast.success(res.message);
    } finally {
      setRunningWa(false);
    }
  };

  const handleSaveGooglePrefs = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingGoogle(true);
    try {
      const res = await updateGoogleCalendarSettingsAction({
        syncEnabled: googleSyncEnabled,
        autoCreateMeetLinks: autoMeet,
      });
      if (!res.success || !res.data) {
        toast.error(res.message);
        return;
      }
      setOverview((prev) => ({
        ...prev,
        googleCalendar: {
          ...prev.googleCalendar,
          syncEnabled: res.data!.syncEnabled,
          autoCreateMeetLinks: res.data!.autoCreateMeetLinks,
        },
      }));
      toast.success(res.message);
    } finally {
      setSavingGoogle(false);
    }
  };

  const handleSyncGoogleNow = async () => {
    setSyncingGoogle(true);
    try {
      const res = await syncGoogleCalendarNowAction();
      if (!res.success) {
        toast.error(res.message);
        return;
      }
      setOverview((prev) => ({
        ...prev,
        googleCalendar: {
          ...prev.googleCalendar,
          lastSyncedAt: new Date().toISOString(),
          lastSyncError: null,
        },
      }));
      toast.success(res.message);
    } finally {
      setSyncingGoogle(false);
    }
  };

  const handleDisconnectGoogle = async () => {
    setDisconnectingGoogle(true);
    try {
      const res = await disconnectGoogleCalendarAction();
      if (!res.success) {
        toast.error(res.message);
        return;
      }
      setOverview((prev) => ({
        ...prev,
        googleCalendar: {
          ...prev.googleCalendar,
          connected: false,
          accountEmail: null,
          lastSyncedAt: null,
          lastSyncError: null,
        },
      }));
      toast.success(res.message);
    } finally {
      setDisconnectingGoogle(false);
    }
  };

  const lastSyncedFormatted = overview.googleCalendar.lastSyncedAt
    ? `${formatDateDDMMYY(new Date(overview.googleCalendar.lastSyncedAt))} às ${formatHourUTC3(new Date(overview.googleCalendar.lastSyncedAt))}`
    : null;

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6 lg:px-8">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <Link
            href="/dashboard"
            className="mb-2 inline-flex items-center gap-1.5 text-xs font-medium text-[#5B566E] hover:text-[#7A00AA]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Voltar para a agenda
          </Link>
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#F3E8FA] text-[#7A00AA]">
              <Plug className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-2xl font-bold tracking-tight text-[#1E1B29]">
                Integrações e Automações
              </h1>
              <p className="text-sm text-[#5B566E]">
                Lembretes automáticos no WhatsApp para seus pacientes e sincronização com Google Calendar e Google Meet.
              </p>
            </div>
          </div>
        </div>

        {!overview.isPro && (
          <Button asChild className="gap-2">
            <Link href="/billing">
              <Crown className="h-4 w-4" />
              Ativar Marcaí Pro
            </Link>
          </Button>
        )}
      </div>

      {!overview.isPro && (
        <div className="mt-6 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#7A00AA]/25 bg-[#F3E8FA]/55 p-4">
          <div className="flex items-start gap-3">
            <Crown className="mt-0.5 h-5 w-5 shrink-0 text-[#7A00AA]" />
            <div>
              <p className="text-sm font-semibold text-[#1E1B29]">
                Automações exclusivas do Marcaí Pro
              </p>
              <p className="mt-0.5 text-xs text-[#5B566E]">
                Ative o Marcaí Pro para enviar lembretes automáticos no WhatsApp, receber confirmações de presença direto na agenda e gerar links do Google Meet automaticamente.
              </p>
            </div>
          </div>
          <Button asChild size="sm">
            <Link href="/billing">Ver planos Pro</Link>
          </Button>
        </div>
      )}

      <div className="mt-8 grid gap-6 lg:grid-cols-2">
        {/* Card 1: WhatsApp Automatic Reminders */}
        <section className="flex flex-col rounded-2xl border border-[#E4E2EE] bg-[#FFFFFF] p-6 shadow-xs">
          <div className="flex items-start justify-between gap-3">
            <div className="flex min-w-0 items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
                <MessageSquare className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <h2 className="text-base font-semibold text-[#1E1B29]">
                  Lembretes no WhatsApp
                </h2>
                <p className="text-xs text-[#5B566E]">
                  Envie lembretes automáticos e receba a confirmação do paciente direto na agenda.
                </p>
              </div>
            </div>
            <Badge
              className="shrink-0 whitespace-nowrap"
              variant={
                !overview.whatsapp.cloudApiConfigured
                  ? "warning"
                  : overview.whatsapp.enabled
                    ? "teal"
                    : "secondary"
              }
            >
              {!overview.whatsapp.cloudApiConfigured
                ? "Indisponível"
                : overview.whatsapp.enabled
                  ? "Ativo"
                  : "Pronto para ativar"}
            </Badge>
          </div>

          {!overview.whatsapp.cloudApiConfigured && (
            <div className="mt-4 flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50/70 p-3 text-xs text-amber-900">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <div>
                <p className="font-semibold">Envio automático temporariamente indisponível</p>
                <p className="mt-0.5 text-amber-800">
                  O envio automático pelo WhatsApp está aguardando ativação pela equipe do Marcaí. Enquanto isso, você pode enviar lembretes com 1 clique direto pela agenda.
                </p>
              </div>
            </div>
          )}

          <form
            onSubmit={handleSaveWhatsApp}
            className="mt-5 flex flex-1 flex-col justify-between space-y-4"
          >
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-3 rounded-xl border border-[#E4E2EE] bg-[#F6F5FA]/60 px-3.5 py-3">
                <div>
                  <p className="text-sm font-medium text-[#1E1B29]">
                    Ativar lembretes automáticos
                  </p>
                  <p className="text-xs text-[#5B566E]">
                    Seus pacientes recebem a mensagem antes da consulta e confirmam respondendo no próprio WhatsApp.
                  </p>
                </div>
                <Switch
                  checked={waEnabled}
                  disabled={!overview.isPro}
                  onCheckedChange={setWaEnabled}
                  aria-label="Ativar lembretes automáticos no WhatsApp"
                />
              </div>

              <div className="flex items-center justify-between gap-3 rounded-xl border border-[#E4E2EE] bg-[#F6F5FA]/60 px-3.5 py-3">
                <div>
                  <p className="text-sm font-medium text-[#1E1B29]">
                    Texto neutro CFP (sigilo na tela bloqueada)
                  </p>
                  <p className="text-xs text-[#5B566E]">
                    Usa &ldquo;compromisso agendado&rdquo; em vez de &ldquo;sessão&rdquo; ou &ldquo;atendimento&rdquo; nos lembretes automáticos, links wa.me e rascunhos da IA.
                  </p>
                </div>
                <Switch
                  checked={waNeutralCopy}
                  onCheckedChange={setWaNeutralCopy}
                  aria-label="Ativar texto neutro CFP nos lembretes do WhatsApp"
                />
              </div>

              <div className="space-y-3 rounded-xl border border-emerald-200 bg-emerald-50/45 px-3.5 py-3">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-start gap-2">
                    <Video className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" />
                    <div>
                      <p className="text-sm font-medium text-[#1E1B29]">
                        Chamada de vídeo no WhatsApp
                      </p>
                      <p className="text-xs text-[#5B566E]">
                        Exibe botão em 1 clique na agenda para iniciar vídeo no WhatsApp e inclui o link nos lembretes.
                      </p>
                    </div>
                  </div>
                  <Switch
                    checked={waVideoEnabled}
                    onCheckedChange={setWaVideoEnabled}
                    aria-label="Ativar chamada de vídeo no WhatsApp"
                  />
                </div>

                {waVideoEnabled && (
                  <div className="space-y-1.5 border-t border-emerald-200/70 pt-2.5">
                    <Label htmlFor="wa-default-call-link" className="text-xs">
                      Link padrão de chamada de vídeo (opcional)
                    </Label>
                    <input
                      id="wa-default-call-link"
                      type="url"
                      value={waDefaultCallLink}
                      onChange={(e) => setWaDefaultCallLink(e.target.value)}
                      placeholder="https://call.whatsapp.com/video/..."
                      className="flex h-9 w-full rounded-lg border border-[#DCD9E8] bg-white px-3 py-1 text-xs text-[#1E1B29] placeholder:text-[#5B566E]/60 focus:outline-none focus:ring-2 focus:ring-[#7A00AA]/30"
                    />
                    <p className="text-[11px] leading-relaxed text-[#5B566E]">
                      No WhatsApp, abra <strong>Ligações → Criar link de chamada</strong> e cole aqui para anexar automaticamente às novas sessões — ou deixe em branco para abrir a conversa direta com o paciente.
                    </p>
                  </div>
                )}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="wa-lead-hours">Quando enviar o lembrete</Label>
                <Select
                  value={waLeadHours}
                  onValueChange={setWaLeadHours}
                  disabled={!overview.isPro}
                >
                  <SelectTrigger id="wa-lead-hours">
                    <div className="flex min-w-0 items-center gap-2">
                      <Clock className="h-3.5 w-3.5 shrink-0 text-[#5B566E]" />
                      <SelectValue placeholder="Selecione" />
                    </div>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="12">12 horas antes da sessão</SelectItem>
                    <SelectItem value="24">24 horas antes da sessão (recomendado)</SelectItem>
                    <SelectItem value="48">48 horas antes da sessão</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="rounded-xl border border-[#E4E2EE] bg-[#F6F5FA]/50 p-3.5 text-xs text-[#5B566E]">
                <p className="font-medium text-[#1E1B29]">Como funciona para o paciente</p>
                <p className="mt-1 leading-relaxed">
                  Enviamos uma mensagem cordial com a data e o horário da consulta. O paciente responde{" "}
                  <strong className="text-[#1E1B29]">1</strong> para confirmar,{" "}
                  <strong className="text-[#1E1B29]">2</strong> para cancelar ou{" "}
                  <strong className="text-[#1E1B29]">3</strong> para pedir remarcação, e o status atualiza sozinho na sua agenda.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 pt-1">
              <Button
                type="submit"
                disabled={savingWa}
                className="gap-2"
              >
                {savingWa && <Loader2 className="h-4 w-4 animate-spin" />}
                Salvar configuração
              </Button>
              <Button
                type="button"
                variant="outline"
                disabled={!overview.isPro || runningWa || !overview.whatsapp.cloudApiConfigured}
                onClick={handleRunWhatsAppNow}
                className="gap-2"
              >
                {runningWa ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Send className="h-4 w-4" />
                )}
                Enviar lembretes agora
              </Button>
            </div>
          </form>
        </section>

        {/* Card 2: Google Calendar & Meet */}
        <section className="flex flex-col rounded-2xl border border-[#E4E2EE] bg-[#FFFFFF] p-6 shadow-xs">
          <div className="flex items-start justify-between gap-3">
            <div className="flex min-w-0 items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#ECFDFB] text-[#0F766E]">
                <CalendarSync className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <h2 className="text-base font-semibold text-[#1E1B29]">
                  Google Calendar & Meet
                </h2>
                <p className="text-xs text-[#5B566E]">
                  Mantenha sua agenda sincronizada e gere links de atendimento online automaticamente.
                </p>
              </div>
            </div>
            <Badge
              className="shrink-0 whitespace-nowrap"
              variant={
                overview.googleCalendar.connected
                  ? "teal"
                  : overview.googleCalendar.oauthConfigured
                    ? "secondary"
                    : "warning"
              }
            >
              {overview.googleCalendar.connected
                ? "Conectado"
                : overview.googleCalendar.oauthConfigured
                  ? "Desconectado"
                  : "Indisponível"}
            </Badge>
          </div>

          {overview.googleCalendar.connected ? (
            <div className="mt-5 flex flex-1 flex-col justify-between space-y-4">
              <div className="rounded-xl border border-[#99F6E4] bg-[#ECFDFB]/70 p-3.5">
                <div className="flex items-center gap-2 text-xs font-semibold text-[#0F766E]">
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                  <span className="truncate">
                    Conta conectada: {overview.googleCalendar.accountEmail}
                  </span>
                </div>
                <p className="mt-1 text-xs text-[#5B566E]">
                  {lastSyncedFormatted
                    ? `Última sincronização em ${lastSyncedFormatted} (UTC-3).`
                    : "Aguardando primeira sincronização."}
                </p>
                {overview.googleCalendar.lastSyncError && (
                  <p className="mt-1.5 text-xs font-medium text-[#C62828]">
                    Último aviso: {overview.googleCalendar.lastSyncError}
                  </p>
                )}
              </div>

              <form onSubmit={handleSaveGooglePrefs} className="space-y-3">
                <div className="flex items-center justify-between gap-3 rounded-xl border border-[#E4E2EE] bg-[#F6F5FA]/60 px-3.5 py-3">
                  <div>
                    <p className="text-sm font-medium text-[#1E1B29]">
                      Sincronização automática ativa
                    </p>
                    <p className="text-xs text-[#5B566E]">
                      Mantém suas consultas atualizadas entre o Marcaí e o Google Calendar.
                    </p>
                  </div>
                  <Switch
                    checked={googleSyncEnabled}
                    onCheckedChange={setGoogleSyncEnabled}
                    aria-label="Ativar sincronização automática com Google Calendar"
                  />
                </div>

                <div className="flex items-center justify-between gap-3 rounded-xl border border-[#E4E2EE] bg-[#F6F5FA]/60 px-3.5 py-3">
                  <div className="flex items-start gap-2">
                    <Video className="mt-0.5 h-4 w-4 shrink-0 text-[#0F766E]" />
                    <div>
                      <p className="text-sm font-medium text-[#1E1B29]">
                        Gerar link do Google Meet automaticamente
                      </p>
                      <p className="text-xs text-[#5B566E]">
                        Cria uma sala de atendimento online em cada nova sessão agendada.
                      </p>
                    </div>
                  </div>
                  <Switch
                    checked={autoMeet}
                    onCheckedChange={setAutoMeet}
                    aria-label="Gerar link do Google Meet automaticamente"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-2.5 pt-1">
                  <Button
                    type="submit"
                    disabled={savingGoogle}
                    className="gap-2"
                  >
                    {savingGoogle && (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    )}
                    Salvar preferências
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    disabled={syncingGoogle}
                    onClick={handleSyncGoogleNow}
                    className="gap-2"
                  >
                    <RefreshCw
                      className={`h-4 w-4 ${syncingGoogle ? "animate-spin" : ""}`}
                    />
                    Sincronizar agora
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    disabled={disconnectingGoogle}
                    onClick={handleDisconnectGoogle}
                    className="gap-1.5 text-[#C62828] hover:bg-red-50 hover:text-[#C62828]"
                  >
                    <Unplug className="h-4 w-4" />
                    Desconectar
                  </Button>
                </div>
              </form>
            </div>
          ) : (
            <div className="mt-5 flex flex-1 flex-col justify-between space-y-4">
              <div className="space-y-2.5 rounded-xl border border-[#E4E2EE] bg-[#F6F5FA]/50 p-4 text-xs text-[#5B566E]">
                <p className="flex items-center gap-2 font-medium text-[#1E1B29]">
                  <ShieldCheck className="h-4 w-4 text-[#0F766E]" />
                  Conexão segura e privada com sua conta Google
                </p>
                <ul className="list-disc space-y-1 pl-5">
                  <li>
                    Sessões criadas no Marcaí aparecem automaticamente no seu Google Calendar com link do Google Meet.
                  </li>
                  <li>
                    Alterações feitas no Google Calendar são atualizadas aqui respeitando seus horários e bloqueios.
                  </li>
                  <li>
                    Você pode desconectar sua conta a qualquer momento com 1 clique.
                  </li>
                </ul>
              </div>

              {!overview.googleCalendar.oauthConfigured && (
                <p className="text-xs text-amber-800">
                  A conexão com o Google Calendar está aguardando ativação pela equipe do Marcaí.
                </p>
              )}

              <div>
                <Button
                  asChild
                  disabled={
                    !overview.isPro || !overview.googleCalendar.oauthConfigured
                  }
                  className="w-full gap-2 sm:w-auto"
                >
                  <a href="/api/integrations/google/connect">
                    <ExternalLink className="h-4 w-4" />
                    Conectar Google Calendar & Meet
                  </a>
                </Button>
              </div>
            </div>
          )}
        </section>
      </div>

      {/* Recent WhatsApp Automation Logs */}
      <section className="mt-8 rounded-2xl border border-[#E4E2EE] bg-[#FFFFFF] p-6 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-[#1E1B29]">
              Histórico de Lembretes e Respostas (WhatsApp)
            </h2>
            <p className="text-xs text-[#5B566E]">
              Últimos 25 lembretes enviados e respostas recebidas dos seus pacientes.
            </p>
          </div>
          <Badge variant="secondary" className="shrink-0 whitespace-nowrap">
            {overview.whatsapp.recentLogs.length} registro(s)
          </Badge>
        </div>

        {overview.whatsapp.recentLogs.length === 0 ? (
          <div className="mt-4 rounded-xl border border-dashed border-[#E4E2EE] px-4 py-8 text-center text-sm text-[#5B566E]">
            Nenhum lembrete enviado ainda. Ative os lembretes acima e cadastre o WhatsApp dos seus pacientes.
          </div>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#E4E2EE] text-[11px] uppercase tracking-wider text-[#5B566E]">
                  <th className="py-2 pr-3 font-semibold">Paciente</th>
                  <th className="py-2 pr-3 font-semibold">Sessão (UTC-3)</th>
                  <th className="py-2 pr-3 font-semibold">Tipo</th>
                  <th className="py-2 pr-3 font-semibold">Status</th>
                  <th className="py-2 font-semibold">Mensagem</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E4E2EE]/70">
                {overview.whatsapp.recentLogs.map((log) => {
                  const apptDate = new Date(log.appointmentDate);
                  return (
                    <tr key={log.id}>
                      <td className="py-2.5 pr-3 font-medium text-[#1E1B29]">
                        <div>{log.patientName}</div>
                        <div className="text-[11px] tabular-nums text-[#5B566E]">
                          {masks.phoneNumber(log.phoneE164)}
                        </div>
                      </td>
                      <td className="py-2.5 pr-3 tabular-nums text-[#1E1B29]">
                        {formatDateDDMMYY(apptDate)} às{" "}
                        {formatHourUTC3(apptDate)}
                      </td>
                      <td className="py-2.5 pr-3">
                        <Badge
                          className="whitespace-nowrap"
                          variant={
                            log.direction === "INBOUND" ? "teal" : "secondary"
                          }
                        >
                          {log.direction === "INBOUND" ? "Resposta" : "Lembrete"}
                        </Badge>
                      </td>
                      <td className="py-2.5 pr-3">
                        <Badge
                          variant={
                            log.status === "FAILED"
                              ? "outline"
                              : log.status === "REPLIED" ||
                                  log.status === "READ" ||
                                  log.status === "DELIVERED"
                                ? "teal"
                                : "secondary"
                          }
                          className={
                            log.status === "FAILED"
                              ? "whitespace-nowrap border-red-200 bg-red-50 text-[#C62828]"
                              : "whitespace-nowrap"
                          }
                        >
                          {LOG_STATUS_LABELS[log.status] ?? log.status}
                        </Badge>
                      </td>
                      <td className="max-w-xs py-2.5 text-[#5B566E]">
                        <p className="truncate">
                          {log.errorMessage ?? log.bodyPreview ?? "—"}
                        </p>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
