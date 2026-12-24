"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, BadgeCheck, Calendar, FileCheck2, FileText, FileUp, Loader2, ShieldCheck, Users } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { activateProfessionalAccountAction } from "@/actions/patient-portal";
import {
  ALLOWED_CRP_DOCUMENT_MIME_TYPES,
  isValidCrpCode,
  MAX_CRP_DOCUMENT_BYTES,
} from "@/modules/directory/domain/crp-validation";
import { isValidCPF } from "@/modules/clinical/domain/clinic-utils";
import { masks } from "@/shared/validation/masks";

export function ActivatePsychologistClient() {
  const router = useRouter();
  const [crpCode, setCrpCode] = React.useState("");
  const [cpf, setCpf] = React.useState("");
  const [crpDocumentDataUrl, setCrpDocumentDataUrl] = React.useState<string | null>(null);
  const [crpDocumentName, setCrpDocumentName] = React.useState<string | null>(null);
  const [identityDocumentDataUrl, setIdentityDocumentDataUrl] = React.useState<string | null>(null);
  const [identityDocumentName, setIdentityDocumentName] = React.useState<string | null>(null);
  const crpFileInputRef = React.useRef<HTMLInputElement | null>(null);
  const identityFileInputRef = React.useRef<HTMLInputElement | null>(null);
  const [activating, setActivating] = React.useState(false);
  const [crpError, setCrpError] = React.useState<string | null>(null);
  const [cpfError, setCpfError] = React.useState<string | null>(null);
  const [crpDocError, setCrpDocError] = React.useState<string | null>(null);
  const [identityDocError, setIdentityDocError] = React.useState<string | null>(null);

  const handleDocumentFileChange = (
    e: React.ChangeEvent<HTMLInputElement>,
    target: "crp" | "identity",
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const setErr = target === "crp" ? setCrpDocError : setIdentityDocError;

    if (!(ALLOWED_CRP_DOCUMENT_MIME_TYPES as readonly string[]).includes(file.type)) {
      const msg = "Formato inválido. Envie uma foto JPG, PNG, WebP ou um arquivo PDF.";
      setErr(msg);
      toast.error(msg);
      e.target.value = "";
      return;
    }

    if (file.size > MAX_CRP_DOCUMENT_BYTES) {
      const msg = "O arquivo ultrapassa o limite de 2 MB. Reduza o tamanho e tente novamente.";
      setErr(msg);
      toast.error(msg);
      e.target.value = "";
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        if (target === "crp") {
          setCrpDocumentDataUrl(reader.result);
          setCrpDocumentName(file.name);
        } else {
          setIdentityDocumentDataUrl(reader.result);
          setIdentityDocumentName(file.name);
        }
        setErr(null);
      }
    };
    reader.onerror = () => {
      const msg = "Não foi possível ler o arquivo selecionado. Tente novamente.";
      setErr(msg);
      toast.error(msg);
    };
    reader.readAsDataURL(file);
  };

  const handleActivate = async (e: React.FormEvent) => {
    e.preventDefault();
    setCrpError(null);
    setCpfError(null);
    setCrpDocError(null);
    setIdentityDocError(null);

    let hasError = false;
    if (!isValidCrpCode(crpCode)) {
      setCrpError("Informe um CRP válido no formato XX/NNNNN (ex.: 06/123456).");
      hasError = true;
    }
    if (!isValidCPF(cpf)) {
      setCpfError("Informe um CPF válido (11 dígitos).");
      hasError = true;
    }
    if (!crpDocumentDataUrl) {
      setCrpDocError("Anexe a foto ou PDF da sua Carteira do CRP.");
      hasError = true;
    }
    if (!identityDocumentDataUrl) {
      setIdentityDocError("Anexe a foto ou PDF da sua Carteira de Identidade (RG ou CNH).");
      hasError = true;
    }
    if (hasError) return;

    setActivating(true);
    try {
      const res = await activateProfessionalAccountAction({
        crpCode,
        cpf,
        crpDocumentDataUrl,
        crpDocumentName,
        identityDocumentDataUrl,
        identityDocumentName,
      });
      if (!res.success) {
        if (res.fieldErrors?.crpCode?.[0]) setCrpError(res.fieldErrors.crpCode[0]);
        if (res.fieldErrors?.cpf?.[0]) setCpfError(res.fieldErrors.cpf[0]);
        if (res.fieldErrors?.crpDocument?.[0]) setCrpDocError(res.fieldErrors.crpDocument[0]);
        if (res.fieldErrors?.identityDocument?.[0]) setIdentityDocError(res.fieldErrors.identityDocument[0]);
        if (
          !res.fieldErrors?.crpCode?.[0] &&
          !res.fieldErrors?.cpf?.[0] &&
          !res.fieldErrors?.crpDocument?.[0] &&
          !res.fieldErrors?.identityDocument?.[0]
        ) {
          setCrpError(res.message);
        }
        toast.error(res.message);
        return;
      }
      toast.success(res.message);
      router.push("/crp-em-analise");
      router.refresh();
    } catch {
      toast.error("Não foi possível ativar sua conta profissional agora.");
    } finally {
      setActivating(false);
    }
  };

  return (
    <div className="mx-auto max-w-2xl space-y-6 px-4 py-10 sm:px-6">
      <Link
        href="/psicologos"
        className="inline-flex items-center gap-1.5 text-xs font-medium text-[#005EFF] hover:underline"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        Voltar para Psicólogos
      </Link>

      <div className="rounded-2xl border border-[#DFE6F2] bg-white p-6 shadow-xs sm:p-8 space-y-6">
        <div className="space-y-2">
          <Badge variant="blueSoft" className="gap-1 font-medium">
            <ShieldCheck className="h-3.5 w-3.5 text-[#005EFF]" />
            Área do Psicólogo
          </Badge>
          <h1 className="text-2xl font-semibold tracking-tight text-[#0F1D3A]">
            Ativar conta profissional no Psiquia
          </h1>
          <p className="text-sm leading-relaxed text-[#51607A]">
            A agenda clínica do Psiquia é exclusiva para psicólogos com registro ativo no Conselho Regional de
            Psicologia. Informe seu <strong>CRP</strong>, <strong>CPF</strong> e anexe sua{" "}
            <strong>Carteira do CRP</strong> e <strong>RG ou CNH</strong> para validação.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="rounded-xl border border-[#DFE6F2] bg-[#F5F8FD] p-3.5 space-y-1">
            <Calendar className="h-4 w-4 text-[#005EFF]" />
            <p className="text-xs font-semibold text-[#0F1D3A]">Agenda online</p>
            <p className="text-[11px] text-[#51607A]">Horários, bloqueios e link de agendamento.</p>
          </div>
          <div className="rounded-xl border border-[#DFE6F2] bg-[#F5F8FD] p-3.5 space-y-1">
            <Users className="h-4 w-4 text-[#005EFF]" />
            <p className="text-xs font-semibold text-[#0F1D3A]">Pacientes e Prontuário</p>
            <p className="text-[11px] text-[#51607A]">Cadastro completo e evolução criptografada.</p>
          </div>
          <div className="rounded-xl border border-[#DFE6F2] bg-[#F5F8FD] p-3.5 space-y-1">
            <FileText className="h-4 w-4 text-[#005EFF]" />
            <p className="text-xs font-semibold text-[#0F1D3A]">Documentos CFP</p>
            <p className="text-[11px] text-[#51607A]">Laudos, atestados, encaminhamentos e declarações.</p>
          </div>
        </div>

        <form onSubmit={handleActivate} className="space-y-4 border-t border-[#DFE6F2] pt-5">
          <div className="space-y-1.5">
            <Label htmlFor="activate-crp" className="text-xs font-semibold text-[#0F1D3A]">
              Número do CRP (formato XX/NNNNN)
            </Label>
            <div className="relative">
              <BadgeCheck className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[#005EFF]" />
              <Input
                id="activate-crp"
                value={crpCode}
                onChange={(e) => {
                  setCrpCode(e.target.value.toUpperCase().slice(0, 16));
                  if (crpError) setCrpError(null);
                }}
                placeholder="06/123456"
                className="bg-white pl-9 tabular-nums"
                required
              />
            </div>
            {crpError && <p className="text-xs font-medium text-[#C62828]">{crpError}</p>}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="activate-cpf" className="text-xs font-semibold text-[#0F1D3A]">
              CPF (obrigatório para cadastro profissional)
            </Label>
            <Input
              id="activate-cpf"
              inputMode="numeric"
              value={cpf}
              onChange={(e) => {
                setCpf(masks.cpf(e.target.value));
                if (cpfError) setCpfError(null);
              }}
              placeholder="000.000.000-00"
              className="bg-white tabular-nums"
              required
            />
            {cpfError && <p className="text-xs font-medium text-[#C62828]">{cpfError}</p>}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="activate-crp-doc" className="text-xs font-semibold text-[#0F1D3A]">
              Foto ou PDF da Carteira do CRP *
            </Label>
            <div className="flex flex-wrap items-center gap-2.5 rounded-xl border border-dashed border-[#DFE6F2] bg-[#F5F8FD]/70 px-3.5 py-2.5">
              <input
                ref={crpFileInputRef}
                id="activate-crp-doc"
                type="file"
                accept=".jpg,.jpeg,.png,.webp,.pdf,image/jpeg,image/png,image/webp,application/pdf"
                onChange={(e) => handleDocumentFileChange(e, "crp")}
                className="hidden"
              />
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => crpFileInputRef.current?.click()}
                className="h-8 gap-1.5 rounded-lg border-[#DFE6F2] bg-white text-xs font-semibold text-[#0F1D3A]"
              >
                <FileUp className="h-3.5 w-3.5 text-[#005EFF]" />
                {crpDocumentName ? "Trocar arquivo" : "Anexar CRP"}
              </Button>
              <span className="min-w-0 flex-1 truncate text-xs text-[#51607A]">
                {crpDocumentName ? (
                  <span className="inline-flex items-center gap-1 font-medium text-[#0F766E]">
                    <FileCheck2 className="h-3.5 w-3.5 shrink-0" />
                    {crpDocumentName}
                  </span>
                ) : (
                  "JPG, PNG, WebP ou PDF (máx. 2 MB)"
                )}
              </span>
            </div>
            {crpDocError && <p className="text-xs font-medium text-[#C62828]">{crpDocError}</p>}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="activate-id-doc" className="text-xs font-semibold text-[#0F1D3A]">
              Foto ou PDF da Carteira de Identidade (RG ou CNH) *
            </Label>
            <div className="flex flex-wrap items-center gap-2.5 rounded-xl border border-dashed border-[#DFE6F2] bg-[#F5F8FD]/70 px-3.5 py-2.5">
              <input
                ref={identityFileInputRef}
                id="activate-id-doc"
                type="file"
                accept=".jpg,.jpeg,.png,.webp,.pdf,image/jpeg,image/png,image/webp,application/pdf"
                onChange={(e) => handleDocumentFileChange(e, "identity")}
                className="hidden"
              />
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => identityFileInputRef.current?.click()}
                className="h-8 gap-1.5 rounded-lg border-[#DFE6F2] bg-white text-xs font-semibold text-[#0F1D3A]"
              >
                <FileUp className="h-3.5 w-3.5 text-[#005EFF]" />
                {identityDocumentName ? "Trocar arquivo" : "Anexar RG/CNH"}
              </Button>
              <span className="min-w-0 flex-1 truncate text-xs text-[#51607A]">
                {identityDocumentName ? (
                  <span className="inline-flex items-center gap-1 font-medium text-[#0F766E]">
                    <FileCheck2 className="h-3.5 w-3.5 shrink-0" />
                    {identityDocumentName}
                  </span>
                ) : (
                  "JPG, PNG, WebP ou PDF (máx. 2 MB)"
                )}
              </span>
            </div>
            {identityDocError && <p className="text-xs font-medium text-[#C62828]">{identityDocError}</p>}
          </div>

          <Button
            type="submit"
            disabled={activating}
            className="h-10 w-full gap-2 rounded-xl bg-[#005EFF] font-semibold text-white hover:bg-[#004AD4] sm:w-auto sm:px-6"
          >
            {activating && <Loader2 className="h-4 w-4 animate-spin" />}
            <span>Enviar documentos para validação</span>
          </Button>
        </form>
      </div>
    </div>
  );
}
