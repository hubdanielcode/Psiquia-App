"use client";

import * as React from "react";
import { AlertCircle, CheckCircle2, Download, FileText, Loader2, Lock, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { BrandLogo } from "@/components/layout/brand-logo";
import { formatDateDDMMYY } from "@/shared/datetime/date-utils";

interface PublicDocumentMetadata {
  documentCode: string;
  documentType: string;
  documentTypeLabel: string;
  cfpReference: string;
  title: string;
  patientName: string;
  professionalName: string;
  professionalTitle: string | null;
  professionalRegistry: string | null;
  sessionDate: string;
  issuedAt: string;
}

interface PublicDocumentViewerProps {
  token: string;
  requiresCpfCheck: boolean;
  initialMetadata?: PublicDocumentMetadata | null;
  initialError?: string | null;
}

export function PublicDocumentViewer({
  token,
  requiresCpfCheck,
  initialMetadata = null,
  initialError = null,
}: PublicDocumentViewerProps) {
  const [cpfLast4, setCpfLast4] = React.useState("");
  const [metadata, setMetadata] = React.useState<PublicDocumentMetadata | null>(initialMetadata);
  const [error, setError] = React.useState<string | null>(initialError);
  const [loading, setLoading] = React.useState(false);
  const [downloading, setDownloading] = React.useState(false);

  const handleUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await fetch(`/api/public/documents/${encodeURIComponent(token)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ cpfLast4: cpfLast4.replace(/\D/g, ""), mode: "meta" }),
      });
      const json = (await res.json().catch(() => null)) as (PublicDocumentMetadata & { error?: string }) | null;
      if (!res.ok || !json || json.error) {
        setError(json?.error ?? "Não foi possível validar o acesso.");
        return;
      }
      setMetadata(json);
    } catch {
      setError("Erro de conexão ao validar o documento. Tente novamente.");
    } finally {
      setLoading(false);
    }
  };

  const handleDownloadPdf = async () => {
    setError(null);
    setDownloading(true);
    try {
      const res = await fetch(`/api/public/documents/${encodeURIComponent(token)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ cpfLast4: cpfLast4.replace(/\D/g, ""), mode: "pdf" }),
      });
      if (!res.ok) {
        const json = (await res.json().catch(() => null)) as { error?: string } | null;
        setError(json?.error ?? "Não foi possível baixar o PDF agora.");
        return;
      }

      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `documento-${(metadata?.documentCode || "Psiquia").toLowerCase()}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch {
      setError("Erro ao baixar o PDF. Tente novamente.");
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F5F8FD] px-4 py-10">
      <div className="mx-auto max-w-lg space-y-6">
        <div className="flex justify-center">
          <BrandLogo href="/" />
        </div>

        <div className="rounded-2xl border border-[#DFE6F2] bg-white p-6 shadow-sm sm:p-8">
          {error && !metadata && initialError ? (
            <div className="space-y-3 text-center">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-red-50 text-red-600">
                <AlertCircle className="h-6 w-6" />
              </div>
              <h1 className="text-lg font-semibold text-[#0F1D3A]">Documento indisponível</h1>
              <p className="text-sm text-[#51607A]">{error}</p>
            </div>
          ) : !metadata && requiresCpfCheck ? (
            <form onSubmit={handleUnlock} className="space-y-5">
              <div className="space-y-2 text-center">
                <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[#005EFF]/10 text-[#005EFF]">
                  <Lock className="h-5 w-5" />
                </div>
                <h1 className="text-xl font-semibold text-[#0F1D3A]">Documento protegido</h1>
                <p className="text-sm text-[#51607A]">
                  Para proteger sua privacidade, informe os <strong>4 últimos dígitos do seu CPF</strong> para acessar e
                  baixar o documento.
                </p>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="cpf-last4">4 últimos dígitos do CPF</Label>
                <Input
                  id="cpf-last4"
                  inputMode="numeric"
                  maxLength={4}
                  required
                  value={cpfLast4}
                  onChange={(e) => setCpfLast4(e.target.value.replace(/\D/g, "").slice(0, 4))}
                  placeholder="0000"
                  className="h-12 text-center font-mono text-lg tracking-[0.4em]"
                />
              </div>

              {error && (
                <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">{error}</p>
              )}

              <Button
                type="submit"
                disabled={loading || cpfLast4.length !== 4}
                className="h-11 w-full gap-2 bg-[#005EFF] text-white hover:bg-[#004AD4]"
              >
                {loading && <Loader2 className="h-4 w-4 animate-spin" />}
                <span>Liberar documento</span>
              </Button>
            </form>
          ) : metadata ? (
            <div className="space-y-5">
              <div className="flex items-start gap-3">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#005EFF]/10 text-[#005EFF]">
                  <FileText className="h-5 w-5" />
                </div>
                <div>
                  <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700">
                    <CheckCircle2 className="h-3.5 w-3.5" /> Documento verificado
                  </span>
                  <h1 className="text-lg font-semibold text-[#0F1D3A]">{metadata.documentTypeLabel}</h1>
                  <p className="text-xs text-[#51607A]">{metadata.cfpReference}</p>
                </div>
              </div>

              <div className="space-y-2.5 rounded-xl border border-[#DFE6F2] bg-[#FAF9FC] p-4 text-sm">
                <div className="flex justify-between gap-4">
                  <span className="text-[#51607A]">Paciente</span>
                  <span className="font-medium text-[#0F1D3A] text-right">{metadata.patientName}</span>
                </div>
                <div className="flex justify-between gap-4">
                  <span className="text-[#51607A]">Profissional</span>
                  <span className="font-medium text-[#0F1D3A] text-right">{metadata.professionalName}</span>
                </div>
                {metadata.professionalRegistry && (
                  <div className="flex justify-between gap-4">
                    <span className="text-[#51607A]">Registro</span>
                    <span className="font-medium text-[#0F1D3A] text-right">{metadata.professionalRegistry}</span>
                  </div>
                )}
                <div className="flex justify-between gap-4">
                  <span className="text-[#51607A]">Data do atendimento</span>
                  <span className="font-medium text-[#0F1D3A]">{formatDateDDMMYY(new Date(metadata.sessionDate))}</span>
                </div>
                <div className="flex justify-between gap-4">
                  <span className="text-[#51607A]">Emitido em</span>
                  <span className="font-medium text-[#0F1D3A]">{formatDateDDMMYY(new Date(metadata.issuedAt))}</span>
                </div>
                <div className="flex justify-between gap-4 border-t border-[#DFE6F2] pt-2">
                  <span className="text-[#51607A]">Código de referência</span>
                  <span className="font-mono text-xs font-semibold text-[#005EFF]">{metadata.documentCode}</span>
                </div>
              </div>

              {error && (
                <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">{error}</p>
              )}

              <Button
                type="button"
                onClick={handleDownloadPdf}
                disabled={downloading}
                className="h-12 w-full gap-2 bg-[#005EFF] text-white hover:bg-[#004AD4]"
              >
                {downloading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
                <span>Baixar Documento em PDF</span>
              </Button>

              <p className="flex items-center justify-center gap-1.5 text-center text-[11px] text-[#51607A]">
                <ShieldCheck className="h-3.5 w-3.5 text-[#005EFF]" />
                <span>Protegido com criptografia ponta-a-ponta via Psiquia</span>
              </p>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
