"use client";

import * as React from "react";
import { toast } from "sonner";
import { useAssistantDrawer } from "@/components/layout/assistant-context";
import { formatDateISOKeyUTC3, getWeekDaysUTC3 } from "@/shared/datetime/date-utils";
import type { BlockedSlotDTO, ScheduleConfigDTO } from "@/modules/clinical/domain/clinic-utils";
import type { PatientDTO } from "@/actions/patients";
import {
  createAppointmentAction,
  deleteAppointmentAction,
  getAppointmentsInRangeAction,
  toggleAppointmentPaidAction,
  updateAppointmentAction,
  type AppointmentDTO,
} from "@/actions/appointments";
import type { CopilotProposedAction } from "@/actions/assistant";
import { createCheckoutSessionAction, syncCheckoutSessionAction } from "@/actions/billing";
import { canCreateAppointment, type BillingInterval, type BillingSummaryDTO } from "@/modules/billing/domain/billing";
import { getFriendlyErrorMessage } from "@/shared/errors/friendly-errors";
import { buildTodayOfflineSnapshot, loadTodayOfflineSnapshot, saveTodayOfflineSnapshot, type OfflineTodaySnapshot } from "@/modules/appointments/infrastructure/pwa-offline";

interface UseDashboardWorkspaceParams {
  initialAppointments: AppointmentDTO[];
  initialHasMoreHistorical: boolean;
  initialBilling: BillingSummaryDTO;
  initialPatients: PatientDTO[];
  initialScheduleConfig: ScheduleConfigDTO;
  initialBlockedSlots: BlockedSlotDTO[];
  checkoutSuccess: boolean;
  checkoutSessionId?: string;
}

