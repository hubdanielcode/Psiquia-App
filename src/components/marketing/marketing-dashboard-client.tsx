"use client";

import * as React from "react";
import Link from "next/link";
import {
  ArrowRight,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Eye,
  FileCheck2,
  FileUp,
  Globe,
  HeartHandshake,
  Instagram,
  Loader2,
  MapPin,
  Megaphone,
  Percent,
  Share2,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  TrendingUp,
  Users,
  Video,
} from "lucide-react";
import { toast } from "sonner";
import {
  submitCrpVerificationAction,
  updateDirectoryProfileAction,
  type MarketingDashboardDTO,
} from "@/actions/directory";
import {
  createStripeConnectOnboardingAction,
  openStripeConnectDashboardAction,
  syncStripeConnectStatusAction,
} from "@/actions/connect";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { formatBRL } from "@/lib/assistant-utils";
import {
  ALLOWED_CRP_DOCUMENT_MIME_TYPES,
  MAX_CRP_DOCUMENT_BYTES,
  canPublishToDirectory,
  formatCrpVerificationStatusLabel,
  isValidCrpCode,
  type CrpVerificationStatus,
} from "@/lib/crp-validation";
import { BRAZIL_UF_LIST, DIRECTORY_APPROACHES, DIRECTORY_SPECIALTIES, formatLeadStatusLabel, type DirectoryModality } from "@/lib/directory-utils";

interface MarketingDashboardClientProps {
  initialData: MarketingDashboardDTO;
  connectNotice?: string | null;
}

