"use client";

import * as React from "react";
import Link from "next/link";
import { toast } from "sonner";
import {
  AlertCircle,
  ArrowLeft,
  CalendarSync,
  Check,
  CheckCircle2,
  Clock,
  Copy,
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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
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
import { formatDateDDMMMMYYYY, formatHourUTC3 } from "@/lib/date-utils";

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
    text: "Autorização com o Google foi cancelada.",
  },
  invalid_state: {
    type: "error",
    text: "Sessão OAuth expirada ou inválida. Tente conectar novamente.",
  },
  pro_required: {
    type: "error",
    text: "A sincronização bidirecional com Google Calendar & Meet é exclusiva do Marcaí Pro.",
  },
  unconfigured: {
    type: "error",
    text: "Configure GOOGLE_CLIENT_ID e GOOGLE_CLIENT_SECRET no servidor para conectar o Google Calendar.",
  },
  missing_refresh: {
    type: "error",
    text: "O Google não retornou token offline. Remova o acesso anterior na sua conta Google e tente novamente.",
  },
  missing_calendar_scope: {
    type: "error",
    text: "Permissão do Google Calendar não concedida. Marque a caixa de acesso aos eventos do Google Calendar na tela de consentimento do Google.",
  },
  error: {
    type: "error",
    text: "Não foi possível finalizar a conexão com o Google Calendar. Tente novamente.",
  },
};

