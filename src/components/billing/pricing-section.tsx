"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowRight, Check, Crown, Loader2, Sparkles, Zap } from "lucide-react";
import { motion } from "motion/react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { AnimatedPriceValue, MOTION_EASE_OUT } from "@/components/motion/motion-primitives";
import {
  BILLING_PLANS,
  type BillingInterval,
  type BillingSource,
  type CheckoutPaymentMethod,
  type PaidPlanTier,
  type PlanTier,
} from "@/modules/billing/domain/billing";

interface PricingSectionProps {
  mode: "landing" | "billing";
  isAuthenticated?: boolean;
  /** Backwards-compatible flag (true for PRO or ULTRA). Prefer `currentPlan`. */
  isPro?: boolean;
  currentPlan?: PlanTier;
  currentInterval?: BillingInterval | null;
  currentBillingSource?: BillingSource;
  currentPeriodEndFormatted?: string | null;
  hasRecurringSubscription?: boolean;
  founderEligible?: boolean;
  founderOfferRemaining?: number;
  busySelection?: { tier: PaidPlanTier; interval: BillingInterval } | null;
  onSelectPlan?: (tier: PaidPlanTier, interval: BillingInterval, paymentMethod?: CheckoutPaymentMethod) => Promise<void>;
  onOpenPortal?: () => Promise<void>;
  portalBusy?: boolean;
}

