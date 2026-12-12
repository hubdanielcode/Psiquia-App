"use client";

import * as React from "react";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  Crown,
  FileLock2,
  History,
  Loader2,
  Lock,
  Mail,
  MessageCircle,
  Package,
  Pencil,
  Phone,
  Plus,
  Search,
  ShieldCheck,
  Trash2,
  User,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { createClinicalNoteAction, deleteClinicalNoteAction, getClinicalNotesForPatientAction, type ClinicalNoteDTO } from "@/actions/clinical-notes";
import {
  addPatientPackageAction,
  createPatientAction,
  deletePatientAction,
  getPatientHistoryAction,
  updatePatientAction,
  type PatientDTO,
  type PatientHistoryDTO,
} from "@/actions/patients";
import { buildWhatsAppUrl, formatBRL, formatCentsForInput, parseBRLInputToCents } from "@/lib/assistant-utils";
import { formatCPF, isValidCPF } from "@/lib/clinic-utils";
import { isValidEmail, isValidFullName, isValidPhoneBR } from "@/lib/masks-and-regex";
import { masks } from "@/lib/masks";
import { formatDateDDMMYY, formatDateISOKeyUTC3, formatHourUTC3 } from "@/lib/date-utils";
import { getFriendlyErrorMessage } from "@/lib/friendly-errors";

interface PatientsWorkspaceProps {
  initialPatients: PatientDTO[];
  isPro?: boolean;
}

