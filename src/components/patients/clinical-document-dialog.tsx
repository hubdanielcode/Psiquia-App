"use client";

import * as React from "react";
import { ClipboardCheck, FileBadge2, FileCheck2, FileText, Loader2, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  createClinicalDocumentAction,
  type ClinicalDocumentDTO,
} from "@/actions/clinical-documents";
import {
  buildDefaultClinicalDocumentTemplate,
  CLINICAL_DOCUMENT_TYPE_META,
  CLINICAL_DOCUMENT_TYPES,
  type ClinicalDocumentType,
} from "@/modules/clinical/domain/clinical-documents";
import { formatDateISOKeyUTC3, isoDateToDDMMYY } from "@/shared/datetime/date-utils";

interface ClinicalDocumentDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  patientId: string;
  patientName: string;
  appointmentId?: string | null;
  defaultSessionDateIso?: string;
  defaultStartTime?: string;
  defaultEndTime?: string;
  onCreated: (doc: ClinicalDocumentDTO, shareUrl: string, whatsappCloudConfigured: boolean) => void;
}

const TYPE_ICONS: Record<ClinicalDocumentType, React.ReactNode> = {
  DECLARATION: <FileCheck2 className="h-4 w-4" />,
  CERTIFICATE: <FileBadge2 className="h-4 w-4" />,
  REFERRAL: <FileText className="h-4 w-4" />,
  REPORT: <ClipboardCheck className="h-4 w-4" />,
};

