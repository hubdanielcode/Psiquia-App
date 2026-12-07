"use client";

import * as React from "react";
import { Ban, CalendarPlus, Check, CheckCheck, Clock, PhoneCall, Plus, Repeat, Video } from "lucide-react";
import { formatConfirmationStatusLabel } from "@/lib/confirmation-status";
import { buildWhatsAppVideoCallLaunchUrl, type WhatsAppVideoSettingsDTO } from "@/lib/whatsapp-video";
import { motion, useReducedMotion } from "motion/react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { MOTION_EASE_OUT } from "@/components/motion/motion-primitives";
import { formatDateISOKeyUTC3, formatHourUTC3, getUTC3Parts } from "@/lib/date-utils";
import {
  DEFAULT_SCHEDULE_CONFIG,
  generateScheduleSlots,
  getSlotBlockReason,
  resolveGridRowMinutes,
  type BlockedSlotDTO,
  type ScheduleConfigDTO,
} from "@/lib/clinic-utils";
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

  const isCompletelyEmpty = appointments.length === 0;

  return (
    <div className="relative overflow-hidden rounded-2xl border border-[#E4E2EE] bg-[#FFFFFF] shadow-var(--shadow-sm)">
      <div className="overflow-x-auto">
        <div className="min-w-210">
          {/* Header Row: Time + 7 Days of the Week */}
          <div className="grid grid-cols-[78px_repeat(7,minmax(0,1fr))] border-b border-[#E4E2EE] bg-[#F6F5FA]/65">
            <div className="flex flex-col items-center justify-center border-r border-[#E4E2EE] px-2 py-3 text-[10px] font-semibold uppercase tracking-wider text-[#5B566E]">
              <Clock className="mb-1 h-3.5 w-3.5 text-[#5B566E]" />
              UTC-3
            </div>

            {weekDays.map((day) => {
              const dayOfWeek = getUTC3Parts(day.date).dayOfWeek;
              const isDayOff = !scheduleConfig.workingDays.includes(dayOfWeek);
              return (
                <div
                  key={day.isoKey}
                  className={cn(
                    "flex flex-col items-center justify-center border-r border-[#E4E2EE] px-2 py-3 last:border-r-0",
                    day.isToday && "bg-[#F3E8FA]/55",
                    isDayOff && "opacity-45",
                  )}
                >
                  <span className={cn("text-[11px] font-semibold uppercase tracking-wider", day.isToday ? "text-[#7A00AA]" : "text-[#5B566E]")}>
                    {day.weekdayShort}
                  </span>
                  <div className="mt-1 flex items-center gap-1">
                    <span
                      className={cn(
                        "flex h-7 w-7 items-center justify-center rounded-full text-sm font-semibold tabular-nums",
                        day.isToday ? "bg-[#7A00AA] text-[#FFFFFF] shadow-[0_2px_8px_rgba(122,0,170,0.28)]" : "text-[#1E1B29]",
                      )}
                    >
                      {day.dayNumber}
                    </span>
                    <span className="text-xs text-[#5B566E]">{day.monthShort}</span>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Dynamic Body Rows */}
          <div className={cn("divide-y divide-[#E4E2EE]/75 transition-opacity", isCompletelyEmpty && "opacity-55")}>
            {slots.map((slot) => (
              <div
                key={slot.totalMinutes}
                className="grid grid-cols-[78px_repeat(7,minmax(0,1fr))]"
              >
                {/* Time Column */}
                <div className="flex items-start justify-center border-r border-[#E4E2EE] bg-[#FFFFFF] px-2 pt-3 text-[11px] font-medium tabular-nums text-[#5B566E]">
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
                        "group relative min-h-19 border-r border-[#E4E2EE]/70 p-1.5 transition-colors last:border-r-0",
                        day.isToday && !blockReason && "bg-[#F3E8FA]/22",
                        blockReason && cellAppointments.length === 0 && "bg-[#EEEDF5]/60",
                        !blockReason && cellAppointments.length === 0 && "hover:bg-[#F6F5FA]",
                      )}
                    >
                      {cellAppointments.length === 0 ? (
                        blockReason ? (
                          <div className="flex h-full min-h-15.5 w-full items-center justify-center rounded-lg px-1 text-center">
                            <span className="inline-flex items-center gap-1 text-[10px] font-medium text-[#5B566E]/75">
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
                            <span className="inline-flex items-center gap-1 rounded-lg border border-[#E4E2EE] bg-[#FFFFFF] px-2.5 py-1 text-[11px] font-medium text-[#1E1B29] shadow-var(--shadow-sm) transition-colors hover:border-[#7A00AA]/35 hover:text-[#7A00AA]">
                              <Plus className="h-3 w-3 text-[#7A00AA]" />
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
                                  "w-full rounded-[10px] border border-[#E4E2EE] bg-[#FFFFFF] p-2 text-left shadow-var(--shadow-sm) transition-[transform,box-shadow,border-color] duration-150 ease-out hover:-translate-y-0.5 hover:border-[#CFCBDD] hover:shadow-var(--shadow-md)active:scale-[0.98] focus:outline-none focus:ring-2 focus:ring-[#7A00AA]/35 cursor-pointer",
                                  appt.isPaid ? "border-l-[3px] border-l-[#0D9488]" : "border-l-[3px] border-l-amber-500",
                                )}
                              >
                                <div className="flex items-center justify-between gap-1">
                                  <p className="discreet-blur truncate text-xs font-semibold text-[#1E1B29]">{appt.name}</p>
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
                                        className="h-3 w-3 text-[#5B566E]"
                                        aria-label="Sessão recorrente"
                                      />
                                    )}
                                  </div>
                                </div>
                                <div className="mt-1 flex items-center justify-between gap-1">
                                  <span className="text-[10px] font-medium tabular-nums text-[#5B566E]">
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
                                          "bg-[#F3E8FA] text-[#7A00AA]",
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

      {/* Centered Empty State Overlay when no appointments exist yet */}
      {isCompletelyEmpty && (
        <div className="pointer-events-none absolute inset-0 top-19 z-20 flex items-center justify-center p-4">
          <motion.div
            initial={{ opacity: 0, y: prefersReduced ? 0 : 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.25, ease: MOTION_EASE_OUT }}
            className="pointer-events-auto w-full max-w-sm rounded-2xl border border-[#E4E2EE] bg-[#FFFFFF]/96 p-7 text-center shadow-var(--shadow-lg) backdrop-blur-sm"
          >
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-[#99F6E4] bg-[#ECFDFB] text-[#0F766E]">
              <CalendarPlus className="h-6 w-6" />
            </div>
            <h3 className="mt-4 text-base font-semibold tracking-[-0.015em] text-[#1E1B29]">Nenhum agendamento ainda</h3>
            <p className="mt-1.5 text-sm leading-relaxed text-[#5B566E]">
              Sua grade semanal em UTC-3 está pronta. Cadastre seu primeiro paciente ou clique em qualquer horário livre.
            </p>
            {onCreateFirst && (
              <div className="mt-5">
                <Button
                  type="button"
                  onClick={onCreateFirst}
                  className="w-full"
                >
                  <Plus className="h-4 w-4" />
                  Criar primeiro agendamento
                </Button>
              </div>
            )}
          </motion.div>
        </div>
      )}
    </div>
  );
}
