"use client";

import * as React from "react";
import { CalendarDays, CheckCircle2, Clock, CreditCard } from "lucide-react";
import { StaggerGroup, StaggerItem } from "@/components/motion/motion-primitives";
import { describeRelativeTimeUTC3 } from "@/shared/datetime/date-utils";
import type { AppointmentDTO } from "@/actions/appointments";

interface DashboardMetricsRowProps {
  weekAppointmentsCount: number;
  nextUpcoming: AppointmentDTO | null;
  unpaidCount: number;
  onOpenAssistant: () => void;
}

export function DashboardMetricsRow({
  weekAppointmentsCount,
  nextUpcoming,
  unpaidCount,
  onOpenAssistant,
}: DashboardMetricsRowProps) {
  return (
    <StaggerGroup className="grid grid-cols-1 gap-4 sm:grid-cols-3">
      <StaggerItem>
        <div className="flex h-full items-center justify-between rounded-2xl border border-[#DFE6F2] bg-[#FFFFFF] p-5 shadow-(--shadow-sm) transition-[transform,box-shadow] duration-200 ease-out hover:-translate-y-0.5 hover:shadow-(--shadow-md)">
          <div>
            <p className="text-xs font-medium text-[#51607A]">Sessões nesta semana</p>
            <p className="mt-1.5 text-2xl font-bold tracking-[-0.02em] tabular-nums text-[#0F1D3A]">{weekAppointmentsCount}</p>
          </div>
          <div className="flex h-10 w-10 items-center justify-center rounded-[12px] border border-[#DFE6F2] bg-[#EBF0F8] text-[#0F1D3A]">
            <CalendarDays className="h-5 w-5" />
          </div>
        </div>
      </StaggerItem>

      <StaggerItem>
        <div className="flex h-full items-center justify-between rounded-2xl border border-[#DFE6F2] bg-[#FFFFFF] p-5 shadow-(--shadow-sm) transition-[transform,box-shadow] duration-200 ease-out hover:-translate-y-0.5 hover:shadow-(--shadow-md)">
          <div className="min-w-0 pr-2">
            <p className="text-xs font-medium text-[#51607A]">Próximo atendimento</p>
            {nextUpcoming ? (
              <>
                <p className="discreet-blur mt-1 truncate text-base font-semibold text-[#0F1D3A]">{nextUpcoming.name}</p>
                <p className="mt-0.5 text-xs font-medium text-[#0F766E]">{describeRelativeTimeUTC3(new Date(nextUpcoming.date))}</p>
              </>
            ) : (
              <p className="mt-1.5 text-sm font-medium text-[#51607A]/75">Nenhum horário futuro</p>
            )}
          </div>
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px] border border-[#99F6E4] bg-[#ECFDFB] text-[#0F766E]">
            <Clock className="h-5 w-5" />
          </div>
        </div>
      </StaggerItem>

      <StaggerItem>
        <button
          type="button"
          onClick={onOpenAssistant}
          className="flex h-full w-full cursor-pointer items-center justify-between rounded-2xl border border-[#DFE6F2] bg-[#FFFFFF] p-5 text-left shadow-(--shadow-sm) transition-[transform,box-shadow,border-color] duration-200 ease-out hover:-translate-y-0.5 hover:border-[#C2D1E8] hover:shadow-(--shadow-md) active:scale-[0.99]"
        >
          <div>
            <p className="text-xs font-medium text-[#51607A]">Pagamentos a cobrar</p>
            <div className="mt-1.5 flex items-baseline gap-2">
              <p className="text-2xl font-bold tracking-[-0.02em] tabular-nums text-[#0F1D3A]">{unpaidCount}</p>
              <span className={`text-xs font-medium ${unpaidCount === 0 ? "text-[#0F766E]" : "text-amber-800"}`}>
                {unpaidCount === 0 ? "Tudo em dia" : "Pendentes"}
              </span>
            </div>
          </div>
          <div
            className={`flex h-10 w-10 items-center justify-center rounded-[12px] border ${
              unpaidCount === 0 ? "border-[#99F6E4] bg-[#ECFDFB] text-[#0F766E]" : "border-amber-200 bg-amber-50 text-amber-800"
            }`}
          >
            {unpaidCount === 0 ? <CheckCircle2 className="h-5 w-5" /> : <CreditCard className="h-5 w-5" />}
          </div>
        </button>
      </StaggerItem>
    </StaggerGroup>
  );
}
