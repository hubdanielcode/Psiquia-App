"use client";

import * as React from "react";
import { CalendarPlus, Check, CircleDollarSign, FileDown, Pencil, Plus, Trash2 } from "lucide-react";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { formatDateDDMMMMYYYY, formatHourUTC3 } from "@/lib/date-utils";
import { formatBRL } from "@/lib/assistant-utils";
import type { AppointmentDTO } from "@/actions/appointments";

interface AppointmentsTableProps {
  appointments: AppointmentDTO[];
  isPro?: boolean;
  onEdit: (appointment: AppointmentDTO) => void;
  onTogglePaid: (appointment: AppointmentDTO) => void;
  onDelete: (appointment: AppointmentDTO) => void;
  onCreateFirst?: () => void;
}

export function AppointmentsTable({ appointments, isPro = false, onEdit, onTogglePaid, onDelete, onCreateFirst }: AppointmentsTableProps) {
  if (appointments.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center rounded-2xl border border-[#E4E2EE] bg-[#FFFFFF] px-6 py-16 text-center shadow-var(--shadow-sm)">
        <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-[#99F6E4] bg-[#ECFDFB] text-[#0F766E]">
          <CalendarPlus className="h-6 w-6" />
        </div>
        <h3 className="mt-4 text-base font-semibold tracking-[-0.015em] text-[#1E1B29]">Nenhum agendamento ainda</h3>
        <p className="mt-1.5 max-w-sm text-sm leading-relaxed text-[#5B566E]">
          Cadastre seu primeiro atendimento para visualizá-lo na tabela e acompanhar datas e pagamentos em UTC-3.
        </p>
        {onCreateFirst && (
          <Button
            type="button"
            onClick={onCreateFirst}
            className="mt-5"
          >
            <Plus className="h-4 w-4" />
            Criar primeiro agendamento
          </Button>
        )}
      </div>
    );
  }

  return (
    <div className="overflow-hidden rounded-2xl border border-[#E4E2EE] bg-[#FFFFFF] shadow-var(--shadow-sm)">
      <Table>
        <TableHeader>
          <TableRow className="bg-[#F6F5FA]/60 hover:bg-[#F6F5FA]/60">
            <TableHead>Paciente</TableHead>
            <TableHead>Data (UTC-3)</TableHead>
            <TableHead>Horário</TableHead>
            <TableHead>Valor</TableHead>
            <TableHead>Pagamento</TableHead>
            <TableHead className="text-right">Ações</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {appointments.map((appt) => {
            const dateObj = new Date(appt.date);
            return (
              <TableRow key={appt.id}>
                <TableCell>
                  <p className="font-semibold text-[#1E1B29]">{appt.name}</p>
                  {appt.notes && <p className="mt-0.5 max-w-xs truncate text-xs text-[#5B566E]">{appt.notes}</p>}
                </TableCell>
                <TableCell className="text-sm tabular-nums text-[#1E1B29]/85">{formatDateDDMMMMYYYY(dateObj)}</TableCell>
                <TableCell className="tabular-nums text-sm font-semibold text-[#1E1B29]">{formatHourUTC3(dateObj)}</TableCell>
                <TableCell className="tabular-nums text-sm font-medium text-[#1E1B29]">
                  {typeof appt.priceCents === "number" && appt.priceCents > 0 ? (
                    formatBRL(appt.priceCents)
                  ) : (
                    <span className="text-xs font-normal text-[#5B566E]/60">—</span>
                  )}
                </TableCell>
                <TableCell>
                  <button
                    type="button"
                    onClick={() => onTogglePaid(appt)}
                    title="Clique para alternar status de pagamento"
                    className="cursor-pointer focus:outline-none"
                  >
                    {appt.isPaid ? (
                      <Badge
                        variant="teal"
                        className="gap-1"
                      >
                        <Check className="h-3 w-3" />
                        Pago
                      </Badge>
                    ) : (
                      <Badge
                        variant="warning"
                        className="gap-1 hover:bg-amber-100/80"
                      >
                        <CircleDollarSign className="h-3 w-3" />
                        Pendente
                      </Badge>
                    )}
                  </button>
                </TableCell>
                <TableCell className="text-right">
                  <div className="inline-flex items-center justify-end gap-1">
                    {isPro && appt.isPaid && typeof appt.priceCents === "number" && appt.priceCents > 0 && (
                      <Button
                        asChild
                        variant="ghost"
                        size="icon"
                        title="Baixar Recibo PDF"
                        className="h-8 w-8 text-[#0F766E] hover:bg-[#ECFDFB]"
                      >
                        <a
                          href={`/api/receipts/${appt.id}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          aria-label={`Baixar recibo PDF de ${appt.name}`}
                        >
                          <FileDown className="h-3.5 w-3.5" />
                        </a>
                      </Button>
                    )}
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => onEdit(appt)}
                      className="h-8 gap-1.5 text-xs text-[#1E1B29]"
                    >
                      <Pencil className="h-3.5 w-3.5 text-[#5B566E]" />
                      Alterar
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      onClick={() => onDelete(appt)}
                      aria-label={`Excluir agendamento de ${appt.name}`}
                      className="h-8 w-8 text-[#5B566E] hover:bg-red-50 hover:text-[#C62828]"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </div>
  );
}
