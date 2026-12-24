"use client";

import * as React from "react";
import { AlertTriangle } from "lucide-react";
import type { AdminCrpSubmissionDTO } from "@/actions/admin-crp";
import { formatCrpAiCheckStatusLabel, formatCrpAiFraudStatusLabel } from "@/modules/directory/domain/crp-validation";

interface AdminCrpAiAssessmentsProps {
  item: AdminCrpSubmissionDTO;
}

export function AdminCrpAiAssessments({ item }: AdminCrpAiAssessmentsProps) {
  if (item.crpAiConsensusStatus === "NO_AI") {
    return (
      <div className="rounded-xl border border-[#DFE6F2] bg-slate-50 p-3 text-xs leading-relaxed text-[#0F1D3A]">
        <p className="font-bold text-[#51607A]">Sem análise de IA</p>
        <p className="mt-1 text-[#51607A]">
          As validações por IA estão desativadas temporariamente. Abra e confira manualmente a Carteira do CRP e o RG/CNH anexados, além do Cadastro Nacional do CFP, antes de aprovar.
        </p>
      </div>
    );
  }

  return (
    <div className="grid gap-3 md:grid-cols-2">
      <div className="rounded-xl border border-[#DFE6F2] bg-[#F5F8FD]/80 p-3 text-xs leading-relaxed text-[#0F1D3A]">
        <div className="mb-1 flex items-center justify-between gap-2">
          <span className="font-bold text-[#005EFF]">{formatCrpAiCheckStatusLabel(item.crpAiCheckStatus)}</span>
          {item.crpAiCheck1Model && <span className="font-mono text-[10px] text-[#51607A]">{item.crpAiCheck1Model}</span>}
        </div>
        <p className="text-[11px] font-medium text-[#51607A]">
          Função: formato, validade, dados, nomes e se os documentos parecem legítimos.
        </p>
        <p className="mt-1.5">{item.crpAiCheckSummary ?? "Sem resumo registrado."}</p>
      </div>

      <div
        className={`rounded-xl border p-3 text-xs leading-relaxed text-[#0F1D3A] ${
          item.crpAiCheck2Status === "SUSPICIOUS"
            ? "border-red-200 bg-red-50/70"
            : item.crpAiCheck2Status === "DISABLED"
              ? "border-[#DFE6F2] bg-slate-50"
              : "border-[#DFE6F2] bg-[#F5F8FD]/80"
        }`}
      >
        <div className="mb-1 flex items-center justify-between gap-2">
          <span
            className={`font-bold ${
              item.crpAiCheck2Status === "SUSPICIOUS"
                ? "text-red-700"
                : item.crpAiCheck2Status === "DISABLED"
                  ? "text-[#51607A]"
                  : "text-[#0F1D3A]"
            }`}
          >
            {formatCrpAiFraudStatusLabel(item.crpAiCheck2Status)}
          </span>
          {item.crpAiCheck2Model && <span className="font-mono text-[10px] text-[#51607A]">{item.crpAiCheck2Model}</span>}
        </div>
        <p className="text-[11px] font-medium text-[#51607A]">
          Função: procurar sinais de falsificação ou alteração nos dois documentos.
        </p>
        <p className="mt-1.5">
          {item.crpAiCheck2Status === "DISABLED"
            ? "IA 2 desativada temporariamente (não executada). A conferência manual no CFP e a inspeção humana continuam obrigatórias."
            : (item.crpAiCheck2Summary ?? "Sem resumo registrado.")}
        </p>
        {item.crpAiCheck2Status === "NO_SIGNALS" && (
          <p className="mt-2 flex items-start gap-1.5 rounded-lg border border-amber-200 bg-amber-50 p-2 text-[11px] font-semibold text-amber-900">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>
              &quot;Nenhum sinal encontrado&quot; não significa que os documentos são autênticos. A conferência manual no CFP continua obrigatória.
            </span>
          </p>
        )}
      </div>
    </div>
  );
}
