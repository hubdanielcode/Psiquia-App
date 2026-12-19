"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  CheckCircle2,
  FileCheck2,
  FileSearch,
  FileWarning,
  Loader2,
  Lock,
  Search,
  ShieldAlert,
  ShieldCheck,
  Upload,
} from "lucide-react";
import {
  lookupPublicDocumentVerificationAction,
  verifyClinicalDocumentPdfHashAction,
  type PublicDocumentVerificationDTO,
} from "@/actions/document-verification";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";

interface DocumentVerificationClientProps {
  initialCode?: string;
  initialResult?: {
    found: boolean;
    data?: PublicDocumentVerificationDTO;
    message?: string;
  } | null;
}

async function computeFileSha256Hex(file: File): Promise<string> {
  const buffer = await file.arrayBuffer();
  const digest = await crypto.subtle.digest("SHA-256", buffer);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export function DocumentVerificationClient({
  initialCode = "",
  initialResult = null,
}: DocumentVerificationClientProps) {
  const router = useRouter();
  const [codeInput, setCodeInput] = React.useState(initialCode);
  const [searching, setSearching] = React.useState(false);
  const [result, setResult] = React.useState(initialResult);

  const [checkingPdf, setCheckingPdf] = React.useState(false);
  const [pdfCheckResult, setPdfCheckResult] = React.useState<{
    fileName: string;
    matched: boolean;
    status: "VALID" | "REVOKED";
    message: string;
  } | null>(null);
  const [pdfError, setPdfError] = React.useState<string | null>(null);
  const fileInputRef = React.useRef<HTMLInputElement | null>(null);

  const handleLookup = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = codeInput.trim().toUpperCase();
    if (!trimmed) return;

    setSearching(true);
    setPdfCheckResult(null);
    setPdfError(null);
    try {
      const res = await lookupPublicDocumentVerificationAction(trimmed);
      if (res.success && res.data) {
        setResult({ found: true, data: res.data, message: res.message });
        router.replace(`/validar/${encodeURIComponent(res.data.documentCode)}`);
      } else {
        setResult({ found: false, message: res.message });
      }
    } catch {
      setResult({
        found: false,
        message: "Não foi possível consultar o código agora. Tente novamente.",
      });
    } finally {
      setSearching(false);
    }
  };

  const handleVerifyPdfFile = async (file: File | null) => {
    if (!file || !result?.found || !result.data) return;
    if (!file.name.toLowerCase().endsWith(".pdf") && file.type !== "application/pdf") {
      setPdfError("Selecione um arquivo no formato PDF (.pdf).");
      return;
    }

    setCheckingPdf(true);
    setPdfError(null);
    setPdfCheckResult(null);
    try {
      const sha256Hex = await computeFileSha256Hex(file);
      const res = await verifyClinicalDocumentPdfHashAction({
        documentCode: result.data.documentCode,
        pdfSha256: sha256Hex,
      });

      if (!res.success || !res.data) {
        setPdfError(res.message);
        return;
      }

      setPdfCheckResult({
        fileName: file.name,
        matched: res.data.matched,
        status: res.data.status,
        message: res.message,
      });
    } catch {
      setPdfError("Não foi possível calcular a assinatura SHA-256 do PDF no navegador.");
    } finally {
      setCheckingPdf(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
    }
  };

  const doc = result?.found ? result.data : null;

  return (
    <div className="mx-auto max-w-3xl space-y-6 px-4 py-10 sm:px-6 lg:px-8">
      {/* Header */}
      <div className="space-y-3 text-center">
        <Badge
          variant="blueSoft"
          className="px-3 py-1 text-xs font-semibold"
        >
          <ShieldCheck className="h-3.5 w-3.5 text-[#005EFF]" />
          Verificação Pública de Autenticidade • CFP / LGPD
        </Badge>
        <h1 className="text-2xl font-bold tracking-tight text-[#001B5E] sm:text-3xl">
          Validar Documento Psicológico
        </h1>
        <p className="mx-auto max-w-xl text-sm leading-relaxed text-[#51607A]">
          Confirme a autenticidade de declarações, atestados, encaminhamentos e laudos emitidos pelo{" "}
          <strong className="font-semibold text-[#0F1D3A]">Psiquia</strong> sem expor dados sigilosos do paciente.
        </p>
      </div>

      {/* Code Search Box */}
      <Card className="rounded-2xl border-[#DFE6F2] bg-white shadow-xs">
        <CardContent className="pt-6">
          <form
            onSubmit={handleLookup}
            className="flex flex-col gap-3 sm:flex-row"
          >
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#51607A]" />
              <Input
                value={codeInput}
                onChange={(e) => setCodeInput(e.target.value.toUpperCase())}
                placeholder="Digite o código impresso no PDF (ex: DOC-8F4A2C1D)"
                aria-label="Código de autenticidade do documento"
                className="h-11 rounded-xl border-[#DFE6F2] pl-10 font-mono text-sm uppercase"
              />
            </div>
            <Button
              type="submit"
              disabled={searching || !codeInput.trim()}
              className="h-11 gap-2 rounded-xl px-6 font-semibold"
            >
              {searching ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileSearch className="h-4 w-4" />}
              Validar código
            </Button>
          </form>
        </CardContent>
      </Card>

      {/* Not Found State */}
      {result && !result.found && (
        <Card className="rounded-2xl border-amber-300/80 bg-amber-50/70 shadow-xs">
          <CardContent className="flex items-start gap-3.5 py-6">
            <ShieldAlert className="mt-0.5 h-6 w-6 shrink-0 text-amber-700" />
            <div className="space-y-1">
              <h2 className="text-base font-bold text-amber-950">Documento não localizado</h2>
              <p className="text-sm text-amber-900/85">
                {result.message || "Verifique se o código foi digitado corretamente (formato DOC-XXXXXXXX)."}
              </p>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Found Document Authenticity Card */}
      {doc && (
        <>
          <Card
            className={
              doc.status === "VALID"
                ? "rounded-2xl border-[#0D9488]/40 bg-white shadow-xs"
                : "rounded-2xl border-red-300 bg-white shadow-xs"
            }
          >
            <CardHeader className="pb-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex items-start gap-3">
                  <div
                    className={
                      doc.status === "VALID"
                        ? "flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#ECFDFB] text-[#0F766E]"
                        : "flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-red-50 text-red-700"
                    }
                  >
                    {doc.status === "VALID" ? (
                      <CheckCircle2 className="h-6 w-6" />
                    ) : (
                      <ShieldAlert className="h-6 w-6" />
                    )}
                  </div>
                  <div>
                    <CardTitle className="text-lg font-bold text-[#0F1D3A]">
                      {doc.status === "VALID"
                        ? "Documento Autêntico e Válido"
                        : "Documento Revogado pelo Profissional"}
                    </CardTitle>
                    <CardDescription className="mt-0.5 text-xs text-[#51607A]">
                      {doc.status === "VALID"
                        ? "Este código corresponde a um documento psicológico oficial emitido via Psiquia."
                        : `Este documento foi revogado em ${doc.revokedAtFormatted ?? "data registrada"} e não possui mais validade.`}
                    </CardDescription>
                  </div>
                </div>

                <Badge
                  variant={doc.status === "VALID" ? "teal" : "outline"}
                  className={
                    doc.status === "VALID"
                      ? "rounded-full px-3 py-1 text-xs font-semibold"
                      : "rounded-full border-red-300 bg-red-50 px-3 py-1 text-xs font-semibold text-red-700"
                  }
                >
                  {doc.status === "VALID" ? "Autêntico" : "Revogado"}
                </Badge>
              </div>
            </CardHeader>

            <CardContent className="space-y-4">
              <div className="grid grid-cols-1 gap-3 rounded-xl border border-[#DFE6F2] bg-[#F5F8FD]/75 p-4 sm:grid-cols-2">
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-[#51607A]">Código de Referência</p>
                  <p className="mt-0.5 font-mono text-sm font-bold text-[#001B5E]">{doc.documentCode}</p>
                </div>
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-[#51607A]">Impressão Digital (SHA-256)</p>
                  <p className="mt-0.5 font-mono text-sm font-bold text-[#0F766E]">{doc.shortFingerprint}</p>
                </div>
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-[#51607A]">Profissional Emissor</p>
                  <p className="mt-0.5 text-sm font-semibold text-[#0F1D3A]">{doc.professionalName}</p>
                </div>
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-[#51607A]">Registro Profissional (CRP)</p>
                  <p className="mt-0.5 text-sm font-semibold text-[#0F1D3A]">
                    {doc.professionalRegistry ?? "Não informado"}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-[#51607A]">Tipo de Documento</p>
                  <p className="mt-0.5 text-sm font-medium text-[#0F1D3A]">{doc.documentTypeLabel}</p>
                  <p className="text-[11px] text-[#51607A]">{doc.cfpArticle}</p>
                </div>
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-[#51607A]">Data e Hora de Emissão</p>
                  <p className="mt-0.5 text-sm font-medium text-[#0F1D3A]">{doc.issuedAtFormatted}</p>
                </div>
              </div>

              <div className="flex items-start gap-2 rounded-xl border border-[#DFE6F2] bg-white px-3.5 py-2.5 text-xs text-[#51607A]">
                <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#005EFF]" />
                <span>
                  Em conformidade com a LGPD e o Código de Ética Profissional do Psicólogo, esta página nunca exibe o nome, CPF ou conteúdo clínico do
                  paciente.
                </span>
              </div>
            </CardContent>
          </Card>

          {/* Local SHA-256 PDF File Integrity Checker */}
          <Card className="rounded-2xl border-[#DFE6F2] bg-white shadow-xs">
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center gap-2 text-base font-bold text-[#0F1D3A]">
                <FileCheck2 className="h-5 w-5 text-[#005EFF]" />
                Verificar integridade do arquivo PDF (SHA-256)
              </CardTitle>
              <CardDescription className="text-xs leading-relaxed text-[#51607A]">
                Selecione o arquivo PDF recebido para confirmar matematicamente que nenhuma palavra foi alterada. O cálculo é feito{" "}
                <strong>100% no seu navegador</strong> — o arquivo nunca é enviado aos nossos servidores.
              </CardDescription>
            </CardHeader>

            <CardContent className="space-y-4">
              <input
                ref={fileInputRef}
                type="file"
                accept="application/pdf,.pdf"
                className="hidden"
                onChange={(e) => handleVerifyPdfFile(e.target.files?.[0] ?? null)}
              />

              <Button
                type="button"
                variant="outline"
                disabled={checkingPdf}
                onClick={() => fileInputRef.current?.click()}
                className="h-11 w-full gap-2 rounded-xl border-dashed border-[#005EFF]/45 bg-[#F5F8FD]/70 font-semibold text-[#005EFF] hover:bg-[#EBF3FF]"
              >
                {checkingPdf ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Calculando SHA-256 no navegador...
                  </>
                ) : (
                  <>
                    <Upload className="h-4 w-4" />
                    Selecionar arquivo PDF para conferir integridade
                  </>
                )}
              </Button>

              {pdfError && (
                <div className="flex items-start gap-2.5 rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950">
                  <FileWarning className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
                  <span>{pdfError}</span>
                </div>
              )}

              {pdfCheckResult && (
                <div
                  className={
                    pdfCheckResult.matched && pdfCheckResult.status === "VALID"
                      ? "flex items-start gap-3 rounded-xl border border-[#0D9488]/40 bg-[#ECFDFB] p-4 text-xs text-[#0F766E]"
                      : "flex items-start gap-3 rounded-xl border border-red-300 bg-red-50 p-4 text-xs text-red-800"
                  }
                >
                  {pdfCheckResult.matched && pdfCheckResult.status === "VALID" ? (
                    <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-[#0D9488]" />
                  ) : (
                    <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-red-600" />
                  )}
                  <div className="space-y-1">
                    <p className="font-bold">
                      {pdfCheckResult.matched ? "Arquivo íntegro e inalterado" : "Divergência detectada no arquivo PDF"}
                    </p>
                    <p className="leading-relaxed">{pdfCheckResult.message}</p>
                    <p className="text-[11px] opacity-80">Arquivo analisado: {pdfCheckResult.fileName}</p>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}
