"use client";

import * as React from "react";
import { BadgeCheck, FileCheck2, FileUp } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { isValidCrpCode } from "@/modules/directory/domain/crp-validation";

interface AuthProfessionalDocsFieldsProps {
  crpCode: string;
  onCrpCodeChange: (value: string) => void;
  crpDocumentName: string | null;
  identityDocumentName: string | null;
  crpFileInputRef: React.RefObject<HTMLInputElement | null>;
  identityFileInputRef: React.RefObject<HTMLInputElement | null>;
  fieldErrors: Record<string, string[] | undefined>;
  clearFieldError: (key: string) => void;
  onDocumentFileChange: (e: React.ChangeEvent<HTMLInputElement>, target: "crp" | "identity") => void;
}

export function AuthProfessionalDocsFields({
  crpCode,
  onCrpCodeChange,
  crpDocumentName,
  identityDocumentName,
  crpFileInputRef,
  identityFileInputRef,
  fieldErrors,
  clearFieldError,
  onDocumentFileChange,
}: AuthProfessionalDocsFieldsProps) {
  return (
    <>
      <div className="space-y-1.5">
        <Label htmlFor="crpCode">Registro CRP *</Label>
        <div className="relative">
          <BadgeCheck className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-[#005EFF]" />
          <Input
            id="crpCode"
            type="text"
            placeholder="06/123456"
            value={crpCode}
            onChange={(e) => {
              const val = e.target.value.toUpperCase().slice(0, 16);
              onCrpCodeChange(val);
              if (fieldErrors.crpCode && isValidCrpCode(val)) {
                clearFieldError("crpCode");
              }
            }}
            aria-invalid={Boolean(fieldErrors.crpCode?.[0])}
            className="pl-9 tabular-nums"
            required
          />
        </div>
        {fieldErrors.crpCode?.[0] && <p className="text-xs font-medium text-[#C62828]">{fieldErrors.crpCode[0]}</p>}
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="signup-crp-doc">Foto ou PDF da Carteira do CRP *</Label>
        <div className="flex flex-wrap items-center gap-2.5 rounded-xl border border-dashed border-[#DFE6F2] bg-[#F5F8FD]/70 px-3.5 py-2.5">
          <input
            ref={crpFileInputRef}
            id="signup-crp-doc"
            type="file"
            accept=".jpg,.jpeg,.png,.webp,.pdf,image/jpeg,image/png,image/webp,application/pdf"
            onChange={(e) => onDocumentFileChange(e, "crp")}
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
        {fieldErrors.crpDocument?.[0] && <p className="text-xs font-medium text-[#C62828]">{fieldErrors.crpDocument[0]}</p>}
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="signup-id-doc">Foto ou PDF da Carteira de Identidade (RG ou CNH) *</Label>
        <div className="flex flex-wrap items-center gap-2.5 rounded-xl border border-dashed border-[#DFE6F2] bg-[#F5F8FD]/70 px-3.5 py-2.5">
          <input
            ref={identityFileInputRef}
            id="signup-id-doc"
            type="file"
            accept=".jpg,.jpeg,.png,.webp,.pdf,image/jpeg,image/png,image/webp,application/pdf"
            onChange={(e) => onDocumentFileChange(e, "identity")}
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
        {fieldErrors.identityDocument?.[0] && <p className="text-xs font-medium text-[#C62828]">{fieldErrors.identityDocument[0]}</p>}
      </div>
    </>
  );
}
