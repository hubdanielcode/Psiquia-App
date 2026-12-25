"use client";

import * as React from "react";
import { Check, Copy, ExternalLink, Loader2, ShieldCheck } from "lucide-react";
import type { AdminCrpSubmissionDTO } from "@/actions/admin-crp";
import { Button } from "@/components/ui/button";
import { formatCfpCheckStatusLabel, type CfpCheckStatus, type CrpRegionInfo } from "@/modules/directory/domain/crp-validation";

interface AdminCrpCfpCheckPanelProps {
  item: AdminCrpSubmissionDTO;
  regionInfo: CrpRegionInfo | null;
  draft: { status: CfpCheckStatus; nameMatches: boolean; documentsChecked: boolean };
  copiedId: string | null;
  isSavingCfp: boolean;
  onCopyText: (key: string, value: string, label: string) => void;
  onDraftChange: (next: { status: CfpCheckStatus; nameMatches: boolean; documentsChecked: boolean }) => void;
  onSaveCfpCheck: () => void;
  formatAuditDate: (iso: string | null) => string;
}

export function AdminCrpCfpCheckPanel({
  item,
  regionInfo,
  draft,
  copiedId,
  isSavingCfp,
  onCopyText,
  onDraftChange,
  onSaveCfpCheck,
  formatAuditDate,
}: AdminCrpCfpCheckPanelProps) {
  return (
    <div className="space-y-3 rounded-xl border border-[#DFE6F2] bg-[#F5F8FD]/60 p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[11px] font-bold uppercase tracking-wider text-[#0F1D3A]">
          Conferência manual obrigatória no Cadastro Nacional do CFP
        </p>
        <Button
          asChild
          size="sm"
          variant="outline"
          className="h-7 gap-1 rounded-lg border-[#005EFF]/30 bg-white px-2.5 text-[11px] font-semibold text-[#005EFF]"
        >
          <a
            href="https://cadastro.cfp.org.br/"
            target="_blank"
            rel="noopener noreferrer"
          >
            Abrir cadastro.cfp.org.br
            <ExternalLink className="h-3 w-3" />
          </a>
        </Button>
      </div>

      <div className="grid gap-2 text-xs sm:grid-cols-3">
        <div className="rounded-lg border border-[#DFE6F2] bg-white p-2.5">
          <span className="block text-[10px] font-semibold uppercase text-[#51607A]">Nome para busca</span>
          <div className="mt-0.5 flex items-center justify-between gap-1">
            <span className="font-semibold text-[#0F1D3A]">{item.userName}</span>
            <button
              type="button"
              onClick={() => onCopyText(`name:${item.configId}`, item.userName, "Nome")}
              className="text-[#51607A] hover:text-[#005EFF]"
              title="Copiar nome"
            >
              {copiedId === `name:${item.configId}` ? <Check className="h-3.5 w-3.5 text-[#0D9488]" /> : <Copy className="h-3.5 w-3.5" />}
            </button>
          </div>
        </div>

        <div className="rounded-lg border border-[#DFE6F2] bg-white p-2.5">
          <span className="block text-[10px] font-semibold uppercase text-[#51607A]">Número de registro</span>
          <div className="mt-0.5 flex items-center justify-between gap-1">
            <span className="font-semibold text-[#0F1D3A]">{regionInfo ? regionInfo.registrationNumber : item.crpCode}</span>
            <button
              type="button"
              onClick={() =>
                onCopyText(
                  `num:${item.configId}`,
                  regionInfo ? regionInfo.registrationNumber : item.crpCode,
                  "Número do CRP",
                )
              }
              className="text-[#51607A] hover:text-[#005EFF]"
              title="Copiar número de registro"
            >
              {copiedId === `num:${item.configId}` ? <Check className="h-3.5 w-3.5 text-[#0D9488]" /> : <Copy className="h-3.5 w-3.5" />}
            </button>
          </div>
        </div>

        <div className="rounded-lg border border-[#DFE6F2] bg-white p-2.5">
          <span className="block text-[10px] font-semibold uppercase text-[#51607A]">Região / Estado</span>
          <span className="mt-0.5 block font-semibold text-[#0F1D3A]">
            {regionInfo ? regionInfo.label : "Região não identificada"}
          </span>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3 pt-1 text-xs">
        <label className="flex items-center gap-2 font-medium text-[#0F1D3A]">
          <span>Situação no CFP:</span>
          <select
            value={draft.status}
            onChange={(e) => onDraftChange({ ...draft, status: e.target.value as CfpCheckStatus })}
            className="rounded-lg border border-[#DFE6F2] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#0F1D3A]"
          >
            <option value="ACTIVE">Ativo</option>
            <option value="OTHER_STATUS">Outra situação (inativo/suspenso/etc.)</option>
            <option value="NOT_FOUND">Não encontrado</option>
          </select>
        </label>

        <label className="flex cursor-pointer items-center gap-2 text-[#0F1D3A]">
          <input
            type="checkbox"
            checked={draft.nameMatches}
            onChange={(e) => onDraftChange({ ...draft, nameMatches: e.target.checked })}
            className="h-3.5 w-3.5 rounded border-[#DFE6F2] accent-[#005EFF]"
          />
          <span>Nome do cadastro confere com o documento e o CFP (sem títulos)</span>
        </label>

        <label className="flex cursor-pointer items-center gap-2 text-[#0F1D3A]">
          <input
            type="checkbox"
            checked={draft.documentsChecked}
            onChange={(e) => onDraftChange({ ...draft, documentsChecked: e.target.checked })}
            className="h-3.5 w-3.5 rounded border-[#DFE6F2] accent-[#005EFF]"
          />
          <span>Conferi manualmente os documentos (CRP e RG/CNH)</span>
        </label>

        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={isSavingCfp}
          onClick={onSaveCfpCheck}
          className="gap-1.5 rounded-xl border-[#005EFF]/40 bg-white text-xs font-semibold text-[#005EFF] hover:bg-[#EBF3FF]"
        >
          {isSavingCfp ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ShieldCheck className="h-3.5 w-3.5" />}
          Registrar conferência CFP
        </Button>
      </div>

      {item.cfpCheckedAtIso && (
        <p className="text-[11px] text-[#51607A]">
          Última conferência CFP:{" "}
          <strong className="text-[#0F1D3A]">{formatCfpCheckStatusLabel(item.cfpCheckStatus)}</strong> (
          {item.cfpNameMatches ? "nome confere" : "nome não conferido"} ·{" "}
          {item.cfpDocumentsChecked ? "documentos conferidos" : "documentos não confirmados"}) — por{" "}
          <strong className="text-[#0F1D3A]">{item.cfpCheckedByName || item.cfpCheckedByEmail || "Admin"}</strong> em{" "}
          {formatAuditDate(item.cfpCheckedAtIso)}.
        </p>
      )}
    </div>
  );
}
