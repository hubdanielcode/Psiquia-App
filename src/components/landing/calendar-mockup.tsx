"use client";

import * as React from "react";
import { BellRing, Check, Clock, Sparkles } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import { Badge } from "@/components/ui/badge";
import { MOTION_EASE_OUT } from "@/components/motion/motion-primitives";

interface MockAppointment {
  dayIndex: number; // 0..3 (Seg..Qui)
  rowIndex: number; // 0..2 (09h, 10h, 11h)
  name: string;
  time: string;
  status: "paid" | "confirmed" | "pending";
}

const MOCK_DAYS = [
  { short: "Seg", num: "07", isToday: false },
  { short: "Ter", num: "08", isToday: true },
  { short: "Qua", num: "09", isToday: false },
  { short: "Qui", num: "10", isToday: false },
] as const;

const MOCK_HOURS = ["09:00", "10:00", "11:00"] as const;

const MOCK_APPOINTMENTS: readonly MockAppointment[] = [
  { dayIndex: 0, rowIndex: 0, name: "Marina A.", time: "09:00", status: "paid" },
  { dayIndex: 1, rowIndex: 0, name: "Lucas R.", time: "09:00", status: "paid" },
  { dayIndex: 1, rowIndex: 1, name: "Beatriz N.", time: "10:00", status: "confirmed" },
  { dayIndex: 2, rowIndex: 1, name: "Rafael M.", time: "10:00", status: "pending" },
  { dayIndex: 3, rowIndex: 0, name: "Camila S.", time: "09:00", status: "paid" },
  { dayIndex: 0, rowIndex: 2, name: "Pedro H.", time: "11:00", status: "confirmed" },
  { dayIndex: 3, rowIndex: 2, name: "Fernanda L.", time: "11:00", status: "paid" },
];

