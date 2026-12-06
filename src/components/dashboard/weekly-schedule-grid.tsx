"use client";

import * as React from "react";
import { Ban, CheckCircle2, Clock, Plus, Repeat } from "lucide-react";
import { cn } from "@/lib/utils";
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
  onSelectEmptySlot: (dateIso: string, hour: number, minute: number) => void;
  onSelectAppointment: (appointment: AppointmentDTO) => void;
}

export function WeeklyScheduleGrid({
  weekDays,
  appointments,
  scheduleConfig = DEFAULT_SCHEDULE_CONFIG,
  blockedSlots = [],
  onSelectEmptySlot,
  onSelectAppointment,
}: WeeklyScheduleGridProps) {
  const slots = React.useMemo(
    () => generateScheduleSlots(scheduleConfig),
    [scheduleConfig]
  );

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

  return (
    <div className="overflow-hidden rounded-2xl border border-[#E5E5E5] bg-[#FFFFFF] shadow-[0_2px_10px_rgba(40,40,40,0.03)]">
      <div className="overflow-x-auto">
        <div className="min-w-210">
          {/* Header Row: Time + 7 Days of the Week */}
          <div className="grid grid-cols-[84px_repeat(7,minmax(0,1fr))] border-b border-[#E5E5E5] bg-[#FFFFFF]">
            <div className="flex flex-col items-center justify-center border-r border-[#E5E5E5] px-2 py-3.5 text-[11px] font-bold uppercase tracking-wider text-[#282828]/50">
              <Clock className="mb-1 h-3.5 w-3.5 text-[#7A00AA]" />
              UTC-3
            </div>

            {weekDays.map((day) => {
              const dayOfWeek = getUTC3Parts(day.date).dayOfWeek;
              const isDayOff = !scheduleConfig.workingDays.includes(dayOfWeek);
              return (
                <div
                  key={day.isoKey}
                  className={cn(
                    "flex flex-col items-center justify-center border-r border-[#E5E5E5] px-2 py-3 last:border-r-0",
                    day.isToday && "bg-[#7A00AA]/5",
                    isDayOff && "opacity-50"
                  )}
                >
                  <span
                    className={cn(
                      "text-[11px] font-bold uppercase tracking-wider",
                      day.isToday ? "text-[#7A00AA]" : "text-[#282828]/55"
                    )}
                  >
                    {day.weekdayShort}
                  </span>
                  <div className="mt-1 flex items-center gap-1">
                    <span
                      className={cn(
                        "flex h-7 w-7 items-center justify-center rounded-full text-sm font-extrabold tabular-nums",
                        day.isToday ? "bg-[#7A00AA] text-[#FFFFFF]" : "text-[#282828]"
                      )}
                    >
                      {day.dayNumber}
                    </span>
                    <span className="text-xs font-medium text-[#282828]/55">{day.monthShort}</span>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Dynamic Body Rows based on clinic working hours & slot duration */}
          <div className="divide-y divide-[#E5E5E5]">
            {slots.map((slot) => (
              <div
                key={slot.totalMinutes}
                className="grid grid-cols-[84px_repeat(7,minmax(0,1fr))]"
              >
                {/* Time Column */}
                <div className="flex items-start justify-center border-r border-[#E5E5E5] bg-[#E5E5E5]/15 px-2 pt-3 text-xs font-bold tabular-nums text-[#282828]/70">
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
                    blockedSlots
                  );

                  return (
                    <div
                      key={key}
                      className={cn(
                        "group relative min-h-19 border-r border-[#E5E5E5] p-1.5 transition-colors last:border-r-0",
                        day.isToday && !blockReason && "bg-[#7A00AA]/[0.018]",
                        blockReason && cellAppointments.length === 0 && "bg-[#E5E5E5]/30",
                        !blockReason && cellAppointments.length === 0 && "hover:bg-[#7A00AA]/[0.035]"
                      )}
                    >
                      {cellAppointments.length === 0 ? (
                        blockReason ? (
                          <div className="flex h-full min-h-15.5 w-full items-center justify-center rounded-lg px-1 text-center">
                            <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-[#282828]/45">
                              <Ban className="h-3 w-3 shrink-0" />
                              <span className="truncate max-w-24">{blockReason}</span>
                            </span>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => onSelectEmptySlot(day.isoKey, slot.hour, slot.minute)}
                            aria-label={`Agendar em ${day.weekdayFull} às ${slot.label}`}
                            className="flex h-full min-h-15.5 w-full items-center justify-center rounded-lg border border-transparent opacity-0 transition-all group-hover:border-dashed group-hover:border-[#7A00AA]/35 group-hover:opacity-100 focus:border-dashed focus:border-[#7A00AA] focus:opacity-100 focus:outline-none cursor-pointer"
                          >
                            <span className="inline-flex items-center gap-1 rounded-md bg-[#7A00AA]/10 px-2 py-1 text-[11px] font-bold text-[#7A00AA]">
                              <Plus className="h-3 w-3" />
                              Agendar
                            </span>
                          </button>
                        )
                      ) : (
                        <div className="flex flex-col gap-1.5">
                          {cellAppointments.map((appt) => {
                            const apptDate = new Date(appt.date);
                            return (
                              <button
                                key={appt.id}
                                type="button"
                                onClick={() => onSelectAppointment(appt)}
                                className={cn(
                                  "w-full rounded-xl border border-[#E5E5E5] bg-[#FFFFFF] p-2 text-left shadow-xs transition-all hover:border-[#7A00AA]/50 hover:shadow-sm focus:outline-none focus:ring-2 focus:ring-[#7A00AA] cursor-pointer",
                                  appt.isPaid
                                    ? "border-l-[3.5px] border-l-[#7A00AA]"
                                    : "border-l-[3.5px] border-l-[#282828]"
                                )}
                              >
                                <div className="flex items-center justify-between gap-1">
                                  <p className="truncate text-xs font-bold text-[#282828]">{appt.name}</p>
                                  {appt.seriesId && (
                                    <Repeat
                                      className="h-3 w-3 shrink-0 text-[#7A00AA]"
                                      aria-label="Sessão recorrente"
                                    />
                                  )}
                                </div>
                                <div className="mt-1 flex items-center justify-between gap-1">
                                  <span className="text-[10px] font-semibold tabular-nums text-[#282828]/55">
                                    {formatHourUTC3(apptDate)}
                                    {appt.durationMinutes !== 60 ? ` · ${appt.durationMinutes}m` : ""}
                                  </span>
                                  {appt.isPaid ? (
                                    <span className="inline-flex items-center gap-0.5 rounded-full bg-[#7A00AA]/10 px-1.5 py-0.5 text-[10px] font-bold text-[#7A00AA]">
                                      <CheckCircle2 className="h-2.5 w-2.5" />
                                      Pago
                                    </span>
                                  ) : (
                                    <span className="rounded-full bg-[#E5E5E5] px-1.5 py-0.5 text-[10px] font-bold text-[#282828]">
                                      Cobrar
                                    </span>
                                  )}
                                </div>
                              </button>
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
