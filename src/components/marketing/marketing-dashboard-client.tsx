"use client";

import * as React from "react";
import Link from "next/link";
import {
  ArrowRight,
  Check,
  Copy,
  ExternalLink,
  Eye,
  Globe,
  HeartHandshake,
  Instagram,
  Loader2,
  MapPin,
  Megaphone,
  Percent,
  Share2,
  ShieldCheck,
  Sparkles,
  TrendingUp,
  Users,
  Video,
} from "lucide-react";
import { toast } from "sonner";
import { updateDirectoryProfileAction, type MarketingDashboardDTO } from "@/actions/directory";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { formatBRL } from "@/lib/assistant-utils";
import {
  BRAZIL_UF_LIST,
  DIRECTORY_APPROACHES,
  DIRECTORY_SPECIALTIES,
  formatLeadStatusLabel,
  type DirectoryModality,
} from "@/lib/directory-utils";

interface MarketingDashboardClientProps {
  initialData: MarketingDashboardDTO;
}

export function MarketingDashboardClient({ initialData }: MarketingDashboardClientProps) {
  const [directoryListed, setDirectoryListed] = React.useState(initialData.directoryListed);
  const [commissionOptIn, setCommissionOptIn] = React.useState(initialData.commissionOptIn);
  const [acceptingNewPatients, setAcceptingNewPatients] = React.useState(initialData.acceptingNewPatients);
  const [specialties, setSpecialties] = React.useState<string[]>(initialData.specialties);
  const [approach, setApproach] = React.useState(initialData.approach || "NONE");
  const [modality, setModality] = React.useState<DirectoryModality>(initialData.modality);
  const [city, setCity] = React.useState(initialData.city);
  const [state, setState] = React.useState(initialData.state || "NONE");
  const [saving, setSaving] = React.useState(false);
  const [copiedKey, setCopiedKey] = React.useState<string | null>(null);

  const canPublish = initialData.bookingEnabled && Boolean(initialData.bookingSlug);
  const bioLink = initialData.bookingSlug
    ? `${initialData.appBaseUrl}/agendar/${initialData.bookingSlug}?src=direct`
    : null;
  const referralLink = initialData.bookingSlug
    ? `${initialData.appBaseUrl}/agendar/${initialData.bookingSlug}?src=referral`
    : null;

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
    setSaving(true);
    try {
      const res = await updateDirectoryProfileAction({
        directoryListed,
        commissionOptIn,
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
            <Badge className="rounded-full bg-[#F3E8FA] text-[#7A00AA] hover:bg-[#F3E8FA]">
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
          <h1 className="text-2xl font-bold tracking-tight text-[#1E1B29] sm:text-3xl">
            Divulgar meu consultório
          </h1>
          <p className="text-sm leading-relaxed text-[#5B566E]">
            Apareça para pessoas buscando psicoterapia na{" "}
            <Link
              href="/psicologos"
              className="font-semibold text-[#7A00AA] hover:underline"
            >
              Vitrine de Psicólogos do Marcaí
            </Link>
            . Sem custo fixo: você só contribui com{" "}
            <strong className="text-[#1E1B29]">{initialData.commissionPercent}% na 1ª consulta paga</strong>{" "}
            de novos pacientes que encontrarem você por lá.
          </p>
        </div>

        <Button
          asChild
          variant="outline"
          className="gap-2 rounded-xl border-[#E4E2EE] bg-white text-[#1E1B29] hover:border-[#7A00AA]/40 hover:bg-[#F3E8FA]/40"
        >
          <Link
            href="/psicologos"
            target="_blank"
          >
            <Globe className="h-4 w-4 text-[#7A00AA]" />
            Ver Vitrine de Psicólogos
            <ExternalLink className="h-3.5 w-3.5 text-[#5B566E]" />
          </Link>
        </Button>
      </div>

      {/* Friendly prerequisite banner if online booking is not active yet */}
      {!canPublish && (
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#7A00AA]/20 bg-[#F3E8FA]/60 p-5">
          <div className="max-w-2xl space-y-1">
            <p className="text-sm font-bold text-[#1E1B29]">
              Falta só um passo para aparecer na busca de psicólogos
            </p>
            <p className="text-xs leading-relaxed text-[#5B566E]">
              Ative sua página de agendamento online e informe seu CRP e o valor da sua consulta. Assim os
              novos pacientes conseguem ver seus horários livres e marcar diretamente com você.
            </p>
          </div>
          <Button
            asChild
            size="sm"
            className="gap-1.5 rounded-xl bg-[#7A00AA] px-4 text-white hover:bg-[#65008E]"
          >
            <Link href="/fiscal">
              Ativar minha agenda online
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </Button>
        </div>
      )}

      {/* KPI Summary Strip */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="rounded-2xl border-[#E4E2EE] shadow-xs">
          <CardContent className="p-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-[#5B566E]">Visitas na sua agenda</span>
              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#F3E8FA] text-[#7A00AA]">
                <Eye className="h-4 w-4" />
              </span>
            </div>
            <p className="mt-2.5 text-2xl font-bold tracking-tight text-[#1E1B29]">
              {initialData.profileViews}
            </p>
            <p className="mt-1 text-xs text-[#5B566E]">Pessoas que abriram seu link</p>
          </CardContent>
        </Card>

        <Card className="rounded-2xl border-[#E4E2EE] shadow-xs">
          <CardContent className="p-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-[#5B566E]">Novos pacientes</span>
              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#F3E8FA] text-[#7A00AA]">
                <Users className="h-4 w-4" />
              </span>
            </div>
            <p className="mt-2.5 text-2xl font-bold tracking-tight text-[#1E1B29]">
              {initialData.summary.totalLeads}
            </p>
            <p className="mt-1 text-xs text-[#5B566E]">
              {initialData.summary.completedCount} realizadas • {initialData.summary.bookedCount} agendadas
            </p>
          </CardContent>
        </Card>

        <Card className="rounded-2xl border-[#E4E2EE] shadow-xs">
          <CardContent className="p-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-[#5B566E]">Faturamento inicial</span>
              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#ECFDFB] text-[#0D9488]">
                <TrendingUp className="h-4 w-4" />
              </span>
            </div>
            <p className="mt-2.5 text-2xl font-bold tracking-tight text-[#0D9488]">
              {formatBRL(initialData.summary.totalRevenueCents)}
            </p>
            <p className="mt-1 text-xs text-[#5B566E]">1ªs consultas confirmadas e pagas</p>
          </CardContent>
        </Card>

        <Card className="rounded-2xl border-[#E4E2EE] shadow-xs">
          <CardContent className="p-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-[#5B566E]">
                Taxa em aberto ({initialData.commissionPercent}%)
              </span>
              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#EEEDF5] text-[#5B566E]">
                <Percent className="h-4 w-4" />
              </span>
            </div>
            <p className="mt-2.5 text-2xl font-bold tracking-tight text-[#1E1B29]">
              {formatBRL(initialData.summary.pendingCommissionCents)}
            </p>
            <p className="mt-1 text-xs text-[#5B566E]">Sem cobrança se faltar ou cancelar</p>
          </CardContent>
        </Card>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Public Profile Settings */}
        <Card className="rounded-2xl border-[#E4E2EE] shadow-xs lg:col-span-7">
          <CardHeader className="pb-4">
            <CardTitle className="text-lg font-bold text-[#1E1B29]">
              Seu perfil na busca de psicólogos
            </CardTitle>
            <CardDescription className="text-[#5B566E]">
              Defina como os pacientes encontram você quando procuram atendimento no Marcaí ou no Google.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form
              onSubmit={handleSave}
              className="space-y-6"
            >
              {/* Visibility switches */}
              <div className="divide-y divide-[#E4E2EE] rounded-2xl border border-[#E4E2EE] bg-[#F6F5FA]/70">
                <div className="flex items-center justify-between gap-4 p-4">
                  <div className="space-y-0.5">
                    <Label
                      htmlFor="directoryListed"
                      className="text-sm font-semibold text-[#1E1B29]"
                    >
                      Mostrar meu perfil na Vitrine de Psicólogos
                    </Label>
                    <p className="text-xs leading-relaxed text-[#5B566E]">
                      Exibe seu nome, CRP, especialidades e um botão para agendar direto nos seus horários
                      livres.
                    </p>
                  </div>
                  <Switch
                    id="directoryListed"
                    checked={directoryListed}
                    disabled={!canPublish}
                    onCheckedChange={setDirectoryListed}
                  />
                </div>

                <div className="flex items-center justify-between gap-4 p-4">
                  <div className="space-y-0.5">
                    <Label
                      htmlFor="acceptingNewPatients"
                      className="text-sm font-semibold text-[#1E1B29]"
                    >
                      Estou aceitando novos pacientes
                    </Label>
                    <p className="text-xs leading-relaxed text-[#5B566E]">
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
                      className="text-sm font-semibold text-[#1E1B29]"
                    >
                      Participar da indicação do Marcaí ({initialData.commissionPercent}% só na 1ª consulta)
                    </Label>
                    <p className="text-xs leading-relaxed text-[#5B566E]">
                      Pacientes seus ou vindos das suas redes sociais têm{" "}
                      <strong className="text-[#0F766E]">taxa zero</strong>. A contribuição de{" "}
                      {initialData.commissionPercent}% vale apenas para quem encontrar você pela busca do
                      Marcaí e concluir o pagamento da 1ª consulta.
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
                  <Label className="text-xs font-semibold text-[#1E1B29]">Como você atende</Label>
                  <Select
                    value={modality}
                    onValueChange={(v) => setModality(v as DirectoryModality)}
                  >
                    <SelectTrigger className="h-10 w-full rounded-xl">
                      <div className="flex min-w-0 items-center gap-2">
                        <Video className="h-3.5 w-3.5 shrink-0 text-[#7A00AA]" />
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
                  <Label className="text-xs font-semibold text-[#1E1B29]">Abordagem clínica</Label>
                  <Select
                    value={approach}
                    onValueChange={setApproach}
                  >
                    <SelectTrigger className="h-10 w-full rounded-xl">
                      <div className="flex min-w-0 items-center gap-2">
                        <Sparkles className="h-3.5 w-3.5 shrink-0 text-[#7A00AA]" />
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
                    className="text-xs font-semibold text-[#1E1B29]"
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
                  <Label className="text-xs font-semibold text-[#1E1B29]">Estado</Label>
                  <Select
                    value={state}
                    onValueChange={setState}
                  >
                    <SelectTrigger className="h-10 w-full rounded-xl">
                      <div className="flex min-w-0 items-center gap-2">
                        <MapPin className="h-3.5 w-3.5 shrink-0 text-[#7A00AA]" />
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
                  <Label className="text-xs font-semibold text-[#1E1B29]">
                    Temas e demandas que você atende ({specialties.length}/6)
                  </Label>
                  <span className="text-xs text-[#5B566E]">Toque para marcar</span>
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
                            ? "border-[#7A00AA] bg-[#7A00AA] text-white"
                            : "border-[#E4E2EE] bg-white text-[#5B566E] hover:border-[#7A00AA]/40 hover:text-[#1E1B29]"
                        }`}
                      >
                        {spec}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex items-center justify-end border-t border-[#E4E2EE] pt-4">
                <Button
                  type="submit"
                  disabled={saving}
                  className="h-10 w-full rounded-xl bg-[#7A00AA] px-6 font-semibold text-white hover:bg-[#65008E] sm:w-auto"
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
        <Card className="rounded-2xl border-[#E4E2EE] shadow-xs lg:col-span-5">
          <CardHeader className="pb-4">
            <CardTitle className="text-lg font-bold text-[#1E1B29]">
              Compartilhe sua agenda
            </CardTitle>
            <CardDescription className="text-[#5B566E]">
              Envie seu link direto no Instagram ou WhatsApp. Pacientes que agendarem por aqui têm{" "}
              <strong className="text-[#0F766E]">0% de taxa</strong>.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {bioLink && referralLink ? (
              <>
                {/* Social / Bio Card */}
                <div className="space-y-3 rounded-2xl border border-[#E4E2EE] bg-[#F6F5FA]/70 p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#F3E8FA] text-[#7A00AA]">
                        <Instagram className="h-4 w-4" />
                      </span>
                      <div>
                        <p className="text-sm font-semibold text-[#1E1B29]">
                          Para Instagram e redes sociais
                        </p>
                        <p className="text-xs text-[#5B566E]">
                          Ideal para colocar na bio ou no cartão de visitas
                        </p>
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
                      {copiedKey === "bio" ? (
                        <Check className="h-3.5 w-3.5 text-[#0D9488]" />
                      ) : (
                        <Copy className="h-3.5 w-3.5 text-[#7A00AA]" />
                      )}
                      {copiedKey === "bio" ? "Link copiado" : "Copiar link"}
                    </Button>
                    <Button
                      asChild
                      type="button"
                      size="sm"
                      variant="ghost"
                      className="h-9 gap-1.5 rounded-xl text-xs font-medium text-[#5B566E] hover:text-[#1E1B29]"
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
                <div className="space-y-3 rounded-2xl border border-[#E4E2EE] bg-[#F6F5FA]/70 p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#ECFDFB] text-[#0D9488]">
                        <HeartHandshake className="h-4 w-4" />
                      </span>
                      <div>
                        <p className="text-sm font-semibold text-[#1E1B29]">
                          Para indicações de pacientes
                        </p>
                        <p className="text-xs text-[#5B566E]">
                          Mensagem pronta para enviar no WhatsApp
                        </p>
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
                        className="h-9 flex-1 gap-1.5 rounded-xl bg-[#7A00AA] text-xs font-semibold text-white hover:bg-[#65008E]"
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
                      {copiedKey === "ref" ? (
                        <Check className="h-3.5 w-3.5 text-[#0D9488]" />
                      ) : (
                        <Copy className="h-3.5 w-3.5 text-[#7A00AA]" />
                      )}
                      {copiedKey === "ref" ? "Copiado" : "Copiar"}
                    </Button>
                  </div>
                </div>
              </>
            ) : (
              <div className="space-y-3 rounded-2xl border border-dashed border-[#D6D3E3] bg-[#F6F5FA]/50 p-6 text-center">
                <p className="text-sm font-semibold text-[#1E1B29]">
                  Sua agenda online ainda não está ativa
                </p>
                <p className="text-xs leading-relaxed text-[#5B566E]">
                  Ative seu link de agendamento para compartilhar seus horários no Instagram e no WhatsApp.
                </p>
                <Button
                  asChild
                  size="sm"
                  variant="outline"
                  className="rounded-xl border-[#7A00AA]/30 text-[#7A00AA] hover:bg-[#F3E8FA]"
                >
                  <Link href="/fiscal">Criar meu link de agenda</Link>
                </Button>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Transparent New Patients Ledger */}
      <Card className="rounded-2xl border-[#E4E2EE] shadow-xs">
        <CardHeader className="pb-4">
          <CardTitle className="text-lg font-bold text-[#1E1B29]">
            Novos pacientes vindos da Vitrine
          </CardTitle>
          <CardDescription className="text-[#5B566E]">
            Acompanhe com transparência: a taxa de {initialData.commissionPercent}% só entra na conta depois
            que você marcar a 1ª consulta como paga.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {initialData.leads.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[#D6D3E3] bg-[#F6F5FA]/50 p-8 text-center">
              <div className="mx-auto mb-3 flex h-10 w-10 items-center justify-center rounded-2xl bg-[#F3E8FA] text-[#7A00AA]">
                <Users className="h-5 w-5" />
              </div>
              <p className="text-sm font-semibold text-[#1E1B29]">
                Nenhum paciente novo por aqui ainda
              </p>
              <p className="mx-auto mt-1 max-w-md text-xs leading-relaxed text-[#5B566E]">
                Assim que seu perfil estiver ativo na Vitrine de Psicólogos, os novos agendamentos aparecerão
                aqui automaticamente.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-[#E4E2EE] text-xs font-semibold text-[#5B566E]">
                    <th className="py-2.5 pr-4">Paciente</th>
                    <th className="py-2.5 pr-4">Data da 1ª consulta</th>
                    <th className="py-2.5 pr-4">Valor da consulta</th>
                    <th className="py-2.5 pr-4">Taxa ({initialData.commissionPercent}%)</th>
                    <th className="py-2.5">Situação</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F0EEF7]">
                  {initialData.leads.map((lead) => (
                    <tr key={lead.id}>
                      <td className="py-3 pr-4 font-medium text-[#1E1B29]">{lead.patientName}</td>
                      <td className="py-3 pr-4 text-[#5B566E]">{lead.appointmentDateFormatted}</td>
                      <td className="py-3 pr-4 font-medium text-[#1E1B29]">
                        {formatBRL(lead.sessionPriceCents)}
                      </td>
                      <td className="py-3 pr-4 font-semibold text-[#7A00AA]">
                        {formatBRL(lead.commissionCents)}
                      </td>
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
