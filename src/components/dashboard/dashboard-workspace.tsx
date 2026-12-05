"use client";

import * as React from "react";
import { CalendarDays, ChevronLeft, ChevronRight, CreditCard, LayoutGrid, List, Plus, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useAssistantDrawer } from "@/components/layout/assistant-context";
import { WeeklyScheduleGrid } from "@/components/dashboard/weekly-schedule-grid";
import { AppointmentsTable } from "@/components/dashboard/appointments-table";
import { AppointmentDialog } from "@/components/dashboard/appointment-dialog";
import { VirtualAssistantDrawer } from "@/components/dashboard/virtual-assistant-drawer";
import { addDaysUTC3, describeRelativeTimeUTC3, formatDateDDMMMMYYYY, formatDateISOKeyUTC3, getWeekDaysUTC3 } from "@/lib/date-utils";
import { deleteAppointmentAction, toggleAppointmentPaidAction, type AppointmentDTO } from "@/actions/appointments";
import { getFriendlyErrorMessage } from "@/lib/friendly-errors";

interface DashboardWorkspaceProps {
  userName: string;
  initialAppointments: AppointmentDTO[];
}

export function DashboardWorkspace({ userName, initialAppointments }: DashboardWorkspaceProps) {
  const [appointments, setAppointments] = React.useState<AppointmentDTO[]>(initialAppointments);
  const [weekAnchor, setWeekAnchor] = React.useState<Date>(() => new Date());
  const [viewMode, setViewMode] = React.useState<"grid" | "table">("grid");

  // Modal state
  const [dialogOpen, setDialogOpen] = React.useState(false);
  const [selectedAppointment, setSelectedAppointment] = React.useState<AppointmentDTO | null>(null);
  const [prefillDateIso, setPrefillDateIso] = React.useState<string | undefined>(undefined);
  const [prefillHour, setPrefillHour] = React.useState<number | undefined>(undefined);

  const { isOpen, setIsOpen, setPendingCount, setIsDashboardActive } = useAssistantDrawer();

  const weekDays = React.useMemo(() => getWeekDaysUTC3(weekAnchor), [weekAnchor]);

  const weekRangeLabel = React.useMemo(() => {
    const first = weekDays[0];
    const last = weekDays[6];
    return `${first.dayNumber} ${first.monthShort} — ${last.dayNumber} ${last.monthShort}`;
  }, [weekDays]);

  const weekAppointmentsCount = React.useMemo(() => {
    const weekKeys = new Set(weekDays.map((d) => d.isoKey));
    return appointments.filter((a) => weekKeys.has(formatDateISOKeyUTC3(new Date(a.date)))).length;
  }, [appointments, weekDays]);

  const unpaidCount = React.useMemo(() => appointments.filter((a) => !a.isPaid).length, [appointments]);

  const nextUpcoming = React.useMemo(() => {
    const nowMs = Date.now() - 15 * 60 * 1000;
    return (
      appointments.filter((a) => new Date(a.date).getTime() >= nowMs).sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime())[0] ??
      null
    );
  }, [appointments]);

  // Sync live reminder count into Header bell badge
  React.useEffect(() => {
    setIsDashboardActive(true);
    const nowMs = Date.now() - 30 * 60 * 1000;
    const sevenDaysMs = Date.now() + 7 * 24 * 60 * 60 * 1000;
    const upcomingCount = appointments.filter((a) => {
      const t = new Date(a.date).getTime();
      return t >= nowMs && t <= sevenDaysMs;
    }).length;

    setPendingCount(upcomingCount + unpaidCount);
    return () => setIsDashboardActive(false);
  }, [appointments, unpaidCount, setPendingCount, setIsDashboardActive]);

  const openCreateModal = (dateIso?: string, hour?: number) => {
    setSelectedAppointment(null);
    setPrefillDateIso(dateIso ?? formatDateISOKeyUTC3(new Date()));
    setPrefillHour(hour ?? 9);
    setDialogOpen(true);
  };

  const openEditModal = (appt: AppointmentDTO) => {
    setSelectedAppointment(appt);
    setPrefillDateIso(undefined);
    setPrefillHour(undefined);
    setDialogOpen(true);
  };

  const handleSaved = (saved: AppointmentDTO, isNew: boolean) => {
    setAppointments((prev) => {
      const next = isNew ? [...prev, saved] : prev.map((item) => (item.id === saved.id ? saved : item));
      return next.sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
    });
  };

  const handleDeleted = (deletedId: string) => {
    setAppointments((prev) => prev.filter((item) => item.id !== deletedId));
  };

  const handleTogglePaid = async (appt: AppointmentDTO) => {
    try {
      const nextPaid = !appt.isPaid;
      const res = await toggleAppointmentPaidAction(appt.id, nextPaid);
      if (!res.success || !res.data) {
        toast.error(res.message);
        return;
      }
      toast.success(res.message);
      setAppointments((prev) => prev.map((item) => (item.id === res.data!.id ? res.data! : item)));
    } catch (error) {
      toast.error(getFriendlyErrorMessage(error, "Não conseguimos atualizar o status de pagamento agora. Tente novamente."));
    }
  };

  const handleMarkAsPaidFromAssistant = async (appt: AppointmentDTO) => {
    try {
      const res = await toggleAppointmentPaidAction(appt.id, true);
      if (!res.success || !res.data) {
        toast.error(res.message);
        return;
      }
      toast.success(res.message);
      setAppointments((prev) => prev.map((item) => (item.id === res.data!.id ? res.data! : item)));
    } catch (error) {
      toast.error(getFriendlyErrorMessage(error, "Não conseguimos confirmar o pagamento agora. Tente novamente."));
    }
  };

  const handleDeleteFromTable = async (appt: AppointmentDTO) => {
    try {
      const res = await deleteAppointmentAction(appt.id);
      if (!res.success) {
        toast.error(res.message);
        return;
      }
      toast.success(res.message);
      handleDeleted(appt.id);
    } catch (error) {
      toast.error(getFriendlyErrorMessage(error, "Não conseguimos excluir o agendamento agora. Tente novamente."));
    }
  };

  return (
    <div className="mx-auto max-w-7xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
      {/* Section 1: Greeting, Primary "Novo Agendamento" Button & KPI Summary */}
      <section className="space-y-5">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-xs font-bold uppercase tracking-widest text-[#7A00AA]">
              Painel da Agenda • {formatDateDDMMMMYYYY(new Date())} (UTC-3)
            </p>
            <h1 className="mt-1 text-2xl font-extrabold tracking-tight text-[#282828] sm:text-3xl">Olá, {userName.split(" ")[0]}</h1>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <Button
              type="button"
              variant="outline"
              onClick={() => setIsOpen(true)}
              className="h-11 rounded-xl border-[#E5E5E5] px-4 hover:border-[#7A00AA]/40 hover:bg-[#7A00AA]/4 hover:text-[#7A00AA]"
            >
              <Sparkles className="h-4 w-4 text-[#7A00AA]" />
              Assistente Virtual
            </Button>
            <Button
              type="button"
              onClick={() => openCreateModal()}
              className="h-11 rounded-xl px-5 font-bold shadow-sm"
            >
              <Plus className="h-4 w-4" />
              Novo Agendamento
            </Button>
          </div>
        </div>

        {/* Clean 3-Card Summary Row */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div className="flex items-center justify-between rounded-2xl border border-[#E5E5E5] bg-[#FFFFFF] p-4">
            <div>
              <p className="text-xs font-semibold text-[#282828]/60">Sessões nesta semana</p>
              <p className="mt-1 text-2xl font-extrabold tabular-nums text-[#282828]">{weekAppointmentsCount}</p>
            </div>
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#7A00AA]/10 text-[#7A00AA]">
              <CalendarDays className="h-5 w-5" />
            </div>
          </div>

          <div className="flex items-center justify-between rounded-2xl border border-[#E5E5E5] bg-[#FFFFFF] p-4">
            <div className="min-w-0 pr-2">
              <p className="text-xs font-semibold text-[#282828]/60">Próximo atendimento</p>
              {nextUpcoming ? (
                <>
                  <p className="mt-1 truncate text-base font-extrabold text-[#282828]">{nextUpcoming.name}</p>
                  <p className="text-xs font-semibold text-[#7A00AA]">{describeRelativeTimeUTC3(new Date(nextUpcoming.date))}</p>
                </>
              ) : (
                <p className="mt-1 text-sm font-semibold text-[#282828]/45">Nenhum horário futuro</p>
              )}
            </div>
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#7A00AA]/10 text-[#7A00AA]">
              <Sparkles className="h-5 w-5" />
            </div>
          </div>

          <button
            type="button"
            onClick={() => setIsOpen(true)}
            className="flex items-center justify-between rounded-2xl border border-[#E5E5E5] bg-[#FFFFFF] p-4 text-left transition-colors hover:border-[#7A00AA]/40 cursor-pointer"
          >
            <div>
              <p className="text-xs font-semibold text-[#282828]/60">Pagamentos a cobrar</p>
              <p className="mt-1 text-2xl font-extrabold tabular-nums text-[#282828]">{unpaidCount}</p>
            </div>
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#282828] text-[#FFFFFF]">
              <CreditCard className="h-5 w-5" />
            </div>
          </button>
        </div>
      </section>

      {/* Section 2: Week Navigator, View Toggle & Schedule Grid (08:00h - 20:00h) */}
      <section className="space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2">
            <div className="inline-flex items-center rounded-xl border border-[#E5E5E5] bg-[#FFFFFF] p-1">
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="h-8 w-8 rounded-lg"
                onClick={() => setWeekAnchor((d) => addDaysUTC3(d, -7))}
                aria-label="Semana anterior"
              >
                <ChevronLeft className="h-4 w-4" />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-8 rounded-lg px-3 text-xs font-bold"
                onClick={() => setWeekAnchor(new Date())}
              >
                Hoje
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="h-8 w-8 rounded-lg"
                onClick={() => setWeekAnchor((d) => addDaysUTC3(d, 7))}
                aria-label="Próxima semana"
              >
                <ChevronRight className="h-4 w-4" />
              </Button>
            </div>

            <span className="text-sm font-bold text-[#282828] tabular-nums">{weekRangeLabel}</span>
          </div>

          <Tabs
            value={viewMode}
            onValueChange={(v) => setViewMode(v === "table" ? "table" : "grid")}
          >
            <TabsList>
              <TabsTrigger
                value="grid"
                className="gap-1.5"
              >
                <LayoutGrid className="h-3.5 w-3.5" />
                Grade Semanal
              </TabsTrigger>
              <TabsTrigger
                value="table"
                className="gap-1.5"
              >
                <List className="h-3.5 w-3.5" />
                Tabela ({appointments.length})
              </TabsTrigger>
            </TabsList>
          </Tabs>
        </div>

        {viewMode === "grid" ? (
          <WeeklyScheduleGrid
            weekDays={weekDays}
            appointments={appointments}
            onSelectEmptySlot={(iso, hour) => openCreateModal(iso, hour)}
            onSelectAppointment={openEditModal}
          />
        ) : (
          <AppointmentsTable
            appointments={appointments}
            onEdit={openEditModal}
            onTogglePaid={handleTogglePaid}
            onDelete={handleDeleteFromTable}
          />
        )}
      </section>

      {/* Appointment Create / Edit Modal */}
      <AppointmentDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        appointment={selectedAppointment}
        defaultDateIso={prefillDateIso}
        defaultHour={prefillHour}
        onSaved={handleSaved}
        onDeleted={handleDeleted}
      />

      {/* Collapsible Virtual Assistant Drawer */}
      <VirtualAssistantDrawer
        open={isOpen}
        onOpenChange={setIsOpen}
        appointments={appointments}
        onMarkAsPaid={handleMarkAsPaidFromAssistant}
        onSelectAppointment={openEditModal}
      />
    </div>
  );
}