export function CalendarMockup() {
  const prefersReduced = useReducedMotion();

  return (
    <motion.div
      initial={{ opacity: 0, y: prefersReduced ? 0 : 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3, ease: MOTION_EASE_OUT }}
      className="relative"
    >
      <div className="overflow-hidden rounded-2xl border border-[#E4E2EE] bg-[#FFFFFF] shadow-var(--shadow-lg)">
        {/* App Window Topbar */}
        <div className="flex items-center justify-between border-b border-[#E4E2EE] bg-[#F6F5FA]/70 px-4 py-3">
          <div className="flex items-center gap-2">
            <span className="h-2.5 w-2.5 rounded-full bg-[#E4E2EE]" />
            <span className="h-2.5 w-2.5 rounded-full bg-[#E4E2EE]" />
            <span className="h-2.5 w-2.5 rounded-full bg-[#E4E2EE]" />
            <span className="ml-2 text-xs font-medium text-[#5B566E]">Agenda Semanal · UTC-3</span>
          </div>
          <Badge
            variant="teal"
            className="text-[11px]"
          >
            <Check className="h-3 w-3" />
            Sincronizado
          </Badge>
        </div>

        {/* Mini KPI Strip */}
        <div className="grid grid-cols-3 divide-x divide-[#E4E2EE] border-b border-[#E4E2EE] bg-[#FFFFFF] text-left">
          <div className="px-4 py-2.5">
            <p className="text-[10px] font-medium uppercase tracking-wider text-[#5B566E]">Semana</p>
            <p className="mt-0.5 text-sm font-semibold tabular-nums text-[#1E1B29]">14 sessões</p>
          </div>
          <div className="px-4 py-2.5">
            <p className="text-[10px] font-medium uppercase tracking-wider text-[#5B566E]">Confirmadas</p>
            <p className="mt-0.5 text-sm font-semibold tabular-nums text-[#0F766E]">12 pagas</p>
          </div>
          <div className="px-4 py-2.5">
            <p className="text-[10px] font-medium uppercase tracking-wider text-[#5B566E]">Próxima</p>
            <p className="mt-0.5 truncate text-sm font-semibold text-[#1E1B29]">Beatriz · 10h</p>
          </div>
        </div>

        {/* Mini Weekly Grid */}
        <div className="p-3 sm:p-4">
          <div className="overflow-hidden rounded-xl border border-[#E4E2EE]">
            {/* Day Header */}
            <div className="grid grid-cols-[52px_repeat(4,minmax(0,1fr))] border-b border-[#E4E2EE] bg-[#F6F5FA]/50">
              <div className="flex items-center justify-center border-r border-[#E4E2EE] py-2 text-[10px] font-medium text-[#5B566E]">
                <Clock className="h-3 w-3" />
              </div>
              {MOCK_DAYS.map((day) => (
                <div
                  key={day.short}
                  className={`flex flex-col items-center justify-center border-r border-[#E4E2EE] py-2 last:border-r-0 ${
                    day.isToday ? "bg-[#F3E8FA]/55" : ""
                  }`}
                >
                  <span className={`text-[10px] font-medium uppercase ${day.isToday ? "text-[#7A00AA]" : "text-[#5B566E]"}`}>{day.short}</span>
                  <span
                    className={`mt-0.5 flex h-6 w-6 items-center justify-center rounded-full text-xs font-semibold tabular-nums ${
                      day.isToday ? "bg-[#7A00AA] text-[#FFFFFF]" : "text-[#1E1B29]"
                    }`}
                  >
                    {day.num}
                  </span>
                </div>
              ))}
            </div>

            {/* Time Rows */}
            <div className="relative divide-y divide-[#E4E2EE]/80">
              {MOCK_HOURS.map((hourLabel, rowIdx) => (
                <div
                  key={hourLabel}
                  className="grid grid-cols-[52px_repeat(4,minmax(0,1fr))]"
                >
                  <div className="flex items-start justify-center border-r border-[#E4E2EE] pt-2.5 text-[10px] font-medium tabular-nums text-[#5B566E]">
                    {hourLabel}
                  </div>

                  {MOCK_DAYS.map((day, dayIdx) => {
                    const appt = MOCK_APPOINTMENTS.find((a) => a.dayIndex === dayIdx && a.rowIndex === rowIdx);
                    const showNowLine = day.isToday && rowIdx === 1;

                    return (
                      <div
                        key={`${day.short}-${hourLabel}`}
                        className={`relative min-h-15.5 border-r border-[#E4E2EE]/75 p-1.5 last:border-r-0 ${
                          day.isToday ? "bg-[#F3E8FA]/25" : "bg-[#FFFFFF]"
                        }`}
                      >
                        {showNowLine && (
                          <div
                            aria-hidden
                            className="pointer-events-none absolute inset-x-0 top-1.5 z-10 flex items-center"
                          >
                            <span className="animate-now-dot -ml-1 h-2 w-2 rounded-full bg-[#0D9488]" />
                            <span className="h-[1.5px] flex-1 bg-[#0D9488]/75" />
                          </div>
                        )}

                        {appt && (
                          <div
                            className={`rounded-lg border px-2 py-1.5 text-left ${
                              appt.status === "paid"
                                ? "border-[#99F6E4] bg-[#ECFDFB]"
                                : appt.status === "confirmed"
                                  ? "border-[#E4E2EE] bg-[#F6F5FA]"
                                  : "border-amber-200/80 bg-amber-50/70"
                            }`}
                          >
                            <p className="truncate text-[11px] font-semibold text-[#1E1B29]">{appt.name}</p>
                            <p
                              className={`mt-0.5 text-[9.5px] font-medium ${
                                appt.status === "paid" ? "text-[#0F766E]" : appt.status === "confirmed" ? "text-[#5B566E]" : "text-amber-800"
                              }`}
                            >
                              {appt.status === "paid" ? "Pago" : appt.status === "confirmed" ? "Confirmada" : "Cobrar"}
                            </p>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              ))}
            </div>
          </div>

          {/* Discreet Assistant Reminder Bar */}
          <div className="mt-3 flex items-center justify-between gap-3 rounded-xl border border-[#E4E2EE] bg-[#F6F5FA] px-3.5 py-2.5">
            <div className="flex min-w-0 items-center gap-2.5">
              <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#F3E8FA] text-[#7A00AA]">
                <BellRing className="h-3.5 w-3.5" />
              </div>
              <p className="truncate text-xs text-[#1E1B29]">
                <span className="font-semibold">Assistente Pro:</span> 1 cobrança pendente com Rafael M.
              </p>
            </div>
            <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[#ECFDFB] px-2 py-0.5 text-[10px] font-semibold text-[#0F766E]">
              <Sparkles className="h-2.5 w-2.5" />
              Pronto
            </span>
          </div>
        </div>
      </div>
    </motion.div>
  );
}
