"use client";

import * as React from "react";
import Link from "next/link";
import {
  ArrowRight,
  Ban,
  CheckCircle2,
  Crown,
  Download,
  FileLock2,
  FileText,
  History,
  Loader2,
  Lock,
  Plus,
  Send,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { ClinicalNoteDTO } from "@/actions/clinical-notes";
import type { ClinicalDocumentDTO } from "@/actions/clinical-documents";
import { CLINICAL_DOCUMENT_STATUS_LABELS, CLINICAL_DOCUMENT_TYPE_META } from "@/modules/clinical/domain/clinical-documents";
import type { PatientHistoryDTO } from "@/actions/patients";
import { formatBRL } from "@/modules/assistant/domain/assistant-utils";
import { masks } from "@/shared/validation/masks";
import { formatDateDDMMYY, formatHourUTC3 } from "@/shared/datetime/date-utils";

interface PatientHistorySheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  isPro: boolean;
  sheetTab: "sessions" | "notes" | "documents";
  onSheetTabChange: (tab: "sessions" | "notes" | "documents") => void;
  historyLoading: boolean;
  historyData: PatientHistoryDTO | null;
  clinicalNotes: ClinicalNoteDTO[];
  clinicalDocs: ClinicalDocumentDTO[];
  noteTitle: string;
  onNoteTitleChange: (v: string) => void;
  noteDateIso: string;
  onNoteDateIsoChange: (v: string) => void;
  noteContent: string;
  onNoteContentChange: (v: string) => void;
  savingNote: boolean;
  revokingDocId: string | null;
  onSaveClinicalNote: (e: React.FormEvent) => void;
  onDeleteClinicalNote: (noteId: string) => void;
  onRevokeDocument: (docId: string) => void;
  onOpenCreateDoc: () => void;
  onOpenSendDoc: (doc: ClinicalDocumentDTO) => void;
}

export function PatientHistorySheet({
  open,
  onOpenChange,
  isPro,
  sheetTab,
  onSheetTabChange,
  historyLoading,
  historyData,
  clinicalNotes,
  clinicalDocs,
  noteTitle,
  onNoteTitleChange,
  noteDateIso,
  onNoteDateIsoChange,
  noteContent,
  onNoteContentChange,
  savingNote,
  revokingDocId,
  onSaveClinicalNote,
  onDeleteClinicalNote,
  onRevokeDocument,
  onOpenCreateDoc,
  onOpenSendDoc,
}: PatientHistorySheetProps) {
  const [sheetWidth, setSheetWidth] = React.useState<number>(512);
  const [isResizingSheet, setIsResizingSheet] = React.useState(false);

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

  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
    >
      <SheetContent
        style={{ width: `min(100vw, ${sheetWidth}px)` }}
        className={`max-w-none p-0 ${isResizingSheet ? "transition-none" : ""}`}
      >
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
            onValueChange={(v) => onSheetTabChange(v as "sessions" | "notes" | "documents")}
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
            <div className="flex items-center justify-center gap-2 py-12 text-sm text-[#282828]/60">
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
                        <p className="text-sm font-semibold tabular-nums text-[#0F1D3A]">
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
                    Emita <strong>Declarações de Comparecimento</strong>, <strong>Atestados Psicológicos</strong>, <strong>Encaminhamentos</strong> e{" "}
                    <strong>Laudos Psicológicos</strong> em PDF e envie ao paciente por WhatsApp ou E-mail com link protegido.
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
                  onClick={() => onOpenChange(false)}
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
                  onClick={onOpenCreateDoc}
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
                    const isUnreadable = Boolean(doc.decryptionFailed);
                    return (
                      <div
                        key={doc.id}
                        className={`space-y-3 rounded-xl border bg-[#FFFFFF] p-4 ${isRevoked ? "border-[#E5E5E5] opacity-65" : "border-[#E5E5E5]"}`}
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
                            <p className="text-[11px] tabular-nums text-[#282828]/60">
                              Sessão: {formatDateDDMMYY(new Date(doc.sessionDate))} • Emitido em {formatDateDDMMYY(new Date(doc.issuedAt))}
                            </p>
                          </div>
                        </div>

                        {isUnreadable && (
                          <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                            Não foi possível abrir este documento. Fale com o suporte.
                          </p>
                        )}

                        <div className="flex flex-wrap items-center gap-2 pt-1">
                          {!isRevoked && !isUnreadable && (
                            <Button
                              type="button"
                              size="sm"
                              onClick={() => onOpenSendDoc(doc)}
                              className="h-8 gap-1.5 rounded-lg bg-[#005EFF] px-3 text-xs font-semibold text-white hover:bg-[#004AD4]"
                            >
                              <Send className="h-3.5 w-3.5" />
                              {doc.status === "SENT" ? "Reenviar" : "Enviar"}
                            </Button>
                          )}

                          {!isUnreadable && (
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
                          )}

                          {!isRevoked && (
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              disabled={revokingDocId === doc.id}
                              onClick={() => onRevokeDocument(doc.id)}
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
                onSubmit={onSaveClinicalNote}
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
                      onChange={(e) => onNoteTitleChange(masks.clinicalNoteTitle(e.target.value))}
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
                      onChange={(e) => onNoteDateIsoChange(e.target.value)}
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
                    onChange={(e) => onNoteContentChange(e.target.value)}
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
                      className="space-y-2 rounded-xl border border-[#E5E5E5] bg-[#FFFFFF] p-4"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="discreet-blur text-sm font-semibold text-[#0F1D3A]">{note.title}</p>
                          <p className="text-[11px] font-semibold tabular-nums text-[#005EFF]">{formatDateDDMMYY(new Date(note.sessionDate))}</p>
                        </div>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          onClick={() => onDeleteClinicalNote(note.id)}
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
  );
}
