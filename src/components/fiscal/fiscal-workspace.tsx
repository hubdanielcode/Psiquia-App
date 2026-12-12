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
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { updateBookingAndFiscalProfileAction, type BookingAndFiscalProfileDTO } from "@/actions/booking";
import type { FiscalPageDataDTO } from "@/actions/fiscal";
import { formatBRL, formatCentsForInput, parseBRLInputToCents } from "@/lib/assistant-utils";
import { formatCPF, isValidCPF } from "@/lib/clinic-utils";
import { isValidProfessionalRegistry, isValidSpecialtyTitle } from "@/lib/masks-and-regex";
import { masks } from "@/lib/masks";
import { buildReceitaSaudeCsv } from "@/lib/fiscal-utils";
import { formatDateDDMMYY, formatHourUTC3, getUTC3Parts } from "@/lib/date-utils";
import { getFriendlyErrorMessage } from "@/lib/friendly-errors";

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
      toast.error("Registro profissional inválido (ex: CRP 06/123456 ou CRM-SP 123456).");
      return;
    }
    if (professionalCpf.trim().length > 0 && !isValidCPF(professionalCpf)) {
      toast.error("CPF do profissional inválido. Confira os 11 dígitos.");
      return;
    }

    setSaving(true);
    try {
      const res = await updateBookingAndFiscalProfileAction({
        bookingEnabled,
        bookingSlug: bookingSlug.trim() || null,
        clinicName: clinicName.trim() || null,
        professionalTitle: professionalTitle.trim() || null,
        professionalRegistry: professionalRegistry.trim() || null,
        professionalCpf: professionalCpf.trim() || null,
        defaultBookingPriceCents: parsedPrice.cents,
        bookingDescription: bookingDescription.trim() || null,
        pixKey: pixKey.trim() || null,
        pixReceiverName: pixReceiverName.trim() || null,
        pixCity: pixCity.trim() || null,
      });

      if (!res.success || !res.data) {
        toast.error(res.message);
        return;
      }

      toast.success(res.message);
      setProfile(res.data);
      setBookingSlug(res.data.bookingSlug ?? "");
      setBookingEnabled(res.data.bookingEnabled);
    } catch (error) {
      toast.error(getFriendlyErrorMessage(error, "Não foi possível salvar agora."));
    } finally {
      setSaving(false);
    }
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
          href="/dashboard"
          className="inline-flex items-center gap-1.5 text-xs font-bold text-[#7A00AA] hover:underline"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Voltar para a Agenda
        </Link>
        <div className="mt-2 flex flex-wrap items-center gap-2.5">
          <h1 className="text-2xl font-extrabold tracking-tight text-[#282828] sm:text-3xl">Link Público & Fiscal (Recibos / Receita Saúde)</h1>
          <Badge
            variant="purpleSoft"
            className="gap-1"
          >
            <Crown className="h-3 w-3" />
            psiquia Pro
          </Badge>
        </div>
        <p className="mt-1 text-sm text-[#282828]/65">
          Publique sua página de agendamento online para bio do Instagram/WhatsApp e emita recibos em PDF e CSV para o Receita Saúde.
        </p>
      </div>

      {!data.isPro ? (
        <div className="rounded-2xl border-2 border-[#7A00AA]/25 bg-[#7A00AA]/4 p-8 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#7A00AA] text-[#FFFFFF]">
            <Lock className="h-6 w-6" />
          </div>
          <h2 className="mt-4 text-xl font-extrabold text-[#282828]">Recursos exclusivos do psiquia Pro</h2>
          <p className="mx-auto mt-2 max-w-lg text-sm text-[#282828]/70">
            Assine o psiquia Pro para publicar seu link de agendamento online (<code>/agendar/seu-nome</code>), emitir recibos PDF em 1 clique,
            exportar CSV do Receita Saúde e registrar evoluções no Prontuário Criptografado.
          </p>
          <Button
            asChild
            size="lg"
            className="mt-6 rounded-xl font-bold"
          >
            <Link href="/billing">
              Conhecer psiquia Pro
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
                  <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#7A00AA]/10 text-[#7A00AA]">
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
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#7A00AA]/25 bg-[#7A00AA]/5 px-3.5 py-2.5">
                  <span className="truncate text-xs font-bold text-[#7A00AA]">{publicUrl}</span>
                  <div className="flex items-center gap-1.5">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={handleCopyBookingLink}
                      className="h-7 rounded-lg text-xs"
                    >
                      {copiedLink ? <Check className="h-3 w-3 text-[#7A00AA]" /> : <Copy className="h-3 w-3" />}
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
                    className="pl-9 tabular-nums"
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
                  <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#7A00AA]/10 text-[#7A00AA]">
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
                    <Label htmlFor="prof-reg">Registro (CRP/CRM/CRN)</Label>
                    <Input
                      id="prof-reg"
                      value={professionalRegistry}
                      onChange={(e) => setProfessionalRegistry(masks.professionalRegistry(e.target.value))}
                      placeholder="Ex: CRP 06/123456"
                      maxLength={30}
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
                    className="tabular-nums"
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
                      id="pix-key"
                      value={pixKey}
                      onChange={(e) => setPixKey(e.target.value)}
                      placeholder="ex: dra.camila@clinica.com ou +5500900000000"
                      maxLength={77}
                    />
                  </div>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label htmlFor="pix-receiver">Nome do recebedor (BR Code)</Label>
                      <Input
                        id="pix-receiver"
                        value={pixReceiverName}
                        onChange={(e) => setPixReceiverName(e.target.value)}
                        placeholder="Dra. Camila Silva"
                        maxLength={60}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="pix-city">Cidade</Label>
                      <Input
                        id="pix-city"
                        value={pixCity}
                        onChange={(e) => setPixCity(e.target.value)}
                        placeholder="São Paulo"
                        maxLength={40}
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
                <h2 className="text-lg font-extrabold text-[#282828]">Recibos PDF e Exportação Receita Saúde</h2>
                <p className="text-xs text-[#282828]/60">
                  {filteredPaid.length} sessões pagas • Total: <strong className="discreet-blur">{formatBRL(totalFilteredCents)}</strong>
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <select
                  aria-label="Filtrar mês"
                  value={selectedMonth}
                  onChange={(e) => setSelectedMonth(e.target.value)}
                  className="h-10 rounded-xl border border-[#E5E5E5] bg-[#FFFFFF] px-3 text-xs font-bold text-[#282828]"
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
                  className="h-10 rounded-xl font-bold"
                >
                  <FileSpreadsheet className="h-4 w-4" />
                  Exportar CSV (Receita Saúde)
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
                          <TableCell className="font-mono text-xs font-bold text-[#7A00AA]">#{item.receiptNumber}</TableCell>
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
                                  <Download className="h-3.5 w-3.5 text-[#7A00AA]" />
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

      {/* Anti-Lock-In Full Account Backup Export (available to ALL plans — LGPD Art. 18) */}
      <section className="rounded-2xl border border-[#E5E5E5] bg-[#FFFFFF] p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#ECFDFB] text-[#0F766E]">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-extrabold text-[#282828]">Exportação Completa da Conta (Sem Lock-In)</h2>
              <p className="mt-0.5 text-xs text-[#282828]/65">
                Baixe em 1 clique todos os seus pacientes, agendamentos, bloqueios e evoluções do prontuário descriptografadas (LGPD Art. 18 —
                portabilidade de dados).
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              asChild
              variant="outline"
              size="sm"
              className="h-9 gap-1.5 rounded-xl text-xs font-bold"
            >
              <a
                href="/api/export/account?format=json"
                download
              >
                <FileJson className="h-4 w-4 text-[#7A00AA]" />
                Backup JSON
              </a>
            </Button>
            <Button
              asChild
              variant="outline"
              size="sm"
              className="h-9 gap-1.5 rounded-xl text-xs font-bold"
            >
              <a
                href="/api/export/account?format=csv"
                download
              >
                <FileSpreadsheet className="h-4 w-4 text-[#0F766E]" />
                Planilha CSV
              </a>
            </Button>
          </div>
        </div>
      </section>
    </div>
  );
}
