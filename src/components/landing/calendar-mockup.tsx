"use client";

import * as React from "react";
import Link from "next/link";
import {
  BellRing,
  CalendarCheck2,
  CalendarDays,
  Check,
  Clock,
  FileCheck2,
  HeartHandshake,
  ShieldCheck,
  Sparkles,
  UserCheck,
  Video,
} from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import { Badge } from "@/components/ui/badge";
import { MOTION_EASE_OUT } from "@/components/motion/motion-primitives";
import { formatLocationLabel, type DirectoryProfessionalCardDTO } from "@/lib/directory-utils";
import { getUserInitials } from "@/lib/profile-utils";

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

const PATIENT_JOURNEY_STEPS = [
  {
    icon: UserCheck,
    title: "1. Escolha um psicólogo com CRP verificado",
    description: "Filtre por especialidade, abordagem, atendimento online ou presencial e valor da sessão.",
  },
  {
    icon: CalendarCheck2,
    title: "2. Reserve o melhor horário em tempo real",
    description: "Veja apenas os horários realmente livres no fuso oficial de Brasília, sem trocas longas de mensagens.",
  },
  {
    icon: FileCheck2,
    title: "3. Acompanhe sessões e documentos em PDF",
    description: "Acesse o link da videochamada e baixe laudos, atestados ou declarações no Portal do Paciente.",
  },
] as const;

interface CalendarMockupProps {
  featuredProfessionals?: DirectoryProfessionalCardDTO[];
}