export function useDashboardWorkspace({
  initialAppointments,
  initialHasMoreHistorical,
  initialBilling,
  initialPatients,
  initialScheduleConfig,
  initialBlockedSlots,
  checkoutSuccess,
  checkoutSessionId,
}: UseDashboardWorkspaceParams) {
  const [appointments, setAppointments] = React.useState<AppointmentDTO[]>(initialAppointments);
  const [hasMoreHistorical, setHasMoreHistorical] = React.useState(initialHasMoreHistorical);
  const [loadingHistory, setLoadingHistory] = React.useState(false);
  const [isOffline, setIsOffline] = React.useState(false);
  const [offlineSnapshot, setOfflineSnapshot] = React.useState<OfflineTodaySnapshot | null>(null);
  const [billing, setBilling] = React.useState<BillingSummaryDTO>(initialBilling);
  const [patients, setPatients] = React.useState<PatientDTO[]>(initialPatients);
  const [scheduleConfig, setScheduleConfig] = React.useState<ScheduleConfigDTO>(initialScheduleConfig);
  const [blockedSlots, setBlockedSlots] = React.useState<BlockedSlotDTO[]>(initialBlockedSlots);
  const [weekAnchor, setWeekAnchor] = React.useState<Date>(() => new Date());
  const [viewMode, setViewMode] = React.useState<"grid" | "table">("grid");

  const [dialogOpen, setDialogOpen] = React.useState(false);
  const [scheduleDialogOpen, setScheduleDialogOpen] = React.useState(false);
  const [upgradeDialogOpen, setUpgradeDialogOpen] = React.useState(false);
  const [busyUpgradeInterval, setBusyUpgradeInterval] = React.useState<BillingInterval | null>(null);
  const [selectedAppointment, setSelectedAppointment] = React.useState<AppointmentDTO | null>(null);
  const [prefillDateIso, setPrefillDateIso] = React.useState<string | undefined>(undefined);
  const [prefillHour, setPrefillHour] = React.useState<number | undefined>(undefined);
  const [prefillMinute, setPrefillMinute] = React.useState<number | undefined>(undefined);
  const checkoutSyncedRef = React.useRef(false);

  const { isOpen, setIsOpen, openWithVoice, setPendingCount, setIsDashboardActive } = useAssistantDrawer();

  React.useEffect(() => {
    const snap = buildTodayOfflineSnapshot(appointments);
    saveTodayOfflineSnapshot(snap);
    setOfflineSnapshot(snap);
  }, [appointments]);

  React.useEffect(() => {
    if (typeof window === "undefined") return;
    const syncOnline = () => {
      const offline = !navigator.onLine;
      setIsOffline(offline);
      if (offline) {
        const cached = loadTodayOfflineSnapshot();
        if (cached) setOfflineSnapshot(cached);
      }
    };
    syncOnline();
    window.addEventListener("online", syncOnline);
    window.addEventListener("offline", syncOnline);
    return () => {
      window.removeEventListener("online", syncOnline);
      window.removeEventListener("offline", syncOnline);
    };
  }, []);

  const handleLoadFullHistory = async () => {
    setLoadingHistory(true);
    try {
      const res = await getAppointmentsInRangeAction({ take: 500 });
      if (!res.success || !res.data) {
        toast.error(res.message);
        return;
      }
      setAppointments((prev) => {
        const map = new Map<string, AppointmentDTO>();
        for (const a of prev) map.set(a.id, a);
        for (const a of res.data!) map.set(a.id, a);
        return Array.from(map.values()).sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
      });
      setHasMoreHistorical(false);
      toast.success("Histórico de agendamentos carregado.");
    } finally {
      setLoadingHistory(false);
    }
  };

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
            toast.success("Pagamento confirmado! Atualizando seu plano...");
          }
        })
        .catch(() => {
          toast.success("Pagamento confirmado! Seu plano será atualizado em instantes.");
        })
        .finally(cleanUrl);
    } else {
      toast.success("Assinatura confirmada!");
      cleanUrl();
    }
  }, [checkoutSuccess, checkoutSessionId]);

  const handleStartUpgrade = async (interval: BillingInterval, tier: "PRO" | "ULTRA" = "PRO") => {
    setBusyUpgradeInterval(interval);
    try {
      const res = await createCheckoutSessionAction({ tier, interval });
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
      setPatients((prev) => prev.map((p) => (p.id === usedPackageForPatientId ? { ...p, packageCredits: Math.max(0, p.packageCredits - 1) } : p)));
    }
  };

  const handleSeriesSaved = (created: AppointmentDTO[]) => {
    setAppointments((prev) => [...prev, ...created].sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime()));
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

  const handleExecuteProposedAction = async (action: CopilotProposedAction): Promise<boolean> => {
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
        setAppointments((prev) => prev.map((item) => (item.id === res.data!.id ? res.data! : item)));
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
      toast.error(getFriendlyErrorMessage(error, "Não foi possível executar a ação sugerida agora. Tente novamente."));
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

  return {
    appointments,
    hasMoreHistorical,
    loadingHistory,
    isOffline,
    offlineSnapshot,
    billing,
    patients,
    scheduleConfig,
    setScheduleConfig,
    blockedSlots,
    setBlockedSlots,
    setWeekAnchor,
    viewMode,
    setViewMode,
    dialogOpen,
    setDialogOpen,
    scheduleDialogOpen,
    setScheduleDialogOpen,
    upgradeDialogOpen,
    setUpgradeDialogOpen,
    busyUpgradeInterval,
    selectedAppointment,
    prefillDateIso,
    prefillHour,
    prefillMinute,
    isOpen,
    setIsOpen,
    openWithVoice,
    weekDays,
    weekRangeLabel,
    weekAppointmentsCount,
    unpaidCount,
    nextUpcoming,
    openCreateModal,
    openEditModal,
    handleLoadFullHistory,
    handleStartUpgrade,
    handleSaved,
    handleSeriesSaved,
    handleDeleted,
    handleDeletedMany,
    handleTogglePaid,
    handleMarkAsPaidFromAssistant,
    handleExecuteProposedAction,
    handleDeleteFromTable,
  };
}
