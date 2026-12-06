"use client";

import * as React from "react";
import { Calendar, CheckCircle2, CircleDollarSign, FileDown, Pencil, Trash2 } from "lucide-react";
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
}

export function AppointmentsTable({ appointments, isPro = false, onEdit, onTogglePaid, onDelete }: AppointmentsTableProps) {
  if (appointments.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-[#E5E5E5] bg-[#FFFFFF] px-6 py-14 text-center">
        <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#7A00AA]/10 text-[#7A00AA]">
          <Calendar className="h-6 w-6" />
        </div>
        <h3 className="mt-4 text-base font-bold text-[#282828]">Nenhum agendamento encontrado</h3>
        <p className="mt-1 max-w-sm text-sm text-[#282828]/60">
          Clique no botão <strong>Novo Agendamento</strong> para cadastrar seu primeiro paciente na agenda.
        </p>
      </div>
    );
  }

  return (
    <div className="overflow-hidden rounded-2xl border border-[#E5E5E5] bg-[#FFFFFF] shadow-[0_2px_10px_rgba(40,40,40,0.03)]">
      <Table>
        <TableHeader>
          <TableRow className="hover:bg-transparent">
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
                  <p className="font-bold text-[#282828]">{appt.name}</p>
                  {appt.notes && <p className="mt-0.5 max-w-xs truncate text-xs text-[#282828]/55">{appt.notes}</p>}
                </TableCell>
                <TableCell className="font-medium tabular-nums">{formatDateDDMMMMYYYY(dateObj)}</TableCell>
                <TableCell className="tabular-nums font-semibold text-[#7A00AA]">{formatHourUTC3(dateObj)}</TableCell>
                <TableCell className="tabular-nums text-sm font-semibold text-[#282828]">
                  {typeof appt.priceCents === "number" && appt.priceCents > 0 ? (
                    formatBRL(appt.priceCents)
                  ) : (
                    <span className="text-xs font-normal text-[#282828]/40">—</span>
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
                        variant="purpleSoft"
                        className="gap-1"
                      >
                        <CheckCircle2 className="h-3 w-3" />
                        Pago
                      </Badge>
                    ) : (
                      <Badge
                        variant="secondary"
                        className="gap-1 hover:bg-[#E5E5E5]"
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
                        className="h-8 w-8 text-[#7A00AA] hover:bg-[#7A00AA]/10"
                      >
                        <a href={`/api/receipts/${appt.id}`} target="_blank" rel="noopener noreferrer" aria-label={`Baixar recibo PDF de ${appt.name}`}>
                          <FileDown className="h-3.5 w-3.5" />
                        </a>
                      </Button>
                    )}
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => onEdit(appt)}
                      className="h-8 gap-1.5 text-xs"
                    >
                      <Pencil className="h-3.5 w-3.5 text-[#7A00AA]" />
                      Alterar
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      onClick={() => onDelete(appt)}
                      aria-label={`Excluir agendamento de ${appt.name}`}
                      className="h-8 w-8 text-[#282828]/60 hover:bg-red-50 hover:text-[#C62828]"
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
