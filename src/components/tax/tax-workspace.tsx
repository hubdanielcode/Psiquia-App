"use client";

import * as React from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Check,
  Copy,
  Crown,
  Download,
  ExternalLink,
  FileJson,
  FileSpreadsheet,
  FileText,
  Globe,
  Loader2,
  Lock,
  QrCode,
  ShieldCheck,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { CityCombobox } from "@/components/ui/city-combobox";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { updateBookingAndFiscalProfileAction, type BookingAndFiscalProfileDTO } from "@/actions/booking";
import type { FiscalPageDataDTO } from "@/actions/tax";
import { formatBRL, formatCentsForInput, parseBRLInputToCents } from "@/modules/assistant/domain/assistant-utils";
import { formatCPF, isValidCPF } from "@/modules/clinical/domain/clinic-utils";
import { isValidProfessionalRegistry, isValidSpecialtyTitle } from "@/shared/validation/masks-and-regex";
import { masks } from "@/shared/validation/masks";
import { buildReceitaSaudeCsv } from "@/modules/tax/application/tax-utils";
import { formatDateDDMMYY, formatHourUTC3, getUTC3Parts } from "@/shared/datetime/date-utils";
import { getFriendlyErrorMessage } from "@/shared/errors/friendly-errors";
import {
  getPixKeyConfirmationPreview,
  isValidPixKey,
  type PixKeyConfirmationPreview,
} from "@/modules/billing/domain/pix-brcode";

interface FiscalWorkspaceProps {
  data: FiscalPageDataDTO;
}