export function CalendarMockup({ featuredProfessionals = [] }: CalendarMockupProps) {
  const prefersReduced = useReducedMotion();
  const [view, setView] = React.useState<"patient" | "psychologist">("patient");
  const hasRealProfessionals = featuredProfessionals.length > 0;

  return (
    <motion.div
      initial={{ opacity: 0, y: prefersReduced ? 0 : 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3, ease: MOTION_EASE_OUT }}
      className="relative"
    >
      <div className="overflow-hidden rounded-2xl border border-[#DFE6F2] bg-[#FFFFFF] shadow-var(--shadow-lg)">
        {/* Topbar with Dual Audience Switcher */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#DFE6F2] bg-[#F5F8FD]/85 px-4 py-3">
          <div
            role="tablist"
            aria-label="Visualizar experiência do Psiquia"
            className="inline-flex items-center rounded-full border border-[#DFE6F2] bg-[#EBF0F8] p-0.5"
          >
            <button
              type="button"
              role="tab"
              aria-selected={view === "patient"}
              onClick={() => setView("patient")}
              className={`relative z-10 inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold transition-colors cursor-pointer ${
                view === "patient" ? "text-[#001B5E]" : "text-[#51607A] hover:text-[#001B5E]"
              }`}
            >
              {view === "patient" && (
                <motion.span
                  layoutId="hero-mockup-tab"
                  transition={{ duration: 0.2, ease: MOTION_EASE_OUT }}
                  className="absolute inset-0 -z-10 rounded-full bg-white shadow-var(--shadow-sm)"
                />
              )}
              <HeartHandshake className="h-3.5 w-3.5 text-[#0D9488]" />
              Para Pacientes
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={view === "psychologist"}
              onClick={() => setView("psychologist")}
              className={`relative z-10 inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold transition-colors cursor-pointer ${
                view === "psychologist" ? "text-[#001B5E]" : "text-[#51607A] hover:text-[#001B5E]"
              }`}
            >
              {view === "psychologist" && (
                <motion.span
                  layoutId="hero-mockup-tab"
                  transition={{ duration: 0.2, ease: MOTION_EASE_OUT }}
                  className="absolute inset-0 -z-10 rounded-full bg-white shadow-var(--shadow-sm)"
                />
              )}
              <CalendarDays className="h-3.5 w-3.5 text-[#005EFF]" />
              Para Psicólogos
            </button>
          </div>

          <Badge
            variant="teal"
            className="text-[11px]"
          >
            <Check className="h-3 w-3" />
            {view === "patient" ? "CRP Verificado" : "Sincronizado"}
          </Badge>
        </div>

        {view === "patient" ? (
          <div className="space-y-3.5 p-4">
            {hasRealProfessionals ? (
              <>
                <div className="flex items-center justify-between gap-2 rounded-xl border border-[#DFE6F2] bg-[#F5F8FD] px-3.5 py-2.5 text-xs text-[#51607A]">
                  <span className="truncate font-medium text-[#0F1D3A]">Psicólogos disponíveis agora</span>
                  <span className="shrink-0 rounded-full bg-[#EBF3FF] px-2.5 py-0.5 text-[10px] font-semibold text-[#004AD4]">
                    Horários em tempo real
                  </span>
                </div>

                <div className="space-y-2.5">
                  {featuredProfessionals.slice(0, 2).map((pro) => {
                    const initials = getUserInitials(pro.displayName, null, "PS");

                    return (
                      <div
                        key={pro.slug}
                        className="rounded-xl border border-[#DFE6F2] bg-white p-3.5 transition-colors hover:border-[#005EFF]/35"
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex items-start gap-3">
                            <div className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-full bg-[#EBF3FF] text-xs font-extrabold text-[#005EFF]">
                              {pro.avatarUrl ? (
                                // eslint-disable-next-line @next/next/no-img-element
                                <img
                                  src={pro.avatarUrl}
                                  alt={`Foto de ${pro.displayName}`}
                                  className="h-full w-full rounded-full object-cover"
                                />
                              ) : (
                                initials || "PS"
                              )}
                            </div>
                            <div className="min-w-0">
                              <p className="truncate text-sm font-semibold text-[#0F1D3A]">{pro.displayName}</p>
                              <p className="truncate text-[11px] text-[#51607A]">{pro.approach || pro.professionalTitle || "Psicologia Clínica"}</p>
                              {pro.professionalRegistry && (
                                <p className="mt-1 inline-flex items-center gap-1 text-[11px] font-semibold text-[#0F766E]">
                                  <ShieldCheck className="h-3 w-3" />
                                  {pro.professionalRegistry}
                                </p>
                              )}
                            </div>
                          </div>

                          <div className="shrink-0 text-right">
                            <span className="inline-flex items-center gap-1 rounded-full border border-[#99F6E4] bg-[#ECFDFB] px-2.5 py-0.5 text-[10px] font-semibold text-[#0F766E]">
                              <Clock className="h-2.5 w-2.5" />
                              {pro.slotDurationMinutes} min
                            </span>
                            <p className="mt-1 flex items-center justify-end gap-1 text-[10px] text-[#51607A]">
                              <Video className="h-3 w-3 text-[#005EFF]" />
                              {formatLocationLabel(pro.city, pro.state, pro.modality)}
                            </p>
                          </div>
                        </div>

                        <div className="mt-3 flex items-center justify-between gap-2 border-t border-[#EBF0F8] pt-2.5">
                          <div className="flex flex-wrap gap-1.5">
                            {pro.specialties.slice(0, 2).map((tag) => (
                              <span
                                key={tag}
                                className="rounded-full bg-[#EBF3FF] px-2.5 py-0.5 text-[10px] font-medium text-[#004AD4]"
                              >
                                {tag}
                              </span>
                            ))}
                          </div>
                          <Link
                            href={`/agendar/${pro.slug}?origem=inicio`}
                            className="shrink-0 text-[11px] font-semibold text-[#005EFF] hover:underline"
                          >
                            Ver horários →
                          </Link>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </>
            ) : (
              <>
                <div className="flex items-center justify-between gap-2 rounded-xl border border-[#DFE6F2] bg-[#F5F8FD] px-3.5 py-2.5 text-xs text-[#51607A]">
                  <span className="truncate font-medium text-[#0F1D3A]">Como funciona o agendamento no Psiquia</span>
                  <span className="shrink-0 rounded-full bg-[#ECFDFB] px-2.5 py-0.5 text-[10px] font-semibold text-[#0F766E]">Sem burocracia</span>
                </div>

                <div className="space-y-2.5">
                  {PATIENT_JOURNEY_STEPS.map((step) => {
                    const StepIcon = step.icon;
                    return (
                      <div
                        key={step.title}
                        className="flex items-start gap-3 rounded-xl border border-[#DFE6F2] bg-white p-3.5"
                      >
                        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#EBF3FF] text-[#005EFF]">
                          <StepIcon className="h-4 w-4" />
                        </div>
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-[#0F1D3A]">{step.title}</p>
                          <p className="mt-0.5 text-[11px] leading-relaxed text-[#51607A]">{step.description}</p>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </>
            )}

            <div className="flex items-center justify-between gap-3 rounded-xl border border-[#DFE6F2] bg-[#F5F8FD] px-3.5 py-2.5">
              <div className="flex min-w-0 items-center gap-2.5">
                <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#ECFDFB] text-[#0D9488]">
                  <HeartHandshake className="h-3.5 w-3.5" />
                </div>
                <p className="truncate text-xs text-[#0F1D3A]">
                  <span className="font-semibold">Portal do Paciente:</span> consultas, videochamada e PDFs em um só lugar.
                </p>
              </div>
              <span className="inline-flex shrink-0 items-center rounded-full bg-[#EBF3FF] px-2 py-0.5 text-[10px] font-semibold text-[#004AD4]">
                Grátis
              </span>
            </div>
          </div>
        ) : (
          <>
            {/* Mini KPI Strip */}
            <div className="grid grid-cols-3 divide-x divide-[#DFE6F2] border-b border-[#DFE6F2] bg-[#FFFFFF] text-left">
              <div className="px-4 py-2.5">
                <p className="text-[10px] font-medium uppercase tracking-wider text-[#51607A]">Semana</p>
                <p className="mt-0.5 text-sm font-semibold tabular-nums text-[#0F1D3A]">14 sessões</p>
              </div>
              <div className="px-4 py-2.5">
                <p className="text-[10px] font-medium uppercase tracking-wider text-[#51607A]">Confirmadas</p>
                <p className="mt-0.5 text-sm font-semibold tabular-nums text-[#0F766E]">12 pagas</p>
              </div>
              <div className="px-4 py-2.5">
                <p className="text-[10px] font-medium uppercase tracking-wider text-[#51607A]">Próxima</p>
                <p className="mt-0.5 truncate text-sm font-semibold text-[#0F1D3A]">Beatriz · 10h</p>
              </div>
            </div>

            {/* Mini Weekly Grid */}
            <div className="p-3 sm:p-4">
              <div className="overflow-hidden rounded-xl border border-[#DFE6F2]">
                {/* Day Header */}
                <div className="grid grid-cols-[52px_repeat(4,minmax(0,1fr))] border-b border-[#DFE6F2] bg-[#F5F8FD]/70">
                  <div className="flex items-center justify-center border-r border-[#DFE6F2] py-2 text-[10px] font-medium text-[#51607A]">
                    <Clock className="h-3 w-3" />
                  </div>
                  {MOCK_DAYS.map((day) => (
                    <div
                      key={day.short}
                      className={`flex flex-col items-center justify-center border-r border-[#DFE6F2] py-2 last:border-r-0 ${
                        day.isToday ? "bg-[#EBF3FF]/70" : ""
                      }`}
                    >
                      <span className={`text-[10px] font-medium uppercase ${day.isToday ? "text-[#005EFF]" : "text-[#51607A]"}`}>{day.short}</span>
                      <span
                        className={`mt-0.5 flex h-6 w-6 items-center justify-center rounded-full text-xs font-semibold tabular-nums ${
                          day.isToday ? "bg-[#005EFF] text-[#FFFFFF]" : "text-[#0F1D3A]"
                        }`}
                      >
                        {day.num}
                      </span>
                    </div>
                  ))}
                </div>

                {/* Time Rows */}
                <div className="relative divide-y divide-[#DFE6F2]/80">
                  {MOCK_HOURS.map((hourLabel, rowIdx) => (
                    <div
                      key={hourLabel}
                      className="grid grid-cols-[52px_repeat(4,minmax(0,1fr))]"
                    >
                      <div className="flex items-start justify-center border-r border-[#DFE6F2] pt-2.5 text-[10px] font-medium tabular-nums text-[#51607A]">
                        {hourLabel}
                      </div>

                      {MOCK_DAYS.map((day, dayIdx) => {
                        const appt = MOCK_APPOINTMENTS.find((a) => a.dayIndex === dayIdx && a.rowIndex === rowIdx);

                        return (
                          <div
                            key={`${day.short}-${hourLabel}`}
                            className={`relative min-h-15.5 border-r border-[#DFE6F2]/75 p-1.5 last:border-r-0 ${
                              day.isToday ? "bg-[#EBF3FF]/30" : "bg-[#FFFFFF]"
                            }`}
                          >
                            {appt && (
                              <div
                                className={`rounded-lg border px-2 py-1.5 text-left ${
                                  appt.status === "paid"
                                    ? "border-[#99F6E4] bg-[#ECFDFB]"
                                    : appt.status === "confirmed"
                                      ? "border-[#DFE6F2] bg-[#F5F8FD]"
                                      : "border-amber-200/80 bg-amber-50/70"
                                }`}
                              >
                                <p className="truncate text-[11px] font-semibold text-[#0F1D3A]">{appt.name}</p>
                                <p
                                  className={`mt-0.5 text-[9.5px] font-medium ${
                                    appt.status === "paid" ? "text-[#0F766E]" : appt.status === "confirmed" ? "text-[#51607A]" : "text-amber-800"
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
              <div className="mt-3 flex items-center justify-between gap-3 rounded-xl border border-[#DFE6F2] bg-[#F5F8FD] px-3.5 py-2.5">
                <div className="flex min-w-0 items-center gap-2.5">
                  <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#EBF3FF] text-[#005EFF]">
                    <BellRing className="h-3.5 w-3.5" />
                  </div>
                  <p className="truncate text-xs text-[#0F1D3A]">
                    <span className="font-semibold">Assistente Pro:</span> 1 cobrança pendente com Rafael M.
                  </p>
                </div>
                <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[#ECFDFB] px-2 py-0.5 text-[10px] font-semibold text-[#0F766E]">
                  <Sparkles className="h-2.5 w-2.5" />
                  Pronto
                </span>
              </div>
            </div>
          </>
        )}
      </div>
    </motion.div>
  );
}
