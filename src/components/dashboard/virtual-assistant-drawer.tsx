"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowRight, BellRing, CalendarClock, Check, CheckCircle2, Copy, CreditCard, Crown, Loader2, Lock, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { describeRelativeTimeUTC3, formatDateDDMMMMYYYY, formatDateISOKeyUTC3, formatHourUTC3 } from "@/lib/date-utils";
import { BILLING_PLANS, type BillingInterval } from "@/lib/billing";
import type { AppointmentDTO } from "@/actions/appointments";

interface VirtualAssistantDrawerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  appointments: AppointmentDTO[];
  onMarkAsPaid: (appointment: AppointmentDTO) => Promise<void>;
  onSelectAppointment: (appointment: AppointmentDTO) => void;
  isPro?: boolean;
  busyInterval?: BillingInterval | null;
  onUpgrade?: (interval: BillingInterval) => Promise<void>;
}

type QuickPromptKey = "today" | "payments" | "week" | null;

export function VirtualAssistantDrawer({
  open,
  onOpenChange,
  appointments,
  onMarkAsPaid,
  onSelectAppointment,
  isPro = true,
  busyInterval = null,
  onUpgrade,
}: VirtualAssistantDrawerProps) {
  const [now, setNow] = React.useState(() => new Date());
  const [activePrompt, setActivePrompt] = React.useState<QuickPromptKey>("today");
  const [copiedId, setCopiedId] = React.useState<string | null>(null);
  const [busyId, setBusyId] = React.useState<string | null>(null);

  React.useEffect(() => {
    const interval = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(interval);
  }, []);

  const todayKey = formatDateISOKeyUTC3(now);

  // Upcoming appointments (within the next 7 days, plus sessions starting up to 30 min ago)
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

  // Payment reminders: unpaid appointments, prioritizing past/today first
  const paymentReminders = React.useMemo(() => {
    return appointments.filter((a) => !a.isPaid).sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
  }, [appointments]);

  const todayAppointments = React.useMemo(
    () => appointments.filter((a) => formatDateISOKeyUTC3(new Date(a.date)) === todayKey),
    [appointments, todayKey],
  );

  const assistantSummaryText = React.useMemo(() => {
    if (activePrompt === "today") {
      if (todayAppointments.length === 0) {
        return "Você não tem sessões agendadas para hoje. Aproveite para revisar cobranças pendentes ou planejar sua semana.";
      }
      const list = todayAppointments.map((a) => `${a.name} (${formatHourUTC3(new Date(a.date))})`).join(", ");
      return `Hoje (${formatDateDDMMMMYYYY(now)}) você tem ${
        todayAppointments.length
      } ${todayAppointments.length === 1 ? "sessão" : "sessões"}: ${list}.`;
    }

    if (activePrompt === "payments") {
      if (paymentReminders.length === 0) {
        return "Excelente! Todos os seus atendimentos estão com pagamento confirmado.";
      }
      const names = paymentReminders
        .slice(0, 4)
        .map((a) => a.name)
        .join(", ");
      const extra = paymentReminders.length > 4 ? ` e mais ${paymentReminders.length - 4}` : "";
      return `Você possui ${paymentReminders.length} ${
        paymentReminders.length === 1 ? "cobrança pendente" : "cobranças pendentes"
      } (${names}${extra}). Use os botões abaixo para copiar a mensagem ou dar baixa.`;
    }

    if (activePrompt === "week") {
      return `Nos próximos 7 dias você tem ${upcomingReminders.length} ${
        upcomingReminders.length === 1 ? "sessão programada" : "sessões programadas"
      } e ${paymentReminders.length} ${paymentReminders.length === 1 ? "pagamento aguardando recebimento" : "pagamentos aguardando recebimento"}.`;
    }

    return null;
  }, [activePrompt, todayAppointments, paymentReminders, upcomingReminders, now]);

  const handleCopyPaymentMessage = async (appt: AppointmentDTO) => {
    const dateObj = new Date(appt.date);
    const text = `Olá ${appt.name}, tudo bem? Passando para lembrar do pagamento referente à sua sessão do dia ${formatDateDDMMMMYYYY(
      dateObj,
    )} às ${formatHourUTC3(dateObj)}. Qualquer dúvida estou à disposição!`;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(appt.id);
      toast.success("Mensagem de cobrança copiada!");
      setTimeout(() => setCopiedId(null), 2000);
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

  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
    >
      <SheetContent className="p-0">
        <SheetHeader className="bg-[#FFFFFF] pb-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#7A00AA] text-[#FFFFFF] shadow-sm">
              <Sparkles className="h-5 w-5" />
            </div>
            <div>
              <SheetTitle className="text-base font-extrabold">Assistente Virtual Marcaí</SheetTitle>
              <SheetDescription className="text-xs">Lembretes de sessões e cobranças em UTC-3</SheetDescription>
            </div>
          </div>
        </SheetHeader>

        <div className="flex-1 space-y-6 overflow-y-auto p-6">
          {!isPro ? (
            <div className="flex flex-col items-center justify-center rounded-2xl border border-[#7A00AA]/25 bg-[#7A00AA]/4 p-6 text-center">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#7A00AA] text-[#FFFFFF] shadow-sm">
                <Lock className="h-5 w-5" />
              </div>

              <Badge variant="purpleSoft" className="mt-4 gap-1">
                <Crown className="h-3.5 w-3.5" />
                Exclusivo Marcaí Pro
              </Badge>

              <h3 className="mt-3 text-lg font-extrabold text-[#282828]">
                Desbloqueie seu Assistente Virtual
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-[#282828]/70">
                No plano <strong>Marcaí Pro</strong>, o assistente avisa automaticamente suas próximas sessões, organiza cobranças pendentes e libera agendamentos ilimitados.
              </p>

              <ul className="mt-5 w-full space-y-2.5 text-left text-xs font-medium text-[#282828]">
                <li className="flex items-center gap-2 rounded-xl border border-[#E5E5E5] bg-[#FFFFFF] px-3 py-2.5">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-[#7A00AA]" />
                  <span>Agendamentos ilimitados (sem limite de 25)</span>
                </li>
                <li className="flex items-center gap-2 rounded-xl border border-[#E5E5E5] bg-[#FFFFFF] px-3 py-2.5">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-[#7A00AA]" />
                  <span>Lembretes automáticos das próximas sessões (UTC-3)</span>
                </li>
                <li className="flex items-center gap-2 rounded-xl border border-[#E5E5E5] bg-[#FFFFFF] px-3 py-2.5">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-[#7A00AA]" />
                  <span>Mensagens de cobrança prontas para copiar em 1 clique</span>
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
                      Assinar Mensal ({BILLING_PLANS.PRO.monthly.priceLabel}/mês)
                      <ArrowRight className="h-4 w-4" />
                    </>
                  )}
                </Button>

                <Button
                  type="button"
                  variant="outline"
                  disabled={busyInterval !== null}
                  onClick={() => onUpgrade?.("yearly")}
                  className="h-11 w-full rounded-xl border-[#7A00AA]/35 text-[#7A00AA] hover:bg-[#7A00AA]/5 hover:text-[#7A00AA]"
                >
                  {busyInterval === "yearly" ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Abrindo Stripe...
                    </>
                  ) : (
                    <>
                      Assinar Anual ({BILLING_PLANS.PRO.yearly.priceLabel}/ano • {BILLING_PLANS.PRO.yearly.savingsBadge})
                    </>
                  )}
                </Button>

                <Link
                  href="/billing"
                  onClick={() => onOpenChange(false)}
                  className="pt-1 text-xs font-semibold text-[#282828]/65 hover:text-[#7A00AA] hover:underline"
                >
                  Ver detalhes dos planos e cobrança
                </Link>
              </div>
            </div>
          ) : (
            <>
          {/* Quick Conversational Summary */}
          <div className="space-y-3 rounded-2xl border border-[#7A00AA]/20 bg-[#7A00AA]/4 p-4">
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  { id: "today", label: "Sessões de hoje" },
                  { id: "payments", label: "Quem falta pagar?" },
                  { id: "week", label: "Resumo da semana" },
                ] as const
              ).map((chip) => (
                <button
                  key={chip.id}
                  type="button"
                  onClick={() => setActivePrompt(chip.id)}
                  className={`rounded-full px-3 py-1 text-xs font-semibold transition-colors cursor-pointer ${
                    activePrompt === chip.id
                      ? "bg-[#7A00AA] text-[#FFFFFF]"
                      : "border border-[#E5E5E5] bg-[#FFFFFF] text-[#282828] hover:border-[#7A00AA]/40 hover:text-[#7A00AA]"
                  }`}
                >
                  {chip.label}
                </button>
              ))}
            </div>
            {assistantSummaryText && <p className="text-sm leading-relaxed text-[#282828]">{assistantSummaryText}</p>}
          </div>

          {/* Session Reminders */}
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-[#282828]/70">
                <CalendarClock className="h-4 w-4 text-[#7A00AA]" />
                Lembretes de Sessões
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
                  return (
                    <button
                      key={appt.id}
                      type="button"
                      onClick={() => {
                        onOpenChange(false);
                        onSelectAppointment(appt);
                      }}
                      className="flex w-full items-start justify-between gap-3 rounded-xl border border-[#E5E5E5] bg-[#FFFFFF] p-3.5 text-left transition-all hover:border-[#7A00AA]/40 hover:shadow-xs cursor-pointer"
                    >
                      <div className="min-w-0 space-y-1">
                        <p className="truncate text-sm font-bold text-[#282828]">{appt.name}</p>
                        <p className="flex items-center gap-1.5 text-xs font-semibold text-[#7A00AA]">
                          <BellRing className="h-3.5 w-3.5 shrink-0" />
                          {describeRelativeTimeUTC3(dateObj, now)}
                        </p>
                        <p className="text-[11px] text-[#282828]/55 tabular-nums">
                          {formatDateDDMMMMYYYY(dateObj)} • {formatHourUTC3(dateObj)}
                        </p>
                      </div>
                      <Badge variant={appt.isPaid ? "purpleSoft" : "secondary"}>{appt.isPaid ? "Pago" : "Pendente"}</Badge>
                    </button>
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
                <CreditCard className="h-4 w-4 text-[#7A00AA]" />
                Lembretes de Cobrança
              </h3>
              <Badge variant={paymentReminders.length > 0 ? "dark" : "secondary"}>{paymentReminders.length}</Badge>
            </div>

            {paymentReminders.length === 0 ? (
              <div className="flex items-center gap-2.5 rounded-xl border border-[#E5E5E5] bg-[#FFFFFF] p-4 text-xs font-medium text-[#282828]/70">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-[#7A00AA]" />
                Tudo em dia! Nenhuma cobrança pendente no momento.
              </div>
            ) : (
              <div className="space-y-2.5">
                {paymentReminders.map((appt) => {
                  const dateObj = new Date(appt.date);
                  const isPastOrToday = dateObj.getTime() <= now.getTime() || formatDateISOKeyUTC3(dateObj) === todayKey;

                  return (
                    <div
                      key={appt.id}
                      className="rounded-xl border border-[#E5E5E5] bg-[#FFFFFF] p-3.5 space-y-3"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-bold text-[#282828]">{appt.name}</p>
                          <p className="mt-0.5 text-xs text-[#282828]/60 tabular-nums">
                            Sessão: {formatDateDDMMMMYYYY(dateObj)} às {formatHourUTC3(dateObj)}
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

                      <div className="flex items-center gap-2">
                        <Button
                          type="button"
                          size="sm"
                          disabled={busyId === appt.id}
                          onClick={() => handleMarkPaidClick(appt)}
                          className="h-8 flex-1 rounded-lg text-xs"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          {busyId === appt.id ? "Salvando..." : "Marcar pago"}
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => handleCopyPaymentMessage(appt)}
                          className="h-8 rounded-lg text-xs"
                        >
                          {copiedId === appt.id ? (
                            <>
                              <Check className="h-3.5 w-3.5 text-[#7A00AA]" />
                              Copiado
                            </>
                          ) : (
                            <>
                              <Copy className="h-3.5 w-3.5" />
                              Copiar lembrete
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
            </>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}