export function FiscalWorkspace({ data }: FiscalWorkspaceProps) {
  const [profile, setProfile] = React.useState<BookingAndFiscalProfileDTO>(data.profile);
  const [bookingEnabled, setBookingEnabled] = React.useState(data.profile.bookingEnabled);
  const [bookingSlug, setBookingSlug] = React.useState(data.profile.bookingSlug ?? "");
  const [clinicName, setClinicName] = React.useState(data.profile.clinicName ?? data.userName);
  const [professionalTitle, setProfessionalTitle] = React.useState(data.profile.professionalTitle ?? "");
  const [professionalRegistry, setProfessionalRegistry] = React.useState(data.profile.professionalRegistry ?? "");
  const [professionalCpf, setProfessionalCpf] = React.useState(data.profile.professionalCpf ? formatCPF(data.profile.professionalCpf) : "");
  const [bookingPriceInput, setBookingPriceInput] = React.useState(masks.sessionPrice(formatCentsForInput(data.profile.defaultBookingPriceCents)));
  const [bookingDescription, setBookingDescription] = React.useState(data.profile.bookingDescription ?? "");
  const [pixKey, setPixKey] = React.useState(data.profile.pixKey ?? "");
  const [pixReceiverName, setPixReceiverName] = React.useState(data.profile.pixReceiverName ?? data.profile.clinicName ?? data.userName);
  const [pixCity, setPixCity] = React.useState(data.profile.pixCity ?? "");
  const [pendingPixConfirmation, setPendingPixConfirmation] = React.useState<PixKeyConfirmationPreview | null>(null);
  const [pixKeyError, setPixKeyError] = React.useState<string | null>(null);
  const pixKeyInputRef = React.useRef<HTMLInputElement | null>(null);
  const [saving, setSaving] = React.useState(false);
  const [copiedLink, setCopiedLink] = React.useState(false);

  // Month filter (YYYY-MM in UTC-3 or "all")
  const [selectedMonth, setSelectedMonth] = React.useState<string>("all");

  const availableMonths = React.useMemo(() => {
    const set = new Set<string>();
    for (const item of data.paidAppointments) {
      const p = getUTC3Parts(new Date(item.sessionDate));
      set.add(`${p.year}-${String(p.monthIndex + 1).padStart(2, "0")}`);
    }
    return Array.from(set).sort().reverse();
  }, [data.paidAppointments]);

  const filteredPaid = React.useMemo(() => {
    if (selectedMonth === "all") return data.paidAppointments;
    return data.paidAppointments.filter((item) => {
      const p = getUTC3Parts(new Date(item.sessionDate));
      return `${p.year}-${String(p.monthIndex + 1).padStart(2, "0")}` === selectedMonth;
    });
  }, [data.paidAppointments, selectedMonth]);

  const totalFilteredCents = React.useMemo(
    () => filteredPaid.reduce((acc, item) => acc + (item.priceCents && item.priceCents > 0 ? item.priceCents : 0), 0),
    [filteredPaid],
  );

  const publicUrl = React.useMemo(() => {
    if (!profile.bookingSlug) return null;
    if (typeof window !== "undefined") {
      return `${window.location.origin}/agendar/${profile.bookingSlug}`;
    }
    return `/agendar/${profile.bookingSlug}`;
  }, [profile.bookingSlug]);

  const executeSaveProfile = async (parsedPriceCents: number | null) => {
    setSaving(true);
    try {
      const res = await updateBookingAndFiscalProfileAction({
        bookingEnabled,
        bookingSlug: bookingSlug.trim() || null,
        clinicName: clinicName.trim() || null,
        professionalTitle: professionalTitle.trim() || null,
        professionalRegistry: professionalRegistry.trim() || null,
        professionalCpf: professionalCpf.trim() || null,
        defaultBookingPriceCents: parsedPriceCents,
        bookingDescription: bookingDescription.trim() || null,
        pixKey: pixKey.trim() || null,
        pixReceiverName: pixReceiverName.trim() || null,
        pixCity: pixCity.trim() || null,
      });

      if (!res.success || !res.data) {
        if (res.fieldErrors?.pixKey?.[0]) {
          setPixKeyError(res.fieldErrors.pixKey[0]);
        }
        toast.error(res.message);
        return;
      }

      toast.success(res.message);
      setProfile(res.data);
      setBookingSlug(res.data.bookingSlug ?? "");
      setBookingEnabled(res.data.bookingEnabled);
      setPixKey(res.data.pixKey ?? "");
      setPixReceiverName(res.data.pixReceiverName ?? res.data.clinicName ?? data.userName);
      setPixCity(res.data.pixCity ?? "");
      setPendingPixConfirmation(null);
      setPixKeyError(null);
    } catch (error) {
      toast.error(getFriendlyErrorMessage(error, "Não foi possível salvar agora."));
    } finally {
      setSaving(false);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsedPrice = parseBRLInputToCents(bookingPriceInput);
    if (!parsedPrice.valid) {
      toast.error("Informe um valor de consulta válido em reais (ex: 200,00).");
      return;
    }
    if (professionalTitle.trim().length > 0 && !isValidSpecialtyTitle(professionalTitle)) {
      toast.error("Especialidade inválida (use apenas letras, sem números ou símbolos).");
      return;
    }
    if (professionalRegistry.trim().length > 0 && !isValidProfessionalRegistry(professionalRegistry)) {
      toast.error("Registro CRP inválido (ex.: CRP 06/123456).");
      return;
    }
    if (professionalCpf.trim().length > 0 && !isValidCPF(professionalCpf)) {
      toast.error("CPF do profissional inválido. Confira os 11 dígitos.");
      return;
    }
    if (pixKey.trim().length > 0 && !isValidPixKey(pixKey)) {
      const msg = "Informe uma chave Pix válida (CPF, CNPJ, e-mail, telefone +55... ou chave aleatória).";
      setPixKeyError(msg);
      setPendingPixConfirmation(null);
      toast.error(msg);
      return;
    }

    setPixKeyError(null);
    const confirmation = getPixKeyConfirmationPreview(pixKey, profile.pixKey);
    if (confirmation) {
      setPendingPixConfirmation(confirmation);
      return;
    }

    await executeSaveProfile(parsedPrice.cents);
  };

  const handlePixKeyChange = (value: string) => {
    setPixKey(value);
    if (pendingPixConfirmation) setPendingPixConfirmation(null);
    if (pixKeyError) setPixKeyError(null);
  };

  const handleConfirmPixAndSave = async () => {
    const parsedPrice = parseBRLInputToCents(bookingPriceInput);
    if (!parsedPrice.valid) {
      toast.error("Informe um valor de consulta válido em reais (ex: 200,00).");
      return;
    }
    await executeSaveProfile(parsedPrice.cents);
  };

  const handleCopyBookingLink = async () => {
    if (!publicUrl) return;
    try {
      await navigator.clipboard.writeText(publicUrl);
      setCopiedLink(true);
      toast.success("Link público copiado!");
      setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      toast.error("Não foi possível copiar o link.");
    }
  };

  const handleExportReceitaSaudeCsv = () => {
    const priced = filteredPaid.filter((item) => typeof item.priceCents === "number" && item.priceCents > 0);
    if (priced.length === 0) {
      toast.error("Nenhuma sessão paga com valor informado para exportar.");
      return;
    }

    const csv = buildReceitaSaudeCsv(
      priced.map((item) => ({
        appointmentId: item.id,
        receiptNumber: item.receiptNumber,
        sessionDate: new Date(item.sessionDate),
        paymentDate: new Date(item.paymentDate),
        patientName: item.patientName,
        patientCpf: item.patientCpf,
        priceCents: item.priceCents!,
      })),
      {
        name: profile.clinicName || data.userName,
        registry: profile.professionalRegistry,
        cpf: profile.professionalCpf,
      },
    );

    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `receita-saude-psiquia-${selectedMonth === "all" ? "geral" : selectedMonth}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success(`CSV exportado (${priced.length} ${priced.length === 1 ? "lançamento" : "lançamentos"}).`);
  };

  return (
    <div className="mx-auto max-w-6xl space-y-8 px-4 py-8 sm:px-6 lg:px-8">
      {/* Header */}
      <div>
        <Link
          href="/painel"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-[#005EFF] hover:underline"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Voltar para a Agenda
        </Link>
        <div className="mt-2 flex flex-wrap items-center gap-2.5">
          <h1 className="text-2xl font-semibold tracking-tight text-[#0F1D3A] sm:text-3xl">Agenda Online e Recibos</h1>
          <Badge
            variant="purpleSoft"
            className="gap-1 font-medium"
          >
            <Crown className="h-3 w-3" />
            Psiquia Pro
          </Badge>
        </div>
        <p className="mt-1 text-sm text-[#51607A]">
          Publique sua página de agendamento para colocar na bio do Instagram ou WhatsApp e gere recibos em PDF e planilhas prontas para o Receita Saúde.
        </p>
      </div>

      {!data.isPro ? (
        <div className="rounded-2xl border border-[#005EFF]/25 bg-[#F5F8FD] p-8 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#005EFF] text-[#FFFFFF] shadow-xs">
            <Lock className="h-5 w-5" />
          </div>
          <h2 className="mt-4 text-xl font-semibold text-[#0F1D3A]">Recursos exclusivos do Psiquia Pro</h2>
          <p className="mx-auto mt-2 max-w-lg text-sm leading-relaxed text-[#51607A]">
            Assine o Psiquia Pro para ativar seu link exclusivo de agendamento online, emitir recibos em PDF com 1 clique, baixar planilhas prontas
            para o Receita Saúde e registrar evoluções no Prontuário Protegido.
          </p>
          <Button
            asChild
            size="lg"
            className="mt-6 rounded-xl font-semibold"
          >
            <Link href="/planos">
              Conhecer Psiquia Pro
              <ArrowRight className="h-4 w-4" />
            </Link>
          </Button>
        </div>
      ) : (
        <>
          {/* Section 1: Public Booking Link & Professional Fiscal Profile */}
          <form
            onSubmit={handleSaveProfile}
            className="grid grid-cols-1 gap-6 lg:grid-cols-2"
          >
            {/* Public Booking Card */}
            <div className="rounded-2xl border border-[#E5E5E5] bg-[#FFFFFF] p-6 space-y-4">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#005EFF]/10 text-[#005EFF]">
                    <Globe className="h-4 w-4" />
                  </div>
                  <div>
                    <h2 className="text-base font-extrabold text-[#282828]">Agendamento Online</h2>
                    <p className="text-xs text-[#282828]/60">Mostra apenas horários livres respeitando seus bloqueios.</p>
                  </div>
                </div>
                <Switch
                  checked={bookingEnabled}
                  onCheckedChange={setBookingEnabled}
                  aria-label="Ativar agendamento online"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="booking-slug">Seu link personalizado</Label>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-semibold text-[#282828]/55">/agendar/</span>
                  <Input
                    id="booking-slug"
                    value={bookingSlug}
                    onChange={(e) => setBookingSlug(masks.bookingSlug(e.target.value))}
                    placeholder="dra-camila-silva"
                    maxLength={50}
                  />
                </div>
              </div>

              {profile.bookingEnabled && publicUrl && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#005EFF]/25 bg-[#005EFF]/5 px-3.5 py-2.5">
                  <span className="truncate text-xs font-bold text-[#005EFF]">{publicUrl}</span>
                  <div className="flex items-center gap-1.5">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={handleCopyBookingLink}
                      className="h-7 rounded-lg text-xs"
                    >
                      {copiedLink ? <Check className="h-3 w-3 text-[#005EFF]" /> : <Copy className="h-3 w-3" />}
                      {copiedLink ? "Copiado" : "Copiar"}
                    </Button>
                    <Button
                      asChild
                      size="sm"
                      variant="outline"
                      className="h-7 rounded-lg text-xs"
                    >
                      <Link
                        href={`/agendar/${profile.bookingSlug}`}
                        target="_blank"
                      >
                        <ExternalLink className="h-3 w-3" />
                        Abrir
                      </Link>
                    </Button>
                  </div>
                </div>
              )}

              <div className="space-y-1.5">
                <Label htmlFor="booking-price">Valor exibido na página (opcional)</Label>
                <div className="relative">
                  <span className="pointer-events-none absolute left-3 top-2.5 text-xs font-bold text-[#282828]/50">R$</span>
                  <Input
                    id="booking-price"
                    inputMode="numeric"
                    value={bookingPriceInput}
                    onChange={(e) => setBookingPriceInput(masks.sessionPrice(e.target.value))}
                    placeholder="200,00"
                    maxLength={14}
                    className="discreet-blur pl-9 tabular-nums"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="booking-desc">Apresentação / instruções (opcional)</Label>
                <Input
                  id="booking-desc"
                  value={bookingDescription}
                  onChange={(e) => setBookingDescription(masks.bookingDescription(e.target.value))}
                  placeholder="Ex: Atendimento presencial e online. Duração de 50 minutos."
                  maxLength={400}
                />
              </div>
            </div>

            {/* Fiscal Profile Card */}
            <div className="flex flex-col justify-between rounded-2xl border border-[#E5E5E5] bg-[#FFFFFF] p-6 space-y-4">
              <div className="space-y-4">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#005EFF]/10 text-[#005EFF]">
                    <FileText className="h-4 w-4" />
                  </div>
                  <div>
                    <h2 className="text-base font-extrabold text-[#282828]">Dados Fiscais (Recibos & Receita Saúde)</h2>
                    <p className="text-xs text-[#282828]/60">Usados no cabeçalho dos seus recibos PDF e no CSV fiscal.</p>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="clinic-name">Nome profissional ou da clínica</Label>
                  <Input
                    id="clinic-name"
                    value={clinicName}
                    onChange={(e) => setClinicName(masks.clinicName(e.target.value))}
                    placeholder="Ex: Dra. Camila Silva"
                    maxLength={120}
                  />
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="prof-title">Especialidade</Label>
                    <Input
                      id="prof-title"
                      value={professionalTitle}
                      onChange={(e) => setProfessionalTitle(masks.professionalTitle(e.target.value))}
                      placeholder="Ex: Psicóloga Clínica"
                      maxLength={100}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="prof-reg">Registro (CRP)</Label>
                    <Input
                      id="prof-reg"
                      value={professionalRegistry}
                      onChange={(e) => setProfessionalRegistry(masks.professionalRegistry(e.target.value))}
                      placeholder="Ex: CRP 06/123456"
                      maxLength={30}
                      className="discreet-blur"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="prof-cpf">CPF do profissional</Label>
                  <Input
                    id="prof-cpf"
                    inputMode="numeric"
                    value={professionalCpf}
                    onChange={(e) => setProfessionalCpf(masks.cpf(e.target.value))}
                    placeholder="000.000.000-00"
                    maxLength={14}
                    className="discreet-blur tabular-nums"
                  />
                </div>

                {/* Saved Pix Key for 1-Click Pix Copia e Cola */}
                <div className="rounded-xl border border-[#99F6E4] bg-[#ECFDFB]/60 p-3.5 space-y-3">
                  <div className="flex items-center gap-2">
                    <QrCode className="h-4 w-4 text-[#0F766E]" />
                    <p className="text-xs font-extrabold text-[#0F766E]">Pix em 1 clique (Copia e Cola automático)</p>
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="pix-key">Chave Pix (CPF, CNPJ, e-mail, +55... ou aleatória)</Label>
                    <Input
                      ref={pixKeyInputRef}
                      id="pix-key"
                      className="discreet-blur"
                      value={pixKey}
                      onChange={(e) => handlePixKeyChange(e.target.value)}
                      placeholder="ex: 12.ABC.345/01DE-35, +55 (11) 99999-8888 ou dra.camila@clinica.com"
                      maxLength={77}
                      aria-invalid={Boolean(pixKeyError)}
                    />
                    {pixKeyError && (
                      <p role="alert" className="text-xs font-medium text-rose-600">
                        {pixKeyError}
                      </p>
                    )}
                  </div>
                  {pendingPixConfirmation && (
                    <div
                      role="region"
                      aria-live="polite"
                      className="rounded-xl border border-amber-300 bg-amber-50 p-3.5 space-y-2.5 text-xs text-amber-950"
                    >
                      <div className="flex items-start gap-2">
                        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
                        <div className="space-y-1">
                          <p className="font-bold">Confirme a chave Pix antes de salvar</p>
                          <p>
                            Tipo detectado:{" "}
                            <span className="font-semibold">{pendingPixConfirmation.type}</span>
                          </p>
                          <p>
                            Chave como será gravada:{" "}
                            <code className="discreet-blur rounded bg-white/80 px-1.5 py-0.5 font-mono font-semibold text-amber-950 break-all">
                              {pendingPixConfirmation.normalizedKey}
                            </code>
                          </p>
                          <p className="text-amber-900/90">
                            Confira com atenção antes de confirmar. O Psiquia não verifica no banco se esta chave Pix existe ou a quem ela pertence.
                          </p>
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <Button
                          type="button"
                          size="sm"
                          disabled={saving}
                          onClick={handleConfirmPixAndSave}
                          className="rounded-lg font-bold"
                        >
                          {saving ? (
                            <>
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              Salvando...
                            </>
                          ) : (
                            "Confirmar"
                          )}
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={saving}
                          onClick={() => {
                            setPendingPixConfirmation(null);
                            pixKeyInputRef.current?.focus();
                          }}
                          className="rounded-lg bg-white font-semibold"
                        >
                          Corrigir
                        </Button>
                      </div>
                    </div>
                  )}
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label htmlFor="pix-receiver">Nome do recebedor (BR Code)</Label>
                      <Input
                        id="pix-receiver"
                        value={pixReceiverName}
                        onChange={(e) => setPixReceiverName(e.target.value)}
                        placeholder="Dra. Camila Silva"
                        maxLength={60}
                        className="discreet-blur"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="pix-city">Cidade</Label>
                      <CityCombobox
                        id="pix-city"
                        value={pixCity}
                        onChange={setPixCity}
                        placeholder="Escolha ou digite a cidade"
                      />
                    </div>
                  </div>
                </div>
              </div>

              <Button
                type="submit"
                disabled={saving}
                className="w-full rounded-xl font-bold"
              >
                {saving ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Salvando...
                  </>
                ) : (
                  "Salvar Link Público, Pix e Dados Fiscais"
                )}
              </Button>
            </div>
          </form>

          {/* Section 2: Receipts & Receita Saúde CSV */}
          <section className="space-y-4">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="text-lg font-semibold text-[#0F1D3A]">Recibos em PDF e Planilha para o Receita Saúde</h2>
                <p className="text-xs text-[#51607A]">
                  {filteredPaid.length} sessões pagas • Total: <strong className="discreet-blur">{formatBRL(totalFilteredCents)}</strong>
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <select
                  aria-label="Filtrar mês"
                  value={selectedMonth}
                  onChange={(e) => setSelectedMonth(e.target.value)}
                  className="h-10 rounded-xl border border-[#DFE6F2] bg-[#FFFFFF] px-3 text-xs font-medium text-[#0F1D3A]"
                >
                  <option value="all">Todos os meses</option>
                  {availableMonths.map((ym) => (
                    <option
                      key={ym}
                      value={ym}
                    >
                      {ym}
                    </option>
                  ))}
                </select>

                <Button
                  type="button"
                  onClick={handleExportReceitaSaudeCsv}
                  className="h-10 rounded-xl font-semibold"
                >
                  <FileSpreadsheet className="h-4 w-4" />
                  Baixar planilha (Receita Saúde)
                </Button>
              </div>
            </div>

            {filteredPaid.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-[#E5E5E5] bg-[#FFFFFF] p-10 text-center text-sm text-[#282828]/60">
                Nenhuma sessão agendada como paga neste período.
              </div>
            ) : (
              <div className="overflow-hidden rounded-2xl border border-[#E5E5E5] bg-[#FFFFFF]">
                <Table>
                  <TableHeader>
                    <TableRow className="hover:bg-transparent">
                      <TableHead>Nº Recibo</TableHead>
                      <TableHead>Paciente</TableHead>
                      <TableHead>CPF</TableHead>
                      <TableHead>Sessão</TableHead>
                      <TableHead>Valor</TableHead>
                      <TableHead className="text-right">Recibo PDF</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredPaid.map((item) => {
                      const d = new Date(item.sessionDate);
                      const hasPrice = typeof item.priceCents === "number" && item.priceCents > 0;
                      return (
                        <TableRow key={item.id}>
                          <TableCell className="font-mono text-xs font-bold text-[#005EFF]">#{item.receiptNumber}</TableCell>
                          <TableCell className="discreet-blur font-bold text-[#282828]">{item.patientName}</TableCell>
                          <TableCell className="discreet-blur tabular-nums text-xs">
                            {item.patientCpf ? (
                              formatCPF(item.patientCpf)
                            ) : (
                              <span className="inline-flex items-center gap-1 text-amber-700">
                                <AlertTriangle className="h-3 w-3" />
                                Sem CPF
                              </span>
                            )}
                          </TableCell>
                          <TableCell className="tabular-nums text-xs">
                            {formatDateDDMMYY(d)} • {formatHourUTC3(d)}
                          </TableCell>
                          <TableCell className="discreet-blur tabular-nums font-bold">
                            {hasPrice ? formatBRL(item.priceCents!) : "Sem valor"}
                          </TableCell>
                          <TableCell className="text-right">
                            {hasPrice ? (
                              <Button
                                asChild
                                size="sm"
                                variant="outline"
                                className="h-8 rounded-lg text-xs"
                              >
                                <a
                                  href={`/api/receipts/${item.id}`}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                >
                                  <Download className="h-3.5 w-3.5 text-[#005EFF]" />
                                  Baixar PDF
                                </a>
                              </Button>
                            ) : (
                              <span className="text-[11px] text-[#282828]/45">Informe R$ na agenda</span>
                            )}
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>
            )}
          </section>
        </>
      )}

      {/* Full Account Backup Export (available to ALL plans — LGPD Art. 18) */}
      <section className="rounded-2xl border border-[#DFE6F2] bg-[#FFFFFF] p-6 shadow-[0_1px_2px_rgba(0,27,94,0.04)]">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#ECFDFB] text-[#0F766E]">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-[#0F1D3A]">Cópia de segurança dos seus dados</h2>
              <p className="mt-0.5 max-w-xl text-xs leading-relaxed text-[#51607A]">
                Seus dados são sempre seus. Baixe a qualquer momento uma cópia completa dos seus pacientes, sessões e
                anotações do prontuário para guardar no seu computador ou levar para outro sistema.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              asChild
              variant="outline"
              size="sm"
              title="Abre direto no Excel ou Google Planilhas"
              className="h-9 gap-1.5 rounded-xl border-[#DFE6F2] text-xs font-medium text-[#0F1D3A]"
            >
              <a
                href="/api/export/account?format=csv"
                download
              >
                <FileSpreadsheet className="h-4 w-4 text-[#0F766E]" />
                Baixar planilha (Excel)
              </a>
            </Button>
            <Button
              asChild
              variant="outline"
              size="sm"
              title="Arquivo completo para guardar como cópia de segurança"
              className="h-9 gap-1.5 rounded-xl border-[#DFE6F2] text-xs font-medium text-[#0F1D3A]"
            >
              <a
                href="/api/export/account?format=json"
                download
              >
                <FileJson className="h-4 w-4 text-[#005EFF]" />
                Cópia completa
              </a>
            </Button>
          </div>
        </div>
      </section>
    </div>
  );
}