const LOG_STATUS_LABELS: Record<string, string> = {
  QUEUED: "Na fila",
  SENT: "Enviado",
  DELIVERED: "Entregue",
  READ: "Lido",
  REPLIED: "Respondido",
  FAILED: "Falhou",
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
  const [waTemplateName, setWaTemplateName] = React.useState(
    overview.whatsapp.templateName ?? ""
  );
  const [savingWa, setSavingWa] = React.useState(false);
  const [runningWa, setRunningWa] = React.useState(false);
  const [copiedWebhook, setCopiedWebhook] = React.useState(false);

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

  const handleCopyWebhook = async () => {
    try {
      await navigator.clipboard.writeText(overview.whatsapp.webhookUrl);
      setCopiedWebhook(true);
      toast.success("URL do webhook copiada!");
      setTimeout(() => setCopiedWebhook(false), 2000);
    } catch {
      toast.error("Não foi possível copiar a URL.");
    }
  };

  const handleSaveWhatsApp = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingWa(true);
    try {
      const res = await updateWhatsAppAutomationSettingsAction({
        whatsappRemindersEnabled: waEnabled,
        whatsappLeadHours: Number(waLeadHours),
        whatsappTemplateName: waTemplateName.trim() || null,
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
        },
      }));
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
    ? `${formatDateDDMMMMYYYY(new Date(overview.googleCalendar.lastSyncedAt))} às ${formatHourUTC3(new Date(overview.googleCalendar.lastSyncedAt))}`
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
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#F3E8FA] text-[#7A00AA]">
              <Plug className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-2xl font-bold tracking-tight text-[#1E1B29]">
                Integrações e Automações
              </h1>
              <p className="text-sm text-[#5B566E]">
                Lembretes automáticos via WhatsApp Cloud API e sincronização bidirecional com Google Calendar & Meet.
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
                Faça upgrade para disparar lembretes automáticos 24h antes no WhatsApp, atualizar confirmações via webhook e sincronizar Google Calendar com links automáticos do Google Meet.
              </p>
            </div>
          </div>
          <Button asChild size="sm">
            <Link href="/billing">Ver planos Pro</Link>
          </Button>
        </div>
      )}

      <div className="mt-8 grid gap-6 lg:grid-cols-2">
        {/* Card 1: WhatsApp Cloud API */}
        <section className="flex flex-col rounded-2xl border border-[#E4E2EE] bg-[#FFFFFF] p-6 shadow-xs">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
                <MessageSquare className="h-5 w-5" />
              </div>
              <div>
                <h2 className="text-base font-semibold text-[#1E1B29]">
                  WhatsApp Automático (Meta API)
                </h2>
                <p className="text-xs text-[#5B566E]">
                  Envio em segundo plano + confirmação automática por resposta.
                </p>
              </div>
            </div>
            <Badge
              variant={
                overview.whatsapp.cloudApiConfigured ? "teal" : "warning"
              }
            >
              {overview.whatsapp.cloudApiConfigured
                ? "API conectada"
                : "Configurar .env"}
            </Badge>
          </div>

          {!overview.whatsapp.cloudApiConfigured && (
            <div className="mt-4 flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50/70 p-3 text-xs text-amber-900">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <div>
                <p className="font-semibold">Credenciais da Meta pendentes</p>
                <p className="mt-0.5 text-amber-800">
                  Defina <code className="font-mono">WHATSAPP_CLOUD_ACCESS_TOKEN</code>,{" "}
                  <code className="font-mono">WHATSAPP_CLOUD_PHONE_NUMBER_ID</code>,{" "}
                  <code className="font-mono">WHATSAPP_WEBHOOK_VERIFY_TOKEN</code> e{" "}
                  <code className="font-mono">WHATSAPP_APP_SECRET</code> no arquivo{" "}
                  <code className="font-mono">.env</code>.
                </p>
              </div>
            </div>
          )}

          <form onSubmit={handleSaveWhatsApp} className="mt-5 space-y-4">
            <label className="flex cursor-pointer items-center justify-between rounded-xl border border-[#E4E2EE] bg-[#F6F5FA]/60 px-3.5 py-3">
              <div>
                <p className="text-sm font-medium text-[#1E1B29]">
                  Ativar lembretes automáticos
                </p>
                <p className="text-xs text-[#5B566E]">
                  Envia lembrete automático e aguarda resposta 1 (Confirmar), 2 (Cancelar) ou 3 (Remarcar).
                </p>
              </div>
              <input
                type="checkbox"
                checked={waEnabled}
                disabled={!overview.isPro}
                onChange={(e) => setWaEnabled(e.target.checked)}
                className="h-4 w-4 accent-[#7A00AA]"
              />
            </label>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="wa-lead-hours">Antecedência do lembrete</Label>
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
                    <SelectItem value="12">12 horas antes</SelectItem>
                    <SelectItem value="24">24 horas antes (recomendado)</SelectItem>
                    <SelectItem value="48">48 horas antes</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="wa-template">
                  Template Meta (opcional)
                </Label>
                <Input
                  id="wa-template"
                  placeholder="ex: lembrete_consulta_24h"
                  value={waTemplateName}
                  disabled={!overview.isPro}
                  onChange={(e) => setWaTemplateName(e.target.value)}
                />
              </div>
            </div>

            <div className="rounded-xl border border-[#E4E2EE] bg-[#F6F5FA]/50 p-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-[#5B566E]">
                  Webhook Meta (Callback URL)
                </span>
                <button
                  type="button"
                  onClick={handleCopyWebhook}
                  className="inline-flex items-center gap-1 text-xs font-medium text-[#7A00AA] hover:underline cursor-pointer"
                >
                  {copiedWebhook ? (
                    <>
                      <Check className="h-3 w-3" /> Copiado
                    </>
                  ) : (
                    <>
                      <Copy className="h-3 w-3" /> Copiar
                    </>
                  )}
                </button>
              </div>
              <p className="mt-1 truncate font-mono text-xs text-[#1E1B29]">
                {overview.whatsapp.webhookUrl}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 pt-1">
              <Button
                type="submit"
                disabled={!overview.isPro || savingWa}
                className="gap-2"
              >
                {savingWa && <Loader2 className="h-4 w-4 animate-spin" />}
                Salvar configuração
              </Button>
              <Button
                type="button"
                variant="outline"
                disabled={!overview.isPro || runningWa}
                onClick={handleRunWhatsAppNow}
                className="gap-2"
              >
                {runningWa ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Send className="h-4 w-4" />
                )}
                Executar fila agora
              </Button>
            </div>
          </form>
        </section>

        {/* Card 2: Google Calendar & Meet */}
        <section className="flex flex-col rounded-2xl border border-[#E4E2EE] bg-[#FFFFFF] p-6 shadow-xs">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#ECFDFB] text-[#0F766E]">
                <CalendarSync className="h-5 w-5" />
              </div>
              <div>
                <h2 className="text-base font-semibold text-[#1E1B29]">
                  Google Calendar & Meet
                </h2>
                <p className="text-xs text-[#5B566E]">
                  Sincronização bidirecional e links automáticos de telemedicina.
                </p>
              </div>
            </div>
            <Badge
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
                  : "Configurar OAuth"}
            </Badge>
          </div>

          {overview.googleCalendar.connected ? (
            <div className="mt-5 flex flex-1 flex-col justify-between space-y-4">
              <div className="rounded-xl border border-[#99F6E4] bg-[#ECFDFB]/70 p-3.5">
                <div className="flex items-center gap-2 text-xs font-semibold text-[#0F766E]">
                  <CheckCircle2 className="h-4 w-4" />
                  Conta conectada: {overview.googleCalendar.accountEmail}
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
                <label className="flex cursor-pointer items-center justify-between rounded-xl border border-[#E4E2EE] bg-[#F6F5FA]/60 px-3.5 py-3">
                  <div>
                    <p className="text-sm font-medium text-[#1E1B29]">
                      Sincronização bidirecional ativa
                    </p>
                    <p className="text-xs text-[#5B566E]">
                      Espelha criações, alterações e cancelamentos entre Marcaí e Google Calendar.
                    </p>
                  </div>
                  <input
                    type="checkbox"
                    checked={googleSyncEnabled}
                    onChange={(e) => setGoogleSyncEnabled(e.target.checked)}
                    className="h-4 w-4 accent-[#7A00AA]"
                  />
                </label>

                <label className="flex cursor-pointer items-center justify-between rounded-xl border border-[#E4E2EE] bg-[#F6F5FA]/60 px-3.5 py-3">
                  <div className="flex items-start gap-2">
                    <Video className="mt-0.5 h-4 w-4 shrink-0 text-[#0F766E]" />
                    <div>
                      <p className="text-sm font-medium text-[#1E1B29]">
                        Gerar link do Google Meet automaticamente
                      </p>
                      <p className="text-xs text-[#5B566E]">
                        Cria uma sala de teleatendimento em cada nova consulta sincronizada.
                      </p>
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={autoMeet}
                    onChange={(e) => setAutoMeet(e.target.checked)}
                    className="h-4 w-4 accent-[#7A00AA]"
                  />
                </label>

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
                  Tokens OAuth criptografados com AES-256-GCM
                </p>
                <ul className="list-disc space-y-1 pl-5">
                  <li>
                    Consultas criadas no Marcaí aparecem instantaneamente no seu Google Calendar com link do Google Meet.
                  </li>
                  <li>
                    Alterações e eventos do Google Calendar são importados respeitando seus dias abertos e bloqueios.
                  </li>
                  <li>
                    Você pode desconectar sua conta a qualquer momento com 1 clique.
                  </li>
                </ul>
              </div>

              {!overview.googleCalendar.oauthConfigured && (
                <p className="text-xs text-amber-800">
                  Adicione <code className="font-mono">GOOGLE_CLIENT_ID</code> e{" "}
                  <code className="font-mono">GOOGLE_CLIENT_SECRET</code> no{" "}
                  <code className="font-mono">.env</code> com a URL de retorno{" "}
                  <code className="font-mono">
                    {overview.appBaseUrl}/api/integrations/google/callback
                  </code>
                  .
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
              Últimos 25 disparos automáticos e confirmações recebidas via webhook Meta.
            </p>
          </div>
          <Badge variant="secondary">
            {overview.whatsapp.recentLogs.length} registro(s)
          </Badge>
        </div>

        {overview.whatsapp.recentLogs.length === 0 ? (
          <div className="mt-4 rounded-xl border border-dashed border-[#E4E2EE] px-4 py-8 text-center text-sm text-[#5B566E]">
            Nenhum disparo ou resposta registrada ainda. Ative os lembretes acima e cadastre o WhatsApp dos seus pacientes.
          </div>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#E4E2EE] text-[11px] uppercase tracking-wider text-[#5B566E]">
                  <th className="py-2 pr-3 font-semibold">Paciente</th>
                  <th className="py-2 pr-3 font-semibold">Sessão (UTC-3)</th>
                  <th className="py-2 pr-3 font-semibold">Direção</th>
                  <th className="py-2 pr-3 font-semibold">Status</th>
                  <th className="py-2 font-semibold">Mensagem / Detalhe</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E4E2EE]/70">
                {overview.whatsapp.recentLogs.map((log) => {
                  const apptDate = new Date(log.appointmentDate);
                  return (
                    <tr key={log.id}>
                      <td className="py-2.5 pr-3 font-medium text-[#1E1B29]">
                        <div>{log.patientName}</div>
                        <div className="text-[11px] text-[#5B566E]">
                          +{log.phoneE164}
                        </div>
                      </td>
                      <td className="py-2.5 pr-3 tabular-nums text-[#1E1B29]">
                        {formatDateDDMMMMYYYY(apptDate)} às{" "}
                        {formatHourUTC3(apptDate)}
                      </td>
                      <td className="py-2.5 pr-3">
                        <Badge
                          variant={
                            log.direction === "INBOUND" ? "teal" : "secondary"
                          }
                        >
                          {log.direction === "INBOUND" ? "Resposta" : "Envio"}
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
                              ? "border-red-200 bg-red-50 text-[#C62828]"
                              : undefined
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
