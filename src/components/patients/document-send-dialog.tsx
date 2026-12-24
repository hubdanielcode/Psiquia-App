"use client";

import * as React from "react";
import { Check, Copy, Download, ExternalLink, Loader2, Mail, MessageCircle, Send, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { regenerateDocumentShareLinkAction, sendClinicalDocumentAction, type ClinicalDocumentDTO } from "@/actions/clinical-documents";
import { CLINICAL_DOCUMENT_TYPE_META } from "@/modules/clinical/domain/clinical-documents";
import { formatDateDDMMYY } from "@/shared/datetime/date-utils";

interface DocumentSendDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  document: ClinicalDocumentDTO | null;
  initialShareUrl?: string | null;
  patientName: string;
  patientPhone?: string | null;
  patientEmail?: string | null;
  patientHasCpf?: boolean;
  whatsappCloudConfigured?: boolean;
  onSent?: (documentId: string, sentAt: string) => void;
}

function extractShareToken(url: string | null): string | null {
  if (!url) return null;
  const match = /\/documentos\/([A-Za-z0-9_-]{20,128})$/.exec(url.trim());
  return match?.[1] ?? null;
}

export function DocumentSendDialog({
  open,
  onOpenChange,
  document,
  initialShareUrl,
  patientName,
  patientPhone,
  patientEmail,
  patientHasCpf = true,
  whatsappCloudConfigured = false,
  onSent,
}: DocumentSendDialogProps) {
  const [shareUrl, setShareUrl] = React.useState<string | null>(initialShareUrl ?? null);
  const [busyChannel, setBusyChannel] = React.useState<"WHATSAPP_LINK" | "WHATSAPP_CLOUD" | "EMAIL" | "LINK" | null>(null);
  const [copied, setCopied] = React.useState(false);

  React.useEffect(() => {
    setShareUrl(initialShareUrl ?? null);
    setCopied(false);
  }, [initialShareUrl, document?.id, open]);

  if (!document) return null;

  const meta = CLINICAL_DOCUMENT_TYPE_META[document.documentType];
  const hasPhone = Boolean(patientPhone?.trim());
  const hasEmail = Boolean(patientEmail?.trim());

  const handleSend = async (channel: "WHATSAPP_LINK" | "WHATSAPP_CLOUD" | "EMAIL") => {
    setBusyChannel(channel);
    try {
      const res = await sendClinicalDocumentAction({
        documentId: document.id,
        channel,
        existingShareToken: extractShareToken(shareUrl),
      });
      if (!res.success || !res.data) {
        toast.error(res.message);
        return;
      }

      setShareUrl(res.data.shareUrl);
      onSent?.(document.id, res.data.sentAt);
      toast.success(res.message);

      if (channel === "WHATSAPP_LINK" && res.data.whatsappUrl) {
        window.open(res.data.whatsappUrl, "_blank", "noopener,noreferrer");
      }
    } catch {
      toast.error("Não foi possível enviar o documento agora.");
    } finally {
      setBusyChannel(null);
    }
  };

  const handleCopyLink = async () => {
    setBusyChannel("LINK");
    try {
      let urlToCopy = shareUrl;
      if (!urlToCopy) {
        const regen = await regenerateDocumentShareLinkAction(document.id);
        if (!regen.success || !regen.data) {
          toast.error(regen.message);
          return;
        }
        urlToCopy = regen.data.shareUrl;
        setShareUrl(urlToCopy);
      }

      await navigator.clipboard.writeText(urlToCopy);
      setCopied(true);
      toast.success("Link seguro copiado para a área de transferência!");
      setTimeout(() => setCopied(false), 2500);
    } catch {
      toast.error("Não foi possível copiar o link.");
    } finally {
      setBusyChannel(null);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
    >
      <DialogContent className="sm:max-w-125">
        <DialogHeader>
          <div className="flex items-center gap-2">
            <Badge
              variant="outline"
              className="border-[#005EFF]/30 bg-[#005EFF]/5 text-[#005EFF]"
            >
              {meta.shortLabel}
            </Badge>
            <span className="text-xs font-mono text-[#51607A]">{document.documentCode}</span>
          </div>
          <DialogTitle className="mt-1">Enviar documento ao paciente</DialogTitle>
          <DialogDescription>
            {meta.label} emitido em {formatDateDDMMYY(new Date(document.issuedAt))} para{" "}
            <strong
              className="text-[#0F1D3A]"
              data-privacy-blur="true"
            >
              {patientName}
            </strong>
            .
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3 py-2">
          <div className="rounded-xl border border-[#DFE6F2] bg-[#FAF9FC] p-3 text-xs text-[#51607A]">
            <div className="flex items-start gap-2">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#005EFF]" />
              <p>
                Por sigilo (CFP/LGPD), enviamos apenas o <strong>link protegido</strong> — o conteúdo do documento nunca aparece no texto da mensagem.
                Se o paciente tiver CPF cadastrado, os 4 últimos dígitos serão solicitados antes do download do PDF.
              </p>
            </div>
          </div>

          {!patientHasCpf && (
            <div className="rounded-xl border border-amber-200 bg-amber-50/80 p-3 text-xs text-amber-900">
              Este paciente ainda não tem <strong>CPF cadastrado</strong> — o link abrirá sem a trava dos 4 últimos
              dígitos. Cadastre o CPF no perfil do paciente para aumentar a proteção do documento.
            </div>
          )}

          <div className="grid gap-2.5">
            {whatsappCloudConfigured && (
              <Button
                type="button"
                disabled={!hasPhone || busyChannel !== null}
                onClick={() => handleSend("WHATSAPP_CLOUD")}
                className="h-11 justify-start gap-2.5 bg-[#128C7E] text-white hover:bg-[#0E7266]"
              >
                {busyChannel === "WHATSAPP_CLOUD" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                <span>Enviar automaticamente via WhatsApp Cloud</span>
              </Button>
            )}

            <Button
              type="button"
              variant={whatsappCloudConfigured ? "outline" : "default"}
              disabled={!hasPhone || busyChannel !== null}
              onClick={() => handleSend("WHATSAPP_LINK")}
              className={
                whatsappCloudConfigured ? "h-11 justify-start gap-2.5" : "h-11 justify-start gap-2.5 bg-[#128C7E] text-white hover:bg-[#0E7266]"
              }
            >
              {busyChannel === "WHATSAPP_LINK" ? <Loader2 className="h-4 w-4 animate-spin" /> : <MessageCircle className="h-4 w-4" />}
              <span>{hasPhone ? "Enviar pelo WhatsApp (1 clique)" : "WhatsApp não cadastrado no perfil do paciente"}</span>
              {hasPhone && <ExternalLink className="ml-auto h-3.5 w-3.5 opacity-70" />}
            </Button>

            <Button
              type="button"
              variant="outline"
              disabled={!hasEmail || busyChannel !== null}
              onClick={() => handleSend("EMAIL")}
              className="h-11 justify-start gap-2.5"
            >
              {busyChannel === "EMAIL" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Mail className="h-4 w-4 text-[#005EFF]" />}
              <span>
                {hasEmail ? (
                  <>
                    Enviar por E-mail (<span className="discreet-blur">{patientEmail}</span>)
                  </>
                ) : (
                  "E-mail não cadastrado no perfil do paciente"
                )}
              </span>
            </Button>

            <div className="grid grid-cols-2 gap-2.5 pt-1">
              <Button
                type="button"
                variant="outline"
                disabled={busyChannel !== null}
                onClick={handleCopyLink}
                className="h-10 gap-2"
              >
                {busyChannel === "LINK" ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : copied ? (
                  <Check className="h-4 w-4 text-emerald-600" />
                ) : (
                  <Copy className="h-4 w-4" />
                )}
                <span>{copied ? "Link copiado!" : "Copiar link seguro"}</span>
              </Button>

              <Button
                type="button"
                variant="outline"
                asChild
                className="h-10 gap-2"
              >
                <a
                  href={`/api/documents/${document.id}/pdf`}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <Download className="h-4 w-4" />
                  <span>Baixar PDF</span>
                </a>
              </Button>
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
