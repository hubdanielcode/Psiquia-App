"use client";

import * as React from "react";
import { AlertTriangle, CheckCircle2, Loader2, RefreshCw, XCircle } from "lucide-react";
import { toast } from "sonner";
import {
  adminApprovePlanRefundAction,
  adminRejectPlanRefundAction,
  type AdminRefundRowDTO,
} from "@/actions/admin";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatBRL } from "@/modules/assistant/domain/assistant-utils";
import { formatDateDDMMYY } from "@/shared/datetime/date-utils";

interface AdminRefundQueueClientProps {
  initialItems: AdminRefundRowDTO[];
  onChanged?: () => void;
}

function formatScopeLabel(scope: string): string {
  return scope === "UPGRADE_ONLY" ? "Só upgrade (volta ao Pro)" : "Total (volta ao Free)";
}

function formatItemLabel(item: string): string {
  if (item === "UPGRADE") return "Upgrade Pro → Ultra";
  if (item === "ULTRA") return "Psiquia Ultra";
  return "Psiquia Pro";
}

function formatStatusBadge(status: string): { label: string; className: string } {
  switch (status) {
    case "PENDING":
      return { label: "Pendente", className: "bg-amber-100 text-amber-900 border-amber-300" };
    case "COMPLETED":
    case "APPROVED":
      return { label: "Estornado", className: "bg-emerald-100 text-emerald-900 border-emerald-300" };
    case "DISPUTED":
      return { label: "Disputa (MED)", className: "bg-rose-100 text-rose-900 border-rose-300" };
    case "REJECTED":
      return { label: "Recusado", className: "bg-slate-100 text-slate-700 border-slate-300" };
    default:
      return { label: status, className: "bg-slate-100 text-slate-700 border-slate-300" };
  }
}

export function AdminRefundQueueClient({ initialItems, onChanged }: AdminRefundQueueClientProps) {
  const [items, setItems] = React.useState<AdminRefundRowDTO[]>(initialItems);
  const [busyId, setBusyId] = React.useState<string | null>(null);

  React.useEffect(() => {
    setItems(initialItems);
  }, [initialItems]);

  const handleApprove = async (id: string) => {
    setBusyId(id);
    try {
      const res = await adminApprovePlanRefundAction(id);
      if (!res.success) {
        toast.error(res.message);
        return;
      }
      toast.success(res.message);
      setItems((prev) =>
        prev.map((row) => (row.id === id ? { ...row, status: "COMPLETED", resolvedAtIso: new Date().toISOString() } : row)),
      );
      onChanged?.();
    } catch {
      toast.error("Erro ao aprovar o reembolso na Stripe.");
    } finally {
      setBusyId(null);
    }
  };

  const handleReject = async (id: string) => {
    setBusyId(id);
    try {
      const res = await adminRejectPlanRefundAction(id);
      if (!res.success) {
        toast.error(res.message);
        return;
      }
      toast.success(res.message);
      setItems((prev) =>
        prev.map((row) => (row.id === id ? { ...row, status: "REJECTED", resolvedAtIso: new Date().toISOString() } : row)),
      );
      onChanged?.();
    } catch {
      toast.error("Erro ao recusar o pedido de reembolso.");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <Card className="rounded-2xl border-[#DFE6F2] shadow-xs">
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <CardTitle className="flex items-center gap-2 text-base font-bold text-[#0F1D3A]">
              <RefreshCw className="h-4 w-4 text-[#005EFF]" />
              Pedidos e Histórico de Reembolsos (7 dias / Disputas)
            </CardTitle>
            <CardDescription className="text-xs text-[#51607A]">
              Ao clicar em <strong>Aprovar</strong>, o estorno é executado automaticamente pela API da Stripe (sem estornar duas vezes). Pedidos do
              mesmo CRP e item recebem o alerta <strong>Reembolso repetido</strong> para sua análise.
            </CardDescription>
          </div>
        </div>
      </CardHeader>
      <CardContent>
        {items.length === 0 ? (
          <p className="py-8 text-center text-sm text-[#51607A]">Nenhum pedido ou registro de reembolso encontrado.</p>
        ) : (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Profissional / CRP</TableHead>
                  <TableHead>Item & Escopo</TableHead>
                  <TableHead>Meio</TableHead>
                  <TableHead>Valor fixo</TableHead>
                  <TableHead>Data</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Ações</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {items.map((row) => {
                  const statusInfo = formatStatusBadge(row.status);
                  const isBusy = busyId === row.id;
                  return (
                    <TableRow key={row.id}>
                      <TableCell className="align-top">
                        <div className="space-y-1">
                          <p className="text-xs font-semibold text-[#0F1D3A]">
                            {row.userNameSnapshot || "Conta removida"}
                          </p>
                          <p className="text-[11px] text-[#51607A]">{row.userEmailSnapshot || "—"}</p>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="rounded bg-[#EBF0F8] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#0F1D3A]">
                              CRP {row.crpNormalized || "Não informado"}
                            </span>
                            {row.isRepeatedRefund && (
                              <Badge
                                variant="outline"
                                className="gap-1 border-amber-400 bg-amber-50 text-[10px] font-bold text-amber-900"
                              >
                                <AlertTriangle className="h-3 w-3" />
                                Reembolso repetido
                              </Badge>
                            )}
                          </div>
                        </div>
                      </TableCell>
                      <TableCell className="align-top text-xs">
                        <p className="font-semibold text-[#0F1D3A]">{formatItemLabel(row.item)}</p>
                        <p className="text-[11px] text-[#51607A]">{formatScopeLabel(row.scope)}</p>
                      </TableCell>
                      <TableCell className="align-top text-xs font-medium text-[#0F1D3A]">
                        {row.paymentMethod === "PIX" ? "Pix" : "Cartão"}
                      </TableCell>
                      <TableCell className="align-top text-xs font-bold tabular-nums text-[#0F1D3A]">
                        {formatBRL(row.amountCents)}
                      </TableCell>
                      <TableCell className="align-top text-xs tabular-nums text-[#51607A]">
                        {formatDateDDMMYY(new Date(row.requestedAtIso))}
                      </TableCell>
                      <TableCell className="align-top">
                        <Badge
                          variant="outline"
                          className={`text-[10px] font-semibold ${statusInfo.className}`}
                        >
                          {statusInfo.label}
                        </Badge>
                      </TableCell>
                      <TableCell className="align-top text-right">
                        {row.status === "PENDING" ? (
                          <div className="flex justify-end gap-1.5">
                            <Button
                              type="button"
                              size="sm"
                              disabled={isBusy}
                              onClick={() => handleApprove(row.id)}
                              className="h-8 rounded-lg bg-[#005EFF] px-3 text-xs text-white hover:bg-[#004AD4]"
                            >
                              {isBusy ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              ) : (
                                <>
                                  <CheckCircle2 className="h-3.5 w-3.5" />
                                  Aprovar
                                </>
                              )}
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              disabled={isBusy}
                              onClick={() => handleReject(row.id)}
                              className="h-8 rounded-lg border-slate-300 px-2.5 text-xs text-slate-700 hover:bg-slate-100"
                            >
                              <XCircle className="h-3.5 w-3.5" />
                              Recusar
                            </Button>
                          </div>
                        ) : (
                          <span className="text-[11px] text-[#51607A]">
                            {row.resolvedAtIso ? `Resolvido em ${formatDateDDMMYY(new Date(row.resolvedAtIso))}` : "—"}
                          </span>
                        )}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
