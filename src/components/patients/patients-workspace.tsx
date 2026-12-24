"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowLeft, Plus, Search, Users } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { createClinicalNoteAction, deleteClinicalNoteAction, getClinicalNotesForPatientAction, type ClinicalNoteDTO } from "@/actions/clinical-notes";
import { listClinicalDocumentsForPatientAction, revokeClinicalDocumentAction, type ClinicalDocumentDTO } from "@/actions/clinical-documents";
import { ClinicalDocumentDialog } from "@/components/patients/clinical-document-dialog";
import { DocumentSendDialog } from "@/components/patients/document-send-dialog";
import {
  addPatientPackageAction,
  deletePatientAction,
  getPatientHistoryAction,
  type PatientDTO,
  type PatientHistoryDTO,
} from "@/actions/patients";
import { formatDateISOKeyUTC3 } from "@/shared/datetime/date-utils";
import { getFriendlyErrorMessage } from "@/shared/errors/friendly-errors";
import { PatientCard } from "@/components/patients/patient-card";
import { PatientFormDialog } from "@/components/patients/patient-form-dialog";
import { PatientHistorySheet } from "@/components/patients/patient-history-sheet";

interface PatientsWorkspaceProps {
  initialPatients: PatientDTO[];
  isPro?: boolean;
}

export function PatientsWorkspace({ initialPatients, isPro = false }: PatientsWorkspaceProps) {
  const [patients, setPatients] = React.useState<PatientDTO[]>(initialPatients);
  const [search, setSearch] = React.useState("");

  const [dialogOpen, setDialogOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<PatientDTO | null>(null);

  const [historyOpen, setHistoryOpen] = React.useState(false);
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

  const openCreate = () => {
    setEditing(null);
    setDialogOpen(true);
  };

  const openEdit = (p: PatientDTO) => {
    setEditing(p);
    setDialogOpen(true);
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
        // Silent background refresh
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
          {filtered.map((p) => (
            <PatientCard
              key={p.id}
              patient={p}
              busyPackage={busyPackageId === p.id}
              onEdit={openEdit}
              onDelete={handleDelete}
              onOpenHistory={handleOpenHistory}
              onAddPackage={handleAddPackage}
            />
          ))}
        </div>
      )}

      <PatientFormDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        editing={editing}
        onSaved={(saved, isEdit) => {
          setPatients((prev) => {
            const next = isEdit ? prev.map((item) => (item.id === saved.id ? saved : item)) : [...prev, saved];
            return next.sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
          });
        }}
      />

      <PatientHistorySheet
        open={historyOpen}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) historyReqIdRef.current += 1;
          setHistoryOpen(nextOpen);
        }}
        isPro={isPro}
        sheetTab={sheetTab}
        onSheetTabChange={(nextTab) => {
          setSheetTab(nextTab);
          if (nextTab === "documents" && historyData) {
            void refreshClinicalDocuments(historyData.patient.id);
          }
        }}
        historyLoading={historyLoading}
        historyData={historyData}
        clinicalNotes={clinicalNotes}
        clinicalDocs={clinicalDocs}
        noteTitle={noteTitle}
        onNoteTitleChange={setNoteTitle}
        noteDateIso={noteDateIso}
        onNoteDateIsoChange={setNoteDateIso}
        noteContent={noteContent}
        onNoteContentChange={setNoteContent}
        savingNote={savingNote}
        revokingDocId={revokingDocId}
        onSaveClinicalNote={handleSaveClinicalNote}
        onDeleteClinicalNote={handleDeleteClinicalNote}
        onRevokeDocument={handleRevokeDocument}
        onOpenCreateDoc={() => setDocDialogOpen(true)}
        onOpenSendDoc={(doc) => {
          setActiveDocForSend(doc);
          setActiveShareUrl(null);
          setSendDialogOpen(true);
        }}
      />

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
