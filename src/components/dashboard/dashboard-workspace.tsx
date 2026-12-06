"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowRight, CalendarDays, ChevronLeft, ChevronRight, CreditCard, Crown, LayoutGrid, List, Loader2, Lock, Plus, SlidersHorizontal, Sparkles, Users } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useAssistantDrawer } from "@/components/layout/assistant-context";
import { WeeklyScheduleGrid } from "@/components/dashboard/weekly-schedule-grid";
import { AppointmentsTable } from "@/components/dashboard/appointments-table";
import { AppointmentDialog } from "@/components/dashboard/appointment-dialog";
import { ScheduleSettingsDialog } from "@/components/dashboard/schedule-settings-dialog";
import { VirtualAssistantDrawer } from "@/components/dashboard/virtual-assistant-drawer";
import { addDaysUTC3, describeRelativeTimeUTC3, formatDateDDMMMMYYYY, formatDateISOKeyUTC3, getWeekDaysUTC3 } from "@/lib/date-utils";
import { DEFAULT_SCHEDULE_CONFIG, type BlockedSlotDTO, type ScheduleConfigDTO } from "@/lib/clinic-utils";
import type { PatientDTO } from "@/actions/patients";
import {
  createAppointmentAction,
  deleteAppointmentAction,
  toggleAppointmentPaidAction,
  updateAppointmentAction,
  type AppointmentDTO,
} from "@/actions/appointments";
import type { CopilotProposedAction } from "@/actions/assistant";
import { createCheckoutSessionAction, syncCheckoutSessionAction } from "@/actions/billing";
import { BILLING_PLANS, FREE_APPOINTMENT_LIMIT, canCreateAppointment, type BillingInterval, type BillingSummaryDTO } from "@/lib/billing";
import { getFriendlyErrorMessage } from "@/lib/friendly-errors";

interface DashboardWorkspaceProps {
  userName: string;
  initialAppointments: AppointmentDTO[];
  initialBilling: BillingSummaryDTO;
  initialPatients?: PatientDTO[];
  initialScheduleConfig?: ScheduleConfigDTO;
  initialBlockedSlots?: BlockedSlotDTO[];
  geminiConfigured?: boolean;
  checkoutSuccess?: boolean;
  checkoutSessionId?: string;
}