export function ClinicalDocumentDialog({
  open,
  onOpenChange,
  patientId,
  patientName,
  appointmentId = null,
  defaultSessionDateIso,
  defaultStartTime = "14:00",
  defaultEndTime = "14:50",
  onCreated,
}: ClinicalDocumentDialogProps) {
  const initialDate = defaultSessionDateIso || formatDateISOKeyUTC3(new Date());

  const [documentType, setDocumentType] = React.useState<ClinicalDocumentType>("DECLARATION");
  const [sessionDateIso, setSessionDateIso] = React.useState(initialDate);
  const [startTime, setStartTime] = React.useState(defaultStartTime);
  const [endTime, setEndTime] = React.useState(defaultEndTime);
  const [modality, setModality] = React.useState<"Online" | "Presencial">("Online");
  const [recipientSpecialty, setRecipientSpecialty] = React.useState("Médico(a) Psiquiatra");
  const [companionName, setCompanionName] = React.useState("");
  const [daysOff, setDaysOff] = React.useState("");
  const [cidCode, setCidCode] = React.useState("");
  const [title, setTitle] = React.useState("");
  const [purpose, setPurpose] = React.useState("");
  const [evaluationProcedure, setEvaluationProcedure] = React.useState("");
  const [body, setBody] = React.useState("");
  const [conclusion, setConclusion] = React.useState("");
  const [submitting, setSubmitting] = React.useState(false);
  const [errorMessage, setErrorMessage] = React.useState<string | null>(null);

  const applyTemplate = React.useCallback(
    (
      type: ClinicalDocumentType,
      dateIso: string,
      start: string,
      end: string,
      mod: "Online" | "Presencial",
      specialty: string,
    ) => {
      const dateLabel = isoDateToDDMMYY(dateIso) || dateIso;
      const tpl = buildDefaultClinicalDocumentTemplate({
        documentType: type,
        patientName,
        sessionDateLabel: dateLabel,
        startTime: start,
        endTime: end,
        modality: mod,
        recipientSpecialty: specialty,
      });
      setTitle(tpl.title);
      setPurpose(tpl.purpose);
      setEvaluationProcedure(tpl.evaluationProcedure ?? "");
      setBody(tpl.body);
      setConclusion(tpl.conclusion ?? "");
    },
    [patientName],
  );

  React.useEffect(() => {
    if (!open) return;
    const dateIso = defaultSessionDateIso || formatDateISOKeyUTC3(new Date());
    setDocumentType("DECLARATION");
    setSessionDateIso(dateIso);
    setStartTime(defaultStartTime);
    setEndTime(defaultEndTime);
    setModality("Online");
    setRecipientSpecialty("Médico(a) Psiquiatra");
    setCompanionName("");
    setDaysOff("");
    setCidCode("");
    setErrorMessage(null);
    applyTemplate("DECLARATION", dateIso, defaultStartTime, defaultEndTime, "Online", "Médico(a) Psiquiatra");
  }, [open, defaultSessionDateIso, defaultStartTime, defaultEndTime, applyTemplate]);

  const handleSelectType = (nextType: ClinicalDocumentType) => {
    setDocumentType(nextType);
    setErrorMessage(null);
    applyTemplate(nextType, sessionDateIso, startTime, endTime, modality, recipientSpecialty);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setSubmitting(true);

    try {
      const res = await createClinicalDocumentAction({
        patientId,
        appointmentId,
        documentType,
        title,
        sessionDateIso,
        purpose: purpose || null,
        body,
        startTime: documentType === "DECLARATION" ? startTime : null,
        endTime: documentType === "DECLARATION" ? endTime : null,
        modality: documentType === "DECLARATION" ? modality : null,
        recipientSpecialty: documentType === "REFERRAL" ? recipientSpecialty : null,
        daysOff: documentType === "CERTIFICATE" && daysOff ? Number(daysOff) : null,
        cidCode: documentType === "CERTIFICATE" && cidCode ? cidCode : null,
        companionName: documentType === "DECLARATION" && companionName ? companionName : null,
        evaluationProcedure: documentType === "REPORT" ? evaluationProcedure : null,
        conclusion: documentType === "REPORT" ? conclusion : null,
      });

      if (!res.success || !res.data) {
        setErrorMessage(res.message);
        toast.error(res.message);
        return;
      }

      toast.success(res.message);
      onOpenChange(false);
      onCreated(res.data.document, res.data.shareUrl, res.data.whatsappCloudConfigured);
    } catch {
      setErrorMessage("Não foi possível emitir o documento agora.");
      toast.error("Não foi possível emitir o documento agora.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-[600px]">
        <DialogHeader>
          <DialogTitle>Emitir Documento Psicológico</DialogTitle>
          <DialogDescription>
            Conforme Resolução CFP nº 06/2019 para{" "}
            <strong className="text-[#0F1D3A]" data-privacy-blur="true">
              {patientName}
            </strong>
            . Após emitir, você poderá enviar em 1 clique por WhatsApp ou E-mail.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {CLINICAL_DOCUMENT_TYPES.map((type) => {
              const meta = CLINICAL_DOCUMENT_TYPE_META[type];
              const active = documentType === type;
              return (
                <button
                  key={type}
                  type="button"
                  onClick={() => handleSelectType(type)}
                  className={`flex flex-col items-start gap-1 rounded-xl border p-3 text-left transition-all ${
                    active
                      ? "border-[#005EFF] bg-[#005EFF]/5 text-[#0F1D3A] ring-1 ring-[#005EFF]"
                      : "border-[#DFE6F2] bg-white text-[#51607A] hover:border-[#005EFF]/40"
                  }`}
                >
                  <div className={`flex items-center gap-1.5 text-xs font-semibold ${active ? "text-[#005EFF]" : ""}`}>
                    {TYPE_ICONS[type]}
                    <span>{meta.shortLabel}</span>
                  </div>
                  <span className="text-[11px] leading-snug text-[#51607A]">{meta.cfpReference}</span>
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="doc-date">Data do atendimento</Label>
              <Input
                id="doc-date"
                type="date"
                required
                value={sessionDateIso}
                onChange={(e) => setSessionDateIso(e.target.value)}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="doc-title">Título interno</Label>
              <Input
                id="doc-title"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Ex.: Declaração de Comparecimento"
              />
            </div>
          </div>

          {documentType === "DECLARATION" && (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="space-y-1.5">
                <Label htmlFor="doc-start">Início</Label>
                <Input
                  id="doc-start"
                  type="time"
                  required
                  value={startTime}
                  onChange={(e) => setStartTime(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="doc-end">Término</Label>
                <Input
                  id="doc-end"
                  type="time"
                  required
                  value={endTime}
                  onChange={(e) => setEndTime(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="doc-modality">Modalidade</Label>
                <div className="flex gap-1.5">
                  {(["Online", "Presencial"] as const).map((m) => (
                    <Button
                      key={m}
                      type="button"
                      size="sm"
                      variant={modality === m ? "default" : "outline"}
                      onClick={() => setModality(m)}
                      className="flex-1"
                    >
                      {m}
                    </Button>
                  ))}
                </div>
              </div>
              <div className="space-y-1.5 sm:col-span-3">
                <Label htmlFor="doc-companion">Acompanhante (opcional)</Label>
                <Input
                  id="doc-companion"
                  value={companionName}
                  onChange={(e) => setCompanionName(e.target.value)}
                  placeholder="Nome do responsável/acompanhante, se aplicável"
                />
              </div>
            </div>
          )}

          {documentType === "REFERRAL" && (
            <div className="space-y-1.5">
              <Label htmlFor="doc-specialty">Profissional / Especialidade de destino</Label>
              <Input
                id="doc-specialty"
                required
                value={recipientSpecialty}
                onChange={(e) => setRecipientSpecialty(e.target.value)}
                placeholder="Ex.: Médico(a) Psiquiatra, Neurologista, Fonoaudiólogo(a)"
              />
            </div>
          )}

          <div className="space-y-1.5">
            <Label htmlFor="doc-purpose">
              {documentType === "REPORT"
                ? "1. Descrição da demanda (obrigatória — CFP nº 06/2019)"
                : `Finalidade ${documentType === "CERTIFICATE" ? "(obrigatória — CFP nº 06/2019)" : "(opcional)"}`}
            </Label>
            <Input
              id="doc-purpose"
              required={documentType === "CERTIFICATE" || documentType === "REPORT"}
              value={purpose}
              onChange={(e) => setPurpose(e.target.value)}
              placeholder={
                documentType === "REPORT"
                  ? "Descreva quem solicitou e qual a demanda da avaliação psicológica"
                  : "Ex.: Para fins de comprovação junto ao empregador"
              }
            />
          </div>

          {documentType === "REPORT" && (
            <div className="space-y-1.5">
              <Label htmlFor="doc-procedure">2. Procedimento (técnicas, instrumentos e sessões)</Label>
              <textarea
                id="doc-procedure"
                rows={3}
                required
                value={evaluationProcedure}
                onChange={(e) => setEvaluationProcedure(e.target.value)}
                placeholder="Descreva os métodos, testes/instrumentos SATEPSI e quantidade de sessões realizadas..."
                className="w-full rounded-xl border border-[#DFE6F2] bg-white px-3 py-2 text-sm text-[#0F1D3A] focus:border-[#005EFF] focus:outline-none focus:ring-2 focus:ring-[#005EFF]/20"
              />
            </div>
          )}

          {documentType === "CERTIFICATE" && (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="doc-days">Dias de afastamento sugeridos (opcional)</Label>
                <Input
                  id="doc-days"
                  type="number"
                  min={1}
                  max={180}
                  value={daysOff}
                  onChange={(e) => setDaysOff(e.target.value)}
                  placeholder="Ex.: 3"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="doc-cid">CID-10/11 (somente com autorização do paciente)</Label>
                <Input
                  id="doc-cid"
                  value={cidCode}
                  onChange={(e) => setCidCode(e.target.value)}
                  placeholder="Ex.: F41.1"
                />
              </div>
            </div>
          )}

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <Label htmlFor="doc-body">
                {documentType === "REPORT" ? "3. Análise" : "Texto do documento"}
              </Label>
              <button
                type="button"
                onClick={() =>
                  applyTemplate(documentType, sessionDateIso, startTime, endTime, modality, recipientSpecialty)
                }
                className="text-xs font-medium text-[#005EFF] hover:underline"
              >
                Restaurar modelo CFP
              </button>
            </div>
            <textarea
              id="doc-body"
              rows={documentType === "REPORT" ? 5 : 6}
              required
              value={body}
              onChange={(e) => setBody(e.target.value)}
              className="w-full rounded-xl border border-[#DFE6F2] bg-white px-3 py-2 text-sm text-[#0F1D3A] focus:border-[#005EFF] focus:outline-none focus:ring-2 focus:ring-[#005EFF]/20"
            />
          </div>

          {documentType === "REPORT" && (
            <div className="space-y-1.5">
              <Label htmlFor="doc-conclusion">4. Conclusão</Label>
              <textarea
                id="doc-conclusion"
                rows={4}
                required
                value={conclusion}
                onChange={(e) => setConclusion(e.target.value)}
                placeholder="Síntese conclusiva, encaminhamentos e recomendações..."
                className="w-full rounded-xl border border-[#DFE6F2] bg-white px-3 py-2 text-sm text-[#0F1D3A] focus:border-[#005EFF] focus:outline-none focus:ring-2 focus:ring-[#005EFF]/20"
              />
            </div>
          )}

          <div className="flex items-center gap-2 rounded-xl border border-[#DFE6F2] bg-[#FAF9FC] px-3 py-2 text-xs text-[#51607A]">
            <ShieldCheck className="h-4 w-4 shrink-0 text-[#005EFF]" />
            <span>
              Conteúdo criptografado com AES-256-GCM. Seu nome, CRP e CPF do perfil serão inseridos automaticamente no PDF.
            </span>
          </div>

          {errorMessage && (
            <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">{errorMessage}</p>
          )}

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={submitting}>
              Cancelar
            </Button>
            <Button type="submit" disabled={submitting} className="gap-2 bg-[#005EFF] text-white hover:bg-[#004AD4]">
              {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
              <span>Emitir e Enviar</span>
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
