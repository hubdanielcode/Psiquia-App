"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertTriangle, Download, Loader2, ShieldAlert, Trash2 } from "lucide-react";
import { toast } from "sonner";
import {
  cancelSubscriptionBeforeDeletionAction,
  deleteAccountAction,
  getAccountDeletionEligibilityAction,
  leaveVitrineBeforeDeletionAction,
} from "@/actions/profile";
import {
  ACCOUNT_DELETION_PHRASE,
  type AccountDeletionEligibility,
} from "@/modules/authentication/domain/account-deletion";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

interface ProfileDeleteAccountCardProps {
  isProfessional: boolean;
}

export function ProfileDeleteAccountCard({ isProfessional }: ProfileDeleteAccountCardProps) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [loadingEligibility, setLoadingEligibility] = React.useState(false);
  const [eligibility, setEligibility] = React.useState<AccountDeletionEligibility | null>(null);
  const [eligibilityError, setEligibilityError] = React.useState<string | null>(null);

  const [password, setPassword] = React.useState("");
  const [phrase, setPhrase] = React.useState("");
  const [acknowledgedCustody, setAcknowledgedCustody] = React.useState(false);
  const [submitting, setSubmitting] = React.useState(false);
  const [actionBusy, setActionBusy] = React.useState<"vitrine" | "subscription" | null>(null);

  const loadEligibility = React.useCallback(async () => {
    setLoadingEligibility(true);
    setEligibilityError(null);
    const res = await getAccountDeletionEligibilityAction();
    setLoadingEligibility(false);
    if (!res.success || !res.data) {
      setEligibilityError(res.message);
      return;
    }
    setEligibility(res.data);
  }, []);

  const handleOpen = () => {
    setOpen(true);
    setPassword("");
    setPhrase("");
    setAcknowledgedCustody(false);
    void loadEligibility();
  };

  const handleLeaveVitrine = async () => {
    setActionBusy("vitrine");
    const res = await leaveVitrineBeforeDeletionAction();
    setActionBusy(null);
    if (!res.success) {
      toast.error(res.message);
      return;
    }
    toast.success(res.message);
    await loadEligibility();
    router.refresh();
  };

  const handleCancelSubscription = async () => {
    setActionBusy("subscription");
    const res = await cancelSubscriptionBeforeDeletionAction();
    setActionBusy(null);
    if (!res.success) {
      toast.error(res.message);
      return;
    }
    toast.success(res.message);
    await loadEligibility();
    router.refresh();
  };

  const handleDelete = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!eligibility?.eligible) return;
    setSubmitting(true);
    const res = await deleteAccountAction({
      password: eligibility.requiresPassword ? password : undefined,
      confirmationPhrase: eligibility.requiresPassword ? undefined : phrase,
      acknowledgedClinicalCustody: isProfessional ? acknowledgedCustody : undefined,
    });
    setSubmitting(false);

    if (!res.success) {
      toast.error(res.message);
      return;
    }

    toast.success(res.message);
    setOpen(false);
    router.push("/");
    router.refresh();
  };

  const canConfirm =
    Boolean(eligibility?.eligible) &&
    (!isProfessional || acknowledgedCustody) &&
    (eligibility?.requiresPassword
      ? password.length > 0
      : phrase.trim().toUpperCase() === ACCOUNT_DELETION_PHRASE);

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#C62828]/25 bg-white p-4 shadow-xs">
        <div className="flex items-center gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#FEE2E2] text-[#C62828]">
            <Trash2 className="h-4 w-4" />
          </span>
          <div>
            <p className="text-sm font-semibold text-[#0F1D3A]">Excluir minha conta</p>
            <p className="text-xs text-[#51607A]">
              Apague sua conta e dados pessoais permanentemente (verificação automática de pendências financeiras).
            </p>
          </div>
        </div>
        <Button
          type="button"
          variant="outline"
          onClick={handleOpen}
          className="h-9 rounded-xl border-[#C62828]/35 text-xs font-semibold text-[#C62828] hover:bg-[#FEE2E2]/60 hover:text-[#C62828]"
        >
          Solicitar exclusão
        </Button>
      </div>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-[#C62828]">
              <ShieldAlert className="h-5 w-5" />
              Excluir conta permanentemente
            </DialogTitle>
            <DialogDescription>
              Esta ação é irreversível. Antes de continuar, verificamos se há valores pendentes ou prazos ativos.
            </DialogDescription>
          </DialogHeader>

          {loadingEligibility ? (
            <div className="flex items-center justify-center gap-2 py-8 text-sm text-[#51607A]">
              <Loader2 className="h-4 w-4 animate-spin" />
              Verificando pendências financeiras...
            </div>
          ) : eligibilityError ? (
            <div className="rounded-xl border border-[#C62828]/30 bg-[#FEE2E2]/50 p-3 text-xs text-[#C62828]">
              {eligibilityError}
            </div>
          ) : eligibility ? (
            <div className="space-y-4">
              {!eligibility.eligible && (
                <div className="space-y-3">
                  <div className="rounded-xl border border-[#C62828]/30 bg-[#FEE2E2]/40 p-3.5 text-xs text-[#0F1D3A]">
                    <p className="font-bold text-[#C62828]">
                      Exclusão bloqueada no momento ({eligibility.blockers.length} pendência(s))
                    </p>
                    <ul className="mt-2.5 space-y-2.5">
                      {eligibility.blockers.map((blocker) => (
                        <li key={blocker.code} className="rounded-lg border border-[#DFE6F2] bg-white p-2.5">
                          <p className="font-semibold text-[#0F1D3A]">{blocker.title}</p>
                          <p className="mt-0.5 text-[#51607A]">{blocker.description}</p>
                          <p className="mt-1 font-medium text-[#005EFF]">{blocker.howToResolve}</p>
                        </li>
                      ))}
                    </ul>
                  </div>

                  {(eligibility.canCancelSubscriptionNow || eligibility.canLeaveVitrineNow) && (
                    <div className="rounded-xl border border-[#DFE6F2] bg-[#F5F8FD] p-3.5 text-xs">
                      <p className="font-semibold text-[#0F1D3A]">O que você já pode fazer agora:</p>
                      <div className="mt-2 flex flex-wrap gap-2">
                        {eligibility.canCancelSubscriptionNow && (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={actionBusy !== null}
                            onClick={handleCancelSubscription}
                            className="h-8 rounded-lg text-xs"
                          >
                            {actionBusy === "subscription" ? "Cancelando..." : "Cancelar assinatura agora"}
                          </Button>
                        )}
                        {eligibility.canLeaveVitrineNow && (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={actionBusy !== null}
                            onClick={handleLeaveVitrine}
                            className="h-8 rounded-lg text-xs"
                          >
                            {actionBusy === "vitrine" ? "Saindo..." : "Sair da Vitrine agora"}
                          </Button>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {eligibility.eligible && (
                <form id="delete-account-form" onSubmit={handleDelete} className="space-y-4">
                  {eligibility.refundWindowNotice && (
                    <div className="flex items-start gap-2.5 rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900">
                      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                      <div>
                        <p className="font-semibold">Você ainda está no prazo de 7 dias para reembolso</p>
                        <p className="mt-0.5">
                          Se quiser solicitar o reembolso do seu plano antes de excluir a conta, acesse{" "}
                          <Link href="/planos" className="font-semibold underline">
                            Plano e Cobrança
                          </Link>
                          .
                        </p>
                      </div>
                    </div>
                  )}

                  {eligibility.isProfessional && (
                    <div className="space-y-3 rounded-xl border border-[#DFE6F2] bg-[#F5F8FD] p-3.5 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-semibold text-[#0F1D3A]">
                          Backup obrigatório (pacientes, consultas, prontuários e documentos)
                        </span>
                        <a
                          href="/api/export/account?format=json"
                          download
                          className="inline-flex items-center gap-1.5 rounded-lg border border-[#005EFF]/30 bg-white px-3 py-1.5 font-semibold text-[#005EFF] hover:bg-[#EBF3FF]"
                        >
                          <Download className="h-3.5 w-3.5" />
                          Baixar backup (JSON)
                        </a>
                      </div>

                      <label className="flex cursor-pointer items-start gap-2 text-[#0F1D3A]">
                        <input
                          type="checkbox"
                          checked={acknowledgedCustody}
                          onChange={(e) => setAcknowledgedCustody(e.target.checked)}
                          className="mt-0.5 h-4 w-4 rounded border-[#C2D1E8]"
                        />
                        <span>
                          Confirmo que já baixei meus dados e que a guarda legal dos prontuários e documentos clínicos
                          (mínimo de 5 anos, CFP) passa a ser de minha exclusiva responsabilidade.
                        </span>
                      </label>
                    </div>
                  )}

                  {eligibility.requiresPassword ? (
                    <div className="space-y-1.5">
                      <Label htmlFor="delete-account-password" className="text-xs font-semibold">
                        Confirme com sua senha atual
                      </Label>
                      <Input
                        id="delete-account-password"
                        type="password"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Digite sua senha atual"
                        autoComplete="current-password"
                      />
                    </div>
                  ) : (
                    <div className="space-y-1.5">
                      <Label htmlFor="delete-account-phrase" className="text-xs font-semibold">
                        Digite <span className="font-mono text-[#C62828]">{ACCOUNT_DELETION_PHRASE}</span> para confirmar
                      </Label>
                      <Input
                        id="delete-account-phrase"
                        value={phrase}
                        onChange={(e) => setPhrase(e.target.value)}
                        placeholder={ACCOUNT_DELETION_PHRASE}
                      />
                    </div>
                  )}
                </form>
              )}
            </div>
          ) : null}

          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              Fechar
            </Button>
            {eligibility?.eligible && (
              <Button
                type="submit"
                form="delete-account-form"
                disabled={!canConfirm || submitting}
                className="bg-[#C62828] text-white hover:bg-[#A61B1B]"
              >
                {submitting ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    Excluindo...
                  </>
                ) : (
                  "Excluir conta permanentemente"
                )}
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
