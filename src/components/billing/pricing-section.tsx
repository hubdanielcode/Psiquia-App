"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowRight, Check, Crown, Loader2, Sparkles } from "lucide-react";
import { motion } from "motion/react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { AnimatedPriceValue, MOTION_EASE_OUT } from "@/components/motion/motion-primitives";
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
  const [interval, setInterval] = React.useState<BillingInterval>(currentInterval ?? "monthly");

  const selectedPro = interval === "yearly" ? BILLING_PLANS.PRO.yearly : BILLING_PLANS.PRO.monthly;

  const isBusy = busyInterval !== null || portalBusy;

  return (
    <div className="space-y-9">
      {/* Monthly / Annual Sliding Toggle */}
      <div className="flex justify-center">
        <div
          role="group"
          aria-label="Período de cobrança"
          className="relative inline-flex items-center rounded-full border border-[#E4E2EE] bg-[#EEEDF5] p-1"
        >
          {(["monthly", "yearly"] as const).map((option) => {
            const active = interval === option;
            return (
              <button
                key={option}
                type="button"
                aria-pressed={active}
                onClick={() => setInterval(option)}
                className={`relative z-10 inline-flex items-center gap-2 rounded-full px-5 py-2 text-xs font-semibold transition-colors cursor-pointer ${
                  active ? "text-[#1E1B29]" : "text-[#5B566E] hover:text-[#1E1B29]"
                }`}
              >
                {active && (
                  <motion.span
                    layoutId={`pricing-toggle-${mode}`}
                    transition={{ duration: 0.22, ease: MOTION_EASE_OUT }}
                    className="absolute inset-0 -z-10 rounded-full bg-[#FFFFFF] shadow-var(--shadow-sm)"
                  />
                )}
                <span>{option === "monthly" ? "Mensal" : "Anual"}</span>
                {option === "yearly" && (
                  <span className="rounded-full bg-[#ECFDFB] px-2 py-0.5 text-[10px] font-semibold text-[#0F766E] border border-[#99F6E4]">
                    {BILLING_PLANS.PRO.yearly.savingsBadge}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Balanced 2-Column Plans Grid */}
      <div className="mx-auto grid max-w-4xl grid-cols-1 items-stretch gap-6 md:grid-cols-2">
        {/* Free Tier Card */}
        <div className="flex h-full flex-col justify-between rounded-2xl border border-[#E4E2EE] bg-[#FFFFFF] p-7 shadow-var(--shadow-sm) transition-[transform,box-shadow] duration-200 ease-out hover:-translate-y-0.5 hover:shadow-var(--shadow-md)">
          <div>
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-lg font-semibold tracking-[-0.02em] text-[#1E1B29]">{BILLING_PLANS.FREE.name}</h3>
              {mode === "billing" && !isPro && <Badge variant="secondary">Plano atual</Badge>}
            </div>
            <p className="mt-1.5 text-sm leading-relaxed text-[#5B566E]">{BILLING_PLANS.FREE.description}</p>

            <div className="mt-6 flex items-baseline gap-1">
              <span className="text-4xl font-bold tracking-[-0.03em] text-[#1E1B29] tabular-nums">{BILLING_PLANS.FREE.priceLabel}</span>
              <span className="text-sm text-[#5B566E]">{BILLING_PLANS.FREE.periodLabel}</span>
            </div>
            <p className="mt-1.5 text-xs text-[#5B566E]">Sem cartão de crédito. Ideal para começar hoje.</p>

            <ul className="mt-6 space-y-3 border-t border-[#E4E2EE] pt-6">
              {BILLING_PLANS.FREE.features.map((feature) => (
                <li
                  key={feature}
                  className="flex items-start gap-2.5 text-sm text-[#1E1B29]/85"
                >
                  <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-[#ECFDFB] text-[#0D9488]">
                    <Check
                      className="h-3 w-3"
                      strokeWidth={2.5}
                    />
                  </span>
                  <span>{feature}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="mt-8 space-y-2.5">
            {mode === "landing" ? (
              <Button
                asChild
                variant="outline"
                size="lg"
                className="w-full"
              >
                <Link href={isAuthenticated ? "/dashboard" : "/auth?mode=signup"}>{isAuthenticated ? "Abrir minha agenda" : "Começar grátis"}</Link>
              </Button>
            ) : (
              <Button
                type="button"
                variant="outline"
                size="lg"
                disabled
                className="w-full"
              >
                {isPro ? "Incluído no psiquia Pro" : "Seu plano atual"}
              </Button>
            )}
            <p className="text-center text-[11px] text-[#5B566E]">Evolua para o Pro quando sua agenda crescer.</p>
          </div>
        </div>

        {/* Pro Tier Card — Gradient Border & Primary Brand Emphasis */}
        <div className="rounded-[17.5px] bg-linear-to-br from-[#7A00AA] via-[#9D4EDD]/55 to-[#0D9488]/65 p-[1.5px] shadow-[0_14px_36px_-10px_rgba(122,0,170,0.22)] transition-[transform,box-shadow] duration-200 ease-out hover:-translate-y-0.5 hover:shadow-[0_20px_44px_-10px_rgba(122,0,170,0.28)]">
          <div className="flex h-full flex-col justify-between rounded-2xl bg-[#FFFFFF] p-7">
            <div>
              <div className="flex items-center justify-between gap-2">
                <h3 className="flex items-center gap-2 text-lg font-semibold tracking-[-0.02em] text-[#1E1B29]">
                  <Crown className="h-4 w-4 text-[#7A00AA]" />
                  {BILLING_PLANS.PRO.name}
                </h3>
                <Badge
                  variant="default"
                  className="gap-1"
                >
                  <Sparkles className="h-3 w-3" />
                  {isPro && mode === "billing" ? "Ativo" : "Recomendado"}
                </Badge>
              </div>
              <p className="mt-1.5 text-sm leading-relaxed text-[#5B566E]">{BILLING_PLANS.PRO.description}</p>

              <div className="mt-6">
                <div className="flex items-baseline gap-1.5">
                  <AnimatedPriceValue
                    value={selectedPro.priceLabel}
                    className="text-4xl font-bold tracking-[-0.03em] text-[#1E1B29]"
                  />
                  <span className="text-sm text-[#5B566E]">{selectedPro.periodLabel}</span>
                </div>
                {interval === "yearly" ? (
                  <p className="mt-1.5 text-xs font-medium text-[#0F766E]">
                    Equivale a {BILLING_PLANS.PRO.yearly.monthlyEquivalentLabel} · {BILLING_PLANS.PRO.yearly.savingsBadge}
                  </p>
                ) : (
                  <p className="mt-1.5 text-xs text-[#5B566E]">Ou economize 1 mês escolhendo o plano anual.</p>
                )}
              </div>

              <ul className="mt-6 space-y-3 border-t border-[#E4E2EE] pt-6">
                {BILLING_PLANS.PRO.features.map((feature) => (
                  <li
                    key={feature}
                    className="flex items-start gap-2.5 text-sm text-[#1E1B29]"
                  >
                    <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-[#ECFDFB] text-[#0D9488]">
                      <Check
                        className="h-3 w-3"
                        strokeWidth={2.5}
                      />
                    </span>
                    <span>{feature}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="mt-8 space-y-2.5">
              {mode === "landing" ? (
                <Button
                  asChild
                  size="lg"
                  className="w-full"
                >
                  <Link href={isAuthenticated ? "/billing" : "/auth?mode=signup"}>
                    Assinar psiquia Pro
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
                  className="w-full border-[#7A00AA]/30 text-[#7A00AA] hover:bg-[#F3E8FA] hover:text-[#7A00AA]"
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
                  className="w-full"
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
              <p className="text-center text-[11px] leading-relaxed text-[#5B566E]">
                Renovação automática via Stripe · Cancele quando quiser · Garantia de 7 dias (CDC).{" "}
                <Link
                  href="/reembolso"
                  className="font-medium text-[#7A00AA] hover:underline"
                >
                  Ver regras
                </Link>
                .
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
