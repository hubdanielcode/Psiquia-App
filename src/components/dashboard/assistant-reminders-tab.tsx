"use client";

import * as React from "react";
import { BellRing, CalendarClock, Check, CheckCircle2, Copy, CreditCard, MessageCircle, QrCode } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { describeRelativeTimeUTC3, formatDateDDMMYY, formatDateISOKeyUTC3, formatHourUTC3 } from "@/shared/datetime/date-utils";
import { buildWhatsAppMessage, buildWhatsAppUrl, formatBRL, type WhatsAppMessageOptions } from "@/modules/assistant/domain/assistant-utils";
import { generatePixBrCode, type PixSettingsDTO } from "@/modules/billing/domain/pix-brcode";
import type { AppointmentDTO } from "@/actions/appointments";

interface AssistantRemindersTabProps {
  now: Date;
  todayKey: string;
  upcomingReminders: AppointmentDTO[];
  paymentReminders: AppointmentDTO[];
  pixSettings?: PixSettingsDTO;
  copiedId: string | null;
  busyId: string | null;
  waOptionsFor: (appt: { id: string; whatsappCallLink?: string | null }) => WhatsAppMessageOptions;
  onCopyText: (key: string, text: string, successLabel?: string) => void;
  onMarkPaidClick: (appt: AppointmentDTO) => void;
  onSelectAppointment: (appointment: AppointmentDTO) => void;
  onCloseDrawer: () => void;
}

export function AssistantRemindersTab({
  now,
  todayKey,
  upcomingReminders,
  paymentReminders,
  pixSettings,
  copiedId,
  busyId,
  waOptionsFor,
  onCopyText,
  onMarkPaidClick,
  onSelectAppointment,
  onCloseDrawer,
}: AssistantRemindersTabProps) {
  return (
    <div className="flex-1 space-y-6 overflow-y-auto p-6">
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
                  className="space-y-2.5 rounded-xl border border-[#E5E5E5] bg-[#FFFFFF] p-3.5"
                >
                  <button
                    type="button"
                    onClick={() => {
                      onCloseDrawer();
                      onSelectAppointment(appt);
                    }}
                    className="flex w-full cursor-pointer items-start justify-between gap-3 text-left"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <p className="discreet-blur truncate text-sm font-bold text-[#282828]">{appt.name}</p>
                      <p className="flex items-center gap-1.5 text-xs font-semibold text-[#005EFF]">
                        <BellRing className="h-3.5 w-3.5 shrink-0" />
                        {describeRelativeTimeUTC3(dateObj, now)}
                      </p>
                      <p className="text-[11px] tabular-nums text-[#282828]/55">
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
                      onClick={() => onCopyText(`confirm-${appt.id}`, confirmMsg, "Confirmação copiada!")}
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
                  className="space-y-3 rounded-xl border border-[#E5E5E5] bg-[#FFFFFF] p-3.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="discreet-blur truncate text-sm font-bold text-[#282828]">{appt.name}</p>
                      <p className="mt-0.5 text-xs tabular-nums text-[#282828]/60">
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
                        onClick={() => onCopyText(`pix-rem-${appt.id}`, pixCode, "Pix Copia e Cola copiado!")}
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
                      onClick={() => onMarkPaidClick(appt)}
                      className="h-8 rounded-lg text-xs"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      {busyId === appt.id ? "..." : "Pago"}
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => onCopyText(`pay-${appt.id}`, paymentMsg, "Mensagem de cobrança copiada!")}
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
  );
}
