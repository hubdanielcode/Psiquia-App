"use client";

import * as React from "react";
import dynamic from "next/dynamic";
import { CheckCircle2, Download, XCircle } from "lucide-react";
import { toast } from "sonner";
import { adminUpdateLeadStatusAction, type AdminHubDataDTO, type AdminLeadRowDTO } from "@/actions/admin";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { PlatformAnalyticsResult } from "@/modules/admin/application/analytics";
import { formatBRL } from "@/modules/assistant/domain/assistant-utils";
import { formatDateDDMMYY } from "@/shared/datetime/date-utils";
import { formatLeadStatusLabel, LEAD_STATUSES, type LeadStatus } from "@/modules/directory/domain/directory-utils";

const AnalyticsDonutChart = dynamic(
  () => import("@/components/analytics/analytics-charts").then((m) => m.AnalyticsDonutChart),
  { ssr: false },
);

interface AdminOpsTabProps {
  leads: AdminLeadRowDTO[];
  setLeads: React.Dispatch<React.SetStateAction<AdminLeadRowDTO[]>>;
  analytics: PlatformAnalyticsResult;
  systemHealth: AdminHubDataDTO["systemHealth"];
}

export function AdminOpsTab({ leads, setLeads, analytics, systemHealth }: AdminOpsTabProps) {
  const [leadStatusFilter, setLeadStatusFilter] = React.useState<string>("ALL");
  const [busyLeadId, setBusyLeadId] = React.useState<string | null>(null);

  const filteredLeads = React.useMemo(() => {
    if (leadStatusFilter === "ALL") return leads;
    return leads.filter((l) => l.status === leadStatusFilter);
  }, [leads, leadStatusFilter]);

  const handleLeadStatusChange = async (leadId: string, nextStatus: LeadStatus) => {
    setBusyLeadId(leadId);
    try {
      const res = await adminUpdateLeadStatusAction({ leadId, status: nextStatus });
      if (!res.success) {
        toast.error(res.message);
        return;
      }
      setLeads((prev) => prev.map((l) => (l.id === leadId ? { ...l, status: nextStatus } : l)));
      toast.success(res.message);
    } catch {
      toast.error("Não foi possível atualizar o status da comissão.");
    } finally {
      setBusyLeadId(null);
    }
  };

  const { kpis } = analytics;

  return (
    <div className="space-y-6">
      <Card className="rounded-2xl border-[#DFE6F2] shadow-xs">
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <CardTitle className="text-base font-bold text-[#0F1D3A]">Marketplace & Liquidação de Comissões (15%–20%)</CardTitle>
              <CardDescription className="text-xs text-[#51607A]">
                Pendentes: {formatBRL(kpis.pendingCommissionsCents)} • Pagas: {formatBRL(kpis.paidCommissionsCents)}
              </CardDescription>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Select
                value={leadStatusFilter}
                onValueChange={setLeadStatusFilter}
              >
                <SelectTrigger className="h-9 w-44 rounded-xl text-xs">
                  <SelectValue placeholder="Filtrar status" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL">Todos os status</SelectItem>
                  {LEAD_STATUSES.map((st) => (
                    <SelectItem
                      key={st}
                      value={st}
                    >
                      {formatLeadStatusLabel(st)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              <Button
                asChild
                size="sm"
                variant="outline"
                className="h-9 gap-1.5 rounded-xl border-[#DFE6F2] text-xs font-semibold"
              >
                <a href="/api/admin/export/leads">
                  <Download className="h-3.5 w-3.5 text-[#005EFF]" />
                  Exportar CSV
                </a>
              </Button>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          {filteredLeads.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[#DFE6F2] bg-[#F5F8FD]/60 py-10 text-center text-xs text-[#51607A]">
              Nenhuma comissão de marketplace encontrada.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Data</TableHead>
                    <TableHead>Profissional</TableHead>
                    <TableHead className="text-right">Sessão</TableHead>
                    <TableHead className="text-right">Comissão</TableHead>
                    <TableHead>Status</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredLeads.map((lead) => (
                    <TableRow key={lead.id}>
                      <TableCell className="text-xs tabular-nums text-[#51607A]">{formatDateDDMMYY(new Date(lead.createdAtIso))}</TableCell>
                      <TableCell>
                        <div className="text-xs font-medium text-[#0F1D3A]">{lead.clinicianName}</div>
                        <div className="text-[11px] text-[#51607A]">
                          {lead.clinicianEmail}
                          {lead.crpCode ? ` • CRP ${lead.crpCode}` : ""}
                        </div>
                      </TableCell>
                      <TableCell className="text-right text-xs tabular-nums">{formatBRL(lead.sessionPriceCents)}</TableCell>
                      <TableCell className="text-right text-xs font-semibold tabular-nums text-[#005EFF]">
                        {formatBRL(lead.commissionCents)} ({lead.commissionPercent}%)
                      </TableCell>
                      <TableCell>
                        <Select
                          value={lead.status}
                          disabled={busyLeadId === lead.id}
                          onValueChange={(v) => handleLeadStatusChange(lead.id, v as LeadStatus)}
                        >
                          <SelectTrigger className="h-8 w-44 rounded-lg text-xs">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {LEAD_STATUSES.map((st) => (
                              <SelectItem
                                key={st}
                                value={st}
                              >
                                {formatLeadStatusLabel(st)}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card className="rounded-2xl border-[#DFE6F2] shadow-xs">
          <CardHeader>
            <CardTitle className="text-base font-bold text-[#0F1D3A]">Checklist de Serviços & Variáveis</CardTitle>
            <CardDescription className="text-xs text-[#51607A]">
              Status booleano de prontidão do servidor (nenhum segredo é exposto).
            </CardDescription>
          </CardHeader>
          <CardContent className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {systemHealth.envChecks.map((check) => (
              <div
                key={check.key}
                className="flex items-center justify-between gap-2 rounded-xl border border-[#DFE6F2] bg-[#F5F8FD]/60 px-3 py-2 text-xs"
              >
                <span className="truncate font-medium text-[#0F1D3A]">{check.label}</span>
                {check.configured ? (
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-[#0D9488]" />
                ) : (
                  <XCircle className="h-4 w-4 shrink-0 text-amber-600" />
                )}
              </div>
            ))}
          </CardContent>
        </Card>

        <AnalyticsDonutChart
          title="Entregabilidade WhatsApp Cloud API (30d)"
          description={`Taxa de entrega: ${kpis.whatsappDeliveryRatePercent}% • Google Calendar conectados: ${systemHealth.googleCalendarConnectedCount}`}
          data={analytics.whatsappHealthBreakdown}
          emptyMessage="Nenhum lembrete WhatsApp enviado nos últimos 30 dias."
        />
      </div>

      {(systemHealth.whatsappRecentFailures.length > 0 || systemHealth.googleCalendarSyncErrors.length > 0) && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          {systemHealth.whatsappRecentFailures.length > 0 && (
            <Card className="rounded-2xl border-red-200 shadow-xs">
              <CardHeader>
                <CardTitle className="text-sm font-bold text-red-700">Últimas Falhas no WhatsApp</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2">
                {systemHealth.whatsappRecentFailures.map((f) => (
                  <div
                    key={f.id}
                    className="rounded-xl border border-red-100 bg-red-50/50 p-2.5 text-xs"
                  >
                    <div className="flex items-center justify-between font-medium text-[#0F1D3A]">
                      <span>{f.userEmail}</span>
                      <span className="text-[11px] text-[#51607A]">{formatDateDDMMYY(new Date(f.createdAtIso))}</span>
                    </div>
                    <p className="mt-1 text-[11px] text-red-700">{f.errorMessage || "Erro desconhecido no envio."}</p>
                  </div>
                ))}
              </CardContent>
            </Card>
          )}

          {systemHealth.googleCalendarSyncErrors.length > 0 && (
            <Card className="rounded-2xl border-amber-200 shadow-xs">
              <CardHeader>
                <CardTitle className="text-sm font-bold text-amber-800">Erros de Sync Google Calendar</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2">
                {systemHealth.googleCalendarSyncErrors.map((g) => (
                  <div
                    key={g.id}
                    className="rounded-xl border border-amber-100 bg-amber-50/50 p-2.5 text-xs"
                  >
                    <div className="font-medium text-[#0F1D3A]">
                      {g.userEmail} ({g.googleAccountEmail})
                    </div>
                    <p className="mt-1 text-[11px] text-amber-800">{g.lastSyncError}</p>
                  </div>
                ))}
              </CardContent>
            </Card>
          )}
        </div>
      )}
    </div>
  );
}
