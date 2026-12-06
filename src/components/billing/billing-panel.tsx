"use client";

import * as React from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowLeft,
  CalendarDays,
  CreditCard,
  Crown,
  ExternalLink,
  Loader2,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { PricingSection } from "@/components/billing/pricing-section";
import {
  createBillingPortalSessionAction,
  createCheckoutSessionAction,
} from "@/actions/billing";
import {
  FREE_APPOINTMENT_LIMIT,
  formatSubscriptionStatusLabel,
  type BillingInterval,
  type BillingSummaryDTO,
} from "@/lib/billing";
import { formatDateDDMMMMYYYY } from "@/lib/date-utils";
import { getFriendlyErrorMessage } from "@/lib/friendly-errors";

interface BillingPanelProps {
  billing: BillingSummaryDTO;
  canceledCheckout?: boolean;
}

export function BillingPanel({
  billing,
  canceledCheckout = false,
}: BillingPanelProps) {
  const [busyInterval, setBusyInterval] = React.useState<BillingInterval | null>(
    null
  );
  const [portalBusy, setPortalBusy] = React.useState(false);

  React.useEffect(() => {
    if (canceledCheckout) {
      toast.info("Checkout cancelado. Nenhuma cobrança foi realizada.");
      if (typeof window !== "undefined") {
        const url = new URL(window.location.href);
        url.searchParams.delete("billing");
        window.history.replaceState({}, "", url.pathname + url.search);
      }
    }
  }, [canceledCheckout]);

  const handleSelectProPlan = async (interval: BillingInterval) => {
    setBusyInterval(interval);
    try {
      const res = await createCheckoutSessionAction({ interval });
      if (!res.success || !res.data?.url) {
        toast.error(res.message);
        return;
      }
      window.location.assign(res.data.url);
    } catch (error) {
      toast.error(
        getFriendlyErrorMessage(
          error,
          "Não foi possível iniciar o checkout do Stripe agora."
        )
      );
    } finally {
      setBusyInterval(null);
    }
  };

  const handleOpenPortal = async () => {
    setPortalBusy(true);
    try {
      const res = await createBillingPortalSessionAction();
      if (!res.success || !res.data?.url) {
        toast.error(res.message);
        return;
      }
      window.location.assign(res.data.url);
    } catch (error) {
      toast.error(
        getFriendlyErrorMessage(
          error,
          "Não foi possível abrir o portal do Stripe agora."
        )
      );
    } finally {
      setPortalBusy(false);
    }
  };

  const usagePercent = billing.isPro
    ? 100
    : Math.min(
        100,
        Math.round((billing.appointmentCount / FREE_APPOINTMENT_LIMIT) * 100)
      );

  const statusLabel = formatSubscriptionStatusLabel(
    billing.status,
    billing.cancelAtPeriodEnd
  );

  const formattedRenewalDate = billing.currentPeriodEnd
    ? formatDateDDMMMMYYYY(new Date(billing.currentPeriodEnd))
    : null;

  return (
    <div className="mx-auto max-w-5xl space-y-8 px-4 py-8 sm:px-6 lg:px-8">
      {/* Page Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <Link
            href="/dashboard"
            className="inline-flex items-center gap-1.5 text-xs font-bold text-[#7A00AA] hover:underline"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Voltar para a Agenda
          </Link>
          <h1 className="mt-2 text-2xl font-extrabold tracking-tight text-[#282828] sm:text-3xl">
            Plano e Cobrança
          </h1>
          <p className="mt-1 text-sm text-[#282828]/65">
            Gerencie sua assinatura do Marcaí com pagamentos seguros via Stripe.
          </p>
        </div>

        {billing.hasStripeCustomer && (
          <Button
            type="button"
            variant="outline"
            disabled={portalBusy}
            onClick={handleOpenPortal}
            className="h-11 rounded-xl border-[#E5E5E5] px-4 hover:border-[#7A00AA]/40 hover:text-[#7A00AA]"
          >
            {portalBusy ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Abrindo portal...
              </>
            ) : (
              <>
                <CreditCard className="h-4 w-4 text-[#7A00AA]" />
                Portal do Cliente Stripe
                <ExternalLink className="h-3.5 w-3.5" />
              </>
            )}
          </Button>
        )}
      </div>

      {/* Stripe Configuration Hint (non-blocking if env vars not set yet) */}
      {!billing.stripeConfigured && (
        <div
          role="status"
          className="flex items-start gap-3 rounded-2xl border border-amber-300/70 bg-amber-50/70 p-4 text-sm text-amber-950"
        >
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" />
          <div className="space-y-1">
            <p className="font-bold">Stripe pendente de configuração no ambiente</p>
            <p className="text-xs leading-relaxed text-amber-900/85">
              Adicione <code className="rounded bg-amber-100 px-1 py-0.5 font-mono">STRIPE_SECRET_KEY</code>,{" "}
              <code className="rounded bg-amber-100 px-1 py-0.5 font-mono">STRIPE_WEBHOOK_SECRET</code>,{" "}
              <code className="rounded bg-amber-100 px-1 py-0.5 font-mono">STRIPE_PRICE_ID_PRO_MONTHLY</code> e{" "}
              <code className="rounded bg-amber-100 px-1 py-0.5 font-mono">STRIPE_PRICE_ID_PRO_YEARLY</code> no seu{" "}
              <code className="rounded bg-amber-100 px-1 py-0.5 font-mono">.env</code> para ativar o checkout real.
            </p>
          </div>
        </div>
      )}

      {/* Current Subscription Summary Card */}
      <section className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <div className="rounded-2xl border border-[#E5E5E5] bg-[#FFFFFF] p-5 md:col-span-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div
                className={`flex h-10 w-10 items-center justify-center rounded-xl ${
                  billing.isPro
                    ? "bg-[#7A00AA] text-[#FFFFFF]"
                    : "bg-[#282828]/8 text-[#282828]"
                }`}
              >
                {billing.isPro ? (
                  <Crown className="h-5 w-5" />
                ) : (
                  <CalendarDays className="h-5 w-5" />
                )}
              </div>
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-[#282828]/55">
                  Seu plano atual
                </p>
                <h2 className="text-lg font-extrabold text-[#282828]">
                  {billing.isPro
                    ? `Marcaí Pro (${billing.interval === "yearly" ? "Anual" : "Mensal"})`
                    : "Plano Gratuito"}
                </h2>
              </div>
            </div>

            <Badge variant={billing.isPro ? "purpleSoft" : "secondary"}>
              {statusLabel}
            </Badge>
          </div>

          <div className="mt-5 space-y-2">
            <div className="flex items-center justify-between text-xs font-semibold">
              <span className="text-[#282828]/70">Uso de agendamentos</span>
              <span className="tabular-nums text-[#282828]">
                {billing.isPro
                  ? `${billing.appointmentCount} agendamentos • Ilimitado`
                  : `${billing.appointmentCount} / ${FREE_APPOINTMENT_LIMIT} agendamentos`}
              </span>
            </div>
            <div className="h-2.5 w-full overflow-hidden rounded-full bg-[#E5E5E5]/70">
              <div
                className={`h-full rounded-full transition-all ${
                  billing.isPro
                    ? "bg-[#7A00AA]"
                    : usagePercent >= 100
                      ? "bg-[#C62828]"
                      : "bg-[#7A00AA]"
                }`}
                style={{ width: `${usagePercent}%` }}
              />
            </div>
            {formattedRenewalDate && billing.isPro && (
              <p className="pt-1 text-xs text-[#282828]/60">
                {billing.cancelAtPeriodEnd
                  ? `Acesso Pro ativo até ${formattedRenewalDate} (UTC-3).`
                  : `Próxima renovação prevista em ${formattedRenewalDate} (UTC-3).`}
              </p>
            )}
            {billing.status === "PAST_DUE" && (
              <p className="pt-1 text-xs font-semibold text-[#C62828]">
                Seu último pagamento não foi confirmado. Atualize seu cartão no Portal do Cliente Stripe para reativar o Pro.
              </p>
            )}
          </div>
        </div>

        <div className="flex flex-col justify-between rounded-2xl border border-[#E5E5E5] bg-[#FFFFFF] p-5">
          <div>
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#7A00AA]/10 text-[#7A00AA]">
              <Sparkles className="h-5 w-5" />
            </div>
            <h3 className="mt-3 text-sm font-extrabold text-[#282828]">
              Assistente Virtual
            </h3>
            <p className="mt-1 text-xs leading-relaxed text-[#282828]/65">
              {billing.canUseAssistant
                ? "Desbloqueado na sua conta! Acesse lembretes de sessões e cobranças direto na agenda."
                : "Exclusivo do plano Marcaí Pro. Receba lembretes de sessões e cobre pacientes com 1 clique."}
            </p>
          </div>
          <div className="mt-4">
            <Badge variant={billing.canUseAssistant ? "purpleSoft" : "secondary"}>
              {billing.canUseAssistant ? "Ativo na sua conta" : "Recurso Pro"}
            </Badge>
          </div>
        </div>
      </section>

      {/* Plans Comparison & Upgrade */}
      <section className="space-y-4 pt-2">
        <div className="text-center">
          <h2 className="text-xl font-extrabold text-[#282828] sm:text-2xl">
            Escolha o plano ideal para o seu consultório
          </h2>
          <p className="mt-1 text-sm text-[#282828]/65">
            Troque entre mensal e anual ou cancele quando quiser pelo portal Stripe.
          </p>
        </div>

        <PricingSection
          mode="billing"
          isAuthenticated
          isPro={billing.isPro}
          currentInterval={billing.interval}
          busyInterval={busyInterval}
          onSelectProPlan={handleSelectProPlan}
          onOpenPortal={handleOpenPortal}
          portalBusy={portalBusy}
        />
      </section>

      {/* Security & Legal Footer Note */}
      <div className="space-y-2.5 border-t border-[#E5E5E5] pt-6 text-center">
        <div className="flex items-center justify-center gap-2 text-xs text-[#282828]/55">
          <ShieldCheck className="h-4 w-4 text-[#7A00AA]" />
          <span>
            Seus dados de pagamento são processados exclusivamente pelo Stripe com criptografia de ponta a ponta.
          </span>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-xs text-[#282828]/60">
          <Link href="/termos" className="hover:text-[#7A00AA] hover:underline">
            Termos de Uso
          </Link>
          <span>•</span>
          <Link href="/reembolso" className="hover:text-[#7A00AA] hover:underline">
            Reembolso e Cancelamento (CDC 7 dias)
          </Link>
          <span>•</span>
          <Link href="/privacidade" className="hover:text-[#7A00AA] hover:underline">
            Privacidade e Cookies
          </Link>
          <span>•</span>
          <Link href="/dpa" className="hover:text-[#7A00AA] hover:underline">
            DPA (LGPD)
          </Link>
        </div>
      </div>
    </div>
  );
}
