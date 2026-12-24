"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowRight, CheckCircle2, Crown, Loader2, Lock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { BILLING_PLANS, type BillingInterval } from "@/modules/billing/domain/billing";

interface AssistantUpgradeGateProps {
  busyInterval: BillingInterval | null;
  onUpgrade?: (interval: BillingInterval) => Promise<void>;
  onClose: () => void;
}

export function AssistantUpgradeGate({ busyInterval, onUpgrade, onClose }: AssistantUpgradeGateProps) {
  return (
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
          No plano <strong>Psiquia Ultra</strong>, você agenda por conversa com IA, recebe alertas de evasão e automatiza lembretes no WhatsApp e
          Google Meet.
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
            onClick={onClose}
            className="pt-1 text-xs font-semibold text-[#282828]/65 hover:text-[#005EFF] hover:underline"
          >
            Ver detalhes dos planos e cobrança
          </Link>
        </div>
      </div>
    </div>
  );
}
