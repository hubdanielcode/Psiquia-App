"use client";

import * as React from "react";
import { Ban, CalendarPlus, Check, CheckCheck, Clock, PhoneCall, Plus, Repeat, Video } from "lucide-react";
import { formatConfirmationStatusLabel } from "@/modules/appointments/domain/confirmation-status";
import { buildWhatsAppVideoCallLaunchUrl, type WhatsAppVideoSettingsDTO } from "@/modules/integrations/domain/whatsapp-video";
import { motion, useReducedMotion } from "motion/react";
import { cn } from "@/lib/utils/cn";
import { Button } from "@/components/ui/button";
import { MOTION_EASE_OUT } from "@/components/motion/motion-primitives";
import { formatDateISOKeyUTC3, formatHourUTC3, getUTC3Parts } from "@/shared/datetime/date-utils";
import {
  DEFAULT_SCHEDULE_CONFIG,
  generateScheduleSlots,
  getSlotBlockReason,
  resolveGridRowMinutes,
  type BlockedSlotDTO,
  type ScheduleConfigDTO,
} from "@/modules/clinical/domain/clinic-utils";
import type { AppointmentDTO } from "@/actions/appointments";

interface WeekDayColumn {
  date: Date;
  isoKey: string;
  formatted: string;
  dayNumber: string;
  monthShort: string;
  weekdayShort: string;
  weekdayFull: string;
  isToday: boolean;
}

interface WeeklyScheduleGridProps {
  weekDays: WeekDayColumn[];
  appointments: AppointmentDTO[];
  scheduleConfig?: ScheduleConfigDTO;
  blockedSlots?: BlockedSlotDTO[];
  whatsappVideoSettings?: WhatsAppVideoSettingsDTO;
  onSelectEmptySlot: (dateIso: string, hour: number, minute: number) => void;
  onSelectAppointment: (appointment: AppointmentDTO) => void;
  onCreateFirst?: () => void;
}