export function DashboardWorkspace({
  userName,
  initialAppointments,
  initialBilling,
  initialPatients = [],
  initialScheduleConfig = DEFAULT_SCHEDULE_CONFIG,
  initialBlockedSlots = [],
  geminiConfigured = false,
  checkoutSuccess = false,
  checkoutSessionId,
}: DashboardWorkspaceProps) {
  const [appointments, setAppointments] = React.useState<AppointmentDTO[]>(initialAppointments);
  const [billing, setBilling] = React.useState<BillingSummaryDTO>(initialBilling);
  const [patients, setPatients] = React.useState<PatientDTO[]>(initialPatients);
  const [scheduleConfig, setScheduleConfig] = React.useState<ScheduleConfigDTO>(initialScheduleConfig);
  const [blockedSlots, setBlockedSlots] = React.useState<BlockedSlotDTO[]>(initialBlockedSlots);
  const [weekAnchor, setWeekAnchor] = React.useState<Date>(() => new Date());
  const [viewMode, setViewMode] = React.useState<"grid" | "table">("grid");

  // Modal state
  const [dialogOpen, setDialogOpen] = React.useState(false);
  const [scheduleDialogOpen, setScheduleDialogOpen] = React.useState(false);
  const [upgradeDialogOpen, setUpgradeDialogOpen] = React.useState(false);
  const [busyUpgradeInterval, setBusyUpgradeInterval] = React.useState<BillingInterval | null>(null);
  const [selectedAppointment, setSelectedAppointment] = React.useState<AppointmentDTO | null>(null);
  const [prefillDateIso, setPrefillDateIso] = React.useState<string | undefined>(undefined);
  const [prefillHour, setPrefillHour] = React.useState<number | undefined>(undefined);
  const [prefillMinute, setPrefillMinute] = React.useState<number | undefined>(undefined);
  const checkoutSyncedRef = React.useRef(false);

  const { isOpen, setIsOpen, setPendingCount, setIsDashboardActive } = useAssistantDrawer();

  // Sync Stripe Checkout return when user comes back from payment
  React.useEffect(() => {
    if (!checkoutSuccess || checkoutSyncedRef.current) return;
    checkoutSyncedRef.current = true;

    const cleanUrl = () => {
      if (typeof window !== "undefined") {
        const url = new URL(window.location.href);
        url.searchParams.delete("billing");
        url.searchParams.delete("session_id");
        window.history.replaceState({}, "", url.pathname + url.search);
      }
    };

    if (checkoutSessionId) {
      syncCheckoutSessionAction(checkoutSessionId)
        .then((res) => {
          if (res.success && res.data) {
            setBilling(res.data);
            toast.success(res.message);
          } else {
            toast.success("Pagamento confirmado! Atualizando seu plano Pro...");
          }
        })
        .catch(() => {
          toast.success("Pagamento confirmado! Seu plano será atualizado em instantes.");
        })
        .finally(cleanUrl);
    } else {
      toast.success("Assinatura Marcaí Pro confirmada!");
      cleanUrl();
    }
  }, [checkoutSuccess, checkoutSessionId]);

  const handleStartUpgrade = async (interval: BillingInterval) => {
    setBusyUpgradeInterval(interval);
    try {
      const res = await createCheckoutSessionAction({ interval });
      if (!res.success || !res.data?.url) {
        toast.error(res.message);
        return;
      }
      window.location.assign(res.data.url);
    } catch (error) {
      toast.error(getFriendlyErrorMessage(error, "Não foi possível iniciar o checkout do Stripe agora."));
    } finally {
      setBusyUpgradeInterval(null);
    }
  };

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

  // Sync live reminder count into Header bell badge (Pro feature only)
  React.useEffect(() => {
    setIsDashboardActive(true);
    if (!billing.canUseAssistant) {
      setPendingCount(0);
      return () => setIsDashboardActive(false);
    }

    const nowMs = Date.now() - 30 * 60 * 1000;
    const sevenDaysMs = Date.now() + 7 * 24 * 60 * 60 * 1000;
    const upcomingCount = appointments.filter((a) => {
      const t = new Date(a.date).getTime();
      return t >= nowMs && t <= sevenDaysMs;
    }).length;

    setPendingCount(upcomingCount + unpaidCount);
    return () => setIsDashboardActive(false);
  }, [appointments, unpaidCount, billing.canUseAssistant, setPendingCount, setIsDashboardActive]);

  const canAddMoreAppointments = canCreateAppointment(billing.isPro, appointments.length);

  const openCreateModal = (dateIso?: string, hour?: number, minute?: number) => {
    if (!canAddMoreAppointments) {
      setUpgradeDialogOpen(true);
      return;
    }
    setSelectedAppointment(null);
    setPrefillDateIso(dateIso ?? formatDateISOKeyUTC3(new Date()));
    setPrefillHour(hour ?? Math.floor(scheduleConfig.workStartMinutes / 60));
    setPrefillMinute(minute ?? 0);
    setDialogOpen(true);
  };

  const openEditModal = (appt: AppointmentDTO) => {
    setSelectedAppointment(appt);
    setPrefillDateIso(undefined);
    setPrefillHour(undefined);
    setPrefillMinute(undefined);
    setDialogOpen(true);
  };

  const handleSaved = (saved: AppointmentDTO, isNew: boolean, usedPackageForPatientId?: string | null) => {
    setAppointments((prev) => {
      const next = isNew ? [...prev, saved] : prev.map((item) => (item.id === saved.id ? saved : item));
      return next.sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
    });
    if (usedPackageForPatientId) {
      setPatients((prev) =>
        prev.map((p) =>
          p.id === usedPackageForPatientId
            ? { ...p, packageCredits: Math.max(0, p.packageCredits - 1) }
            : p
        )
      );
    }
  };

  const handleSeriesSaved = (created: AppointmentDTO[]) => {
    setAppointments((prev) =>
      [...prev, ...created].sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime())
    );
  };

  const handleDeleted = (deletedId: string) => {
    setAppointments((prev) => prev.filter((item) => item.id !== deletedId));
  };

  const handleDeletedMany = (deletedIds: string[]) => {
    const idSet = new Set(deletedIds);
    setAppointments((prev) => prev.filter((item) => !idSet.has(item.id)));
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

  const handleExecuteProposedAction = async (
    action: CopilotProposedAction
  ): Promise<boolean> => {
    try {
      if (action.type === "create_appointment") {
        const res = await createAppointmentAction({
          name: action.name,
          dateFormatted: action.dateFormatted,
          hour: action.hour,
          isPaid: action.isPaid,
          priceCents: action.priceCents,
          phone: action.phone,
          notes: action.notes,
        });
        if (!res.success || !res.data) {
          toast.error(res.message);
          return false;
        }
        toast.success(res.message);
        handleSaved(res.data, true);
        return true;
      }

      if (action.type === "mark_paid") {
        const res = await toggleAppointmentPaidAction(action.appointmentId, true);
        if (!res.success || !res.data) {
          toast.error(res.message);
          return false;
        }
        toast.success(res.message);
        setAppointments((prev) =>
          prev.map((item) => (item.id === res.data!.id ? res.data! : item))
        );
        return true;
      }

      if (action.type === "reschedule_appointment") {
        const existing = appointments.find((a) => a.id === action.appointmentId);
        if (!existing) {
          toast.error("Agendamento não encontrado na sua agenda.");
          return false;
        }
        const res = await updateAppointmentAction(existing.id, {
          name: existing.name,
          dateFormatted: action.newDateFormatted,
          hour: action.newHour,
          isPaid: existing.isPaid,
          priceCents: existing.priceCents,
          phone: existing.phone,
          notes: existing.notes,
        });
        if (!res.success || !res.data) {
          toast.error(res.message);
          return false;
        }
        toast.success(res.message);
        handleSaved(res.data, false);
        return true;
      }

      return false;
    } catch (error) {
      toast.error(
        getFriendlyErrorMessage(
          error,
          "Não foi possível executar a ação sugerida agora. Tente novamente."
        )
      );
      return false;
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
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-xs font-bold uppercase tracking-widest text-[#7A00AA]">
                Painel da Agenda • {formatDateDDMMMMYYYY(new Date())} (UTC-3)
              </p>
              {billing.isPro ? (
                <Link href="/billing">
                  <Badge variant="purpleSoft" className="gap-1 hover:bg-[#7A00AA]/15">
                    <Crown className="h-3 w-3" />
                    Marcaí Pro
                  </Badge>
                </Link>
              ) : (
                <Link
                  href="/billing"
                  className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-bold transition-colors ${
                    appointments.length >= FREE_APPOINTMENT_LIMIT
                      ? "border-[#C62828]/30 bg-[#C62828]/8 text-[#C62828] hover:bg-[#C62828]/12"
                      : "border-[#E5E5E5] bg-[#FFFFFF] text-[#282828]/75 hover:border-[#7A00AA]/40 hover:text-[#7A00AA]"
                  }`}
                >
                  <span>
                    Plano Gratuito • {appointments.length}/{FREE_APPOINTMENT_LIMIT}
                  </span>
                  <span className="text-[#7A00AA]">• Upgrade</span>
                </Link>
              )}
            </div>
            <h1 className="mt-1 text-2xl font-extrabold tracking-tight text-[#282828] sm:text-3xl">Olá, {userName.split(" ")[0]}</h1>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <Button
              asChild
              variant="outline"
              className="h-11 rounded-xl border-[#E5E5E5] px-3.5 hover:border-[#7A00AA]/40 hover:bg-[#7A00AA]/4 hover:text-[#7A00AA]"
            >
              <Link href="/patients">
                <Users className="h-4 w-4 text-[#7A00AA]" />
                <span className="hidden sm:inline">Pacientes</span>
              </Link>
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => setScheduleDialogOpen(true)}
              className="h-11 rounded-xl border-[#E5E5E5] px-3.5 hover:border-[#7A00AA]/40 hover:bg-[#7A00AA]/4 hover:text-[#7A00AA]"
            >
              <SlidersHorizontal className="h-4 w-4 text-[#7A00AA]" />
              <span className="hidden sm:inline">Horários</span>
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => setIsOpen(true)}
              className="h-11 rounded-xl border-[#E5E5E5] px-4 hover:border-[#7A00AA]/40 hover:bg-[#7A00AA]/4 hover:text-[#7A00AA]"
            >
              <Sparkles className="h-4 w-4 text-[#7A00AA]" />
              Assistente Virtual
              {!billing.canUseAssistant && (
                <span className="inline-flex items-center gap-0.5 rounded-full bg-[#7A00AA]/10 px-1.5 py-0.5 text-[10px] font-extrabold text-[#7A00AA]">
                  <Lock className="h-2.5 w-2.5" />
                  PRO
                </span>
              )}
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
            scheduleConfig={scheduleConfig}
            blockedSlots={blockedSlots}
            onSelectEmptySlot={(iso, hour, minute) => openCreateModal(iso, hour, minute)}
            onSelectAppointment={openEditModal}
          />
        ) : (
          <AppointmentsTable
            appointments={appointments}
            isPro={billing.isPro}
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
        defaultMinute={prefillMinute}
        patients={patients}
        scheduleConfig={scheduleConfig}
        isPro={billing.isPro}
        onSaved={handleSaved}
        onSeriesSaved={handleSeriesSaved}
        onDeleted={handleDeleted}
        onDeletedMany={handleDeletedMany}
      />

      {/* Schedule Hours, Durations & Blocked Times Modal */}
      <ScheduleSettingsDialog
        open={scheduleDialogOpen}
        onOpenChange={setScheduleDialogOpen}
        config={scheduleConfig}
        blockedSlots={blockedSlots}
        onConfigSaved={setScheduleConfig}
        onBlockedSlotsChanged={setBlockedSlots}
      />

      {/* Collapsible Virtual Assistant Drawer */}
      <VirtualAssistantDrawer
        open={isOpen}
        onOpenChange={setIsOpen}
        appointments={appointments}
        onMarkAsPaid={handleMarkAsPaidFromAssistant}
        onSelectAppointment={openEditModal}
        onExecuteProposedAction={handleExecuteProposedAction}
        isPro={billing.canUseAssistant}
        geminiConfigured={geminiConfigured}
        busyInterval={busyUpgradeInterval}
        onUpgrade={handleStartUpgrade}
      />

      {/* Free Tier 25-Appointment Limit Upgrade Dialog */}
      <Dialog
        open={upgradeDialogOpen}
        onOpenChange={setUpgradeDialogOpen}
      >
        <DialogContent className="sm:max-w-115">
          <DialogHeader>
            <div className="mb-2 flex h-11 w-11 items-center justify-center rounded-xl bg-[#7A00AA] text-[#FFFFFF]">
              <Crown className="h-5 w-5" />
            </div>
            <DialogTitle className="text-xl font-extrabold">
              Limite de {FREE_APPOINTMENT_LIMIT} agendamentos atingido
            </DialogTitle>
            <DialogDescription>
              O plano Gratuito inclui até {FREE_APPOINTMENT_LIMIT} agendamentos na sua agenda. Faça upgrade para o{" "}
              <strong>Marcaí Pro</strong> para liberar agendamentos ilimitados e o Assistente Virtual de cobranças.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-2.5 pt-2">
            <Button
              type="button"
              disabled={busyUpgradeInterval !== null}
              onClick={() => handleStartUpgrade("monthly")}
              className="h-11 w-full rounded-xl font-bold"
            >
              {busyUpgradeInterval === "monthly" ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Redirecionando ao Stripe...
                </>
              ) : (
                <>
                  Assinar Pro Mensal ({BILLING_PLANS.PRO.monthly.priceLabel}/mês)
                  <ArrowRight className="h-4 w-4" />
                </>
              )}
            </Button>

            <Button
              type="button"
              variant="outline"
              disabled={busyUpgradeInterval !== null}
              onClick={() => handleStartUpgrade("yearly")}
              className="h-11 w-full rounded-xl border-[#7A00AA]/35 text-[#7A00AA] hover:bg-[#7A00AA]/5 hover:text-[#7A00AA]"
            >
              {busyUpgradeInterval === "yearly" ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Redirecionando ao Stripe...
                </>
              ) : (
                <>
                  Assinar Pro Anual ({BILLING_PLANS.PRO.yearly.priceLabel}/ano • {BILLING_PLANS.PRO.yearly.savingsBadge})
                </>
              )}
            </Button>
          </div>

          <DialogFooter className="flex-row items-center justify-between pt-2">
            <Link
              href="/billing"
              onClick={() => setUpgradeDialogOpen(false)}
              className="text-xs font-semibold text-[#7A00AA] hover:underline"
            >
              Comparar planos
            </Link>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setUpgradeDialogOpen(false)}
            >
              Agora não
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
