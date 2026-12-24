"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  CheckCircle2,
  Clock,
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
  recordCfpManualCheckAction,
  rerunCrpAiValidationAction,
  reviewCrpVerificationAction,
  type AdminCrpSubmissionDTO,
} from "@/actions/admin-crp";
import { AdminCrpAiAssessments } from "@/components/admin/admin-crp-ai-assessments";
import { AdminCrpCfpCheckPanel } from "@/components/admin/admin-crp-cfp-check-panel";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  formatCfpCheckStatusLabel,
  formatCrpAiCheckStatusLabel,
  formatCrpAiConsensusStatusLabel,
  formatCrpAiFraudStatusLabel,
  formatCrpRegistryLabel,
  formatCrpVerificationStatusLabel,
  getCrpRegionInfo,
  type CfpCheckStatus,
  type CrpVerificationStatus,
} from "@/modules/directory/domain/crp-validation";

interface AdminCrpQueueClientProps {
  initialItems: AdminCrpSubmissionDTO[];
  embedded?: boolean;
}

type QueueTab = "SUBMITTED" | "AI_INCOMPLETE" | "VERIFIED" | "REJECTED";

function formatAuditDateTimePtBr(iso: string | null): string {
  if (!iso) return "—";
  try {
    return new Intl.DateTimeFormat("pt-BR", {
      timeZone: "America/Sao_Paulo",
      day: "2-digit",
      month: "2-digit",
      year: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export function AdminCrpQueueClient({ initialItems, embedded = false }: AdminCrpQueueClientProps) {
  const router = useRouter();
  const [items, setItems] = React.useState<AdminCrpSubmissionDTO[]>(initialItems);
  const [refreshing, setRefreshing] = React.useState(false);
  const [tab, setTab] = React.useState<QueueTab>("SUBMITTED");
  const [rejectingId, setRejectingId] = React.useState<string | null>(null);
  const [rejectionReasons, setRejectionReasons] = React.useState<Record<string, string>>({});
  const [busyId, setBusyId] = React.useState<string | null>(null);
  const [rerunningId, setRerunningId] = React.useState<string | null>(null);
  const [savingCfpId, setSavingCfpId] = React.useState<string | null>(null);
  const [copiedId, setCopiedId] = React.useState<string | null>(null);
  const [cfpDrafts, setCfpDrafts] = React.useState<
    Record<string, { status: CfpCheckStatus; nameMatches: boolean; documentsChecked: boolean }>
  >({});

  React.useEffect(() => {
    setItems(initialItems);
  }, [initialItems]);

  const handleRefreshQueue = () => {
    setRefreshing(true);
    router.refresh();
    window.setTimeout(() => setRefreshing(false), 600);
  };

  const getCfpDraft = (
    item: AdminCrpSubmissionDTO,
  ): { status: CfpCheckStatus; nameMatches: boolean; documentsChecked: boolean } => {
    const existing = cfpDrafts[item.configId];
    if (existing) return existing;
    return {
      status: item.cfpCheckStatus ?? "ACTIVE",
      nameMatches: Boolean(item.cfpNameMatches),
      documentsChecked: Boolean(item.cfpDocumentsChecked),
    };
  };

  const counts = React.useMemo(() => {
    let submittedReady = 0;
    let aiIncomplete = 0;
    let verified = 0;
    let rejected = 0;
    for (const item of items) {
      if (item.crpVerificationStatus === "SUBMITTED") {
        if (item.bothAiChecksComplete) submittedReady += 1;
        else aiIncomplete += 1;
      } else if (item.crpVerificationStatus === "VERIFIED") {
        verified += 1;
      } else if (item.crpVerificationStatus === "REJECTED") {
        rejected += 1;
      }
    }
    return { submittedReady, aiIncomplete, verified, rejected };
  }, [items]);

  const filtered = React.useMemo(() => {
    return items.filter((item) => {
      if (tab === "SUBMITTED") return item.crpVerificationStatus === "SUBMITTED" && item.bothAiChecksComplete;
      if (tab === "AI_INCOMPLETE") return item.crpVerificationStatus === "SUBMITTED" && !item.bothAiChecksComplete;
      return item.crpVerificationStatus === tab;
    });
  }, [items, tab]);

  const handleCopyText = async (key: string, value: string, label: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedId(key);
      toast.success(`${label} copiado para consulta no CFP.`);
      window.setTimeout(() => setCopiedId(null), 2000);
    } catch {
      toast.error("Não foi possível copiar o texto.");
    }
  };

  const handleRerunAi = async (configId: string) => {
    setRerunningId(configId);
    try {
      const res = await rerunCrpAiValidationAction(configId);
      if (!res.success) toast.error(res.message);
      else toast.success(res.message);
      router.refresh();
    } catch {
      toast.error("Não foi possível reexecutar a validação das IAs agora.");
    } finally {
      setRerunningId(null);
    }
  };

  const handleSaveCfpCheck = async (item: AdminCrpSubmissionDTO) => {
    const draft = getCfpDraft(item);
    setSavingCfpId(item.configId);
    try {
      const res = await recordCfpManualCheckAction({
        configId: item.configId,
        cfpCheckStatus: draft.status,
        cfpNameMatches: draft.nameMatches,
        cfpDocumentsChecked: draft.documentsChecked,
      });

      if (!res.success) {
        toast.error(res.message);
        return;
      }

      setItems((prev) =>
        prev.map((row) =>
          row.configId === item.configId
            ? {
                ...row,
                cfpCheckStatus: draft.status,
                cfpNameMatches: draft.nameMatches,
                cfpDocumentsChecked: draft.documentsChecked,
                cfpCheckedAtIso: res.data?.cfpCheckedAtIso ?? new Date().toISOString(),
              }
            : row,
        ),
      );
      toast.success(res.message);
      router.refresh();
    } catch {
      toast.error("Não foi possível salvar a conferência do CFP agora.");
    } finally {
      setSavingCfpId(null);
    }
  };

  const handleDecision = async (configId: string, decision: Extract<CrpVerificationStatus, "VERIFIED" | "REJECTED">) => {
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
            : item,
        ),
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
            Revise os documentos anexados, eventuais análises por IA (quando habilitadas) e a conferência manual obrigatória no Cadastro Nacional do CFP antes de decidir.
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
        onValueChange={(value) => setTab(value as QueueTab)}
      >
        <TabsList className="flex flex-wrap rounded-xl bg-[#EBF0F8] p-1">
          <TabsTrigger value="SUBMITTED" className="rounded-lg text-xs font-semibold">
            Pendentes ({counts.submittedReady})
          </TabsTrigger>
          <TabsTrigger value="AI_INCOMPLETE" className="rounded-lg text-xs font-semibold">
            Falha / Aguardando IA ({counts.aiIncomplete})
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
            <p className="mt-3 text-sm font-semibold text-[#0F1D3A]">Nenhuma solicitação nesta aba</p>
            <p className="mt-1 text-xs text-[#51607A]">
              {tab === "AI_INCOMPLETE"
                ? "Todos os envios pendentes já passaram pelas duas IAs."
                : "Novos envios concluídos pelas duas IAs aparecerão aqui para conferência."}
            </p>
          </CardContent>
        </Card>
      ) : tab === "AI_INCOMPLETE" ? (
        <div className="space-y-3">
          {filtered.map((item) => {
            const isRerunning = rerunningId === item.configId;
            return (
              <Card key={item.configId} className="rounded-2xl border-amber-200 bg-amber-50/30 shadow-xs">
                <CardContent className="flex flex-wrap items-center justify-between gap-4 py-4">
                  <div className="space-y-1">
                    <p className="text-sm font-bold text-[#0F1D3A]">
                      {item.userName} <span className="font-normal text-[#51607A]">({item.userEmail})</span>
                    </p>
                    <p className="text-xs text-[#51607A]">
                      {formatCrpRegistryLabel(item.crpCode)} • Enviado em {formatAuditDateTimePtBr(item.crpSubmittedAtIso)}
                    </p>
                    <div className="flex flex-wrap gap-2 pt-1">
                      <Badge variant="outline" className="rounded-full border-amber-300 bg-white text-[11px] text-amber-900">
                        {formatCrpAiCheckStatusLabel(item.crpAiCheckStatus)}
                      </Badge>
                      <Badge variant="outline" className="rounded-full border-amber-300 bg-white text-[11px] text-amber-900">
                        {formatCrpAiFraudStatusLabel(item.crpAiCheck2Status)}
                      </Badge>
                    </div>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    disabled={isRerunning}
                    onClick={() => handleRerunAi(item.configId)}
                    className="gap-1.5 rounded-xl bg-[#005EFF] text-xs font-semibold text-white hover:bg-[#004AD4]"
                  >
                    {isRerunning ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
                    Reexecutar validação das IAs
                  </Button>
                </CardContent>
              </Card>
            );
          })}
        </div>
      ) : (
        <div className="space-y-4">
          {filtered.map((item) => {
            const isBusy = busyId === item.configId;
            const isSavingCfp = savingCfpId === item.configId;
            const isRejectOpen = rejectingId === item.configId;
            const regionInfo = getCrpRegionInfo(item.crpCode);
            const draft = getCfpDraft(item);
            const canApprove =
              item.bothAiChecksComplete &&
              item.cfpCheckStatus === "ACTIVE" &&
              item.cfpNameMatches === true &&
              (!item.requiresDocumentsCheck || item.cfpDocumentsChecked === true);

            return (
              <Card key={item.configId} className="rounded-2xl border-[#DFE6F2] shadow-xs">
                <CardHeader className="pb-3">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1">
                      <CardTitle className="text-base font-bold text-[#0F1D3A]">
                        {item.userName}
                        {item.clinicName && item.clinicName !== item.userName ? (
                          <span className="ml-2 text-xs font-normal text-[#51607A]">({item.clinicName})</span>
                        ) : null}
                      </CardTitle>
                      <CardDescription className="flex flex-wrap items-center gap-2 text-xs text-[#51607A]">
                        <span>{item.userEmail}</span>
                        <span>•</span>
                        <span className="font-semibold text-[#0F1D3A]">{formatCrpRegistryLabel(item.crpCode)}</span>
                        {regionInfo ? (
                          <>
                            <span>•</span>
                            <span className="font-semibold text-[#005EFF]">{regionInfo.label}</span>
                          </>
                        ) : null}
                      </CardDescription>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <Badge
                        variant="outline"
                        className={
                          item.crpAiConsensusStatus === "BOTH_OK"
                            ? "rounded-full border-[#0D9488]/30 bg-[#ECFDFB] text-xs font-semibold text-[#0F766E]"
                            : item.crpAiConsensusStatus === "NO_AI"
                              ? "rounded-full border-[#DFE6F2] bg-slate-100 text-xs font-semibold text-[#51607A]"
                              : item.crpAiConsensusStatus === "AI1_ONLY_OK"
                                ? "rounded-full border-[#DFE6F2] bg-[#F5F8FD] text-xs font-semibold text-[#0F1D3A]"
                                : item.crpAiConsensusStatus === "DISAGREEMENT" ||
                                    item.crpAiConsensusStatus === "BOTH_ALERT" ||
                                    item.crpAiConsensusStatus === "AI1_ONLY_ALERT"
                                  ? "rounded-full border-red-200 bg-red-50 text-xs font-semibold text-red-700"
                                  : "rounded-full border-amber-200 bg-amber-50 text-xs font-semibold text-amber-800"
                        }
                      >
                        <Sparkles className="mr-1 h-3 w-3" />
                        {formatCrpAiConsensusStatusLabel(item.crpAiConsensusStatus)}
                      </Badge>

                      <Badge
                        variant="outline"
                        className={
                          item.cfpCheckStatus === "ACTIVE" && item.cfpNameMatches
                            ? "rounded-full border-[#0D9488]/30 bg-[#ECFDFB] text-xs font-semibold text-[#0F766E]"
                            : item.cfpCheckStatus
                              ? "rounded-full border-red-200 bg-red-50 text-xs font-semibold text-red-700"
                              : "rounded-full border-amber-200 bg-amber-50 text-xs font-semibold text-amber-800"
                        }
                      >
                        {formatCfpCheckStatusLabel(item.cfpCheckStatus)}
                      </Badge>

                      <Badge variant="secondary" className="rounded-full text-xs">
                        {formatCrpVerificationStatusLabel(item.crpVerificationStatus)}
                      </Badge>
                    </div>
                  </div>
                </CardHeader>

                <CardContent className="space-y-4">
                  <AdminCrpAiAssessments item={item} />

                  {item.crpRejectionReason && (
                    <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-800">
                      <span className="font-semibold">Motivo da recusa: </span>
                      {item.crpRejectionReason}
                    </div>
                  )}

                  {item.crpVerificationStatus === "SUBMITTED" && (
                    <AdminCrpCfpCheckPanel
                      item={item}
                      regionInfo={regionInfo}
                      draft={draft}
                      copiedId={copiedId}
                      isSavingCfp={isSavingCfp}
                      onCopyText={handleCopyText}
                      onDraftChange={(next) => setCfpDrafts((prev) => ({ ...prev, [item.configId]: next }))}
                      onSaveCfpCheck={() => handleSaveCfpCheck(item)}
                      formatAuditDate={formatAuditDateTimePtBr}
                    />
                  )}

                  {item.crpVerificationStatus !== "SUBMITTED" && item.cfpCheckedAtIso && (
                    <p className="text-[11px] text-[#51607A]">
                      Conferência CFP registrada:{" "}
                      <strong className="text-[#0F1D3A]">{formatCfpCheckStatusLabel(item.cfpCheckStatus)}</strong> (
                      {item.cfpNameMatches ? "nome confere" : "nome não conferido"}) — por{" "}
                      <strong className="text-[#0F1D3A]">{item.cfpCheckedByName || item.cfpCheckedByEmail || "Admin"}</strong> em{" "}
                      {formatAuditDateTimePtBr(item.cfpCheckedAtIso)}.
                    </p>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-2">
                      {item.hasCrpDocument && (
                        <Button asChild size="sm" variant="outline" className="gap-1.5 rounded-xl border-[#DFE6F2] text-xs font-semibold">
                          <a href={`/api/admin/crp/${item.configId}`} target="_blank" rel="noopener noreferrer">
                            <FileText className="h-3.5 w-3.5 text-[#005EFF]" />
                            Ver CRP ({item.crpDocumentName ?? "anexo"})
                          </a>
                        </Button>
                      )}

                      {item.hasIdentityDocument && (
                        <Button asChild size="sm" variant="outline" className="gap-1.5 rounded-xl border-[#DFE6F2] text-xs font-semibold">
                          <a href={`/api/admin/crp/${item.configId}?doc=identity`} target="_blank" rel="noopener noreferrer">
                            <FileText className="h-3.5 w-3.5 text-[#0D9488]" />
                            Ver Identidade ({item.identityDocumentName ?? "RG/CNH"})
                          </a>
                        </Button>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {item.crpVerificationStatus !== "VERIFIED" && (
                        <Button
                          type="button"
                          size="sm"
                          disabled={isBusy || !canApprove}
                          title={
                            canApprove
                              ? undefined
                              : "Registre a conferência manual (documentos conferidos, CFP ATIVO e nome conferido) antes de aprovar."
                          }
                          onClick={() => handleDecision(item.configId, "VERIFIED")}
                          className="gap-1.5 rounded-xl bg-[#0D9488] px-4 text-xs font-semibold text-white hover:bg-[#0F766E] disabled:opacity-50"
                        >
                          {isBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CheckCircle2 className="h-3.5 w-3.5" />}
                          Aprovar CRP
                        </Button>
                      )}

                      {item.crpVerificationStatus !== "REJECTED" && (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={isBusy || !item.bothAiChecksComplete}
                          onClick={() => setRejectingId(isRejectOpen ? null : item.configId)}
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
                        onChange={(e) => setRejectionReasons((prev) => ({ ...prev, [item.configId]: e.target.value }))}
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
                        {isBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ShieldAlert className="h-3.5 w-3.5" />}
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
