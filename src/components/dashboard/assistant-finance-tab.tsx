"use client";

import * as React from "react";
import { Check, CheckCircle2, CreditCard, MessageCircle, QrCode, TrendingUp, Wallet } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { formatDateDDMMYY, formatHourUTC3 } from "@/shared/datetime/date-utils";
import { buildWhatsAppMessage, buildWhatsAppUrl, formatBRL, type FinancialSummary, type WhatsAppMessageOptions } from "@/modules/assistant/domain/assistant-utils";
import { generatePixBrCode, type PixSettingsDTO } from "@/modules/billing/domain/pix-brcode";
import type { AppointmentDTO } from "@/actions/appointments";

interface AssistantFinanceTabProps {
  finance: FinancialSummary;
  paymentReminders: AppointmentDTO[];
  pixSettings?: PixSettingsDTO;
  copiedId: string | null;
  busyId: string | null;
  waOptionsFor: (appt: { id: string; whatsappCallLink?: string | null }) => WhatsAppMessageOptions;
  onCopyText: (key: string, text: string, successLabel?: string) => void;
  onMarkPaidClick: (appt: AppointmentDTO) => void;
}

export function AssistantFinanceTab({
  finance,
  paymentReminders,
  pixSettings,
  copiedId,
  busyId,
  waOptionsFor,
  onCopyText,
  onMarkPaidClick,
}: AssistantFinanceTabProps) {
  return (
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
                  className="space-y-2.5 rounded-xl border border-[#E5E5E5] bg-[#FFFFFF] p-3.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="discreet-blur truncate text-sm font-bold text-[#282828]">{appt.name}</p>
                      <p className="text-xs tabular-nums text-[#282828]/60">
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
                        onClick={() => onCopyText(`pix-fin-${appt.id}`, pixCode, "Pix Copia e Cola copiado!")}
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
                      onClick={() => onMarkPaidClick(appt)}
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
  );
}