export function MarketingDashboardClient({ initialData, connectNotice = null }: MarketingDashboardClientProps) {
  const [directoryListed, setDirectoryListed] = React.useState(initialData.directoryListed);
  const [commissionOptIn, setCommissionOptIn] = React.useState(initialData.commissionOptIn);
  const [vitrineTermsAccepted, setVitrineTermsAccepted] = React.useState(
    Boolean(initialData.directoryListed && initialData.commissionOptIn),
  );
  const [connectReady, setConnectReady] = React.useState(initialData.stripeConnectReady);
  const [connectOnboardingComplete, setConnectOnboardingComplete] = React.useState(
    initialData.stripeConnectOnboardingComplete,
  );
  const [connectAccountId, setConnectAccountId] = React.useState(initialData.stripeConnectAccountId);
  const [connectingStripe, setConnectingStripe] = React.useState(false);
  const [openingConnectDashboard, setOpeningConnectDashboard] = React.useState(false);
  const [syncingConnect, setSyncingConnect] = React.useState(false);
  const [acceptingNewPatients, setAcceptingNewPatients] = React.useState(initialData.acceptingNewPatients);
  const [specialties, setSpecialties] = React.useState<string[]>(initialData.specialties);
  const [approach, setApproach] = React.useState(initialData.approach || "NONE");
  const [modality, setModality] = React.useState<DirectoryModality>(initialData.modality);
  const [city, setCity] = React.useState(initialData.city);
  const [state, setState] = React.useState(initialData.state || "NONE");
  const [saving, setSaving] = React.useState(false);
  const [copiedKey, setCopiedKey] = React.useState<string | null>(null);

  const [crpCode, setCrpCode] = React.useState(initialData.crpCode ?? "");
  const [hasCrpDocument, setHasCrpDocument] = React.useState(initialData.hasCrpDocument);
  const [crpDocumentName, setCrpDocumentName] = React.useState<string | null>(initialData.crpDocumentName);
  const [crpVerificationStatus, setCrpVerificationStatus] = React.useState<CrpVerificationStatus>(
    initialData.crpVerificationStatus
  );
  const [crpRejectionReason, setCrpRejectionReason] = React.useState<string | null>(
    initialData.crpRejectionReason
  );
  const [pendingDocDataUrl, setPendingDocDataUrl] = React.useState<string | null>(null);
  const [pendingDocName, setPendingDocName] = React.useState<string | null>(null);
  const [savingCrp, setSavingCrp] = React.useState(false);
  const [crpError, setCrpError] = React.useState<string | null>(null);
  const crpFileInputRef = React.useRef<HTMLInputElement | null>(null);

  const publishEligibility = canPublishToDirectory({
    bookingEnabled: initialData.bookingEnabled,
    bookingSlug: initialData.bookingSlug,
    crpCode: initialData.crpCode !== null || hasCrpDocument ? crpCode : null,
    hasCrpDocument,
    crpVerificationStatus,
  });
  const canPublish = publishEligibility.allowed;
  const bookingReady = initialData.bookingEnabled && Boolean(initialData.bookingSlug);
  const bioLink = initialData.bookingSlug ? `${initialData.appBaseUrl}/agendar/${initialData.bookingSlug}?src=direct` : null;
  const referralLink = initialData.bookingSlug ? `${initialData.appBaseUrl}/agendar/${initialData.bookingSlug}?src=referral` : null;

  const handleSyncConnectStatus = React.useCallback(async (silent = false) => {
    setSyncingConnect(true);
    try {
      const res = await syncStripeConnectStatusAction();
      if (!res.success || !res.data) {
        if (!silent) toast.error(res.message);
        return;
      }
      setConnectAccountId(res.data.accountId);
      setConnectOnboardingComplete(res.data.onboardingComplete);
      setConnectReady(res.data.ready);
      if (!silent) {
        if (res.data.ready) toast.success(res.message);
        else toast.info(res.message);
      }
    } finally {
      setSyncingConnect(false);
    }
  }, []);

  React.useEffect(() => {
    if (connectNotice === "return") {
      void handleSyncConnectStatus(false);
    } else if (connectNotice === "refresh") {
      toast.info("Sua sessão de cadastro bancário expirou. Clique em Conectar conta bancária para continuar.");
    }
  }, [connectNotice, handleSyncConnectStatus]);

  const handleStartConnectOnboarding = async () => {
    setConnectingStripe(true);
    try {
      const res = await createStripeConnectOnboardingAction();
      if (!res.success || !res.data?.url) {
        toast.error(res.message);
        return;
      }
      toast.success(res.message);
      window.location.href = res.data.url;
    } catch {
      toast.error("Não foi possível iniciar a conexão bancária agora.");
    } finally {
      setConnectingStripe(false);
    }
  };

  const handleOpenConnectDashboard = async () => {
    setOpeningConnectDashboard(true);
    try {
      const res = await openStripeConnectDashboardAction();
      if (!res.success || !res.data?.url) {
        toast.error(res.message);
        return;
      }
      window.open(res.data.url, "_blank", "noopener,noreferrer");
    } catch {
      toast.error("Não foi possível abrir o painel de repasses agora.");
    } finally {
      setOpeningConnectDashboard(false);
    }
  };

  const handleCrpFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setCrpError(null);
    const file = e.target.files?.[0];
    if (!file) return;

    if (!(ALLOWED_CRP_DOCUMENT_MIME_TYPES as readonly string[]).includes(file.type)) {
      const msg = "Formato inválido. Envie uma foto JPG, PNG, WebP ou um arquivo PDF do seu CRP.";
      setCrpError(msg);
      toast.error(msg);
      e.target.value = "";
      return;
    }

    if (file.size > MAX_CRP_DOCUMENT_BYTES) {
      const msg = "O arquivo ultrapassa o limite de 2 MB. Reduza o tamanho e tente novamente.";
      setCrpError(msg);
      toast.error(msg);
      e.target.value = "";
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setPendingDocDataUrl(reader.result);
        setPendingDocName(file.name);
      }
    };
    reader.onerror = () => {
      const msg = "Não foi possível ler o arquivo selecionado. Tente novamente.";
      setCrpError(msg);
      toast.error(msg);
    };
    reader.readAsDataURL(file);
  };

  const handleSaveCrp = async (e: React.FormEvent) => {
    e.preventDefault();
    setCrpError(null);

    if (!isValidCrpCode(crpCode)) {
      const msg = "Informe um código de CRP válido (ex.: 06/123456, regiões 01 a 24).";
      setCrpError(msg);
      toast.error(msg);
      return;
    }

    if (!pendingDocDataUrl && !hasCrpDocument) {
      const msg = "Anexe a foto ou PDF da sua Carteira de Identidade Profissional (CRP).";
      setCrpError(msg);
      toast.error(msg);
      return;
    }

    setSavingCrp(true);
    try {
      const res = await submitCrpVerificationAction({
        crpCode: crpCode.trim(),
        documentDataUrl: pendingDocDataUrl ?? undefined,
        documentName: pendingDocName ?? undefined,
      });

      if (!res.success || !res.data) {
        setCrpError(res.message);
        toast.error(res.message);
        return;
      }

      setCrpCode(res.data.crpCode);
      setHasCrpDocument(true);
      setCrpDocumentName(res.data.crpDocumentName);
      setCrpVerificationStatus(res.data.crpVerificationStatus);
      setCrpRejectionReason(null);
      setDirectoryListed(false);
      setPendingDocDataUrl(null);
      setPendingDocName(null);
      if (crpFileInputRef.current) {
        crpFileInputRef.current.value = "";
      }
      toast.success(res.message);
    } catch {
      const msg = "Não foi possível enviar os dados do seu CRP agora. Tente novamente.";
      setCrpError(msg);
      toast.error(msg);
    } finally {
      setSavingCrp(false);
    }
  };

  const toggleSpecialty = (item: string) => {
    setSpecialties((prev) => {
      if (prev.includes(item)) {
        return prev.filter((s) => s !== item);
      }
      if (prev.length >= 6) {
        toast.info("Você pode escolher até 6 especialidades para o seu perfil.");
        return prev;
      }
      return [...prev, item];
    });
  };

  const handleCopy = async (key: string, text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      toast.success(`${label} copiado! Agora é só colar onde desejar.`);
      window.setTimeout(() => setCopiedKey(null), 2200);
    } catch {
      toast.error("Não foi possível copiar automaticamente.");
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (directoryListed && !vitrineTermsAccepted) {
      toast.error("Leia e marque o Termo de Aceitação da Vitrine (incluindo a comissão de 20% na 1ª consulta) para publicar seu perfil.");
      return;
    }

    setSaving(true);
    try {
      const res = await updateDirectoryProfileAction({
        directoryListed,
        commissionOptIn: directoryListed ? true : commissionOptIn,
        acceptingNewPatients,
        specialties,
        approach: approach === "NONE" ? "" : approach,
        modality,
        city: city.trim(),
        state: state === "NONE" ? "" : state,
      });

      if (!res.success) {
        toast.error(res.message);
        return;
      }

      toast.success(res.message);
    } catch {
      toast.error("Não foi possível salvar suas alterações agora.");
    } finally {
      setSaving(false);
    }
  };

  const whatsappReferralShareUrl = referralLink
    ? `https://wa.me/?text=${encodeURIComponent(
        `Olá! Caso conheça alguém procurando psicoterapia, compartilho minha agenda online com horários disponíveis: ${referralLink}`,
      )}`
    : null;

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="max-w-2xl space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <Badge className="rounded-full bg-[#EBF3FF] text-[#005EFF] hover:bg-[#EBF3FF]">
              <Megaphone className="mr-1 h-3 w-3" />
              Divulgação
            </Badge>
            <Badge
              variant="outline"
              className="rounded-full border-[#0D9488]/30 bg-[#ECFDFB] text-xs font-medium text-[#0F766E]"
            >
              <ShieldCheck className="mr-1 h-3 w-3" />
              Dentro das normas do CFP
            </Badge>
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-[#0F1D3A] sm:text-3xl">Divulgar meu consultório</h1>
          <p className="text-sm leading-relaxed text-[#51607A]">
            Apareça para pessoas buscando psicoterapia na{" "}
            <Link
              href="/psicologos"
              className="font-semibold text-[#005EFF] hover:underline"
            >
              Vitrine de Psicólogos do Psiquia
            </Link>
            . Sem custo fixo: você só contribui com <strong className="text-[#0F1D3A]">{initialData.commissionPercent}% na 1ª consulta paga</strong>{" "}
            de novos pacientes que encontrarem você por lá.
          </p>
        </div>

        <Button
          asChild
          variant="outline"
          className="gap-2 rounded-xl border-[#DFE6F2] bg-white text-[#0F1D3A] hover:border-[#005EFF]/40 hover:bg-[#EBF3FF]/40"
        >
          <Link
            href="/psicologos"
            target="_blank"
          >
            <Globe className="h-4 w-4 text-[#005EFF]" />
            Ver Vitrine de Psicólogos
            <ExternalLink className="h-3.5 w-3.5 text-[#51607A]" />
          </Link>
        </Button>
      </div>

      {/* Friendly prerequisite banner if online booking is not active yet */}
      {!bookingReady && (
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#005EFF]/20 bg-[#EBF3FF]/60 p-5">
          <div className="max-w-2xl space-y-1">
            <p className="text-sm font-bold text-[#0F1D3A]">Falta ativar sua página de agendamento online</p>
            <p className="text-xs leading-relaxed text-[#51607A]">
              Ative sua página de agendamento online e defina o valor da sua consulta para que os novos pacientes possam escolher um horário livre diretamente na sua agenda.
            </p>
          </div>
          <Button
            asChild
            size="sm"
            className="gap-1.5 rounded-xl bg-[#005EFF] px-4 text-white hover:bg-[#004AD4]"
          >
            <Link href="/fiscal">
              Ativar minha agenda online
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </Button>
        </div>
      )}

      {/* Mandatory CRP verification card */}
      <Card className="rounded-2xl border-[#DFE6F2] shadow-xs">
        <CardHeader className="pb-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-1">
              <CardTitle className="flex items-center gap-2 text-lg font-bold text-[#0F1D3A]">
                <ShieldCheck className="h-5 w-5 text-[#005EFF]" />
                Comprovação de Registro Profissional (CRP)
              </CardTitle>
              <CardDescription className="text-[#51607A]">
                Para garantir que apenas psicólogos habilitados apareçam na página Psicólogos, informe seu código de CRP e anexe sua carteira ou declaração do Conselho Regional de Psicologia.
              </CardDescription>
            </div>
            <Badge
              variant="outline"
              className={
                crpVerificationStatus === "VERIFIED"
                  ? "rounded-full border-[#0D9488]/30 bg-[#ECFDFB] text-xs font-semibold text-[#0F766E]"
                  : crpVerificationStatus === "REJECTED"
                    ? "rounded-full border-red-200 bg-red-50 text-xs font-semibold text-red-700"
                    : "rounded-full border-amber-200 bg-amber-50 text-xs font-semibold text-amber-800"
              }
            >
              {crpVerificationStatus === "VERIFIED" ? (
                <CheckCircle2 className="mr-1 h-3.5 w-3.5" />
              ) : (
                <ShieldAlert className="mr-1 h-3.5 w-3.5" />
              )}
              {formatCrpVerificationStatusLabel(crpVerificationStatus)}
            </Badge>
          </div>
        </CardHeader>
        <CardContent>
          <form
            onSubmit={handleSaveCrp}
            className="space-y-4"
          >
            <div className="grid grid-cols-1 gap-4 md:grid-cols-12">
              <div className="space-y-1.5 md:col-span-4">
                <Label
                  htmlFor="crpCode"
                  className="text-xs font-semibold text-[#0F1D3A]"
                >
                  Código do CRP *
                </Label>
                <Input
                  id="crpCode"
                  value={crpCode}
                  onChange={(e) => {
                    setCrpCode(e.target.value);
                    setCrpError(null);
                  }}
                  placeholder="06/123456"
                  maxLength={24}
                  className="discreet-blur rounded-xl border-[#DFE6F2]"
                />
                <p className="text-[11px] text-[#51607A]">
                  Formato: região (01 a 24) + número, ex.: <span className="font-medium text-[#0F1D3A]">06/123456</span>
                </p>
              </div>

              <div className="space-y-1.5 md:col-span-8">
                <Label
                  htmlFor="crpDocument"
                  className="text-xs font-semibold text-[#0F1D3A]"
                >
                  Documento do CRP (Carteira Profissional ou Declaração) *
                </Label>
                <div className="flex flex-wrap items-center gap-3 rounded-xl border border-dashed border-[#D6D2E4] bg-[#F5F8FD]/70 px-4 py-3">
                  <input
                    ref={crpFileInputRef}
                    id="crpDocument"
                    type="file"
                    accept=".jpg,.jpeg,.png,.webp,.pdf,image/jpeg,image/png,image/webp,application/pdf"
                    onChange={handleCrpFileChange}
                    className="hidden"
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => crpFileInputRef.current?.click()}
                    className="gap-1.5 rounded-xl border-[#DFE6F2] bg-white text-xs font-semibold text-[#0F1D3A] hover:border-[#005EFF]/40 hover:bg-[#EBF3FF]/40"
                  >
                    <FileUp className="h-3.5 w-3.5 text-[#005EFF]" />
                    {hasCrpDocument || pendingDocName ? "Trocar documento" : "Anexar foto ou PDF"}
                  </Button>
                  <div className="min-w-0 flex-1 text-xs text-[#51607A]">
                    {pendingDocName ? (
                      <span className="inline-flex items-center gap-1.5 font-medium text-[#005EFF]">
                        <FileCheck2 className="h-4 w-4 shrink-0" />
                        <span className="truncate">Pronto para enviar: {pendingDocName}</span>
                      </span>
                    ) : hasCrpDocument ? (
                      <span className="inline-flex items-center gap-1.5 font-medium text-[#0F766E]">
                        <FileCheck2 className="h-4 w-4 shrink-0" />
                        <span className="truncate">Documento anexado: {crpDocumentName ?? "documento-crp"}</span>
                      </span>
                    ) : (
                      <span>JPG, PNG, WebP ou PDF (máx. 2 MB). Nunca exibido publicamente.</span>
                    )}
                  </div>
                </div>
              </div>
            </div>

            {crpVerificationStatus === "REJECTED" && crpRejectionReason && (
              <p className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
                Motivo da recusa: {crpRejectionReason}
              </p>
            )}

            {crpError && (
              <p className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
                {crpError}
              </p>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <p className="text-[11px] text-[#51607A]">
                Seu documento fica restrito à comprovação do registro profissional (LGPD) e não aparece na página pública.
              </p>
              <Button
                type="submit"
                disabled={savingCrp}
                className="gap-2 rounded-xl bg-[#005EFF] px-5 text-white hover:bg-[#004AD4]"
              >
                {savingCrp ? <Loader2 className="h-4 w-4 animate-spin" /> : <ShieldCheck className="h-4 w-4" />}
                {savingCrp ? "Validando..." : "Salvar e validar CRP"}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      {/* Stripe Connect Payouts Card (80% automatic split) */}
      <Card className="rounded-2xl border-[#DFE6F2] shadow-xs">
        <CardHeader className="pb-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-1">
              <CardTitle className="flex items-center gap-2 text-lg font-bold text-[#0F1D3A]">
                <HeartHandshake className="h-5 w-5 text-[#0D9488]" />
                Recebimentos da Vitrine (80% direto na sua conta)
              </CardTitle>
              <CardDescription className="text-[#51607A]">
                Para receber automaticamente os 80% líquidos da 1ª consulta de novos pacientes vindos da Vitrine,
                conecte sua conta bancária via Stripe (os 20% do Psiquia e as taxas de cartão já são descontados automaticamente).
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
              ? "Sua conta bancária está verificada! Sempre que um novo paciente agendar pela Vitrine, o pagamento cai automaticamente com split 80% para você e 20% para o Psiquia."
              : "O cadastro leva cerca de 3 minutos em ambiente seguro da Stripe (CPF/CNPJ e dados bancários para transferência)."}
          </p>
          <div className="flex flex-wrap items-center gap-2">
            {connectReady && connectOnboardingComplete ? (
              <Button
                type="button"
                variant="outline"
                disabled={openingConnectDashboard}
                onClick={handleOpenConnectDashboard}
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
                disabled={connectingStripe || !initialData.stripeConfigured}
                onClick={handleStartConnectOnboarding}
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
                onClick={() => handleSyncConnectStatus(false)}
                className="h-9 gap-1.5 rounded-xl border-[#DFE6F2] text-xs font-medium"
              >
                {syncingConnect && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Atualizar status
              </Button>
            )}
          </div>
        </CardContent>
      </Card>

      {/* KPI Summary Strip */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="rounded-2xl border-[#DFE6F2] shadow-xs">
          <CardContent className="p-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-[#51607A]">Visitas na sua agenda</span>
              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#EBF3FF] text-[#005EFF]">
                <Eye className="h-4 w-4" />
              </span>
            </div>
            <p className="mt-2.5 text-2xl font-bold tracking-tight text-[#0F1D3A]">{initialData.profileViews}</p>
            <p className="mt-1 text-xs text-[#51607A]">Pessoas que abriram seu link</p>
          </CardContent>
        </Card>

        <Card className="rounded-2xl border-[#DFE6F2] shadow-xs">
          <CardContent className="p-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-[#51607A]">Novos pacientes</span>
              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#EBF3FF] text-[#005EFF]">
                <Users className="h-4 w-4" />
              </span>
            </div>
            <p className="mt-2.5 text-2xl font-bold tracking-tight text-[#0F1D3A]">{initialData.summary.totalLeads}</p>
            <p className="mt-1 text-xs text-[#51607A]">
              {initialData.summary.completedCount} realizadas • {initialData.summary.bookedCount} agendadas
            </p>
          </CardContent>
        </Card>

        <Card className="rounded-2xl border-[#DFE6F2] shadow-xs">
          <CardContent className="p-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-[#51607A]">Faturamento inicial</span>
              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#ECFDFB] text-[#0D9488]">
                <TrendingUp className="h-4 w-4" />
              </span>
            </div>
            <p className="discreet-blur mt-2.5 text-2xl font-bold tracking-tight text-[#0D9488]">{formatBRL(initialData.summary.totalRevenueCents)}</p>
            <p className="mt-1 text-xs text-[#51607A]">1ªs consultas confirmadas e pagas</p>
          </CardContent>
        </Card>

        <Card className="rounded-2xl border-[#DFE6F2] shadow-xs">
          <CardContent className="p-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-[#51607A]">Taxa em aberto ({initialData.commissionPercent}%)</span>
              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#EBF0F8] text-[#51607A]">
                <Percent className="h-4 w-4" />
              </span>
            </div>
            <p className="discreet-blur mt-2.5 text-2xl font-bold tracking-tight text-[#0F1D3A]">{formatBRL(initialData.summary.pendingCommissionCents)}</p>
            <p className="mt-1 text-xs text-[#51607A]">Sem cobrança se faltar ou cancelar</p>
          </CardContent>
        </Card>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Public Profile Settings */}
        <Card className="rounded-2xl border-[#DFE6F2] shadow-xs lg:col-span-7">
          <CardHeader className="pb-4">
            <CardTitle className="text-lg font-bold text-[#0F1D3A]">Seu perfil na busca de psicólogos</CardTitle>
            <CardDescription className="text-[#51607A]">
              Defina como os pacientes encontram você quando procuram atendimento no Psiquia ou no Google.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form
              onSubmit={handleSave}
              className="space-y-6"
            >
              {/* Visibility switches */}
              <div className="divide-y divide-[#DFE6F2] rounded-2xl border border-[#DFE6F2] bg-[#F5F8FD]/70">
                <div className="flex items-center justify-between gap-4 p-4">
                  <div className="space-y-0.5">
                    <Label
                      htmlFor="directoryListed"
                      className="text-sm font-semibold text-[#0F1D3A]"
                    >
                      Mostrar meu perfil na Vitrine de Psicólogos
                    </Label>
                    <p className="text-xs leading-relaxed text-[#51607A]">
                      Exibe seu nome, CRP, especialidades e um botão para agendar direto nos seus horários livres.
                    </p>
                    {!publishEligibility.allowed && (
                      <p className="pt-1 text-xs font-medium text-amber-800">{publishEligibility.reason}</p>
                    )}
                  </div>
                  <Switch
                    id="directoryListed"
                    checked={directoryListed}
                    disabled={!canPublish}
                    onCheckedChange={(checked) => {
                      setDirectoryListed(checked);
                      if (checked) {
                        setCommissionOptIn(true);
                      }
                    }}
                  />
                </div>

                {directoryListed && (
                  <div className="bg-[#F5F8FD] p-4 space-y-3">
                    <div className="flex items-start gap-2">
                      <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#005EFF]" />
                      <div className="space-y-1">
                        <p className="text-xs font-semibold text-[#0F1D3A]">Termo de Aceitação — Vitrine Psiquia</p>
                        <p className="text-xs leading-relaxed text-[#51607A]">
                          Antes de publicar seu perfil na Vitrine de Psicólogos, confira como funciona o procedimento:
                        </p>
                      </div>
                    </div>

                    <ul className="space-y-1.5 pl-6 text-xs leading-relaxed text-[#51607A] list-disc">
                      <li>
                        <strong className="text-[#0F1D3A]">Exposição do perfil:</strong> seu nome, foto, CRP verificado,
                        especialidades, abordagem, valor da sessão e horários livres ficarão visíveis publicamente na
                        página de Psicólogos para novos pacientes.
                      </li>
                      <li>
                        <strong className="text-[#0F1D3A]">Validação automática da agenda:</strong> ao escolher um
                        horário, o sistema valida automaticamente seus dias de atendimento, bloqueios (como almoço e
                        feriados) e consultas já marcadas, evitando conflitos. A sessão entra direto na sua agenda com
                        nome completo e e-mail verificados do paciente.
                      </li>
                      <li>
                        <strong className="text-[#0F1D3A]">
                          Comissão de {initialData.commissionPercent}% apenas na 1ª consulta:
                        </strong>{" "}
                        para cada novo paciente conquistado pela Vitrine, {initialData.commissionPercent}% do valor da
                        primeira sessão será destinado como comissão ao Psiquia (e 80% fica com você). A partir da 2ª
                        sessão, <strong>100% do valor é seu</strong>. Pacientes vindos do seu link direto têm{" "}
                        <strong className="text-[#0F766E]">taxa zero</strong>.
                      </li>
                    </ul>

                    <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-[#005EFF]/25 bg-white p-3 text-xs text-[#0F1D3A]">
                      <input
                        type="checkbox"
                        checked={vitrineTermsAccepted}
                        onChange={(e) => setVitrineTermsAccepted(e.target.checked)}
                        className="mt-0.5 h-4 w-4 shrink-0 accent-[#005EFF]"
                      />
                      <span className="leading-relaxed">
                        Li e concordo que meu perfil fique exposto na Vitrine do Psiquia, que os agendamentos validem
                        meus horários livres e entrem automaticamente na minha agenda, e aceito a comissão de{" "}
                        <strong>{initialData.commissionPercent}% sobre a primeira consulta</strong> de cada novo
                        paciente vindo da Vitrine.
                      </span>
                    </label>
                  </div>
                )}

                <div className="flex items-center justify-between gap-4 p-4">
                  <div className="space-y-0.5">
                    <Label
                      htmlFor="acceptingNewPatients"
                      className="text-sm font-semibold text-[#0F1D3A]"
                    >
                      Estou aceitando novos pacientes
                    </Label>
                    <p className="text-xs leading-relaxed text-[#51607A]">
                      Pause temporariamente quando sua agenda estiver cheia, sem perder suas informações.
                    </p>
                  </div>
                  <Switch
                    id="acceptingNewPatients"
                    checked={acceptingNewPatients}
                    onCheckedChange={setAcceptingNewPatients}
                  />
                </div>

                <div className="flex items-center justify-between gap-4 p-4">
                  <div className="space-y-0.5">
                    <Label
                      htmlFor="commissionOptIn"
                      className="text-sm font-semibold text-[#0F1D3A]"
                    >
                      Participar da indicação do Psiquia ({initialData.commissionPercent}% só na 1ª consulta)
                    </Label>
                    <p className="text-xs leading-relaxed text-[#51607A]">
                      Pacientes seus ou vindos das suas redes sociais têm <strong className="text-[#0F766E]">taxa zero</strong>. A contribuição de{" "}
                      {initialData.commissionPercent}% vale apenas para quem encontrar você pela busca do Psiquia e concluir o pagamento da 1ª
                      consulta.
                    </p>
                  </div>
                  <Switch
                    id="commissionOptIn"
                    checked={commissionOptIn}
                    onCheckedChange={setCommissionOptIn}
                  />
                </div>
              </div>

              {/* Clinical Details */}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold text-[#0F1D3A]">Como você atende</Label>
                  <Select
                    value={modality}
                    onValueChange={(v) => setModality(v as DirectoryModality)}
                  >
                    <SelectTrigger className="h-10 w-full rounded-xl">
                      <div className="flex min-w-0 items-center gap-2">
                        <Video className="h-3.5 w-3.5 shrink-0 text-[#005EFF]" />
                        <SelectValue />
                      </div>
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="ONLINE">Online (Todo o Brasil)</SelectItem>
                      <SelectItem value="PRESENCIAL">Presencial</SelectItem>
                      <SelectItem value="AMBOS">Online e Presencial</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold text-[#0F1D3A]">Abordagem clínica</Label>
                  <Select
                    value={approach}
                    onValueChange={setApproach}
                  >
                    <SelectTrigger className="h-10 w-full rounded-xl">
                      <div className="flex min-w-0 items-center gap-2">
                        <Sparkles className="h-3.5 w-3.5 shrink-0 text-[#005EFF]" />
                        <SelectValue placeholder="Escolha sua abordagem" />
                      </div>
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="NONE">Prefiro não informar</SelectItem>
                      {DIRECTORY_APPROACHES.map((item) => (
                        <SelectItem
                          key={item}
                          value={item}
                        >
                          {item}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <Label
                    htmlFor="city"
                    className="text-xs font-semibold text-[#0F1D3A]"
                  >
                    Cidade
                  </Label>
                  <Input
                    id="city"
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    placeholder="Ex: São Paulo, Belo Horizonte, Salvador"
                    className="h-10 rounded-xl"
                    maxLength={60}
                  />
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold text-[#0F1D3A]">Estado</Label>
                  <Select
                    value={state}
                    onValueChange={setState}
                  >
                    <SelectTrigger className="h-10 w-full rounded-xl">
                      <div className="flex min-w-0 items-center gap-2">
                        <MapPin className="h-3.5 w-3.5 shrink-0 text-[#005EFF]" />
                        <SelectValue placeholder="Escolha o estado" />
                      </div>
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="NONE">Prefiro não informar</SelectItem>
                      {BRAZIL_UF_LIST.map((uf) => (
                        <SelectItem
                          key={uf}
                          value={uf}
                        >
                          {uf}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              {/* Specialties */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <Label className="text-xs font-semibold text-[#0F1D3A]">Temas e demandas que você atende ({specialties.length}/6)</Label>
                  <span className="text-xs text-[#51607A]">Toque para agendar</span>
                </div>
                <div className="flex flex-wrap gap-2">
                  {DIRECTORY_SPECIALTIES.map((spec) => {
                    const active = specialties.includes(spec);
                    return (
                      <button
                        key={spec}
                        type="button"
                        onClick={() => toggleSpecialty(spec)}
                        className={`cursor-pointer rounded-full border px-3 py-1.5 text-xs font-medium transition-colors ${
                          active
                            ? "border-[#005EFF] bg-[#005EFF] text-white"
                            : "border-[#DFE6F2] bg-white text-[#51607A] hover:border-[#005EFF]/40 hover:text-[#0F1D3A]"
                        }`}
                      >
                        {spec}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex items-center justify-end border-t border-[#DFE6F2] pt-4">
                <Button
                  type="submit"
                  disabled={saving}
                  className="h-10 w-full rounded-xl bg-[#005EFF] px-6 font-semibold text-white hover:bg-[#004AD4] sm:w-auto"
                >
                  {saving ? (
                    <>
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      Salvando...
                    </>
                  ) : (
                    "Salvar alterações"
                  )}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>

        {/* Shareable Links (Always Free) */}
        <Card className="rounded-2xl border-[#DFE6F2] shadow-xs lg:col-span-5">
          <CardHeader className="pb-4">
            <CardTitle className="text-lg font-bold text-[#0F1D3A]">Compartilhe sua agenda</CardTitle>
            <CardDescription className="text-[#51607A]">
              Envie seu link direto no Instagram ou WhatsApp. Pacientes que agendarem por aqui têm{" "}
              <strong className="text-[#0F766E]">0% de taxa</strong>.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {bioLink && referralLink ? (
              <>
                {/* Social / Bio Card */}
                <div className="space-y-3 rounded-2xl border border-[#DFE6F2] bg-[#F5F8FD]/70 p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#EBF3FF] text-[#005EFF]">
                        <Instagram className="h-4 w-4" />
                      </span>
                      <div>
                        <p className="text-sm font-semibold text-[#0F1D3A]">Para Instagram e redes sociais</p>
                        <p className="text-xs text-[#51607A]">Ideal para colocar na bio ou no cartão de visitas</p>
                      </div>
                    </div>
                    <Badge
                      variant="outline"
                      className="shrink-0 rounded-full border-[#0D9488]/30 bg-[#ECFDFB] text-[11px] font-medium text-[#0F766E]"
                    >
                      Gratuito
                    </Badge>
                  </div>

                  <div className="flex flex-wrap gap-2 pt-1">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => handleCopy("bio", bioLink, "Link para redes sociais")}
                      className="h-9 flex-1 gap-1.5 rounded-xl bg-white text-xs font-semibold"
                    >
                      {copiedKey === "bio" ? <Check className="h-3.5 w-3.5 text-[#0D9488]" /> : <Copy className="h-3.5 w-3.5 text-[#005EFF]" />}
                      {copiedKey === "bio" ? "Link copiado" : "Copiar link"}
                    </Button>
                    <Button
                      asChild
                      type="button"
                      size="sm"
                      variant="ghost"
                      className="h-9 gap-1.5 rounded-xl text-xs font-medium text-[#51607A] hover:text-[#0F1D3A]"
                    >
                      <Link
                        href={bioLink}
                        target="_blank"
                      >
                        Visualizar
                        <ExternalLink className="h-3.5 w-3.5" />
                      </Link>
                    </Button>
                  </div>
                </div>

                {/* Referral / Word of mouth Card */}
                <div className="space-y-3 rounded-2xl border border-[#DFE6F2] bg-[#F5F8FD]/70 p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#ECFDFB] text-[#0D9488]">
                        <HeartHandshake className="h-4 w-4" />
                      </span>
                      <div>
                        <p className="text-sm font-semibold text-[#0F1D3A]">Para indicações de pacientes</p>
                        <p className="text-xs text-[#51607A]">Mensagem pronta para enviar no WhatsApp</p>
                      </div>
                    </div>
                    <Badge
                      variant="outline"
                      className="shrink-0 rounded-full border-[#0D9488]/30 bg-[#ECFDFB] text-[11px] font-medium text-[#0F766E]"
                    >
                      Gratuito
                    </Badge>
                  </div>

                  <div className="flex flex-wrap gap-2 pt-1">
                    {whatsappReferralShareUrl && (
                      <Button
                        asChild
                        type="button"
                        size="sm"
                        className="h-9 flex-1 gap-1.5 rounded-xl bg-[#0D9488] text-xs font-semibold text-white hover:bg-[#0F766E]"
                      >
                        <a
                          href={whatsappReferralShareUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          <Share2 className="h-3.5 w-3.5" />
                          Enviar no WhatsApp
                        </a>
                      </Button>
                    )}
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => handleCopy("ref", referralLink, "Link de indicação")}
                      className="h-9 gap-1.5 rounded-xl bg-white text-xs font-semibold"
                    >
                      {copiedKey === "ref" ? <Check className="h-3.5 w-3.5 text-[#0D9488]" /> : <Copy className="h-3.5 w-3.5 text-[#0D9488]" />}
                      {copiedKey === "ref" ? "Copiado" : "Copiar"}
                    </Button>
                  </div>
                </div>
              </>
            ) : (
              <div className="space-y-3 rounded-2xl border border-dashed border-[#D6D3E3] bg-[#F5F8FD]/50 p-6 text-center">
                <p className="text-sm font-semibold text-[#0F1D3A]">Sua agenda online ainda não está ativa</p>
                <p className="text-xs leading-relaxed text-[#51607A]">
                  Ative seu link de agendamento para compartilhar seus horários no Instagram e no WhatsApp.
                </p>
                <Button
                  asChild
                  size="sm"
                  variant="outline"
                  className="rounded-xl border-[#005EFF]/30 text-[#005EFF] hover:bg-[#EBF3FF]"
                >
                  <Link href="/fiscal">Criar meu link de agenda</Link>
                </Button>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Transparent New Patients Ledger */}
      <Card className="rounded-2xl border-[#DFE6F2] shadow-xs">
        <CardHeader className="pb-4">
          <CardTitle className="text-lg font-bold text-[#0F1D3A]">Novos pacientes vindos da Vitrine</CardTitle>
          <CardDescription className="text-[#51607A]">
            Acompanhe com transparência: a taxa de {initialData.commissionPercent}% só entra na conta depois que você agendar a 1ª consulta como paga.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {initialData.leads.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[#D6D3E3] bg-[#F5F8FD]/50 p-8 text-center">
              <div className="mx-auto mb-3 flex h-10 w-10 items-center justify-center rounded-2xl bg-[#EBF3FF] text-[#005EFF]">
                <Users className="h-5 w-5" />
              </div>
              <p className="text-sm font-semibold text-[#0F1D3A]">Nenhum paciente novo por aqui ainda</p>
              <p className="mx-auto mt-1 max-w-md text-xs leading-relaxed text-[#51607A]">
                Assim que seu perfil estiver ativo na Vitrine de Psicólogos, os novos agendamentos aparecerão aqui automaticamente.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-[#DFE6F2] text-xs font-semibold text-[#51607A]">
                    <th className="py-2.5 pr-4">Paciente</th>
                    <th className="py-2.5 pr-4">Data da 1ª consulta</th>
                    <th className="py-2.5 pr-4">Valor da consulta</th>
                    <th className="py-2.5 pr-4">Taxa ({initialData.commissionPercent}%)</th>
                    <th className="py-2.5">Situação</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EBF0F8]">
                  {initialData.leads.map((lead) => (
                    <tr key={lead.id}>
                      <td className="discreet-blur py-3 pr-4 font-medium text-[#0F1D3A]">{lead.patientName}</td>
                      <td className="py-3 pr-4 text-[#51607A]">{lead.appointmentDateFormatted}</td>
                      <td className="discreet-blur py-3 pr-4 font-medium text-[#0F1D3A]">{formatBRL(lead.sessionPriceCents)}</td>
                      <td className="discreet-blur py-3 pr-4 font-semibold text-[#005EFF]">{formatBRL(lead.commissionCents)}</td>
                      <td className="py-3">
                        <Badge
                          variant={lead.status === "COMPLETED" || lead.status === "PAID" ? "default" : "secondary"}
                          className="rounded-full text-[11px]"
                        >
                          {formatLeadStatusLabel(lead.status)}
                        </Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
