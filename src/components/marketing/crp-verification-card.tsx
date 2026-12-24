"use client";

import * as React from "react";
import { CheckCircle2, FileCheck2, FileUp, Loader2, ShieldAlert, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { submitCrpVerificationAction } from "@/actions/directory";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  ALLOWED_CRP_DOCUMENT_MIME_TYPES,
  MAX_CRP_DOCUMENT_BYTES,
  formatCrpVerificationStatusLabel,
  isValidCrpCode,
  type CrpVerificationStatus,
} from "@/modules/directory/domain/crp-validation";

interface CrpVerificationCardProps {
  crpCode: string;
  onCrpCodeChange: (value: string) => void;
  hasCrpDocument: boolean;
  crpDocumentName: string | null;
  crpVerificationStatus: CrpVerificationStatus;
  crpRejectionReason: string | null;
  onSubmitted: (data: {
    crpCode: string;
    crpDocumentName: string | null;
    crpVerificationStatus: CrpVerificationStatus;
  }) => void;
}

export function CrpVerificationCard({
  crpCode,
  onCrpCodeChange,
  hasCrpDocument,
  crpDocumentName,
  crpVerificationStatus,
  crpRejectionReason,
  onSubmitted,
}: CrpVerificationCardProps) {
  const [pendingDocDataUrl, setPendingDocDataUrl] = React.useState<string | null>(null);
  const [pendingDocName, setPendingDocName] = React.useState<string | null>(null);
  const [savingCrp, setSavingCrp] = React.useState(false);
  const [crpError, setCrpError] = React.useState<string | null>(null);
  const crpFileInputRef = React.useRef<HTMLInputElement | null>(null);

  const handleCrpFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setCrpError(null);
    const file = e.target.files?.[0];
    if (!file) return;

    if (!(ALLOWED_CRP_DOCUMENT_MIME_TYPES as readonly string[]).includes(file.type)) {
      const msg = "Formato inválido. Envie uma foto JPG, PNG, WebP ou um arquivo PDF do seu CRP.";
      setCrpError(msg);
      toast.error(msg);
      e.target.value = "";
      return;
    }

    if (file.size > MAX_CRP_DOCUMENT_BYTES) {
      const msg = "O arquivo ultrapassa o limite de 2 MB. Reduza o tamanho e tente novamente.";
      setCrpError(msg);
      toast.error(msg);
      e.target.value = "";
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setPendingDocDataUrl(reader.result);
        setPendingDocName(file.name);
      }
    };
    reader.onerror = () => {
      const msg = "Não foi possível ler o arquivo selecionado. Tente novamente.";
      setCrpError(msg);
      toast.error(msg);
    };
    reader.readAsDataURL(file);
  };

  const handleSaveCrp = async (e: React.FormEvent) => {
    e.preventDefault();
    setCrpError(null);

    if (!isValidCrpCode(crpCode)) {
      const msg = "Informe um código de CRP válido (ex.: 06/123456, regiões 01 a 24).";
      setCrpError(msg);
      toast.error(msg);
      return;
    }

    if (!pendingDocDataUrl && !hasCrpDocument) {
      const msg = "Anexe a foto ou PDF da sua Carteira de Identidade Profissional (CRP).";
      setCrpError(msg);
      toast.error(msg);
      return;
    }

    setSavingCrp(true);
    try {
      const res = await submitCrpVerificationAction({
        crpCode: crpCode.trim(),
        documentDataUrl: pendingDocDataUrl ?? undefined,
        documentName: pendingDocName ?? undefined,
      });

      if (!res.success || !res.data) {
        setCrpError(res.message);
        toast.error(res.message);
        return;
      }

      onSubmitted({
        crpCode: res.data.crpCode,
        crpDocumentName: res.data.crpDocumentName,
        crpVerificationStatus: res.data.crpVerificationStatus,
      });
      setPendingDocDataUrl(null);
      setPendingDocName(null);
      if (crpFileInputRef.current) {
        crpFileInputRef.current.value = "";
      }
      toast.success(res.message);
    } catch {
      const msg = "Não foi possível enviar os dados do seu CRP agora. Tente novamente.";
      setCrpError(msg);
      toast.error(msg);
    } finally {
      setSavingCrp(false);
    }
  };

  return (
    <Card className="rounded-2xl border-[#DFE6F2] shadow-xs">
      <CardHeader className="pb-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-1">
            <CardTitle className="flex items-center gap-2 text-lg font-bold text-[#0F1D3A]">
              <ShieldCheck className="h-5 w-5 text-[#005EFF]" />
              Comprovação de Registro Profissional (CRP)
            </CardTitle>
            <CardDescription className="text-[#51607A]">
              Para garantir que apenas psicólogos habilitados apareçam na página Psicólogos, informe seu código de CRP e anexe sua carteira ou declaração do Conselho Regional de Psicologia.
            </CardDescription>
          </div>
          <Badge
            variant="outline"
            className={
              crpVerificationStatus === "VERIFIED"
                ? "rounded-full border-[#0D9488]/30 bg-[#ECFDFB] text-xs font-semibold text-[#0F766E]"
                : crpVerificationStatus === "REJECTED"
                  ? "rounded-full border-red-200 bg-red-50 text-xs font-semibold text-red-700"
                  : "rounded-full border-amber-200 bg-amber-50 text-xs font-semibold text-amber-800"
            }
          >
            {crpVerificationStatus === "VERIFIED" ? (
              <CheckCircle2 className="mr-1 h-3.5 w-3.5" />
            ) : (
              <ShieldAlert className="mr-1 h-3.5 w-3.5" />
            )}
            {formatCrpVerificationStatusLabel(crpVerificationStatus)}
          </Badge>
        </div>
      </CardHeader>
      <CardContent>
        <form
          onSubmit={handleSaveCrp}
          className="space-y-4"
        >
          <div className="grid grid-cols-1 gap-4 md:grid-cols-12">
            <div className="space-y-1.5 md:col-span-4">
              <Label
                htmlFor="crpCode"
                className="text-xs font-semibold text-[#0F1D3A]"
              >
                Código do CRP *
              </Label>
              <Input
                id="crpCode"
                value={crpCode}
                onChange={(e) => {
                  onCrpCodeChange(e.target.value);
                  setCrpError(null);
                }}
                placeholder="06/123456"
                maxLength={24}
                className="discreet-blur rounded-xl border-[#DFE6F2]"
              />
              <p className="text-[11px] text-[#51607A]">
                Formato: região (01 a 24) + número, ex.: <span className="font-medium text-[#0F1D3A]">06/123456</span>
              </p>
            </div>

            <div className="space-y-1.5 md:col-span-8">
              <Label
                htmlFor="crpDocument"
                className="text-xs font-semibold text-[#0F1D3A]"
              >
                Documento do CRP (Carteira Profissional ou Declaração) *
              </Label>
              <div className="flex flex-wrap items-center gap-3 rounded-xl border border-dashed border-[#D6D2E4] bg-[#F5F8FD]/70 px-4 py-3">
                <input
                  ref={crpFileInputRef}
                  id="crpDocument"
                  type="file"
                  accept=".jpg,.jpeg,.png,.webp,.pdf,image/jpeg,image/png,image/webp,application/pdf"
                  onChange={handleCrpFileChange}
                  className="hidden"
                />
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => crpFileInputRef.current?.click()}
                  className="gap-1.5 rounded-xl border-[#DFE6F2] bg-white text-xs font-semibold text-[#0F1D3A] hover:border-[#005EFF]/40 hover:bg-[#EBF3FF]/40"
                >
                  <FileUp className="h-3.5 w-3.5 text-[#005EFF]" />
                  {hasCrpDocument || pendingDocName ? "Trocar documento" : "Anexar foto ou PDF"}
                </Button>
                <div className="min-w-0 flex-1 text-xs text-[#51607A]">
                  {pendingDocName ? (
                    <span className="inline-flex items-center gap-1.5 font-medium text-[#005EFF]">
                      <FileCheck2 className="h-4 w-4 shrink-0" />
                      <span className="truncate">Pronto para enviar: {pendingDocName}</span>
                    </span>
                  ) : hasCrpDocument ? (
                    <span className="inline-flex items-center gap-1.5 font-medium text-[#0F766E]">
                      <FileCheck2 className="h-4 w-4 shrink-0" />
                      <span className="truncate">Documento anexado: {crpDocumentName ?? "documento-crp"}</span>
                    </span>
                  ) : (
                    <span>JPG, PNG, WebP ou PDF (máx. 2 MB). Nunca exibido publicamente.</span>
                  )}
                </div>
              </div>
            </div>
          </div>

          {crpVerificationStatus === "REJECTED" && crpRejectionReason && (
            <p className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
              Motivo da recusa: {crpRejectionReason}
            </p>
          )}

          {crpError && (
            <p className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
              {crpError}
            </p>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <p className="text-[11px] text-[#51607A]">
              Seu documento fica restrito à comprovação do registro profissional (LGPD) e não aparece na página pública.
            </p>
            <Button
              type="submit"
              disabled={savingCrp}
              className="gap-2 rounded-xl bg-[#005EFF] px-5 text-white hover:bg-[#004AD4]"
            >
              {savingCrp ? <Loader2 className="h-4 w-4 animate-spin" /> : <ShieldCheck className="h-4 w-4" />}
              {savingCrp ? "Validando..." : "Salvar e validar CRP"}
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
