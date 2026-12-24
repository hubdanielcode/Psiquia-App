"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { FileCheck2, FileUp, Loader2, ShieldAlert, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { submitCrpVerificationAction } from "@/actions/directory";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  ALLOWED_CRP_DOCUMENT_MIME_TYPES,
  MAX_CRP_DOCUMENT_BYTES,
  isValidCrpCode,
} from "@/modules/directory/domain/crp-validation";

interface CrpResubmissionFormProps {
  initialCrpCode: string;
  currentCrpDocumentName: string | null;
  currentIdentityDocumentName: string | null;
  rejectionReason: string | null;
}

export function CrpResubmissionForm({
  initialCrpCode,
  currentCrpDocumentName,
  currentIdentityDocumentName,
  rejectionReason,
}: CrpResubmissionFormProps) {
  const router = useRouter();
  const [crpCode, setCrpCode] = React.useState(initialCrpCode);
  const [newCrpDataUrl, setNewCrpDataUrl] = React.useState<string | null>(null);
  const [newCrpFileName, setNewCrpFileName] = React.useState<string | null>(null);
  const [newIdDataUrl, setNewIdDataUrl] = React.useState<string | null>(null);
  const [newIdFileName, setNewIdFileName] = React.useState<string | null>(null);
  const [submitting, setSubmitting] = React.useState(false);
  const [errorMessage, setErrorMessage] = React.useState<string | null>(null);

  const crpInputRef = React.useRef<HTMLInputElement | null>(null);
  const idInputRef = React.useRef<HTMLInputElement | null>(null);

  const handleFileSelect = (
    e: React.ChangeEvent<HTMLInputElement>,
    target: "crp" | "identity"
  ) => {
    setErrorMessage(null);
    const file = e.target.files?.[0];
    if (!file) return;

    if (!(ALLOWED_CRP_DOCUMENT_MIME_TYPES as readonly string[]).includes(file.type)) {
      const msg = "Formato inválido. Envie uma imagem JPG, PNG, WebP ou um arquivo PDF.";
      setErrorMessage(msg);
      toast.error(msg);
      e.target.value = "";
      return;
    }

    if (file.size > MAX_CRP_DOCUMENT_BYTES) {
      const msg = "O arquivo ultrapassa o limite de 2 MB. Reduza o tamanho e tente novamente.";
      setErrorMessage(msg);
      toast.error(msg);
      e.target.value = "";
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        if (target === "crp") {
          setNewCrpDataUrl(reader.result);
          setNewCrpFileName(file.name);
        } else {
          setNewIdDataUrl(reader.result);
          setNewIdFileName(file.name);
        }
      }
    };
    reader.onerror = () => {
      const msg = "Não foi possível ler o arquivo selecionado. Tente novamente.";
      setErrorMessage(msg);
      toast.error(msg);
    };
    reader.readAsDataURL(file);
  };

  const hasAtLeastOneNewFile = Boolean(newCrpDataUrl || newIdDataUrl);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    if (!isValidCrpCode(crpCode)) {
      const msg = "Informe um código de CRP válido (ex.: 06/123456, regiões 01 a 24).";
      setErrorMessage(msg);
      toast.error(msg);
      return;
    }

    if (!hasAtLeastOneNewFile) {
      const msg =
        "Anexe pelo menos um novo arquivo (Carteira do CRP ou Documento de Identidade RG/CNH) para reenviar.";
      setErrorMessage(msg);
      toast.error(msg);
      return;
    }

    setSubmitting(true);
    try {
      const res = await submitCrpVerificationAction({
        crpCode: crpCode.trim(),
        documentDataUrl: newCrpDataUrl ?? undefined,
        documentName: newCrpFileName ?? undefined,
        identityDocumentDataUrl: newIdDataUrl ?? undefined,
        identityDocumentName: newIdFileName ?? undefined,
      });

      if (!res.success) {
        setErrorMessage(res.message);
        toast.error(res.message);
        return;
      }

      toast.success("Documentos reenviados para análise!");
      router.replace("/crp-em-analise");
      router.refresh();
    } catch {
      const msg = "Não foi possível reenviar seus documentos agora. Tente novamente em instantes.";
      setErrorMessage(msg);
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4 rounded-2xl border border-[#DFE6F2] bg-[#F5F8FD]/60 p-4 sm:p-5">
      {rejectionReason && (
        <div className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 p-3 text-xs leading-relaxed text-red-800">
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-red-600" aria-hidden="true" />
          <div>
            <p className="font-semibold">Motivo da recusa</p>
            <p className="mt-0.5">{rejectionReason}</p>
          </div>
        </div>
      )}

      <div className="space-y-1.5">
        <Label htmlFor="resubmit-crp-code" className="text-xs font-semibold text-[#0F1D3A]">
          Número do CRP
        </Label>
        <Input
          id="resubmit-crp-code"
          value={crpCode}
          onChange={(e) => setCrpCode(e.target.value)}
          placeholder="Ex.: 06/123456"
          maxLength={24}
          className="h-10 rounded-xl bg-white"
        />
      </div>

      <div className="space-y-3">
        <p className="text-xs text-[#51607A]">
          Anexe um novo arquivo para o documento que precisa ser corrigido (ou para os dois). Pelo menos um arquivo novo é obrigatório.
        </p>

        {/* CRP Document */}
        <div className="space-y-1.5 rounded-xl border border-[#DFE6F2] bg-white p-3">
          <Label className="text-xs font-semibold text-[#0F1D3A]">
            Carteira de Identidade Profissional (CRP) ou certidão oficial
          </Label>
          <input
            ref={crpInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp,application/pdf"
            onChange={(e) => handleFileSelect(e, "crp")}
            className="hidden"
          />
          <div className="flex flex-wrap items-center gap-2.5 pt-1">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => crpInputRef.current?.click()}
              className="gap-1.5 rounded-xl border-[#DFE6F2] text-xs font-semibold text-[#0F1D3A]"
            >
              <FileUp className="h-3.5 w-3.5 text-[#005EFF]" />
              {newCrpFileName ? "Trocar novo arquivo" : "Enviar novo CRP"}
            </Button>
            <div className="min-w-0 flex-1 text-xs text-[#51607A]">
              {newCrpFileName ? (
                <span className="inline-flex items-center gap-1.5 font-medium text-[#005EFF]">
                  <FileCheck2 className="h-4 w-4 shrink-0" />
                  <span className="truncate">Novo arquivo: {newCrpFileName}</span>
                </span>
              ) : currentCrpDocumentName ? (
                <span className="truncate">Atual mantido se não trocar: {currentCrpDocumentName}</span>
              ) : (
                <span>JPG, PNG, WebP ou PDF (máx. 2 MB)</span>
              )}
            </div>
          </div>
        </div>

        {/* Identity Document (RG / CNH) */}
        <div className="space-y-1.5 rounded-xl border border-[#DFE6F2] bg-white p-3">
          <Label className="text-xs font-semibold text-[#0F1D3A]">
            Documento de Identidade com foto (RG ou CNH)
          </Label>
          <input
            ref={idInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp,application/pdf"
            onChange={(e) => handleFileSelect(e, "identity")}
            className="hidden"
          />
          <div className="flex flex-wrap items-center gap-2.5 pt-1">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => idInputRef.current?.click()}
              className="gap-1.5 rounded-xl border-[#DFE6F2] text-xs font-semibold text-[#0F1D3A]"
            >
              <FileUp className="h-3.5 w-3.5 text-[#0D9488]" />
              {newIdFileName ? "Trocar novo arquivo" : "Enviar novo RG/CNH"}
            </Button>
            <div className="min-w-0 flex-1 text-xs text-[#51607A]">
              {newIdFileName ? (
                <span className="inline-flex items-center gap-1.5 font-medium text-[#0D9488]">
                  <FileCheck2 className="h-4 w-4 shrink-0" />
                  <span className="truncate">Novo arquivo: {newIdFileName}</span>
                </span>
              ) : currentIdentityDocumentName ? (
                <span className="truncate">Atual mantido se não trocar: {currentIdentityDocumentName}</span>
              ) : (
                <span>JPG, PNG, WebP ou PDF (máx. 2 MB)</span>
              )}
            </div>
          </div>
        </div>
      </div>

      {errorMessage && (
        <p className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
          {errorMessage}
        </p>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
        <p className="text-[11px] text-[#51607A]">
          Os arquivos ficam restritos à validação do seu registro profissional (LGPD).
        </p>
        <Button
          type="submit"
          disabled={submitting || !hasAtLeastOneNewFile}
          className="gap-2 rounded-xl bg-[#005EFF] px-5 font-semibold text-white hover:bg-[#004AD4]"
        >
          {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <ShieldCheck className="h-4 w-4" />}
          {submitting ? "Enviando..." : "Reenviar para análise"}
        </Button>
      </div>
    </form>
  );
}
