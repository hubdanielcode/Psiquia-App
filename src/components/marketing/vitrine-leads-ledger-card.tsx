"use client";

import * as React from "react";
import { Users } from "lucide-react";
import type { MarketingDashboardDTO } from "@/actions/directory";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { formatBRL } from "@/modules/assistant/domain/assistant-utils";
import { formatLeadStatusLabel } from "@/modules/directory/domain/directory-utils";

interface VitrineLeadsLedgerCardProps {
  commissionPercent: number;
  leads: MarketingDashboardDTO["leads"];
}

export function VitrineLeadsLedgerCard({ commissionPercent, leads }: VitrineLeadsLedgerCardProps) {
  return (
    <Card className="rounded-2xl border-[#DFE6F2] shadow-xs">
      <CardHeader className="pb-4">
        <CardTitle className="text-lg font-bold text-[#0F1D3A]">Novos pacientes vindos da Vitrine</CardTitle>
        <CardDescription className="text-[#51607A]">
          Acompanhe com transparência: a taxa de {commissionPercent}% só entra na conta depois que você agendar a 1ª consulta como paga.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {leads.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[#D6D3E3] bg-[#F5F8FD]/50 p-8 text-center">
            <div className="mx-auto mb-3 flex h-10 w-10 items-center justify-center rounded-2xl bg-[#EBF3FF] text-[#005EFF]">
              <Users className="h-5 w-5" />
            </div>
            <p className="text-sm font-semibold text-[#0F1D3A]">Nenhum paciente novo por aqui ainda</p>
            <p className="mx-auto mt-1 max-w-md text-xs leading-relaxed text-[#51607A]">
              Assim que seu perfil estiver ativo na Vitrine de Psicólogos, os novos agendamentos aparecerão aqui automaticamente.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-[#DFE6F2] text-xs font-semibold text-[#51607A]">
                  <th className="py-2.5 pr-4">Paciente</th>
                  <th className="py-2.5 pr-4">Data da 1ª consulta</th>
                  <th className="py-2.5 pr-4">Valor da consulta</th>
                  <th className="py-2.5 pr-4">Taxa</th>
                  <th className="py-2.5">Situação</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EBF0F8]">
                {leads.map((lead) => (
                  <tr key={lead.id}>
                    <td className="discreet-blur py-3 pr-4 font-medium text-[#0F1D3A]">{lead.patientName}</td>
                    <td className="py-3 pr-4 text-[#51607A]">{lead.appointmentDateFormatted}</td>
                    <td className="discreet-blur py-3 pr-4 font-medium text-[#0F1D3A]">{formatBRL(lead.sessionPriceCents)}</td>
                    <td className="discreet-blur py-3 pr-4 font-semibold text-[#005EFF]">
                      {formatBRL(lead.commissionCents)} ({lead.commissionPercent}%)
                    </td>
                    <td className="py-3">
                      <Badge
                        variant={lead.status === "COMPLETED" || lead.status === "PAID" ? "default" : "secondary"}
                        className="rounded-full text-[11px]"
                      >
                        {formatLeadStatusLabel(lead.status)}
                      </Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
