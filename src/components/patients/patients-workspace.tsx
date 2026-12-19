"use client";

import * as React from "react";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowRight,
  Ban,
  CalendarClock,
  CheckCircle2,
  Crown,
  Download,
  FileLock2,
  FileText,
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
  Send,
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
import { listClinicalDocumentsForPatientAction, revokeClinicalDocumentAction, type ClinicalDocumentDTO } from "@/actions/clinical-documents";
import { ClinicalDocumentDialog } from "@/components/patients/clinical-document-dialog";
import { DocumentSendDialog } from "@/components/patients/document-send-dialog";
import { CLINICAL_DOCUMENT_STATUS_LABELS, CLINICAL_DOCUMENT_TYPE_META } from "@/lib/clinical-documents";
import {
  addPatientPackageAction,
  createPatientAction,
  deletePatientAction,
  getPatientHistoryAction,
  updatePatientAction,
  type PatientDTO,
  type PatientHistoryDTO,
} from "@/actions/patients";
import { buildWhatsAppUrl, extractFirstName, formatBRL, formatCentsForInput, parseBRLInputToCents } from "@/lib/assistant-utils";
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

  // History, Encrypted Prontuário & CFP Documents Sheet state
  const [historyOpen, setHistoryOpen] = React.useState(false);
  const [sheetWidth, setSheetWidth] = React.useState<number>(512);
  const [isResizingSheet, setIsResizingSheet] = React.useState(false);
  const [sheetTab, setSheetTab] = React.useState<"sessions" | "notes" | "documents">("sessions");
  const [historyLoading, setHistoryLoading] = React.useState(false);
  const [historyData, setHistoryData] = React.useState<PatientHistoryDTO | null>(null);
  const [clinicalNotes, setClinicalNotes] = React.useState<ClinicalNoteDTO[]>([]);
  const [clinicalDocs, setClinicalDocs] = React.useState<ClinicalDocumentDTO[]>([]);
  const [whatsappCloudConfigured, setWhatsappCloudConfigured] = React.useState(false);
  const [docDialogOpen, setDocDialogOpen] = React.useState(false);
  const [sendDialogOpen, setSendDialogOpen] = React.useState(false);
  const [activeDocForSend, setActiveDocForSend] = React.useState<ClinicalDocumentDTO | null>(null);
  const [activeShareUrl, setActiveShareUrl] = React.useState<string | null>(null);
  const [revokingDocId, setRevokingDocId] = React.useState<string | null>(null);
  const [noteTitle, setNoteTitle] = React.useState("");
  const [noteDateIso, setNoteDateIso] = React.useState(() => formatDateISOKeyUTC3(new Date()));
  const [noteContent, setNoteContent] = React.useState("");
  const [savingNote, setSavingNote] = React.useState(false);
  const [busyPackageId, setBusyPackageId] = React.useState<string | null>(null);

  const filtered = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return patients;
    const digits = q.replace(/\D/g, "");
    return patients.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        (p.phone && p.phone.toLowerCase().includes(q)) ||
        (digits.length > 0 && p.cpf && p.cpf.includes(digits)) ||
        (p.email && p.email.toLowerCase().includes(q)),
    );
  }, [patients, search]);

  const historyReqIdRef = React.useRef(0);

  const handleSheetResizeStart = React.useCallback((event: React.PointerEvent<HTMLDivElement>) => {
    event.preventDefault();
    setIsResizingSheet(true);

    const prevUserSelect = document.body.style.userSelect;
    const prevCursor = document.body.style.cursor;
    document.body.style.userSelect = "none";
    document.body.style.cursor = "ew-resize";

    const handlePointerMove = (moveEvent: PointerEvent) => {
      const maxWidth = Math.max(420, Math.min(1120, window.innerWidth - 24));
      const nextWidth = Math.round(Math.min(maxWidth, Math.max(380, window.innerWidth - moveEvent.clientX)));
      setSheetWidth(nextWidth);
    };

    const handlePointerUp = () => {
      setIsResizingSheet(false);
      document.body.style.userSelect = prevUserSelect;
      document.body.style.cursor = prevCursor;
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerup", handlePointerUp);
    };

    window.addEventListener("pointermove", handlePointerMove);
    window.addEventListener("pointerup", handlePointerUp);
  }, []);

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
    if (!phone.trim()) {
      clientErrors.phone = ["O WhatsApp do paciente é obrigatório."];
    } else if (!isValidPhoneBR(phone)) {
      clientErrors.phone = ["Informe um WhatsApp válido com DDD (ex: (00) 90000-0000)."];
    }
    if (!cpf.trim()) {
      clientErrors.cpf = ["O CPF do paciente é obrigatório."];
    } else if (!isValidCPF(cpf)) {
      clientErrors.cpf = ["CPF inválido. Confira os 11 dígitos."];
    }
    if (!email.trim()) {
      clientErrors.email = ["O e-mail do paciente é obrigatório."];
    } else if (!isValidEmail(email)) {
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
        phone: phone.trim(),
        email: email.trim(),
        cpf: cpf.trim(),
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

  const handleOpenHistory = async (patient: PatientDTO, initialTab: "sessions" | "notes" | "documents" = "sessions") => {
    const reqId = ++historyReqIdRef.current;
    setSheetTab(initialTab);
    setHistoryOpen(true);
    setHistoryLoading(true);
    setHistoryData(null);
    setClinicalNotes([]);
    setClinicalDocs([]);
    setNoteTitle("");
    setNoteContent("");
    setNoteDateIso(formatDateISOKeyUTC3(new Date()));

    try {
      const [historyRes, notesRes, docsRes] = await Promise.all([
        getPatientHistoryAction(patient.id),
        isPro ? getClinicalNotesForPatientAction(patient.id) : Promise.resolve(null),
        isPro ? listClinicalDocumentsForPatientAction(patient.id) : Promise.resolve(null),
      ]);

      // Ignore stale responses if the clinician closed or switched to another patient mid-flight.
      if (reqId !== historyReqIdRef.current) return;

      if (!historyRes.success || !historyRes.data) {
        toast.error(historyRes.message);
        setHistoryOpen(false);
        return;
      }
      setHistoryData(historyRes.data);
      setPatients((prev) => prev.map((item) => (item.id === historyRes.data!.patient.id ? historyRes.data!.patient : item)));
      if (notesRes?.success && notesRes.data) {
        setClinicalNotes(notesRes.data);
      }
      if (docsRes?.success && docsRes.data) {
        setClinicalDocs(docsRes.data.documents);
        setWhatsappCloudConfigured(docsRes.data.whatsappCloudConfigured);
      }
    } catch (error) {
      if (reqId !== historyReqIdRef.current) return;
      toast.error(getFriendlyErrorMessage(error, "Erro ao carregar histórico."));
      setHistoryOpen(false);
    } finally {
      if (reqId === historyReqIdRef.current) {
        setHistoryLoading(false);
      }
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

  const refreshClinicalDocuments = React.useCallback(
    async (patientId: string) => {
      if (!isPro) return;
      try {
        const docsRes = await listClinicalDocumentsForPatientAction(patientId);
        if (docsRes.success && docsRes.data) {
          setClinicalDocs(docsRes.data.documents);
          setWhatsappCloudConfigured(docsRes.data.whatsappCloudConfigured);
        }
      } catch {
        // Silent background refresh; initial optimistic state remains visible
      }
    },
    [isPro],
  );

  const handleRevokeDocument = async (documentId: string) => {
    setRevokingDocId(documentId);
    try {
      const res = await revokeClinicalDocumentAction(documentId);
      if (!res.success) {
        toast.error(res.message);
        return;
      }
      toast.success(res.message);
      setClinicalDocs((prev) => prev.map((d) => (d.id === documentId ? { ...d, status: "REVOKED", revokedAt: new Date().toISOString() } : d)));
    } catch (error) {
      toast.error(getFriendlyErrorMessage(error, "Erro ao revogar documento."));
    } finally {
      setRevokingDocId(null);
    }
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <Link
            href="/painel"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[#005EFF] hover:underline"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Voltar para a Agenda
          </Link>
          <h1 className="mt-2 text-2xl font-semibold tracking-tight text-[#0F1D3A] sm:text-3xl">Cadastro de Pacientes</h1>
          <p className="mt-1 text-sm text-[#51607A]">
            Salve WhatsApp, valor padrão, CPF e pacotes uma única vez — o Psiquia preenche automaticamente ao agendar.
          </p>
        </div>

        <Button
          type="button"
          onClick={openCreate}
          className="h-10 rounded-xl px-5 font-semibold shadow-sm"
        >
          <Plus className="h-4 w-4" />
          Novo Paciente
        </Button>
      </div>

      {/* Search & Count */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative w-full sm:max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-[#51607A]/60" />
          <Input
            placeholder="Buscar por nome, WhatsApp ou CPF..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="rounded-xl border-[#DFE6F2] bg-white pl-9 text-[#0F1D3A] placeholder:text-[#51607A]/60"
          />
        </div>
        <Badge
          variant="secondary"
          className="w-fit gap-1.5 border border-[#DFE6F2] bg-white px-3 py-1 text-xs font-medium text-[#51607A]"
        >
          <Users className="h-3.5 w-3.5 text-[#005EFF]" />
          {patients.length} {patients.length === 1 ? "paciente cadastrado" : "pacientes cadastrados"}
        </Badge>
      </div>

      {/* Patients List */}
      {filtered.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-[#DFE6F2] bg-[#FFFFFF] px-6 py-14 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#005EFF]/10 text-[#005EFF]">
            <Users className="h-6 w-6" />
          </div>
          <h3 className="mt-4 text-base font-semibold text-[#0F1D3A]">
            {patients.length === 0 ? "Nenhum paciente cadastrado ainda" : "Nenhum paciente encontrado"}
          </h3>
          <p className="mt-1 max-w-md text-sm text-[#51607A]">
            {patients.length === 0
              ? "Cadastre seus pacientes com WhatsApp, CPF, valor da sessão e pacotes para agilizar seus agendamentos."
              : "Tente buscar com outro termo."}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {filtered.map((p) => {
            return (
              <div
                key={p.id}
                className="flex flex-col justify-between rounded-2xl border border-[#DFE6F2] bg-[#FFFFFF] p-5 shadow-[0_1px_2px_rgba(0,27,94,0.04)] transition-all hover:border-[#005EFF]/30 hover:shadow-md"
              >
                <div className="space-y-3.5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <h3 className="discreet-blur truncate text-[15px] font-semibold text-[#0F1D3A]">{p.name}</h3>
                      <div className="discreet-blur mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#51607A]">
                        {p.phone && (
                          <span className="inline-flex items-center gap-1 tabular-nums">
                            <Phone className="h-3 w-3 text-[#005EFF]/80" />
                            {p.phone}
                          </span>
                        )}
                        {p.cpf && <span className="tabular-nums">CPF: {formatCPF(p.cpf)}</span>}
                        {p.email && (
                          <span className="inline-flex items-center gap-1 truncate">
                            <Mail className="h-3 w-3 text-[#005EFF]/80" />
                            {p.email}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-1">
                      {typeof p.defaultPriceCents === "number" && p.defaultPriceCents > 0 && (
                        <Badge
                          variant="purpleSoft"
                          className="discreet-blur mr-1 shrink-0 font-semibold tabular-nums"
                        >
                          {formatBRL(p.defaultPriceCents)}
                        </Badge>
                      )}
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        onClick={() => openEdit(p)}
                        aria-label={`Editar ${p.name}`}
                        className="h-8 w-8 rounded-lg text-[#51607A] hover:bg-[#005EFF]/10 hover:text-[#005EFF]"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </Button>
                      <AlertDialog>
                        <AlertDialogTrigger asChild>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            aria-label={`Excluir ${p.name}`}
                            className="h-8 w-8 rounded-lg text-[#51607A]/75 hover:bg-red-50 hover:text-[#C62828]"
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

                  {/* Package & Session Stats */}
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge
                      variant={p.packageCredits > 0 ? "purpleSoft" : "secondary"}
                      className="gap-1 font-medium"
                    >
                      <Package className="h-3 w-3" />
                      Pacote: {p.packageCredits}
                      {p.packageTotal > 0 ? `/${p.packageTotal}` : ""} {p.packageCredits === 1 ? "crédito" : "créditos"}
                    </Badge>
                    <Badge
                      variant="secondary"
                      className="gap-1 bg-[#F5F8FD] font-medium text-[#51607A]"
                    >
                      <CalendarClock className="h-3 w-3 text-[#005EFF]/75" />
                      {p.appointmentCount} {p.appointmentCount === 1 ? "sessão" : "sessões"}
                    </Badge>
                    {p.unpaidCount > 0 && (
                      <Badge
                        variant="outline"
                        className="border-amber-200 bg-amber-50 text-[11px] font-medium text-amber-800"
                      >
                        {p.unpaidCount} pendente{p.unpaidCount > 1 ? "s" : ""}
                      </Badge>
                    )}
                  </div>

                  {p.notes && <p className="discreet-blur line-clamp-2 text-xs text-[#51607A]">{p.notes}</p>}
                </div>

                <div className="mt-4 flex flex-wrap items-center gap-1.5 border-t border-[#DFE6F2] pt-3.5">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => handleOpenHistory(p, "sessions")}
                    className="h-8 rounded-lg border-[#DFE6F2] bg-white px-2.5 text-xs font-medium text-[#0F1D3A] hover:border-[#005EFF]/35 hover:bg-[#F5F8FD]"
                  >
                    <History className="h-3.5 w-3.5 text-[#005EFF]" />
                    Histórico
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => handleOpenHistory(p, "notes")}
                    className="h-8 rounded-lg border-[#DFE6F2] bg-white px-2.5 text-xs font-medium text-[#0F1D3A] hover:border-[#005EFF]/35 hover:bg-[#F5F8FD]"
                  >
                    <FileLock2 className="h-3.5 w-3.5 text-[#005EFF]" />
                    Prontuário
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => handleOpenHistory(p, "documents")}
                    className="h-8 rounded-lg border-[#DFE6F2] bg-white px-2.5 text-xs font-medium text-[#0F1D3A] hover:border-[#005EFF]/35 hover:bg-[#F5F8FD]"
                  >
                    <FileText className="h-3.5 w-3.5 text-[#005EFF]" />
                    Documentos
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={busyPackageId === p.id}
                    onClick={() => handleAddPackage(p, 4)}
                    className="h-8 rounded-lg border-[#DFE6F2] bg-white px-2.5 text-xs font-medium text-[#0F1D3A] hover:border-[#005EFF]/35 hover:bg-[#F5F8FD]"
                  >
                    <Package className="h-3.5 w-3.5 text-[#005EFF]" />
                    {busyPackageId === p.id ? "..." : "+4 Pacote"}
                  </Button>
                  {p.phone && (
                    <Button
                      asChild
                      variant="outline"
                      size="sm"
                      className="ml-auto h-8 rounded-lg border-emerald-200 bg-emerald-50/40 px-2.5 text-xs font-medium text-emerald-700 hover:bg-emerald-50"
                    >
                      <a
                        href={buildWhatsAppUrl(p.phone, `Olá ${extractFirstName(p.name)}, tudo bem?`)}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        <MessageCircle className="h-3.5 w-3.5" />
                        WhatsApp
                      </a>
                    </Button>
                  )}
                </div>
              </div>
            );
          })}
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
              <Label htmlFor="p-name">Nome completo *</Label>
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
                  className="discreet-blur pl-9"
                  maxLength={120}
                  required
                />
              </div>
              {fieldErrors.name?.[0] && <p className="text-xs font-medium text-[#C62828]">{fieldErrors.name[0]}</p>}
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="p-phone">WhatsApp *</Label>
                <Input
                  id="p-phone"
                  type="tel"
                  inputMode="tel"
                  value={phone}
                  onChange={(e) => {
                    setPhone(masks.phoneNumber(e.target.value));
                    if (fieldErrors.phone) setFieldErrors((prev) => ({ ...prev, phone: undefined }));
                  }}
                  aria-invalid={Boolean(fieldErrors.phone?.[0])}
                  placeholder="(00) 90000-0000"
                  maxLength={15}
                  className="discreet-blur tabular-nums"
                  required
                />
                {fieldErrors.phone?.[0] && <p className="text-xs font-medium text-[#C62828]">{fieldErrors.phone[0]}</p>}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="p-cpf">CPF *</Label>
                <Input
                  id="p-cpf"
                  inputMode="numeric"
                  value={cpf}
                  onChange={(e) => {
                    setCpf(masks.cpf(e.target.value));
                    if (fieldErrors.cpf) setFieldErrors((prev) => ({ ...prev, cpf: undefined }));
                  }}
                  aria-invalid={Boolean(fieldErrors.cpf?.[0])}
                  placeholder="000.000.000-00"
                  maxLength={14}
                  className="discreet-blur tabular-nums"
                  required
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
                    className="discreet-blur pl-9 tabular-nums"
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
              <Label htmlFor="p-email">E-mail *</Label>
              <Input
                id="p-email"
                type="email"
                value={email}
                onChange={(e) => {
                  setEmail(masks.email(e.target.value));
                  if (fieldErrors.email) setFieldErrors((prev) => ({ ...prev, email: undefined }));
                }}
                aria-invalid={Boolean(fieldErrors.email?.[0])}
                placeholder="paciente@email.com"
                maxLength={120}
                className="discreet-blur"
                required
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
                className="discreet-blur"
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
        onOpenChange={(nextOpen) => {
          if (!nextOpen) historyReqIdRef.current += 1;
          setHistoryOpen(nextOpen);
        }}
      >
        <SheetContent
          style={{ width: `min(100vw, ${sheetWidth}px)` }}
          className={`max-w-none p-0 ${isResizingSheet ? "transition-none" : ""}`}
        >
          {/* Left-edge horizontal resize handle */}
          <div
            role="separator"
            aria-orientation="vertical"
            aria-label="Redimensionar painel horizontalmente"
            title="Arraste para redimensionar (duplo clique para restaurar)"
            onPointerDown={handleSheetResizeStart}
            onDoubleClick={() => setSheetWidth(512)}
            className="group absolute inset-y-0 left-0 z-20 hidden w-2.5 cursor-ew-resize items-center justify-center sm:flex"
          >
            <div
              className={`h-14 w-1 rounded-full transition-colors ${
                isResizingSheet ? "bg-[#005EFF]" : "bg-[#DFE6F2] group-hover:bg-[#005EFF]/70"
              }`}
            />
          </div>

          <SheetHeader className="bg-[#FFFFFF] pb-3">
            <SheetTitle className="discreet-blur">{historyData?.patient.name ?? "Prontuário do Paciente"}</SheetTitle>
            <SheetDescription>Histórico de sessões e evoluções clínicas criptografadas (LGPD / CFP)</SheetDescription>

            <Tabs
              value={sheetTab}
              onValueChange={(v) => {
                const nextTab = v as "sessions" | "notes" | "documents";
                setSheetTab(nextTab);
                if (nextTab === "documents" && historyData) {
                  void refreshClinicalDocuments(historyData.patient.id);
                }
              }}
              className="mt-3 w-full"
            >
              <TabsList className="grid w-full grid-cols-3">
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
                  Prontuário
                </TabsTrigger>
                <TabsTrigger
                  value="documents"
                  className="gap-1.5 text-xs"
                >
                  <FileText className="h-3.5 w-3.5" />
                  Documentos ({clinicalDocs.length})
                </TabsTrigger>
              </TabsList>
            </Tabs>
          </SheetHeader>

          <div className="min-h-0 flex-1 overflow-y-auto p-6">
            {historyLoading ? (
              <div className="flex items-center justify-center py-12 text-sm text-[#282828]/60 gap-2">
                <Loader2 className="h-4 w-4 animate-spin text-[#005EFF]" />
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
                          <p className="text-sm font-semibold text-[#0F1D3A] tabular-nums">
                            {formatDateDDMMYY(dateObj)} • {formatHourUTC3(dateObj)}
                          </p>
                          <p className="text-xs text-[#282828]/60">
                            {appt.durationMinutes} min
                            {typeof appt.priceCents === "number" && appt.priceCents > 0 ? (
                              <span className="discreet-blur">{` • ${formatBRL(appt.priceCents)}`}</span>
                            ) : null}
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
              <div className="rounded-2xl border border-[#005EFF]/25 bg-[#005EFF]/4 p-6 text-center">
                <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl bg-[#005EFF] text-[#FFFFFF]">
                  <Lock className="h-5 w-5" />
                </div>
                <Badge
                  variant="purpleSoft"
                  className="mt-3 gap-1"
                >
                  <Crown className="h-3 w-3" />
                  Exclusivo Psiquia Pro
                </Badge>
                <h3 className="mt-2 text-base font-semibold text-[#0F1D3A]">
                  {sheetTab === "documents" ? "Documentos Psicológicos (CFP nº 06/2019)" : "Prontuário Simplificado Criptografado"}
                </h3>
                <p className="mt-1.5 text-xs leading-relaxed text-[#282828]/70">
                  {sheetTab === "documents" ? (
                    <>
                      Emita <strong>Declarações de Comparecimento</strong>, <strong>Atestados Psicológicos</strong>, <strong>Encaminhamentos</strong>{" "}
                      e <strong>Laudos Psicológicos</strong> em PDF e envie ao paciente por WhatsApp ou E-mail com link protegido.
                    </>
                  ) : (
                    <>
                      Registre a evolução cronológica de cada sessão com criptografia <strong>AES-256-GCM</strong> vinculada ao paciente (LGPD / CFP).
                    </>
                  )}
                </p>
                <Button
                  asChild
                  size="sm"
                  className="mt-4 rounded-xl font-bold"
                >
                  <Link
                    href="/planos"
                    onClick={() => setHistoryOpen(false)}
                  >
                    Liberar com Psiquia Pro
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </Button>
              </div>
            ) : sheetTab === "documents" ? (
              <div className="space-y-4">
                <div className="flex items-center justify-between gap-2 rounded-xl border border-[#005EFF]/20 bg-[#005EFF]/5 p-3">
                  <div className="text-xs text-[#282828]/80">
                    <p className="font-bold text-[#005EFF]">Documentos Psicológicos (CFP nº 06/2019)</p>
                    <p className="mt-0.5 text-[11px] text-[#282828]/65">
                      Declaração, Atestado, Encaminhamento e Laudo Psicológico em PDF com envio direto.
                    </p>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => setDocDialogOpen(true)}
                    className="shrink-0 gap-1.5 rounded-xl bg-[#005EFF] font-bold text-white hover:bg-[#004AD4]"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Emitir
                  </Button>
                </div>

                {clinicalDocs.length === 0 ? (
                  <p className="rounded-xl border border-[#E5E5E5] p-6 text-center text-xs text-[#282828]/60">
                    Nenhum documento psicológico emitido para este paciente ainda.
                  </p>
                ) : (
                  <div className="space-y-3">
                    {clinicalDocs.map((doc) => {
                      const meta = CLINICAL_DOCUMENT_TYPE_META[doc.documentType];
                      const isRevoked = doc.status === "REVOKED";
                      return (
                        <div
                          key={doc.id}
                          className={`rounded-xl border bg-[#FFFFFF] p-4 space-y-3 ${isRevoked ? "border-[#E5E5E5] opacity-65" : "border-[#E5E5E5]"}`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <Badge
                                  variant="purpleSoft"
                                  className="text-[10px]"
                                >
                                  {meta.shortLabel}
                                </Badge>
                                <Badge
                                  variant={doc.status === "SENT" ? "default" : doc.status === "REVOKED" ? "secondary" : "outline"}
                                  className="text-[10px]"
                                >
                                  {CLINICAL_DOCUMENT_STATUS_LABELS[doc.status]}
                                </Badge>
                                <span className="discreet-blur font-mono text-[10px] text-[#282828]/55">{doc.documentCode}</span>
                              </div>
                              <p className="discreet-blur mt-1.5 text-sm font-semibold text-[#0F1D3A]">{doc.title}</p>
                              <p className="text-[11px] text-[#282828]/60 tabular-nums">
                                Sessão: {formatDateDDMMYY(new Date(doc.sessionDate))} • Emitido em {formatDateDDMMYY(new Date(doc.issuedAt))}
                              </p>
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-2 pt-1">
                            {!isRevoked && (
                              <Button
                                type="button"
                                size="sm"
                                onClick={() => {
                                  setActiveDocForSend(doc);
                                  setActiveShareUrl(null);
                                  setSendDialogOpen(true);
                                }}
                                className="h-8 gap-1.5 rounded-lg bg-[#005EFF] px-3 text-xs font-semibold text-white hover:bg-[#004AD4]"
                              >
                                <Send className="h-3.5 w-3.5" />
                                {doc.status === "SENT" ? "Reenviar" : "Enviar"}
                              </Button>
                            )}

                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              asChild
                              className="h-8 gap-1.5 rounded-lg px-3 text-xs"
                            >
                              <a
                                href={`/api/documents/${doc.id}/pdf`}
                                target="_blank"
                                rel="noopener noreferrer"
                              >
                                <Download className="h-3.5 w-3.5" />
                                PDF
                              </a>
                            </Button>

                            {!isRevoked && (
                              <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                disabled={revokingDocId === doc.id}
                                onClick={() => handleRevokeDocument(doc.id)}
                                className="ml-auto h-8 gap-1 px-2 text-xs text-[#C62828] hover:bg-red-50 hover:text-[#C62828]"
                              >
                                {revokingDocId === doc.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Ban className="h-3.5 w-3.5" />}
                                Revogar
                              </Button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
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
                  <p className="text-xs font-extrabold uppercase tracking-wider text-[#005EFF]">Nova evolução clínica</p>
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
                      className="flex w-full rounded-xl border border-[#E5E5E5] bg-[#FFFFFF] px-3 py-2 text-sm text-[#282828] placeholder:text-[#282828]/40 focus:outline-none focus:ring-2 focus:ring-[#005EFF]"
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
                            <p className="discreet-blur text-sm font-semibold text-[#0F1D3A]">{note.title}</p>
                            <p className="text-[11px] font-semibold text-[#005EFF] tabular-nums">{formatDateDDMMYY(new Date(note.sessionDate))}</p>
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
                        <p className="discreet-blur whitespace-pre-wrap text-xs leading-relaxed text-[#282828]/85">{note.content}</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </SheetContent>
      </Sheet>

      {historyData && (
        <>
          <ClinicalDocumentDialog
            open={docDialogOpen}
            onOpenChange={setDocDialogOpen}
            patientId={historyData.patient.id}
            patientName={historyData.patient.name}
            onCreated={(doc, shareUrl, waCloud) => {
              setClinicalDocs((prev) => [doc, ...prev.filter((d) => d.id !== doc.id)]);
              setWhatsappCloudConfigured(waCloud);
              setActiveDocForSend(doc);
              setActiveShareUrl(shareUrl);
              setSendDialogOpen(true);
              void refreshClinicalDocuments(historyData.patient.id);
            }}
          />

          <DocumentSendDialog
            open={sendDialogOpen}
            onOpenChange={setSendDialogOpen}
            document={activeDocForSend}
            initialShareUrl={activeShareUrl}
            patientName={historyData.patient.name}
            patientPhone={historyData.patient.phone}
            patientEmail={historyData.patient.email}
            patientHasCpf={Boolean(historyData.patient.cpf && historyData.patient.cpf.replace(/\D/g, "").length === 11)}
            whatsappCloudConfigured={whatsappCloudConfigured}
            onSent={(docId, sentAt) => {
              setClinicalDocs((prev) => prev.map((d) => (d.id === docId ? { ...d, status: "SENT", sentAt } : d)));
            }}
          />
        </>
      )}
    </div>
  );
}
