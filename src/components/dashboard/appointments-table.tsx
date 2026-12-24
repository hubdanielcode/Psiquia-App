"use client";

import * as React from "react";
import { CalendarPlus, Check, CheckCheck, CircleDollarSign, FileDown, Pencil, PhoneCall, Plus, Trash2, Video } from "lucide-react";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { formatDateDDMMYY, formatHourUTC3 } from "@/shared/datetime/date-utils";
import { formatBRL } from "@/modules/assistant/domain/assistant-utils";
import { formatConfirmationStatusLabel } from "@/modules/appointments/domain/confirmation-status";
import { buildGoogleMeetHostUrl, buildWhatsAppVideoCallLaunchUrl, type WhatsAppVideoSettingsDTO } from "@/modules/integrations/domain/whatsapp-video";
import type { AppointmentDTO } from "@/actions/appointments";

interface AppointmentsTableProps {
  appointments: AppointmentDTO[];
  isPro?: boolean;
  whatsappVideoSettings?: WhatsAppVideoSettingsDTO;
  whatsappNeutralCopy?: boolean;
  googleCalendarEmail?: string | null;
  onEdit: (appointment: AppointmentDTO) => void;
  onTogglePaid: (appointment: AppointmentDTO) => void;
  onDelete: (appointment: AppointmentDTO) => void;
  onCreateFirst?: () => void;
}

export function AppointmentsTable({
  appointments,
  isPro = false,
  whatsappVideoSettings,
  whatsappNeutralCopy = false,
  googleCalendarEmail = null,
  onEdit,
  onTogglePaid,
  onDelete,
  onCreateFirst,
}: AppointmentsTableProps) {
  if (appointments.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center rounded-2xl border border-[#DFE6F2] bg-[#FFFFFF] px-6 py-16 text-center shadow-(--shadow-sm)">
        <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-[#99F6E4] bg-[#ECFDFB] text-[#0F766E]">
          <CalendarPlus className="h-6 w-6" />
        </div>
        <h3 className="mt-4 text-base font-semibold tracking-[-0.015em] text-[#0F1D3A]">Nenhum agendamento ainda</h3>
        <p className="mt-1.5 max-w-sm text-sm leading-relaxed text-[#51607A]">
          Cadastre seu primeiro atendimento para visualizá-lo na tabela e acompanhar datas e pagamentos.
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
    <div className="overflow-hidden rounded-2xl border border-[#DFE6F2] bg-[#FFFFFF] shadow-(--shadow-sm)">
      <Table>
        <TableHeader>
          <TableRow className="bg-[#F5F8FD]/60 hover:bg-[#F5F8FD]/60">
            <TableHead>Paciente</TableHead>
            <TableHead>Data</TableHead>
            <TableHead>Horário</TableHead>
            <TableHead>Valor</TableHead>
            <TableHead>Pagamento</TableHead>
            <TableHead className="text-right">Ações</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {appointments.map((appt) => {
            const dateObj = new Date(appt.date);
            const waVideoLaunch = buildWhatsAppVideoCallLaunchUrl({
              whatsappCallLink: appt.whatsappCallLink,
              defaultWhatsappCallLink: whatsappVideoSettings?.defaultCallLink,
              videoCallsEnabled: whatsappVideoSettings?.enabled,
              phone: appt.phone,
              patientName: appt.name,
              neutralCopy: whatsappNeutralCopy,
              alwaysAllowDirectChat: true,
            });
            return (
              <TableRow key={appt.id}>
                <TableCell>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <p className="discreet-blur font-semibold text-[#0F1D3A]">{appt.name}</p>
                    {appt.confirmationStatus && appt.confirmationStatus !== "PENDING" && (
                      <Badge
                        variant={
                          appt.confirmationStatus === "CONFIRMED"
                            ? "teal"
                            : appt.confirmationStatus === "CANCELLED"
                              ? "outline"
                              : appt.confirmationStatus === "RESCHEDULE_REQUESTED"
                                ? "warning"
                                : "secondary"
                        }
                        className={
                          appt.confirmationStatus === "CANCELLED"
                            ? "gap-1 border-red-200 bg-red-50 px-1.5 py-0 text-[10px] text-[#C62828]"
                            : "gap-1 px-1.5 py-0 text-[10px]"
                        }
                      >
                        <CheckCheck className="h-2.5 w-2.5" />
                        {formatConfirmationStatusLabel(appt.confirmationStatus)}
                      </Badge>
                    )}
                  </div>
                  {appt.notes && <p className="discreet-blur mt-0.5 max-w-xs truncate text-xs text-[#51607A]">{appt.notes}</p>}
                </TableCell>
                <TableCell className="text-sm tabular-nums text-[#0F1D3A]/85">{formatDateDDMMYY(dateObj)}</TableCell>
                <TableCell className="tabular-nums text-sm font-semibold text-[#0F1D3A]">{formatHourUTC3(dateObj)}</TableCell>
                <TableCell className="discreet-blur tabular-nums text-sm font-medium text-[#0F1D3A]">
                  {typeof appt.priceCents === "number" && appt.priceCents > 0 ? (
                    formatBRL(appt.priceCents)
                  ) : (
                    <span className="text-xs font-normal text-[#51607A]/60">—</span>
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
                    <Button
                      asChild
                      variant="ghost"
                      size="icon"
                      title={
                        appt.meetLink
                          ? "Abrir sala no Google Meet"
                          : "Criar sala instantânea no Google Meet"
                      }
                      className="h-8 w-8 text-[#0F766E] hover:bg-[#ECFDFB]"
                    >
                      <a
                        href={buildGoogleMeetHostUrl(
                          appt.meetLink ?? "https://meet.google.com/new",
                          googleCalendarEmail
                        )}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label={`Abrir Google Meet de ${appt.name}`}
                      >
                        <Video className="h-3.5 w-3.5" />
                      </a>
                    </Button>
                    {waVideoLaunch && (
                      <Button
                        asChild
                        variant="ghost"
                        size="icon"
                        title={
                          waVideoLaunch.mode === "call_link"
                            ? "Abrir chamada de vídeo no WhatsApp"
                            : "Abrir WhatsApp para iniciar chamada de vídeo"
                        }
                        className="h-8 w-8 text-emerald-700 hover:bg-emerald-50"
                      >
                        <a
                          href={waVideoLaunch.href}
                          target="_blank"
                          rel="noopener noreferrer"
                          aria-label={`Chamada de vídeo WhatsApp com ${appt.name}`}
                        >
                          <PhoneCall className="h-3.5 w-3.5" />
                        </a>
                      </Button>
                    )}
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
                      className="h-8 gap-1.5 text-xs text-[#0F1D3A]"
                    >
                      <Pencil className="h-3.5 w-3.5 text-[#51607A]" />
                      Alterar
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      onClick={() => onDelete(appt)}
                      aria-label={`Excluir agendamento de ${appt.name}`}
                      className="h-8 w-8 text-[#51607A] hover:bg-red-50 hover:text-[#C62828]"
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