export function PricingSection({
  mode,
  isAuthenticated = false,
  isPro = false,
  currentPlan,
  currentInterval = null,
  currentBillingSource = "STRIPE_SUBSCRIPTION",
  currentPeriodEndFormatted = null,
  hasRecurringSubscription = false,
  founderEligible = false,
  founderOfferRemaining,
  busySelection = null,
  onSelectPlan,
  onOpenPortal,
  portalBusy = false,
}: PricingSectionProps) {
  const [interval, setInterval] = React.useState<BillingInterval>(currentInterval ?? "monthly");
  const [paymentMethod, setPaymentMethod] = React.useState<CheckoutPaymentMethod>(
    currentBillingSource === "PIX_PREPAID" && (currentPlan === "PRO" || currentPlan === "ULTRA") ? "pix" : "card",
  );

  const resolvedPlan: PlanTier = currentPlan ?? (isPro ? "PRO" : "FREE");
  const isPaid = resolvedPlan !== "FREE";
  const isProCurrent = resolvedPlan === "PRO";
  const isUltraCurrent = resolvedPlan === "ULTRA";
  const isPixActive = isPaid && currentBillingSource === "PIX_PREPAID";
  const isCardActive = isPaid && !isPixActive && hasRecurringSubscription;
  const pixUpgradeLabel = currentInterval === "yearly" ? "R$ 288,00" : "R$ 30,00";

  const showFounderMonthly =
    interval === "monthly" &&
    founderEligible &&
    (founderOfferRemaining === undefined || founderOfferRemaining > 0);
  const selectedPro = interval === "yearly" ? BILLING_PLANS.PRO.yearly : BILLING_PLANS.PRO.monthly;
  const selectedUltra = interval === "yearly" ? BILLING_PLANS.ULTRA.yearly : BILLING_PLANS.ULTRA.monthly;
  const proDisplayPrice =
    interval === "yearly"
      ? BILLING_PLANS.PRO.yearly.regularPriceLabel
      : showFounderMonthly
        ? BILLING_PLANS.PRO.monthly.priceLabel
        : BILLING_PLANS.PRO.monthly.regularPriceLabel;
  const ultraDisplayPrice =
    interval === "yearly"
      ? BILLING_PLANS.ULTRA.yearly.regularPriceLabel
      : showFounderMonthly
        ? BILLING_PLANS.ULTRA.monthly.priceLabel
        : BILLING_PLANS.ULTRA.monthly.regularPriceLabel;

  const isBusy = busySelection !== null || portalBusy;
  const isProBusy = busySelection?.tier === "PRO" && busySelection.interval === interval;
  const isUltraBusy = busySelection?.tier === "ULTRA" && busySelection.interval === interval;

  return (
    <div className="space-y-9">
      {/* Monthly / Annual Sliding Toggle */}
      <div className="flex flex-col items-center gap-2.5">
        <div
          role="group"
          aria-label="Período de cobrança"
          className="relative inline-flex items-center rounded-full border border-[#DFE6F2] bg-[#EBF0F8] p-1"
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
                  active ? "text-[#0F1D3A]" : "text-[#51607A] hover:text-[#0F1D3A]"
                }`}
              >
                {active && (
                  <motion.span
                    layoutId={`pricing-toggle-${mode}`}
                    transition={{ duration: 0.22, ease: MOTION_EASE_OUT }}
                    className="absolute inset-0 -z-10 rounded-full bg-[#FFFFFF] shadow-(--shadow-sm)"
                  />
                )}
                <span>{option === "monthly" ? "Mensal" : "Anual"}</span>
                {option === "yearly" && (
                  <span className="rounded-full border border-[#99F6E4] bg-[#ECFDFB] px-2 py-0.5 text-[10px] font-semibold text-[#0F766E]">
                    {BILLING_PLANS.PRO.yearly.savingsBadge}
                  </span>
                )}
              </button>
            );
          })}
        </div>
        <p className="text-center text-xs font-medium text-[#0F766E]">
          {founderEligible && (founderOfferRemaining === undefined || founderOfferRemaining > 0)
            ? `Oferta de Fundador exclusiva para as 10 primeiras assinaturas${typeof founderOfferRemaining === "number" ? ` (${founderOfferRemaining} ${founderOfferRemaining === 1 ? "vaga restante" : "vagas restantes"})` : ""} — válida apenas na 1ª mensalidade do plano mensal e desabilitada automaticamente após a 10ª assinatura. A partir do 2º mês e no anual, vale o valor padrão.`
            : "Assinatura mensal ou anual via Stripe, sem fidelidade."}
        </p>

        {mode === "billing" && (
          <div className="mt-2 flex flex-col items-center gap-1.5">
            <div
              role="group"
              aria-label="Forma de pagamento"
              className="inline-flex items-center rounded-full border border-[#DFE6F2] bg-[#F5F8FD] p-1"
            >
              {(["card", "pix"] as const).map((method) => {
                const active = paymentMethod === method;
                return (
                  <button
                    key={method}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setPaymentMethod(method)}
                    className={`rounded-full px-4 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                      active ? "bg-[#005EFF] text-[#FFFFFF] shadow-xs" : "text-[#51607A] hover:text-[#0F1D3A]"
                    }`}
                  >
                    {method === "card" ? "Cartão (recorrente)" : "Pix (avulso, sem renovação)"}
                  </button>
                );
              })}
            </div>
            <p className="text-[11px] text-[#51607A]">
              {paymentMethod === "pix"
                ? "Aceitamos Pix avulso por 1 mês ou 1 ano, sem renovação automática. Não aceitamos boleto."
                : "Aceitamos cartão com renovação automática gerenciada no Stripe. Não aceitamos boleto."}
            </p>
          </div>
        )}
      </div>

      {/* Balanced 3-Column Plans Grid: Free | Pro | Ultra */}
      <div className="mx-auto grid max-w-6xl grid-cols-1 items-stretch gap-6 lg:grid-cols-3">
        {/* 1. Free Tier Card */}
        <div className="flex h-full flex-col rounded-2xl border border-[#DFE6F2] bg-[#FFFFFF] p-6 sm:p-7 shadow-var(--shadow-sm) transition-[transform,box-shadow] duration-200 ease-out hover:-translate-y-0.5 hover:shadow-var(--shadow-md)">
          {/* Header + Description */}
          <div className="lg:min-h-22">
            <div className="flex items-center justify-between gap-2">
              <h3 className="whitespace-nowrap text-lg font-semibold tracking-[-0.02em] text-[#0F1D3A]">{BILLING_PLANS.FREE.name}</h3>
              {mode === "billing" && !isPaid && (
                <Badge
                  variant="secondary"
                  className="shrink-0 whitespace-nowrap"
                >
                  Plano atual
                </Badge>
              )}
            </div>
            <p className="mt-2 text-sm leading-relaxed text-[#51607A]">{BILLING_PLANS.FREE.description}</p>
          </div>

          {/* Price Block (aligned across all 3 columns) */}
          <div className="mt-5 lg:min-h-26">
            <div className="flex h-5 items-center">
              <span className="text-xs font-medium text-[#51607A]">Grátis para sempre</span>
            </div>
            <div className="mt-1.5 flex items-baseline gap-1">
              <span className="text-4xl font-bold tracking-[-0.03em] text-[#001B5E] tabular-nums">{BILLING_PLANS.FREE.priceLabel}</span>
              <span className="text-sm text-[#51607A]">{BILLING_PLANS.FREE.periodLabel}</span>
            </div>
            <p className="mt-2 text-xs text-[#51607A]">Sem cartão de crédito. Ideal para começar hoje.</p>
          </div>

          {/* Features */}
          <ul className="mt-6 flex-1 space-y-3 border-t border-[#DFE6F2] pt-6">
            {BILLING_PLANS.FREE.features.map((feature) => (
              <li
                key={feature}
                className="flex items-start gap-2.5 text-[13.5px] leading-snug text-[#0F1D3A]/85"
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

          {/* CTA */}
          <div className="mt-8 space-y-2.5">
            {mode === "landing" ? (
              <Button
                asChild
                variant="outline"
                size="lg"
                className="w-full"
              >
                <Link href={isAuthenticated ? "/painel" : "/entrar?modo=cadastro"}>{isAuthenticated ? "Abrir minha agenda" : "Começar grátis"}</Link>
              </Button>
            ) : (
              <Button
                type="button"
                variant="outline"
                size="lg"
                disabled
                className="w-full"
              >
                {isPaid ? `Incluído no ${isUltraCurrent ? "Psiquia Ultra" : "Psiquia Pro"}` : "Seu plano atual"}
              </Button>
            )}
            <p className="min-h-8 text-center text-[11px] leading-relaxed text-[#51607A]">Evolua para o Pro ou Ultra quando sua agenda crescer.</p>
          </div>
        </div>

        {/* 2. Pro Tier Card */}
        <div className="flex h-full flex-col rounded-2xl border border-[#005EFF]/30 bg-[#FFFFFF] p-6 sm:p-7 shadow-[0_10px_28px_-12px_rgba(0,94,255,0.14)] transition-[transform,box-shadow] duration-200 ease-out hover:-translate-y-0.5 hover:shadow-[0_16px_36px_-12px_rgba(0,94,255,0.2)]">
          {/* Header + Description */}
          <div className="lg:min-h-22">
            <div className="flex items-center justify-between gap-2">
              <h3 className="flex items-center gap-2 whitespace-nowrap text-lg font-semibold tracking-[-0.02em] text-[#0F1D3A]">
                <Crown className="h-4 w-4 shrink-0 text-[#005EFF]" />
                {BILLING_PLANS.PRO.name}
              </h3>
              <Badge
                variant={isProCurrent && mode === "billing" ? "default" : "blueSoft"}
                className="shrink-0 gap-1 whitespace-nowrap"
              >
                {isProCurrent && mode === "billing" ? "Plano atual" : "Essencial"}
              </Badge>
            </div>
            <p className="mt-2 text-sm leading-relaxed text-[#51607A]">{BILLING_PLANS.PRO.description}</p>
          </div>

          {/* Price Block (aligned across all 3 columns) */}
          <div className="mt-5 lg:min-h-26">
            <div className="flex h-5 items-center gap-2">
              {showFounderMonthly && (
                <>
                  <span className="text-xs font-medium text-[#51607A] line-through tabular-nums">
                    De {selectedPro.regularPriceLabel}
                    {selectedPro.periodLabel}
                  </span>
                  <span className="rounded-full bg-[#ECFDFB] px-2 py-0.5 text-[10px] font-semibold text-[#0F766E]">
                    Fundador (1º mês)
                  </span>
                </>
              )}
            </div>
            <div className="mt-1.5 flex items-baseline gap-1.5">
              <AnimatedPriceValue
                value={proDisplayPrice}
                className="text-4xl font-bold tracking-[-0.03em] text-[#001B5E]"
              />
              <span className="text-sm text-[#51607A]">{selectedPro.periodLabel}</span>
            </div>
            {interval === "yearly" ? (
              <p className="mt-2 text-xs font-medium text-[#0F766E]">
                Equivale a {BILLING_PLANS.PRO.yearly.regularMonthlyEquivalentLabel} · {BILLING_PLANS.PRO.yearly.savingsBadge}
              </p>
            ) : showFounderMonthly ? (
              <p className="mt-2 text-xs text-[#51607A]">
                A partir do 2º mês: <strong className="font-semibold text-[#0F1D3A]">{BILLING_PLANS.PRO.monthly.regularPriceLabel}/mês</strong>.
              </p>
            ) : (
              <p className="mt-2 text-xs text-[#51607A]">
                No anual sai por <strong className="font-semibold text-[#0F766E]">{BILLING_PLANS.PRO.yearly.regularMonthlyEquivalentLabel}</strong>.
              </p>
            )}
          </div>

          {/* Features */}
          <ul className="mt-6 flex-1 space-y-3 border-t border-[#DFE6F2] pt-6">
            {BILLING_PLANS.PRO.features.map((feature) => (
              <li
                key={feature}
                className="flex items-start gap-2.5 text-[13.5px] leading-snug text-[#0F1D3A]"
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

          {/* CTA */}
          <div className="mt-8 space-y-2.5">
            {mode === "landing" ? (
              <Button
                asChild
                variant="outline"
                size="lg"
                className="w-full border-[#005EFF]/35 text-[#005EFF] hover:bg-[#EBF3FF] hover:text-[#004AD4]"
              >
                <Link href={isAuthenticated ? "/planos" : "/entrar?modo=cadastro"}>
                  Assinar Pro {interval === "yearly" ? "Anual" : "Mensal"}
                  <ArrowRight className="h-4 w-4" />
                </Link>
              </Button>
            ) : isProCurrent ? (
              isPixActive ? (
                <Button
                  type="button"
                  size="lg"
                  variant="outline"
                  disabled
                  className="w-full"
                >
                  {currentPeriodEndFormatted ? `Pro ativo via Pix até ${currentPeriodEndFormatted}` : "Pro ativo via Pix"}
                </Button>
              ) : (
                <Button
                  type="button"
                  size="lg"
                  variant="outline"
                  disabled={isBusy}
                  onClick={() => onOpenPortal?.()}
                  className="w-full border-[#005EFF]/30 text-[#005EFF] hover:bg-[#EBF3FF] hover:text-[#004AD4]"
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
              )
            ) : isUltraCurrent ? (
              <Button
                type="button"
                variant="outline"
                size="lg"
                disabled
                className="w-full"
              >
                Incluído no Psiquia Ultra
              </Button>
            ) : (
              <Button
                type="button"
                size="lg"
                variant="outline"
                disabled={isBusy || (paymentMethod === "pix" && isCardActive) || (paymentMethod === "card" && isPixActive)}
                onClick={() => onSelectPlan?.("PRO", interval, paymentMethod)}
                className="w-full border-[#005EFF]/40 text-[#005EFF] hover:bg-[#EBF3FF] hover:text-[#004AD4]"
              >
                {isProBusy ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Redirecionando ao Stripe...
                  </>
                ) : (
                  <>
                    {paymentMethod === "pix"
                      ? `Pagar Pro ${interval === "yearly" ? "Anual" : "Mensal"} via Pix`
                      : `Assinar Pro ${interval === "yearly" ? "Anual" : "Mensal"}`}
                    <ArrowRight className="h-4 w-4" />
                  </>
                )}
              </Button>
            )}
            <p className="min-h-8 text-center text-[11px] leading-relaxed text-[#51607A]">
              Garantia de 7 dias (CDC) · Cancele quando quiser.{" "}
              <Link
                href="/reembolso"
                className="font-medium text-[#005EFF] hover:underline"
              >
                Ver regras
              </Link>
              .
            </p>
          </div>
        </div>

        {/* 3. Ultra Tier Card — Primary Brand Emphasis */}
        <div className="rounded-[17.5px] bg-linear-to-br from-[#005EFF] via-[#005EFF]/70 to-[#0D9488] p-[1.5px] shadow-[0_14px_36px_-10px_rgba(0,94,255,0.24)] transition-[transform,box-shadow] duration-200 ease-out hover:-translate-y-0.5 hover:shadow-[0_20px_44px_-10px_rgba(0,94,255,0.3)]">
          <div className="flex h-full flex-col rounded-2xl bg-[#FFFFFF] p-6 sm:p-7">
            {/* Header + Description */}
            <div className="lg:min-h-22">
              <div className="flex items-center justify-between gap-2">
                <h3 className="flex items-center gap-2 whitespace-nowrap text-lg font-semibold tracking-[-0.02em] text-[#0F1D3A]">
                  <Zap className="h-4 w-4 shrink-0 text-[#005EFF]" />
                  {BILLING_PLANS.ULTRA.name}
                </h3>
                <Badge
                  variant="default"
                  className="shrink-0 gap-1 whitespace-nowrap"
                >
                  <Sparkles className="h-3 w-3" />
                  {isUltraCurrent && mode === "billing" ? "Plano atual" : "Mais completo"}
                </Badge>
              </div>
              <p className="mt-2 text-sm leading-relaxed text-[#51607A]">{BILLING_PLANS.ULTRA.description}</p>
            </div>

            {/* Price Block (aligned across all 3 columns) */}
            <div className="mt-5 lg:min-h-26">
              <div className="flex h-5 items-center gap-2">
                {showFounderMonthly && (
                  <>
                    <span className="text-xs font-medium text-[#51607A] line-through tabular-nums">
                      De {selectedUltra.regularPriceLabel}
                      {selectedUltra.periodLabel}
                    </span>
                    <span className="rounded-full bg-[#ECFDFB] px-2 py-0.5 text-[10px] font-semibold text-[#0F766E]">
                      Fundador (1º mês)
                    </span>
                  </>
                )}
              </div>
              <div className="mt-1.5 flex items-baseline gap-1.5">
                <AnimatedPriceValue
                  value={ultraDisplayPrice}
                  className="text-4xl font-bold tracking-[-0.03em] text-[#001B5E]"
                />
                <span className="text-sm text-[#51607A]">{selectedUltra.periodLabel}</span>
              </div>
              {interval === "yearly" ? (
                <p className="mt-2 text-xs font-medium text-[#0F766E]">
                  Equivale a {BILLING_PLANS.ULTRA.yearly.regularMonthlyEquivalentLabel} · {BILLING_PLANS.ULTRA.yearly.savingsBadge}
                </p>
              ) : showFounderMonthly ? (
                <p className="mt-2 text-xs text-[#51607A]">
                  A partir do 2º mês: <strong className="font-semibold text-[#0F1D3A]">{BILLING_PLANS.ULTRA.monthly.regularPriceLabel}/mês</strong>.
                </p>
              ) : (
                <p className="mt-2 text-xs text-[#51607A]">
                  No anual sai por <strong className="font-semibold text-[#0F766E]">{BILLING_PLANS.ULTRA.yearly.regularMonthlyEquivalentLabel}</strong>.
                </p>
              )}
            </div>

            {/* Features */}
            <ul className="mt-6 flex-1 space-y-3 border-t border-[#DFE6F2] pt-6">
              {BILLING_PLANS.ULTRA.features.map((feature) => (
                <li
                  key={feature}
                  className="flex items-start gap-2.5 text-[13.5px] leading-snug text-[#0F1D3A]"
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

            {/* CTA */}
            <div className="mt-8 space-y-2.5">
              {mode === "landing" ? (
                <Button
                  asChild
                  size="lg"
                  className="w-full"
                >
                  <Link href={isAuthenticated ? "/planos" : "/entrar?modo=cadastro"}>
                    Assinar Ultra {interval === "yearly" ? "Anual" : "Mensal"}
                    <ArrowRight className="h-4 w-4" />
                  </Link>
                </Button>
              ) : isUltraCurrent ? (
                isPixActive ? (
                  <Button
                    type="button"
                    size="lg"
                    variant="outline"
                    disabled
                    className="w-full"
                  >
                    {currentPeriodEndFormatted ? `Ultra ativo via Pix até ${currentPeriodEndFormatted}` : "Ultra ativo via Pix"}
                  </Button>
                ) : (
                  <Button
                    type="button"
                    size="lg"
                    variant="outline"
                    disabled={isBusy}
                    onClick={() => onOpenPortal?.()}
                    className="w-full border-[#005EFF]/30 text-[#005EFF] hover:bg-[#EBF3FF] hover:text-[#004AD4]"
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
                )
              ) : (
                <Button
                  type="button"
                  size="lg"
                  disabled={
                    isBusy ||
                    (paymentMethod === "pix" && isCardActive) ||
                    (paymentMethod === "card" && isPixActive)
                  }
                  onClick={() => onSelectPlan?.("ULTRA", interval, paymentMethod)}
                  className="w-full"
                >
                  {isUltraBusy ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Redirecionando ao Stripe...
                    </>
                  ) : (
                    <>
                      {isProCurrent && isPixActive && paymentMethod === "pix"
                        ? `Upgrade para Ultra via Pix (${pixUpgradeLabel})`
                        : isProCurrent && isCardActive && paymentMethod === "card"
                          ? `Upgrade para Ultra (${pixUpgradeLabel})`
                          : isProCurrent
                            ? `Fazer upgrade para Ultra ${interval === "yearly" ? "Anual" : "Mensal"}`
                            : paymentMethod === "pix"
                              ? `Pagar Ultra ${interval === "yearly" ? "Anual" : "Mensal"} via Pix`
                              : `Assinar Ultra ${interval === "yearly" ? "Anual" : "Mensal"}`}
                      <ArrowRight className="h-4 w-4" />
                    </>
                  )}
                </Button>
              )}
              <p className="min-h-8 text-center text-[11px] leading-relaxed text-[#51607A]">
                Garantia de 7 dias (CDC) · Cancele quando quiser.{" "}
                <Link
                  href="/reembolso"
                  className="font-medium text-[#005EFF] hover:underline"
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
