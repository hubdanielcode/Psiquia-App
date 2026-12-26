"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowRight, ExternalLink, Eye, Globe, Megaphone, Percent, ShieldCheck, TrendingUp, Users } from "lucide-react";
import { toast } from "sonner";
import { updateDirectoryProfileAction, type MarketingDashboardDTO } from "@/actions/directory";
import {
  createStripeConnectOnboardingAction,
  openStripeConnectDashboardAction,
  syncStripeConnectStatusAction,
} from "@/actions/connect";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { formatBRL } from "@/modules/assistant/domain/assistant-utils";
import { canPublishToDirectory, type CrpVerificationStatus } from "@/modules/directory/domain/crp-validation";
import type { DirectoryModality } from "@/modules/directory/domain/directory-utils";
import { getMarketplacePayoutPercent } from "@/modules/billing/domain/stripe-connect-utils";
import { CrpVerificationCard } from "@/components/marketing/crp-verification-card";
import { StripeConnectPayoutCard } from "@/components/marketing/stripe-connect-payout-card";
import { DirectoryProfileFormCard } from "@/components/marketing/directory-profile-form-card";
import { ShareLinksCard } from "@/components/marketing/share-links-card";
import { VitrineLeadsLedgerCard } from "@/components/marketing/vitrine-leads-ledger-card";

interface MarketingDashboardClientProps {
  initialData: MarketingDashboardDTO;
  connectNotice?: string | null;
}

export function MarketingDashboardClient({ initialData, connectNotice = null }: MarketingDashboardClientProps) {
  const [directoryListed, setDirectoryListed] = React.useState(initialData.directoryListed);
  const [commissionOptIn, setCommissionOptIn] = React.useState(initialData.commissionOptIn);
  const [vitrineTermsAccepted, setVitrineTermsAccepted] = React.useState(
    Boolean(initialData.hasAcceptedLatestVitrineTerms),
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
    initialData.crpVerificationStatus,
  );
  const [crpRejectionReason, setCrpRejectionReason] = React.useState<string | null>(
    initialData.crpRejectionReason,
  );

  const publishEligibility = canPublishToDirectory({
    bookingEnabled: initialData.bookingEnabled,
    bookingSlug: initialData.bookingSlug,
    crpCode: initialData.crpCode !== null || hasCrpDocument ? crpCode : null,
    hasCrpDocument,
    crpVerificationStatus,
  });
  const commissionPercent = initialData.commissionPercent;
  const payoutPercent = getMarketplacePayoutPercent(commissionPercent);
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
      toast.error(
        `Leia e marque o Termo de Aceitação da Vitrine (incluindo a comissão de ${commissionPercent}% na 1ª consulta) para publicar seu perfil.`,
      );
      return;
    }

    setSaving(true);
    try {
      const res = await updateDirectoryProfileAction({
        directoryListed,
        commissionOptIn: directoryListed ? true : commissionOptIn,
        commissionTermsAccepted: vitrineTermsAccepted,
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

      <CrpVerificationCard
        crpCode={crpCode}
        onCrpCodeChange={setCrpCode}
        hasCrpDocument={hasCrpDocument}
        crpDocumentName={crpDocumentName}
        crpVerificationStatus={crpVerificationStatus}
        crpRejectionReason={crpRejectionReason}
        onSubmitted={(data) => {
          setCrpCode(data.crpCode);
          setHasCrpDocument(true);
          setCrpDocumentName(data.crpDocumentName);
          setCrpVerificationStatus(data.crpVerificationStatus);
          setCrpRejectionReason(null);
          setDirectoryListed(false);
        }}
      />

      <StripeConnectPayoutCard
        payoutPercent={payoutPercent}
        commissionPercent={commissionPercent}
        connectReady={connectReady}
        connectOnboardingComplete={connectOnboardingComplete}
        connectAccountId={connectAccountId}
        stripeConfigured={initialData.stripeConfigured}
        connectingStripe={connectingStripe}
        openingConnectDashboard={openingConnectDashboard}
        syncingConnect={syncingConnect}
        onStartOnboarding={handleStartConnectOnboarding}
        onOpenDashboard={handleOpenConnectDashboard}
        onSyncStatus={() => void handleSyncConnectStatus(false)}
      />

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
        <DirectoryProfileFormCard
          directoryListed={directoryListed}
          onDirectoryListedChange={setDirectoryListed}
          vitrineTermsAccepted={vitrineTermsAccepted}
          onVitrineTermsAcceptedChange={setVitrineTermsAccepted}
          acceptingNewPatients={acceptingNewPatients}
          onAcceptingNewPatientsChange={setAcceptingNewPatients}
          commissionOptIn={commissionOptIn}
          onCommissionOptInChange={setCommissionOptIn}
          canPublish={canPublish}
          publishReason={publishEligibility.allowed ? undefined : publishEligibility.reason}
          commissionPercent={commissionPercent}
          payoutPercent={payoutPercent}
          modality={modality}
          onModalityChange={setModality}
          approach={approach}
          onApproachChange={setApproach}
          city={city}
          onCityChange={setCity}
          state={state}
          onStateChange={setState}
          specialties={specialties}
          onToggleSpecialty={toggleSpecialty}
          saving={saving}
          onSubmit={handleSave}
        />

        <ShareLinksCard
          bioLink={bioLink}
          referralLink={referralLink}
          whatsappReferralShareUrl={whatsappReferralShareUrl}
          copiedKey={copiedKey}
          onCopy={handleCopy}
        />
      </div>

      <VitrineLeadsLedgerCard
        commissionPercent={initialData.commissionPercent}
        leads={initialData.leads}
      />
    </div>
  );
}
