"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowRight, Crown, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { BILLING_PLANS, FREE_APPOINTMENT_LIMIT, type BillingInterval } from "@/modules/billing/domain/billing";

interface DashboardUpgradeDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  busyUpgradeInterval: BillingInterval | null;
  onStartUpgrade: (interval: BillingInterval) => void;
}

export function DashboardUpgradeDialog({
  open,
  onOpenChange,
  busyUpgradeInterval,
  onStartUpgrade,
}: DashboardUpgradeDialogProps) {
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
    >
      <DialogContent className="sm:max-w-115">
        <DialogHeader>
          <div className="mb-2 flex h-11 w-11 items-center justify-center rounded-xl bg-[#005EFF] text-[#FFFFFF]">
            <Crown className="h-5 w-5" />
          </div>
          <DialogTitle className="text-xl font-extrabold">Limite de {FREE_APPOINTMENT_LIMIT} agendamentos atingido</DialogTitle>
          <DialogDescription>
            O plano Gratuito inclui até {FREE_APPOINTMENT_LIMIT} agendamentos na sua agenda. Faça upgrade para o <strong>Psiquia Pro</strong> para
            liberar agendamentos ilimitados, prontuário criptografado e recibos em PDF.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-2.5 pt-2">
          <Button
            type="button"
            disabled={busyUpgradeInterval !== null}
            onClick={() => onStartUpgrade("monthly")}
            className="h-11 w-full rounded-xl font-bold"
          >
            {busyUpgradeInterval === "monthly" ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Redirecionando ao Stripe...
              </>
            ) : (
              <>
                Assinar Pro Mensal ({BILLING_PLANS.PRO.monthly.priceLabel}/mês)
                <ArrowRight className="h-4 w-4" />
              </>
            )}
          </Button>

          <Button
            type="button"
            variant="outline"
            disabled={busyUpgradeInterval !== null}
            onClick={() => onStartUpgrade("yearly")}
            className="h-11 w-full rounded-xl border-[#005EFF]/35 text-[#005EFF] hover:bg-[#005EFF]/5 hover:text-[#005EFF]"
          >
            {busyUpgradeInterval === "yearly" ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Redirecionando ao Stripe...
              </>
            ) : (
              <>
                Assinar Pro Anual ({BILLING_PLANS.PRO.yearly.priceLabel}/ano • {BILLING_PLANS.PRO.yearly.savingsBadge})
              </>
            )}
          </Button>
        </div>

        <DialogFooter className="flex-row items-center justify-between pt-2">
          <Link
            href="/planos"
            onClick={() => onOpenChange(false)}
            className="text-xs font-semibold text-[#005EFF] hover:underline"
          >
            Comparar planos
          </Link>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => onOpenChange(false)}
          >
            Agora não
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