export function PatientsWorkspace({ initialPatients, isPro = false }: PatientsWorkspaceProps) {
  const [patients, setPatients] = React.useState<PatientDTO[]>(initialPatients);
  const [search, setSearch] = React.useState("");

  // Create/Edit Dialog state
  const [dialogOpen, setDialogOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<PatientDTO | null>(null);
  const [name, setName] = React.useState("");
  const [phone, setPhone] = React.useState("");
  const [email, setEmail] = React.useState("");
  const [cpf, setCpf] = React.useState("");
  const [priceInput, setPriceInput] = React.useState("");
  const [packageCredits, setPackageCredits] = React.useState("0");
  const [notes, setNotes] = React.useState("");
  const [submitting, setSubmitting] = React.useState(false);
  const [fieldErrors, setFieldErrors] = React.useState<Record<string, string[] | undefined>>({});
  const [formError, setFormError] = React.useState<string | null>(null);

  // History & Encrypted Prontuário Sheet state
  const [historyOpen, setHistoryOpen] = React.useState(false);
  const [sheetTab, setSheetTab] = React.useState<"sessions" | "notes">("sessions");
  const [historyLoading, setHistoryLoading] = React.useState(false);
  const [historyData, setHistoryData] = React.useState<PatientHistoryDTO | null>(null);
  const [clinicalNotes, setClinicalNotes] = React.useState<ClinicalNoteDTO[]>([]);
  const [noteTitle, setNoteTitle] = React.useState("");
  const [noteDateIso, setNoteDateIso] = React.useState(() => formatDateISOKeyUTC3(new Date()));
  const [noteContent, setNoteContent] = React.useState("");
  const [savingNote, setSavingNote] = React.useState(false);
  const [busyPackageId, setBusyPackageId] = React.useState<string | null>(null);

  const filtered = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return patients;
    return patients.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        (p.phone && p.phone.toLowerCase().includes(q)) ||
        (p.cpf && p.cpf.includes(q.replace(/\D/g, ""))) ||
        (p.email && p.email.toLowerCase().includes(q)),
    );
  }, [patients, search]);

  const openCreate = () => {
    setEditing(null);
    setName("");
    setPhone("");
    setEmail("");
    setCpf("");
    setPriceInput("");
    setPackageCredits("0");
    setNotes("");
    setFieldErrors({});
    setFormError(null);
    setDialogOpen(true);
  };

  const openEdit = (p: PatientDTO) => {
    setEditing(p);
    setName(p.name);
    setPhone(p.phone ? masks.phoneNumber(p.phone) : "");
    setEmail(p.email ?? "");
    setCpf(p.cpf ? formatCPF(p.cpf) : "");
    setPriceInput(masks.sessionPrice(formatCentsForInput(p.defaultPriceCents)));
    setPackageCredits(String(p.packageCredits));
    setNotes(p.notes ?? "");
    setFieldErrors({});
    setFormError(null);
    setDialogOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFieldErrors({});
    setFormError(null);

    const clientErrors: Record<string, string[]> = {};
    if (!isValidFullName(name)) {
      clientErrors.name = ["Informe nome e sobrenome válidos (apenas letras, sem repetições ou símbolos)."];
    }
    if (phone.trim().length > 0 && !isValidPhoneBR(phone)) {
      clientErrors.phone = ["Informe um WhatsApp válido com DDD (ex: (00) 90000-0000)."];
    }
    if (cpf.trim().length > 0 && !isValidCPF(cpf)) {
      clientErrors.cpf = ["CPF inválido. Confira os 11 dígitos."];
    }
    if (email.trim().length > 0 && !isValidEmail(email)) {
      clientErrors.email = ["Informe um e-mail válido."];
    }

    const parsedPrice = parseBRLInputToCents(priceInput);
    if (!parsedPrice.valid) {
      clientErrors.defaultPriceCents = ["Informe um valor válido em reais (ex: 200,00)."];
    }

    if (Object.keys(clientErrors).length > 0 || !parsedPrice.valid) {
      setFieldErrors(clientErrors);
      return;
    }

    const creditsNum = Math.max(0, Number.parseInt(packageCredits || "0", 10) || 0);

    setSubmitting(true);
    try {
      const payload = {
        name,
        phone: phone.trim() || null,
        email: email.trim() || null,
        cpf: cpf.trim() || null,
        defaultPriceCents: parsedPrice.cents,
        packageCredits: creditsNum,
        packageTotal: editing ? Math.max(editing.packageTotal, creditsNum) : creditsNum,
        notes: notes.trim() || null,
      };

      const res = editing ? await updatePatientAction(editing.id, payload) : await createPatientAction(payload);

      if (!res.success || !res.data) {
        setFieldErrors(res.fieldErrors ?? {});
        setFormError(res.message);
        toast.error(res.message);
        return;
      }

      toast.success(res.message);
      setPatients((prev) => {
        const next = editing ? prev.map((item) => (item.id === res.data!.id ? res.data! : item)) : [...prev, res.data!];
        return next.sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
      });
      setDialogOpen(false);
    } catch (error) {
      const msg = getFriendlyErrorMessage(error, "Não foi possível salvar o paciente.");
      setFormError(msg);
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  const handleAddPackage = async (patient: PatientDTO, count: number) => {
    setBusyPackageId(patient.id);
    try {
      const res = await addPatientPackageAction(patient.id, count);
      if (!res.success || !res.data) {
        toast.error(res.message);
        return;
      }
      toast.success(res.message);
      setPatients((prev) => prev.map((p) => (p.id === res.data!.id ? res.data! : p)));
    } catch (error) {
      toast.error(getFriendlyErrorMessage(error, "Erro ao adicionar pacote."));
    } finally {
      setBusyPackageId(null);
    }
  };

  const handleDelete = async (patient: PatientDTO) => {
    try {
      const res = await deletePatientAction(patient.id);
      if (!res.success) {
        toast.error(res.message);
        return;
      }
      toast.success(res.message);
      setPatients((prev) => prev.filter((p) => p.id !== patient.id));
    } catch (error) {
      toast.error(getFriendlyErrorMessage(error, "Erro ao excluir paciente."));
    }
  };

  const handleOpenHistory = async (patient: PatientDTO, initialTab: "sessions" | "notes" = "sessions") => {
    setSheetTab(initialTab);
    setHistoryOpen(true);
    setHistoryLoading(true);
    setHistoryData(null);
    setClinicalNotes([]);
    setNoteTitle("");
    setNoteContent("");
    setNoteDateIso(formatDateISOKeyUTC3(new Date()));

    try {
      const [historyRes, notesRes] = await Promise.all([
        getPatientHistoryAction(patient.id),
        isPro ? getClinicalNotesForPatientAction(patient.id) : Promise.resolve(null),
      ]);

      if (!historyRes.success || !historyRes.data) {
        toast.error(historyRes.message);
        setHistoryOpen(false);
        return;
      }
      setHistoryData(historyRes.data);
      if (notesRes?.success && notesRes.data) {
        setClinicalNotes(notesRes.data);
      }
    } catch (error) {
      toast.error(getFriendlyErrorMessage(error, "Erro ao carregar histórico."));
      setHistoryOpen(false);
    } finally {
      setHistoryLoading(false);
    }
  };

  const handleSaveClinicalNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!historyData) return;
    setSavingNote(true);
    try {
      const res = await createClinicalNoteAction({
        patientId: historyData.patient.id,
        sessionDateIso: noteDateIso,
        title: noteTitle,
        content: noteContent,
      });
      if (!res.success || !res.data) {
        toast.error(res.message);
        return;
      }
      toast.success(res.message);
      setClinicalNotes((prev) => [res.data!, ...prev]);
      setNoteTitle("");
      setNoteContent("");
    } catch (error) {
      toast.error(getFriendlyErrorMessage(error, "Erro ao salvar evolução clínica."));
    } finally {
      setSavingNote(false);
    }
  };

  const handleDeleteClinicalNote = async (noteId: string) => {
    try {
      const res = await deleteClinicalNoteAction(noteId);
      if (!res.success) {
        toast.error(res.message);
        return;
      }
      toast.success(res.message);
      setClinicalNotes((prev) => prev.filter((n) => n.id !== noteId));
    } catch (error) {
      toast.error(getFriendlyErrorMessage(error, "Erro ao excluir registro."));
    }
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <Link
            href="/dashboard"
            className="inline-flex items-center gap-1.5 text-xs font-bold text-[#7A00AA] hover:underline"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Voltar para a Agenda
          </Link>
          <h1 className="mt-2 text-2xl font-extrabold tracking-tight text-[#282828] sm:text-3xl">Cadastro de Pacientes</h1>
          <p className="mt-1 text-sm text-[#282828]/65">
            Salve WhatsApp, valor padrão, CPF e pacotes uma única vez — o psiquia preenche automaticamente ao agendar.
          </p>
        </div>

        <Button
          type="button"
          onClick={openCreate}
          className="h-11 rounded-xl px-5 font-bold shadow-sm"
        >
          <Plus className="h-4 w-4" />
          Novo Paciente
        </Button>
      </div>

      {/* Search & Count */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative w-full sm:max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-[#282828]/45" />
          <Input
            placeholder="Buscar por nome, WhatsApp ou CPF..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9 rounded-xl"
          />
        </div>
        <Badge
          variant="secondary"
          className="w-fit gap-1.5 px-3 py-1"
        >
          <Users className="h-3.5 w-3.5 text-[#7A00AA]" />
          {patients.length} {patients.length === 1 ? "paciente cadastrado" : "pacientes cadastrados"}
        </Badge>
      </div>

      {/* Patients List */}
      {filtered.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-[#E5E5E5] bg-[#FFFFFF] px-6 py-14 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#7A00AA]/10 text-[#7A00AA]">
            <Users className="h-6 w-6" />
          </div>
          <h3 className="mt-4 text-base font-bold text-[#282828]">
            {patients.length === 0 ? "Nenhum paciente cadastrado ainda" : "Nenhum paciente encontrado"}
          </h3>
          <p className="mt-1 max-w-md text-sm text-[#282828]/60">
            {patients.length === 0
              ? "Cadastre seus pacientes com WhatsApp, CPF, valor da sessão e pacotes para agilizar seus agendamentos."
              : "Tente buscar com outro termo."}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {filtered.map((p) => (
            <div
              key={p.id}
              className="flex flex-col justify-between rounded-2xl border border-[#E5E5E5] bg-[#FFFFFF] p-5 transition-colors hover:border-[#7A00AA]/35"
            >
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h3 className="discreet-blur truncate text-base font-extrabold text-[#282828]">{p.name}</h3>
                    <div className="discreet-blur mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#282828]/65">
                      {p.phone && (
                        <span className="inline-flex items-center gap-1 tabular-nums">
                          <Phone className="h-3 w-3 text-[#7A00AA]" />
                          {p.phone}
                        </span>
                      )}
                      {p.cpf && <span className="tabular-nums">CPF: {formatCPF(p.cpf)}</span>}
                      {p.email && (
                        <span className="inline-flex items-center gap-1 truncate">
                          <Mail className="h-3 w-3 text-[#7A00AA]" />
                          {p.email}
                        </span>
                      )}
                    </div>
                  </div>

                  {typeof p.defaultPriceCents === "number" && p.defaultPriceCents > 0 && (
                    <Badge
                      variant="purpleSoft"
                      className="discreet-blur shrink-0 tabular-nums"
                    >
                      {formatBRL(p.defaultPriceCents)}
                    </Badge>
                  )}
                </div>

                {/* Package & Session Stats */}
                <div className="flex flex-wrap items-center gap-2">
                  <Badge
                    variant={p.packageCredits > 0 ? "purpleSoft" : "secondary"}
                    className="gap-1"
                  >
                    <Package className="h-3 w-3" />
                    Pacote: {p.packageCredits}
                    {p.packageTotal > 0 ? `/${p.packageTotal}` : ""} {p.packageCredits === 1 ? "crédito" : "créditos"}
                  </Badge>
                  <Badge
                    variant="secondary"
                    className="gap-1"
                  >
                    <CalendarClock className="h-3 w-3" />
                    {p.appointmentCount} {p.appointmentCount === 1 ? "sessão" : "sessões"}
                  </Badge>
                  {p.unpaidCount > 0 && (
                    <Badge
                      variant="dark"
                      className="text-[10px]"
                    >
                      {p.unpaidCount} pendente{p.unpaidCount > 1 ? "s" : ""}
                    </Badge>
                  )}
                </div>

                {p.notes && <p className="discreet-blur line-clamp-2 text-xs text-[#282828]/65">{p.notes}</p>}
              </div>

              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[#E5E5E5] pt-3">
                <div className="flex flex-wrap items-center gap-1.5">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => handleOpenHistory(p, "sessions")}
                    className="h-8 rounded-lg text-xs"
                  >
                    <History className="h-3.5 w-3.5 text-[#7A00AA]" />
                    Histórico
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => handleOpenHistory(p, "notes")}
                    className="h-8 rounded-lg text-xs"
                  >
                    <FileLock2 className="h-3.5 w-3.5 text-[#7A00AA]" />
                    Prontuário
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={busyPackageId === p.id}
                    onClick={() => handleAddPackage(p, 4)}
                    className="h-8 rounded-lg text-xs"
                  >
                    <Package className="h-3.5 w-3.5 text-[#7A00AA]" />
                    {busyPackageId === p.id ? "..." : "+4 Pacote"}
                  </Button>
                  {p.phone && (
                    <Button
                      asChild
                      variant="outline"
                      size="sm"
                      className="h-8 rounded-lg border-emerald-200 text-xs text-emerald-700 hover:bg-emerald-50"
                    >
                      <a
                        href={buildWhatsAppUrl(p.phone, `Olá ${p.name}, tudo bem?`)}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        <MessageCircle className="h-3.5 w-3.5" />
                        WhatsApp
                      </a>
                    </Button>
                  )}
                </div>

                <div className="flex items-center gap-1">
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    onClick={() => openEdit(p)}
                    aria-label={`Editar ${p.name}`}
                    className="h-8 w-8"
                  >
                    <Pencil className="h-3.5 w-3.5 text-[#7A00AA]" />
                  </Button>
                  <AlertDialog>
                    <AlertDialogTrigger asChild>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        aria-label={`Excluir ${p.name}`}
                        className="h-8 w-8 text-[#282828]/60 hover:bg-red-50 hover:text-[#C62828]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </AlertDialogTrigger>
                    <AlertDialogContent>
                      <AlertDialogHeader>
                        <AlertDialogTitle>Remover cadastro de {p.name}?</AlertDialogTitle>
                        <AlertDialogDescription>
                          Os agendamentos já registrados na agenda serão mantidos, apenas o perfil do paciente será removido.
                        </AlertDialogDescription>
                      </AlertDialogHeader>
                      <AlertDialogFooter>
                        <AlertDialogCancel>Cancelar</AlertDialogCancel>
                        <AlertDialogAction onClick={() => handleDelete(p)}>Remover paciente</AlertDialogAction>
                      </AlertDialogFooter>
                    </AlertDialogContent>
                  </AlertDialog>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Create / Edit Patient Dialog */}
      <Dialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
      >
        <DialogContent className="sm:max-w-125">
          <DialogHeader>
            <DialogTitle className="text-xl font-extrabold">{editing ? "Editar paciente" : "Cadastrar novo paciente"}</DialogTitle>
            <DialogDescription>Os dados abaixo preenchem automaticamente os novos agendamentos deste paciente.</DialogDescription>
          </DialogHeader>

          <form
            onSubmit={handleSubmit}
            className="space-y-4 pt-1"
          >
            <div className="space-y-1.5">
              <Label htmlFor="p-name">Nome completo</Label>
              <div className="relative">
                <User className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-[#282828]/45" />
                <Input
                  id="p-name"
                  value={name}
                  onChange={(e) => {
                    const masked = masks.name(e.target.value);
                    setName(masked);
                    if (fieldErrors.name && isValidFullName(masked)) {
                      setFieldErrors((prev) => ({ ...prev, name: undefined }));
                    }
                  }}
                  onBlur={() => {
                    if (name.trim().length > 0 && !isValidFullName(name)) {
                      setFieldErrors((prev) => ({
                        ...prev,
                        name: ["Informe nome e sobrenome válidos (apenas letras, sem repetições ou símbolos)."],
                      }));
                    }
                  }}
                  aria-invalid={Boolean(fieldErrors.name?.[0])}
                  placeholder="Ex: Marina Albuquerque"
                  className="pl-9"
                  maxLength={120}
                  required
                />
              </div>
              {fieldErrors.name?.[0] && <p className="text-xs font-medium text-[#C62828]">{fieldErrors.name[0]}</p>}
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="p-phone">WhatsApp (opcional)</Label>
                <Input
                  id="p-phone"
                  type="tel"
                  inputMode="tel"
                  value={phone}
                  onChange={(e) => setPhone(masks.phoneNumber(e.target.value))}
                  placeholder="(00) 90000-0000"
                  maxLength={15}
                  className="tabular-nums"
                />
                {fieldErrors.phone?.[0] && <p className="text-xs font-medium text-[#C62828]">{fieldErrors.phone[0]}</p>}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="p-cpf">CPF (opcional — para recibos)</Label>
                <Input
                  id="p-cpf"
                  inputMode="numeric"
                  value={cpf}
                  onChange={(e) => setCpf(masks.cpf(e.target.value))}
                  placeholder="000.000.000-00"
                  maxLength={14}
                  className="tabular-nums"
                />
                {fieldErrors.cpf?.[0] && <p className="text-xs font-medium text-[#C62828]">{fieldErrors.cpf[0]}</p>}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="p-price">Valor padrão da sessão (R$)</Label>
                <div className="relative">
                  <span className="pointer-events-none absolute left-3 top-2.5 text-xs font-bold text-[#282828]/50">R$</span>
                  <Input
                    id="p-price"
                    inputMode="numeric"
                    value={priceInput}
                    onChange={(e) => setPriceInput(masks.sessionPrice(e.target.value))}
                    placeholder="200,00"
                    maxLength={14}
                    className="pl-9 tabular-nums"
                  />
                </div>
                {fieldErrors.defaultPriceCents?.[0] && <p className="text-xs font-medium text-[#C62828]">{fieldErrors.defaultPriceCents[0]}</p>}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="p-credits">Créditos de pacote</Label>
                <Input
                  id="p-credits"
                  type="number"
                  inputMode="numeric"
                  min={0}
                  max={200}
                  value={packageCredits}
                  onChange={(e) => setPackageCredits(masks.packageCredits(e.target.value))}
                  className="tabular-nums"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="p-email">E-mail (opcional)</Label>
              <Input
                id="p-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(masks.email(e.target.value))}
                placeholder="paciente@email.com"
                maxLength={120}
              />
              {fieldErrors.email?.[0] && <p className="text-xs font-medium text-[#C62828]">{fieldErrors.email[0]}</p>}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="p-notes">Observações gerais (opcional)</Label>
              <Input
                id="p-notes"
                value={notes}
                onChange={(e) => setNotes(masks.patientNotes(e.target.value))}
                placeholder="Ex: Prefere horários à tarde, convênio particular"
                maxLength={500}
              />
            </div>

            {formError && (
              <div
                role="alert"
                className="rounded-xl border border-[#C62828]/25 bg-[#C62828]/6 px-3.5 py-2.5 text-xs font-medium text-[#C62828]"
              >
                {formError}
              </div>
            )}

            <DialogFooter className="pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setDialogOpen(false)}
                disabled={submitting}
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                disabled={submitting}
              >
                {submitting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Salvando...
                  </>
                ) : editing ? (
                  "Salvar alterações"
                ) : (
                  "Cadastrar paciente"
                )}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Patient Session History & Encrypted Prontuário Sheet */}
      <Sheet
        open={historyOpen}
        onOpenChange={setHistoryOpen}
      >
        <SheetContent className="p-0 sm:max-w-lg">
          <SheetHeader className="bg-[#FFFFFF] pb-3">
            <SheetTitle>{historyData?.patient.name ?? "Prontuário do Paciente"}</SheetTitle>
            <SheetDescription>Histórico de sessões e evoluções clínicas criptografadas (LGPD / CFP)</SheetDescription>

            <Tabs
              value={sheetTab}
              onValueChange={(v) => setSheetTab(v as "sessions" | "notes")}
              className="mt-3 w-full"
            >
              <TabsList className="grid w-full grid-cols-2">
                <TabsTrigger
                  value="sessions"
                  className="gap-1.5 text-xs"
                >
                  <History className="h-3.5 w-3.5" />
                  Sessões ({historyData?.appointments.length ?? 0})
                </TabsTrigger>
                <TabsTrigger
                  value="notes"
                  className="gap-1.5 text-xs"
                >
                  <FileLock2 className="h-3.5 w-3.5" />
                  Prontuário (PRO)
                </TabsTrigger>
              </TabsList>
            </Tabs>
          </SheetHeader>

          <div className="min-h-0 flex-1 overflow-y-auto p-6">
            {historyLoading ? (
              <div className="flex items-center justify-center py-12 text-sm text-[#282828]/60 gap-2">
                <Loader2 className="h-4 w-4 animate-spin text-[#7A00AA]" />
                Carregando dados...
              </div>
            ) : sheetTab === "sessions" ? (
              !historyData || historyData.appointments.length === 0 ? (
                <p className="rounded-xl border border-[#E5E5E5] p-4 text-center text-xs text-[#282828]/60">
                  Nenhuma sessão vinculada a este paciente ainda.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {historyData.appointments.map((appt) => {
                    const dateObj = new Date(appt.date);
                    return (
                      <div
                        key={appt.id}
                        className="flex items-center justify-between rounded-xl border border-[#E5E5E5] bg-[#FFFFFF] p-3.5"
                      >
                        <div>
                          <p className="text-sm font-bold text-[#282828] tabular-nums">
                            {formatDateDDMMYY(dateObj)} • {formatHourUTC3(dateObj)}
                          </p>
                          <p className="text-xs text-[#282828]/60">
                            {appt.durationMinutes} min
                            {typeof appt.priceCents === "number" && appt.priceCents > 0 ? ` • ${formatBRL(appt.priceCents)}` : ""}
                          </p>
                        </div>
                        <Badge
                          variant={appt.isPaid ? "purpleSoft" : "secondary"}
                          className="gap-1"
                        >
                          {appt.isPaid && <CheckCircle2 className="h-3 w-3" />}
                          {appt.isPaid ? "Pago" : "Pendente"}
                        </Badge>
                      </div>
                    );
                  })}
                </div>
              )
            ) : !isPro ? (
              <div className="rounded-2xl border border-[#7A00AA]/25 bg-[#7A00AA]/4 p-6 text-center">
                <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl bg-[#7A00AA] text-[#FFFFFF]">
                  <Lock className="h-5 w-5" />
                </div>
                <Badge
                  variant="purpleSoft"
                  className="mt-3 gap-1"
                >
                  <Crown className="h-3 w-3" />
                  Exclusivo psiquia Pro
                </Badge>
                <h3 className="mt-2 text-base font-extrabold text-[#282828]">Prontuário Simplificado Criptografado</h3>
                <p className="mt-1.5 text-xs leading-relaxed text-[#282828]/70">
                  Registre a evolução cronológica de cada sessão com criptografia <strong>AES-256-GCM</strong> vinculada ao paciente (LGPD / CFP).
                </p>
                <Button
                  asChild
                  size="sm"
                  className="mt-4 rounded-xl font-bold"
                >
                  <Link
                    href="/billing"
                    onClick={() => setHistoryOpen(false)}
                  >
                    Liberar com psiquia Pro
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </Button>
              </div>
            ) : (
              <div className="space-y-5">
                <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50/70 px-3 py-2 text-xs text-emerald-900">
                  <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-700" />
                  <span>Criptografia AES-256-GCM ativa no servidor (isolada por paciente).</span>
                </div>

                <form
                  onSubmit={handleSaveClinicalNote}
                  className="space-y-3 rounded-2xl border border-[#E5E5E5] bg-[#E5E5E5]/20 p-4"
                >
                  <p className="text-xs font-extrabold uppercase tracking-wider text-[#7A00AA]">Nova evolução clínica</p>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div className="space-y-1">
                      <Label
                        htmlFor="cn-title"
                        className="text-xs"
                      >
                        Título
                      </Label>
                      <Input
                        id="cn-title"
                        value={noteTitle}
                        onChange={(e) => setNoteTitle(masks.clinicalNoteTitle(e.target.value))}
                        placeholder="Ex: Sessão 4 — Evolução"
                        maxLength={120}
                        required
                      />
                    </div>
                    <div className="space-y-1">
                      <Label
                        htmlFor="cn-date"
                        className="text-xs"
                      >
                        Data da sessão
                      </Label>
                      <Input
                        id="cn-date"
                        type="date"
                        value={noteDateIso}
                        onChange={(e) => setNoteDateIso(e.target.value)}
                        required
                      />
                    </div>
                  </div>
                  <div className="space-y-1">
                    <Label
                      htmlFor="cn-body"
                      className="text-xs"
                    >
                      Registro clínico
                    </Label>
                    <textarea
                      id="cn-body"
                      rows={4}
                      value={noteContent}
                      onChange={(e) => setNoteContent(e.target.value)}
                      placeholder="Descreva observações, evolução e encaminhamentos da sessão..."
                      required
                      maxLength={10000}
                      className="flex w-full rounded-xl border border-[#E5E5E5] bg-[#FFFFFF] px-3 py-2 text-sm text-[#282828] placeholder:text-[#282828]/40 focus:outline-none focus:ring-2 focus:ring-[#7A00AA]"
                    />
                  </div>
                  <Button
                    type="submit"
                    size="sm"
                    disabled={savingNote}
                    className="w-full rounded-xl font-bold"
                  >
                    {savingNote ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        Criptografando e salvando...
                      </>
                    ) : (
                      <>
                        <FileLock2 className="h-3.5 w-3.5" />
                        Salvar no Prontuário
                      </>
                    )}
                  </Button>
                </form>

                {clinicalNotes.length === 0 ? (
                  <p className="rounded-xl border border-[#E5E5E5] p-4 text-center text-xs text-[#282828]/60">
                    Nenhuma evolução registrada para este paciente ainda.
                  </p>
                ) : (
                  <div className="space-y-3">
                    {clinicalNotes.map((note) => (
                      <div
                        key={note.id}
                        className="rounded-xl border border-[#E5E5E5] bg-[#FFFFFF] p-4 space-y-2"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <p className="text-sm font-extrabold text-[#282828]">{note.title}</p>
                            <p className="text-[11px] font-semibold text-[#7A00AA] tabular-nums">{formatDateDDMMYY(new Date(note.sessionDate))}</p>
                          </div>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            onClick={() => handleDeleteClinicalNote(note.id)}
                            aria-label={`Excluir registro ${note.title}`}
                            className="h-7 w-7 text-[#282828]/50 hover:bg-red-50 hover:text-[#C62828]"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                        <p className="whitespace-pre-wrap text-xs leading-relaxed text-[#282828]/85">{note.content}</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </SheetContent>
      </Sheet>
    </div>
  );
}
