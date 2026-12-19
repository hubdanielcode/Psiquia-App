"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  Check,
  CheckCircle2,
  Clock,
  Copy,
  ExternalLink,
  FileText,
  Loader2,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import {
  reviewCrpVerificationAction,
  type AdminCrpSubmissionDTO,
} from "@/actions/admin-crp";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  formatCrpAiCheckStatusLabel,
  formatCrpRegistryLabel,
  formatCrpVerificationStatusLabel,
  type CrpVerificationStatus,
} from "@/lib/crp-validation";

interface AdminCrpQueueClientProps {
  initialItems: AdminCrpSubmissionDTO[];
  embedded?: boolean;
}

export function AdminCrpQueueClient({ initialItems, embedded = false }: AdminCrpQueueClientProps) {
  const router = useRouter();
  const [items, setItems] = React.useState<AdminCrpSubmissionDTO[]>(initialItems);
  const [refreshing, setRefreshing] = React.useState(false);

  React.useEffect(() => {
    setItems(initialItems);
  }, [initialItems]);

  const handleRefreshQueue = () => {
    setRefreshing(true);
    router.refresh();
    window.setTimeout(() => setRefreshing(false), 600);
  };
  const [tab, setTab] = React.useState<"SUBMITTED" | "VERIFIED" | "REJECTED">("SUBMITTED");
  const [rejectingId, setRejectingId] = React.useState<string | null>(null);
  const [rejectionReasons, setRejectionReasons] = React.useState<Record<string, string>>({});
  const [busyId, setBusyId] = React.useState<string | null>(null);
  const [copiedCrpId, setCopiedCrpId] = React.useState<string | null>(null);
  const [checklists, setChecklists] = React.useState<
    Record<string, { docLegible: boolean; cfpActive: boolean; nameMatches: boolean }>
  >({});

  const toggleChecklist = (
    configId: string,
    field: "docLegible" | "cfpActive" | "nameMatches",
  ) => {
    setChecklists((prev) => {
      const current = prev[configId] ?? { docLegible: false, cfpActive: false, nameMatches: false };
      return {
        ...prev,
        [configId]: { ...current, [field]: !current[field] },
      };
    });
  };

  const handleCopyAndOpenCfp = async (configId: string, crpCode: string) => {
    await handleCopyCrp(configId, crpCode);
    window.open("https://cadastro.cfp.org.br/", "_blank", "noopener,noreferrer");
  };

  const counts = React.useMemo(() => {
    let submitted = 0;
    let verified = 0;
    let rejected = 0;
    for (const item of items) {
      if (item.crpVerificationStatus === "SUBMITTED") submitted += 1;
      else if (item.crpVerificationStatus === "VERIFIED") verified += 1;
      else if (item.crpVerificationStatus === "REJECTED") rejected += 1;
    }
    return { submitted, verified, rejected };
  }, [items]);

  const filtered = React.useMemo(
    () => items.filter((item) => item.crpVerificationStatus === tab),
    [items, tab]
  );

  const handleCopyCrp = async (configId: string, crpCode: string) => {
    try {
      await navigator.clipboard.writeText(crpCode);
      setCopiedCrpId(configId);
      toast.success(`CRP ${crpCode} copiado para consulta no CFP.`);
      window.setTimeout(() => setCopiedCrpId(null), 2000);
    } catch {
      toast.error("Não foi possível copiar o código.");
    }
  };

  const handleDecision = async (
    configId: string,
    decision: Extract<CrpVerificationStatus, "VERIFIED" | "REJECTED">
  ) => {
    const reason = (rejectionReasons[configId] ?? "").trim();
    if (decision === "REJECTED" && reason.length < 5) {
      toast.error("Informe o motivo da recusa (mínimo 5 caracteres).");
      return;
    }

    setBusyId(configId);
    try {
      const res = await reviewCrpVerificationAction({
        configId,
        decision,
        rejectionReason: decision === "REJECTED" ? reason : null,
      });

      if (!res.success) {
        toast.error(res.message);
        return;
      }

      setItems((prev) =>
        prev.map((item) =>
          item.configId === configId
            ? {
                ...item,
                crpVerificationStatus: decision,
                crpRejectionReason: decision === "REJECTED" ? reason : null,
                crpVerifiedAtIso: decision === "VERIFIED" ? new Date().toISOString() : null,
              }
            : item
        )
      );
      setRejectingId(null);
      toast.success(res.message);
    } catch {
      toast.error("Não foi possível atualizar o status do CRP agora.");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className={embedded ? "space-y-6" : "mx-auto max-w-5xl space-y-6 px-4 py-8 sm:px-6 lg:px-8"}>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1.5">
          {!embedded && (
            <Badge className="rounded-full bg-[#EBF3FF] text-[#005EFF] hover:bg-[#EBF3FF]">
              <ShieldCheck className="mr-1 h-3.5 w-3.5" />
              Moderação de CRP
            </Badge>
          )}
          <h2 className={embedded ? "text-lg font-bold tracking-tight text-[#0F1D3A]" : "text-2xl font-bold tracking-tight text-[#0F1D3A] sm:text-3xl"}>
            Verificação de Psicólogos (CRP)
          </h2>
          <p className="text-sm text-[#51607A]">
            Confira o documento anexado, a pré-análise da IA e a situação ativa no Cadastro Nacional do CFP antes de liberar o perfil na Vitrine.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={handleRefreshQueue}
            disabled={refreshing}
            className="gap-2 rounded-xl border-[#DFE6F2] bg-white text-[#0F1D3A] hover:border-[#005EFF]/40"
          >
            <RefreshCw className={`h-4 w-4 text-[#005EFF] ${refreshing ? "animate-spin" : ""}`} />
            Atualizar fila
          </Button>
          <Button
            asChild
            variant="outline"
            className="gap-2 rounded-xl border-[#DFE6F2] bg-white text-[#0F1D3A] hover:border-[#005EFF]/40"
          >
            <a
              href="https://cadastro.cfp.org.br/"
              target="_blank"
              rel="noopener noreferrer"
            >
              Abrir Cadastro Nacional (CFP)
              <ExternalLink className="h-4 w-4 text-[#005EFF]" />
            </a>
          </Button>
        </div>
      </div>

      <Tabs
        value={tab}
        onValueChange={(value) => setTab(value as "SUBMITTED" | "VERIFIED" | "REJECTED")}
      >
        <TabsList className="rounded-xl bg-[#EBF0F8] p-1">
          <TabsTrigger value="SUBMITTED" className="rounded-lg text-xs font-semibold">
            Pendentes ({counts.submitted})
          </TabsTrigger>
          <TabsTrigger value="VERIFIED" className="rounded-lg text-xs font-semibold">
            Verificados ({counts.verified})
          </TabsTrigger>
          <TabsTrigger value="REJECTED" className="rounded-lg text-xs font-semibold">
            Recusados ({counts.rejected})
          </TabsTrigger>
        </TabsList>
      </Tabs>

      {filtered.length === 0 ? (
        <Card className="rounded-2xl border-[#DFE6F2] shadow-xs">
          <CardContent className="flex flex-col items-center justify-center py-12 text-center">
            <Clock className="h-8 w-8 text-[#51607A]/50" />
            <p className="mt-3 text-sm font-semibold text-[#0F1D3A]">
              Nenhuma solicitação nesta aba
            </p>
            <p className="mt-1 text-xs text-[#51607A]">
              Novos envios de CRP aparecerão aqui automaticamente para conferência.
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-4">
          {filtered.map((item) => {
            const isBusy = busyId === item.configId;
            const isRejectOpen = rejectingId === item.configId;

            return (
              <Card key={item.configId} className="rounded-2xl border-[#DFE6F2] shadow-xs">
                <CardHeader className="pb-3">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1">
                      <CardTitle className="text-base font-bold text-[#0F1D3A]">
                        {item.userName}
                        {item.clinicName && item.clinicName !== item.userName ? (
                          <span className="ml-2 text-xs font-normal text-[#51607A]">
                            ({item.clinicName})
                          </span>
                        ) : null}
                      </CardTitle>
                      <CardDescription className="flex flex-wrap items-center gap-2 text-xs text-[#51607A]">
                        <span>{item.userEmail}</span>
                        <span>•</span>
                        <span className="font-semibold text-[#0F1D3A]">
                          {formatCrpRegistryLabel(item.crpCode)}
                        </span>
                      </CardDescription>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {(item.hasCrpDocument || item.crpAiCheckStatus) && (
                        <Badge
                          variant="outline"
                          className={
                            item.crpAiCheckStatus === "MATCH"
                              ? "rounded-full border-[#0D9488]/30 bg-[#ECFDFB] text-xs font-semibold text-[#0F766E]"
                              : item.crpAiCheckStatus === "MISMATCH"
                                ? "rounded-full border-red-200 bg-red-50 text-xs font-semibold text-red-700"
                                : "rounded-full border-amber-200 bg-amber-50 text-xs font-semibold text-amber-800"
                          }
                        >
                          <Sparkles className="mr-1 h-3 w-3" />
                          {formatCrpAiCheckStatusLabel(item.crpAiCheckStatus)}
                        </Badge>
                      )}
                      {/*
                        The AI pre-check is a helper, not a gate: when it is SKIPPED/ERROR the card
                        said nothing and the reviewer assumed the document had been analysed. This
                        line names the state explicitly so a failed pre-check is never mistaken for
                        a clean one — and the reviewer knows a manual check is still owed.
                      */}
                      {item.crpAiCheckStatus === "ERROR" && (
                        <span className="text-[11px] font-medium text-amber-800">
                          Pré-análise indisponível — conferência manual obrigatória
                        </span>
                      )}
                      {item.crpAiCheckStatus === "SKIPPED" && (
                        <span className="text-[11px] font-medium text-[#51607A]">
                          Pré-análise não executada (IA não configurada)
                        </span>
                      )}
                      <Badge
                        variant="outline"
                        className={
                          item.stripeConnectKycVerified
                            ? "rounded-full border-[#0D9488]/30 bg-[#ECFDFB] text-xs font-semibold text-[#0F766E]"
                            : "rounded-full border-[#DFE6F2] bg-[#F5F8FD] text-xs font-medium text-[#51607A]"
                        }
                      >
                        <ShieldCheck className="mr-1 h-3 w-3" />
                        {item.stripeConnectKycVerified ? "KYC Stripe verificado" : "KYC Stripe pendente"}
                      </Badge>
                      <Badge variant="secondary" className="rounded-full text-xs">
                        {formatCrpVerificationStatusLabel(item.crpVerificationStatus)}
                      </Badge>
                    </div>
                  </div>
                </CardHeader>

                <CardContent className="space-y-4">
                  {item.crpAiCheckSummary && (
                    <div className="rounded-xl border border-[#DFE6F2] bg-[#F5F8FD]/80 p-3 text-xs leading-relaxed text-[#0F1D3A]">
                      <span className="font-semibold text-[#005EFF]">Resumo da pré-análise IA: </span>
                      {item.crpAiCheckSummary}
                    </div>
                  )}

                  {item.crpRejectionReason && (
                    <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-800">
                      <span className="font-semibold">Motivo da recusa: </span>
                      {item.crpRejectionReason}
                    </div>
                  )}

                  {item.crpVerificationStatus === "SUBMITTED" && (
                    <div className="space-y-2 rounded-xl border border-[#DFE6F2] bg-[#F5F8FD]/60 p-3">
                      <p className="text-[11px] font-bold uppercase tracking-wider text-[#0F1D3A]">
                        Checklist de autenticidade obrigatório antes de aprovar
                      </p>
                      <div className="space-y-1.5 text-xs text-[#0F1D3A]">
                        {item.hasCrpDocument && (
                          <label className="flex cursor-pointer items-center gap-2">
                            <input
                              type="checkbox"
                              checked={Boolean(checklists[item.configId]?.docLegible)}
                              onChange={() => toggleChecklist(item.configId, "docLegible")}
                              className="h-3.5 w-3.5 rounded border-[#DFE6F2] accent-[#005EFF]"
                            />
                            <span>Documento anexado está legível e sem indícios de adulteração</span>
                          </label>
                        )}
                        <label className="flex cursor-pointer items-center gap-2">
                          <input
                            type="checkbox"
                            checked={Boolean(checklists[item.configId]?.cfpActive)}
                            onChange={() => toggleChecklist(item.configId, "cfpActive")}
                            className="h-3.5 w-3.5 rounded border-[#DFE6F2] accent-[#005EFF]"
                          />
                          <span>Registro conferido como ATIVO no Cadastro Nacional do CFP</span>
                        </label>
                        <label className="flex cursor-pointer items-center gap-2">
                          <input
                            type="checkbox"
                            checked={Boolean(checklists[item.configId]?.nameMatches)}
                            onChange={() => toggleChecklist(item.configId, "nameMatches")}
                            className="h-3.5 w-3.5 rounded border-[#DFE6F2] accent-[#005EFF]"
                          />
                          <span>
                            Nome completo confere entre CFP e conta{" "}
                            {item.stripeConnectKycVerified ? "(KYC Stripe ativo)" : "(CPF/KYC)"}
                          </span>
                        </label>
                      </div>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-2">
                      {item.hasCrpDocument ? (
                        <Button
                          asChild
                          size="sm"
                          variant="outline"
                          className="gap-1.5 rounded-xl border-[#DFE6F2] text-xs font-semibold"
                        >
                          <a
                            href={`/api/admin/crp/${item.configId}`}
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            <FileText className="h-3.5 w-3.5 text-[#005EFF]" />
                            Ver CRP ({item.crpDocumentName ?? "anexo"})
                          </a>
                        </Button>
                      ) : (
                        <Badge
                          variant="outline"
                          className="rounded-xl border-[#DFE6F2] bg-[#F5F8FD] px-2.5 py-1 text-[11px] font-medium text-[#51607A]"
                        >
                          CRP informado no cadastro (valide no CFP)
                        </Badge>
                      )}

                      {item.hasIdentityDocument && (
                        <Button
                          asChild
                          size="sm"
                          variant="outline"
                          className="gap-1.5 rounded-xl border-[#DFE6F2] text-xs font-semibold"
                        >
                          <a
                            href={`/api/admin/crp/${item.configId}?doc=identity`}
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            <FileText className="h-3.5 w-3.5 text-[#0D9488]" />
                            Ver Identidade ({item.identityDocumentName ?? "RG/CNH"})
                          </a>
                        </Button>
                      )}

                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => handleCopyCrp(item.configId, item.crpCode)}
                        className="gap-1.5 rounded-xl border-[#DFE6F2] text-xs font-semibold"
                      >
                        {copiedCrpId === item.configId ? (
                          <Check className="h-3.5 w-3.5 text-[#0D9488]" />
                        ) : (
                          <Copy className="h-3.5 w-3.5 text-[#51607A]" />
                        )}
                        Copiar CRP
                      </Button>

                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() => handleCopyAndOpenCfp(item.configId, item.crpCode)}
                        className="gap-1 rounded-xl text-xs font-semibold text-[#005EFF] hover:bg-[#EBF3FF]"
                      >
                        Copiar CRP e abrir CFP
                        <ExternalLink className="h-3 w-3" />
                      </Button>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {item.crpVerificationStatus !== "VERIFIED" && (() => {
                        const checks = checklists[item.configId];
                        const needsChecklist = item.crpVerificationStatus === "SUBMITTED";
                        const docCheckOk = !item.hasCrpDocument || Boolean(checks?.docLegible);
                        const checklistComplete = !needsChecklist || Boolean(docCheckOk && checks?.cfpActive && checks?.nameMatches);
                        return (
                          <Button
                            type="button"
                            size="sm"
                            disabled={isBusy || !checklistComplete}
                            title={
                              checklistComplete
                                ? undefined
                                : "Marque todos os itens do checklist de autenticidade antes de aprovar."
                            }
                            onClick={() => handleDecision(item.configId, "VERIFIED")}
                            className="gap-1.5 rounded-xl bg-[#0D9488] px-4 text-xs font-semibold text-white hover:bg-[#0F766E] disabled:opacity-50"
                          >
                            {isBusy ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <CheckCircle2 className="h-3.5 w-3.5" />
                            )}
                            Aprovar CRP
                          </Button>
                        );
                      })()}

                      {item.crpVerificationStatus !== "REJECTED" && (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={isBusy}
                          onClick={() =>
                            setRejectingId(isRejectOpen ? null : item.configId)
                          }
                          className="gap-1.5 rounded-xl border-red-200 text-xs font-semibold text-red-700 hover:bg-red-50"
                        >
                          <XCircle className="h-3.5 w-3.5" />
                          {isRejectOpen ? "Cancelar recusa" : "Recusar"}
                        </Button>
                      )}
                    </div>
                  </div>

                  {isRejectOpen && (
                    <div className="flex flex-col gap-2 rounded-xl border border-red-200 bg-red-50/60 p-3 sm:flex-row sm:items-center">
                      <Input
                        value={rejectionReasons[item.configId] ?? ""}
                        onChange={(e) =>
                          setRejectionReasons((prev) => ({
                            ...prev,
                            [item.configId]: e.target.value,
                          }))
                        }
                        placeholder="Ex.: Foto ilegível ou CRP não localizado como ativo no CFP."
                        className="rounded-xl border-red-200 bg-white text-xs"
                      />
                      <Button
                        type="button"
                        size="sm"
                        disabled={isBusy}
                        onClick={() => handleDecision(item.configId, "REJECTED")}
                        className="shrink-0 gap-1.5 rounded-xl bg-red-600 text-xs font-semibold text-white hover:bg-red-700"
                      >
                        {isBusy ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <ShieldAlert className="h-3.5 w-3.5" />
                        )}
                        Confirmar recusa
                      </Button>
                    </div>
                  )}
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
