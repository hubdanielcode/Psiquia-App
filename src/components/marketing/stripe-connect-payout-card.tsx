"use client";

import * as React from "react";
import { ArrowRight, ExternalLink, HeartHandshake, Loader2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

interface StripeConnectPayoutCardProps {
  payoutPercent: number;
  commissionPercent: number;
  connectReady: boolean;
  connectOnboardingComplete: boolean;
  connectAccountId: string | null;
  stripeConfigured: boolean;
  connectingStripe: boolean;
  openingConnectDashboard: boolean;
  syncingConnect: boolean;
  onStartOnboarding: () => void;
  onOpenDashboard: () => void;
  onSyncStatus: () => void;
}

export function StripeConnectPayoutCard({
  payoutPercent,
  commissionPercent,
  connectReady,
  connectOnboardingComplete,
  connectAccountId,
  stripeConfigured,
  connectingStripe,
  openingConnectDashboard,
  syncingConnect,
  onStartOnboarding,
  onOpenDashboard,
  onSyncStatus,
}: StripeConnectPayoutCardProps) {
  return (
    <Card className="rounded-2xl border-[#DFE6F2] shadow-xs">
      <CardHeader className="pb-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-1">
            <CardTitle className="flex items-center gap-2 text-lg font-bold text-[#0F1D3A]">
              <HeartHandshake className="h-5 w-5 text-[#0D9488]" />
              Recebimentos da Vitrine ({payoutPercent}% direto na sua conta)
            </CardTitle>
            <CardDescription className="text-[#51607A]">
              Para receber automaticamente os {payoutPercent}% líquidos da 1ª consulta de novos pacientes,
              conecte sua conta bancária via Stripe (os {commissionPercent}% do Psiquia e as taxas de cartão já são descontados automaticamente).
            </CardDescription>
          </div>
          <Badge
            variant="outline"
            className={
              connectReady
                ? "rounded-full border-[#0D9488]/30 bg-[#ECFDFB] text-xs font-semibold text-[#0F766E]"
                : connectAccountId
                  ? "rounded-full border-amber-200 bg-amber-50 text-xs font-semibold text-amber-800"
                  : "rounded-full border-[#DFE6F2] bg-[#F5F8FD] text-xs font-semibold text-[#51607A]"
            }
          >
            {connectReady
              ? "Pronto para receber"
              : connectAccountId
                ? "Em validação na Stripe"
                : "Conta não conectada"}
          </Badge>
        </div>
      </CardHeader>
      <CardContent className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-xl text-xs leading-relaxed text-[#51607A]">
          {connectReady
            ? `Sua conta bancária está verificada! Sempre que um novo paciente sem histórico anterior com você agendar enquanto seu perfil estiver na Vitrine, o pagamento cai automaticamente com split ${payoutPercent}% para você e ${commissionPercent}% para o Psiquia.`
            : "O cadastro leva cerca de 3 minutos em ambiente seguro da Stripe (CPF/CNPJ e dados bancários para transferência)."}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          {connectReady && connectOnboardingComplete ? (
            <Button
              type="button"
              variant="outline"
              disabled={openingConnectDashboard}
              onClick={onOpenDashboard}
              className="h-9 gap-1.5 rounded-xl border-[#DFE6F2] text-xs font-semibold text-[#0F1D3A]"
            >
              {openingConnectDashboard ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <ExternalLink className="h-3.5 w-3.5 text-[#0D9488]" />
              )}
              Ver meus repasses
            </Button>
          ) : (
            <Button
              type="button"
              disabled={connectingStripe || !stripeConfigured}
              onClick={onStartOnboarding}
              className="h-9 gap-1.5 rounded-xl bg-[#0D9488] px-4 text-xs font-semibold text-white hover:bg-[#0F766E]"
            >
              {connectingStripe ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <ArrowRight className="h-3.5 w-3.5" />
              )}
              {connectAccountId ? "Continuar cadastro bancário" : "Conectar conta bancária"}
            </Button>
          )}
          {connectAccountId && !connectReady && (
            <Button
              type="button"
              variant="outline"
              disabled={syncingConnect}
              onClick={onSyncStatus}
              className="h-9 gap-1.5 rounded-xl border-[#DFE6F2] text-xs font-medium"
            >
              {syncingConnect && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Atualizar status
            </Button>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