export function WeeklyScheduleGrid({
  weekDays,
  appointments,
  scheduleConfig = DEFAULT_SCHEDULE_CONFIG,
  blockedSlots = [],
  whatsappVideoSettings,
  onSelectEmptySlot,
  onSelectAppointment,
  onCreateFirst,
}: WeeklyScheduleGridProps) {
  const prefersReduced = useReducedMotion();

  const slots = React.useMemo(() => generateScheduleSlots(scheduleConfig), [scheduleConfig]);

  // Index appointments by "YYYY-MM-DD|rowMinutes" in UTC-3 for O(1) lookup per cell
  const slotMap = React.useMemo(() => {
    const map = new Map<string, AppointmentDTO[]>();
    for (const appt of appointments) {
      const dateObj = new Date(appt.date);
      const isoKey = formatDateISOKeyUTC3(dateObj);
      const { hour, minute } = getUTC3Parts(dateObj);
      const rowMinutes = resolveGridRowMinutes(hour * 60 + minute, slots);
      if (rowMinutes === null) continue;
      const cellKey = `${isoKey}|${rowMinutes}`;
      const existing = map.get(cellKey);
      if (existing) {
        existing.push(appt);
      } else {
        map.set(cellKey, [appt]);
      }
    }
    return map;
  }, [appointments, slots]);

  if (appointments.length === 0) {
    return (
      <motion.div
        initial={{ opacity: 0, y: prefersReduced ? 0 : 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.25, ease: MOTION_EASE_OUT }}
        className="flex flex-col items-center justify-center rounded-2xl border border-[#DFE6F2] bg-[#FFFFFF] px-6 py-16 text-center shadow-(--shadow-sm)"
      >
        <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-[#99F6E4] bg-[#ECFDFB] text-[#0F766E]">
          <CalendarPlus className="h-6 w-6" />
        </div>
        <h3 className="mt-4 text-base font-semibold tracking-[-0.015em] text-[#0F1D3A]">Nenhum agendamento ainda</h3>
        <p className="mt-1.5 max-w-sm text-sm leading-relaxed text-[#51607A]">
          Sua agenda está pronta. Cadastre seu primeiro paciente para visualizar sua grade semanal.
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
      </motion.div>
    );
  }

  return (
    <div className="relative overflow-hidden rounded-2xl border border-[#DFE6F2] bg-[#FFFFFF] shadow-(--shadow-sm)">
      <div className="overflow-x-auto">
        <div className="min-w-210">
          {/* Header Row: Time + 7 Days of the Week */}
          <div className="grid grid-cols-[78px_repeat(7,minmax(0,1fr))] border-b border-[#DFE6F2] bg-[#F5F8FD]/65">
            <div className="flex flex-col items-center justify-center border-r border-[#DFE6F2] px-2 py-3 text-[10px] font-semibold uppercase tracking-wider text-[#51607A]">
              <Clock className="mb-1 h-3.5 w-3.5 text-[#51607A]" />
              Horário
            </div>

            {weekDays.map((day) => {
              const dayOfWeek = getUTC3Parts(day.date).dayOfWeek;
              const isDayOff = !scheduleConfig.workingDays.includes(dayOfWeek);
              return (
                <div
                  key={day.isoKey}
                  className={cn(
                    "flex flex-col items-center justify-center border-r border-[#DFE6F2] px-2 py-3 last:border-r-0",
                    day.isToday && "bg-[#EBF3FF]/55",
                    isDayOff && "opacity-45",
                  )}
                >
                  <span className={cn("text-[11px] font-semibold uppercase tracking-wider", day.isToday ? "text-[#005EFF]" : "text-[#51607A]")}>
                    {day.weekdayShort}
                  </span>
                  <div className="mt-1 flex items-center gap-1">
                    <span
                      className={cn(
                        "flex h-7 w-7 items-center justify-center rounded-full text-sm font-semibold tabular-nums",
                        day.isToday ? "bg-[#005EFF] text-[#FFFFFF] shadow-[0_2px_8px_rgba(0,94,255,0.28)]" : "text-[#0F1D3A]",
                      )}
                    >
                      {day.dayNumber}
                    </span>
                    <span className="text-xs text-[#51607A]">{day.monthShort}</span>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Dynamic Body Rows */}
          <div className="divide-y divide-[#DFE6F2]/75">
            {slots.map((slot) => (
              <div
                key={slot.totalMinutes}
                className="grid grid-cols-[78px_repeat(7,minmax(0,1fr))]"
              >
                {/* Time Column */}
                <div className="flex items-start justify-center border-r border-[#DFE6F2] bg-[#FFFFFF] px-2 pt-3 text-[11px] font-medium tabular-nums text-[#51607A]">
                  {slot.label}
                </div>

                {/* Day Cells */}
                {weekDays.map((day) => {
                  const key = `${day.isoKey}|${slot.totalMinutes}`;
                  const cellAppointments = slotMap.get(key) ?? [];
                  const dayOfWeek = getUTC3Parts(day.date).dayOfWeek;
                  const blockReason = getSlotBlockReason(
                    day.isoKey,
                    dayOfWeek,
                    slot.totalMinutes,
                    scheduleConfig.slotDurationMinutes,
                    scheduleConfig,
                    blockedSlots,
                  );

                  return (
                    <div
                      key={key}
                      className={cn(
                        "group relative min-h-19 border-r border-[#DFE6F2]/70 p-1.5 transition-colors last:border-r-0",
                        day.isToday && !blockReason && "bg-[#EBF3FF]/22",
                        blockReason && cellAppointments.length === 0 && "bg-[#EBF0F8]/60",
                        !blockReason && cellAppointments.length === 0 && "hover:bg-[#F5F8FD]",
                      )}
                    >
                      {cellAppointments.length === 0 ? (
                        blockReason ? (
                          <div className="flex h-full min-h-15.5 w-full items-center justify-center rounded-lg px-1 text-center">
                            <span className="inline-flex items-center gap-1 text-[10px] font-medium text-[#51607A]/75">
                              <Ban className="h-3 w-3 shrink-0" />
                              <span className="max-w-24 truncate">{blockReason}</span>
                            </span>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => onSelectEmptySlot(day.isoKey, slot.hour, slot.minute)}
                            aria-label={`Agendar em ${day.weekdayFull} às ${slot.label}`}
                            className="flex h-full min-h-15.5 w-full items-center justify-center rounded-[10px] border border-transparent opacity-0 transition-opacity duration-150 group-hover:opacity-100 focus:opacity-100 focus:outline-none cursor-pointer"
                          >
                            <span className="inline-flex items-center gap-1 rounded-lg border border-[#DFE6F2] bg-[#FFFFFF] px-2.5 py-1 text-[11px] font-medium text-[#0F1D3A] shadow-(--shadow-sm) transition-colors hover:border-[#005EFF]/35 hover:text-[#005EFF]">
                              <Plus className="h-3 w-3 text-[#005EFF]" />
                              Agendar
                            </span>
                          </button>
                        )
                      ) : (
                        <div className="flex flex-col gap-1.5">
                          {cellAppointments.map((appt) => {
                            const apptDate = new Date(appt.date);
                            return (
                              <motion.button
                                key={appt.id}
                                type="button"
                                initial={{
                                  opacity: 0,
                                  y: prefersReduced ? 0 : -6,
                                  scale: prefersReduced ? 1 : 0.98,
                                }}
                                animate={{ opacity: 1, y: 0, scale: 1 }}
                                transition={{
                                  duration: 0.2,
                                  ease: MOTION_EASE_OUT,
                                }}
                                onClick={() => onSelectAppointment(appt)}
                                className={cn(
                                  "w-full rounded-[10px] border border-[#DFE6F2] bg-[#FFFFFF] p-2 text-left shadow-(--shadow-sm) transition-[transform,box-shadow,border-color] duration-150 ease-out hover:-translate-y-0.5 hover:border-[#C2D1E8] hover:shadow-(--shadow-md) active:scale-[0.98] focus:outline-none focus:ring-2 focus:ring-[#005EFF]/35 cursor-pointer",
                                  appt.isPaid ? "border-l-[3px] border-l-[#0D9488]" : "border-l-[3px] border-l-amber-500",
                                )}
                              >
                                <div className="flex items-center justify-between gap-1">
                                  <p className="discreet-blur truncate text-xs font-semibold text-[#0F1D3A]">{appt.name}</p>
                                  <div className="flex shrink-0 items-center gap-1">
                                    {appt.meetLink && (
                                      <Video
                                        className="h-3 w-3 text-[#0F766E]"
                                        aria-label="Google Meet disponível"
                                      />
                                    )}
                                    {buildWhatsAppVideoCallLaunchUrl({
                                      whatsappCallLink: appt.whatsappCallLink,
                                      defaultWhatsappCallLink: whatsappVideoSettings?.defaultCallLink,
                                      videoCallsEnabled: whatsappVideoSettings?.enabled,
                                      phone: appt.phone,
                                      patientName: appt.name,
                                    }) && (
                                      <PhoneCall
                                        className="h-3 w-3 text-emerald-600"
                                        aria-label="Chamada de vídeo WhatsApp disponível"
                                      />
                                    )}
                                    {appt.seriesId && (
                                      <Repeat
                                        className="h-3 w-3 text-[#51607A]"
                                        aria-label="Sessão recorrente"
                                      />
                                    )}
                                  </div>
                                </div>
                                <div className="mt-1 flex items-center justify-between gap-1">
                                  <span className="text-[10px] font-medium tabular-nums text-[#51607A]">
                                    {formatHourUTC3(apptDate)}
                                    {appt.durationMinutes !== 60 ? ` · ${appt.durationMinutes}m` : ""}
                                  </span>
                                  {appt.isPaid ? (
                                    <span className="inline-flex items-center gap-0.5 rounded-full bg-[#ECFDFB] px-1.5 py-0.5 text-[10px] font-semibold text-[#0F766E]">
                                      <Check className="h-2.5 w-2.5" />
                                      Pago
                                    </span>
                                  ) : (
                                    <span className="rounded-full bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800">Cobrar</span>
                                  )}
                                </div>
                                {appt.confirmationStatus && appt.confirmationStatus !== "PENDING" && (
                                  <div className="mt-1 flex items-center gap-1">
                                    <span
                                      className={cn(
                                        "inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 text-[9px] font-semibold",
                                        appt.confirmationStatus === "CONFIRMED" &&
                                          "bg-emerald-50 text-emerald-700",
                                        appt.confirmationStatus === "REMINDER_SENT" &&
                                          "bg-[#EBF3FF] text-[#005EFF]",
                                        appt.confirmationStatus === "CANCELLED" &&
                                          "bg-red-50 text-[#C62828]",
                                        appt.confirmationStatus === "RESCHEDULE_REQUESTED" &&
                                          "bg-amber-50 text-amber-800",
                                      )}
                                    >
                                      <CheckCheck className="h-2.5 w-2.5" />
                                      {formatConfirmationStatusLabel(appt.confirmationStatus)}
                                    </span>
                                  </div>
                                )}
                              </motion.button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
