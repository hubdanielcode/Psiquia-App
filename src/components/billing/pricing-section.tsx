"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowRight, CheckCircle2, Crown, Loader2, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { BILLING_PLANS, type BillingInterval } from "@/lib/billing";

interface PricingSectionProps {
  mode: "landing" | "billing";
  isAuthenticated?: boolean;
  isPro?: boolean;
  currentInterval?: BillingInterval | null;
  busyInterval?: BillingInterval | null;
  onSelectProPlan?: (interval: BillingInterval) => Promise<void>;
  onOpenPortal?: () => Promise<void>;
  portalBusy?: boolean;
}

export function PricingSection({
  mode,
  isAuthenticated = false,
  isPro = false,
  currentInterval = null,
  busyInterval = null,
  onSelectProPlan,
  onOpenPortal,
  portalBusy = false,
}: PricingSectionProps) {
  const [interval, setInterval] = React.useState<BillingInterval>(
    currentInterval ?? "monthly"
  );

  const selectedPro =
    interval === "yearly" ? BILLING_PLANS.PRO.yearly : BILLING_PLANS.PRO.monthly;

  const isBusy = busyInterval !== null || portalBusy;

  return (
    <div className="space-y-8">
      {/* Billing Interval Toggle */}
      <div className="flex justify-center">
        <div
          role="group"
          aria-label="Período de cobrança"
          className="inline-flex items-center gap-1 rounded-2xl border border-[#E5E5E5] bg-[#FFFFFF] p-1.5 shadow-xs"
        >
          <button
            type="button"
            onClick={() => setInterval("monthly")}
            className={`rounded-xl px-4 py-2 text-sm font-bold transition-colors cursor-pointer ${
              interval === "monthly"
                ? "bg-[#7A00AA] text-[#FFFFFF]"
                : "text-[#282828]/70 hover:text-[#282828]"
            }`}
          >
            Mensal
          </button>
          <button
            type="button"
            onClick={() => setInterval("yearly")}
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-bold transition-colors cursor-pointer ${
              interval === "yearly"
                ? "bg-[#7A00AA] text-[#FFFFFF]"
                : "text-[#282828]/70 hover:text-[#282828]"
            }`}
          >
            Anual
            <span
              className={`rounded-full px-2 py-0.5 text-[11px] font-extrabold ${
                interval === "yearly"
                  ? "bg-[#FFFFFF]/20 text-[#FFFFFF]"
                  : "bg-[#7A00AA]/10 text-[#7A00AA]"
              }`}
            >
              {BILLING_PLANS.PRO.yearly.savingsBadge}
            </span>
          </button>
        </div>
      </div>

      {/* Plans Grid */}
      <div className="mx-auto grid max-w-4xl grid-cols-1 gap-6 md:grid-cols-2">
        {/* Free Tier Card */}
        <div className="flex flex-col justify-between rounded-2xl border border-[#E5E5E5] bg-[#FFFFFF] p-6 sm:p-8">
          <div>
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xl font-extrabold text-[#282828]">
                {BILLING_PLANS.FREE.name}
              </h3>
              {mode === "billing" && !isPro && (
                <Badge variant="secondary">Plano atual</Badge>
              )}
            </div>
            <p className="mt-2 text-sm text-[#282828]/65">
              {BILLING_PLANS.FREE.description}
            </p>

            <div className="mt-6 flex items-baseline gap-1">
              <span className="text-4xl font-extrabold tracking-tight text-[#282828] tabular-nums">
                {BILLING_PLANS.FREE.priceLabel}
              </span>
              <span className="text-sm font-medium text-[#282828]/60">
                {BILLING_PLANS.FREE.periodLabel}
              </span>
            </div>

            <ul className="mt-6 space-y-3">
              {BILLING_PLANS.FREE.features.map((feature) => (
                <li
                  key={feature}
                  className="flex items-start gap-2.5 text-sm text-[#282828]/80"
                >
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#282828]/45" />
                  <span>{feature}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="mt-8">
            {mode === "landing" ? (
              <Button
                asChild
                variant="outline"
                size="lg"
                className="w-full rounded-xl"
              >
                <Link href={isAuthenticated ? "/dashboard" : "/auth?mode=signup"}>
                  {isAuthenticated ? "Abrir minha agenda" : "Começar grátis"}
                </Link>
              </Button>
            ) : (
              <Button
                type="button"
                variant="outline"
                size="lg"
                disabled
                className="w-full rounded-xl"
              >
                {isPro ? "Incluído no Marcaí Pro" : "Seu plano atual"}
              </Button>
            )}
          </div>
        </div>

        {/* Pro Tier Card */}
        <div className="relative flex flex-col justify-between rounded-2xl border-2 border-[#7A00AA] bg-[#FFFFFF] p-6 shadow-[0_18px_45px_rgba(122,0,170,0.10)] sm:p-8">
          <div>
            <div className="flex items-center justify-between gap-2">
              <h3 className="flex items-center gap-2 text-xl font-extrabold text-[#282828]">
                <Crown className="h-5 w-5 text-[#7A00AA]" />
                {BILLING_PLANS.PRO.name}
              </h3>
              <Badge variant="purpleSoft" className="gap-1">
                <Sparkles className="h-3 w-3" />
                {isPro && mode === "billing" ? "Ativo" : "Recomendado"}
              </Badge>
            </div>
            <p className="mt-2 text-sm text-[#282828]/65">
              {BILLING_PLANS.PRO.description}
            </p>

            <div className="mt-6">
              <div className="flex items-baseline gap-1.5">
                <span className="text-4xl font-extrabold tracking-tight text-[#282828] tabular-nums">
                  {selectedPro.priceLabel}
                </span>
                <span className="text-sm font-medium text-[#282828]/60">
                  {selectedPro.periodLabel}
                </span>
              </div>
              {interval === "yearly" ? (
                <p className="mt-1 text-xs font-semibold text-[#7A00AA]">
                  Equivale a {BILLING_PLANS.PRO.yearly.monthlyEquivalentLabel} •{" "}
                  {BILLING_PLANS.PRO.yearly.savingsBadge}
                </p>
              ) : (
                <p className="mt-1 text-xs text-[#282828]/55">
                  Ou economize 1 mês escolhendo o plano anual.
                </p>
              )}
            </div>

            <ul className="mt-6 space-y-3">
              {BILLING_PLANS.PRO.features.map((feature) => (
                <li
                  key={feature}
                  className="flex items-start gap-2.5 text-sm font-medium text-[#282828]"
                >
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#7A00AA]" />
                  <span>{feature}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="mt-8 space-y-2">
            {mode === "landing" ? (
              <Button
                asChild
                size="lg"
                className="w-full rounded-xl font-bold"
              >
                <Link href={isAuthenticated ? "/billing" : "/auth?mode=signup"}>
                  Assinar Marcaí Pro
                  <ArrowRight className="h-4 w-4" />
                </Link>
              </Button>
            ) : isPro ? (
              <Button
                type="button"
                size="lg"
                variant="outline"
                disabled={isBusy}
                onClick={() => onOpenPortal?.()}
                className="w-full rounded-xl border-[#7A00AA]/40 text-[#7A00AA] hover:bg-[#7A00AA]/5 hover:text-[#7A00AA]"
              >
                {portalBusy ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Abrindo portal...
                  </>
                ) : (
                  "Gerenciar assinatura no Stripe"
                )}
              </Button>
            ) : (
              <Button
                type="button"
                size="lg"
                disabled={isBusy}
                onClick={() => onSelectProPlan?.(interval)}
                className="w-full rounded-xl font-bold"
              >
                {busyInterval === interval ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Redirecionando ao Stripe...
                  </>
                ) : (
                  <>
                    Assinar Pro {interval === "yearly" ? "Anual" : "Mensal"}
                    <ArrowRight className="h-4 w-4" />
                  </>
                )}
              </Button>
            )}
            <p className="text-center text-[11px] leading-relaxed text-[#282828]/55">
              Renovação automática via Stripe. Cancele quando quiser • Garantia
              de 7 dias (CDC).{" "}
              <Link
                href="/reembolso"
                className="font-semibold text-[#7A00AA] hover:underline"
              >
                Ver regras
              </Link>
              .
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
