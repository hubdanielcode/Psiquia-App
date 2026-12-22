"use client";

import * as React from "react";
import Link from "next/link";
import {
  ArrowRight,
  CalendarDays,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  CreditCard,
  Crown,
  LayoutGrid,
  List,
  Loader2,
  Lock,
  Mic,
  Plus,
  SlidersHorizontal,
  Sparkles,
  Users,
  WifiOff,
  Zap,
} from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { MOTION_EASE_OUT, StaggerGroup, StaggerItem } from "@/components/motion/motion-primitives";
import { useAssistantDrawer } from "@/components/layout/assistant-context";
import dynamic from "next/dynamic";
import { WeeklyScheduleGrid } from "@/components/dashboard/weekly-schedule-grid";
import { AppointmentsTable } from "@/components/dashboard/appointments-table";

const AppointmentDialog = dynamic(
  () => import("@/components/dashboard/appointment-dialog").then((m) => m.AppointmentDialog),
  { ssr: false },
);
const ScheduleSettingsDialog = dynamic(
  () => import("@/components/dashboard/schedule-settings-dialog").then((m) => m.ScheduleSettingsDialog),
  { ssr: false },
);
const VirtualAssistantDrawer = dynamic(
  () => import("@/components/dashboard/virtual-assistant-drawer").then((m) => m.VirtualAssistantDrawer),
  { ssr: false },
);
import { addDaysUTC3, describeRelativeTimeUTC3, formatDateDDMMYY, formatDateISOKeyUTC3, getWeekDaysUTC3 } from "@/lib/date-utils";
import { DEFAULT_SCHEDULE_CONFIG, type BlockedSlotDTO, type ScheduleConfigDTO } from "@/lib/clinic-utils";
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
import {
  BILLING_PLANS,
  FREE_APPOINTMENT_LIMIT,
  canCreateAppointment,
  formatPlanLabel,
  getPixExpirationBannerState,
  type BillingInterval,
  type BillingSummaryDTO,
} from "@/lib/billing";
import { getFriendlyErrorMessage } from "@/lib/friendly-errors";
import type { PixSettingsDTO } from "@/lib/pix-brcode";
import type { WhatsAppVideoSettingsDTO } from "@/lib/whatsapp-video";
import { buildTodayOfflineSnapshot, loadTodayOfflineSnapshot, saveTodayOfflineSnapshot, type OfflineTodaySnapshot } from "@/lib/pwa-offline";

interface DashboardWorkspaceProps {
  userName: string;
  initialAppointments: AppointmentDTO[];
  initialHasMoreHistorical?: boolean;
  initialBilling: BillingSummaryDTO;
  initialPatients?: PatientDTO[];
  initialScheduleConfig?: ScheduleConfigDTO;
  initialBlockedSlots?: BlockedSlotDTO[];
  pixSettings?: PixSettingsDTO;
  whatsappNeutralCopy?: boolean;
  whatsappVideoSettings?: WhatsAppVideoSettingsDTO;
  googleCalendarConnected?: boolean;
  googleCalendarEmail?: string | null;
  geminiConfigured?: boolean;
  checkoutSuccess?: boolean;
  checkoutSessionId?: string;
}

export function DashboardWorkspace({
  userName,
  initialAppointments,
  initialHasMoreHistorical = false,
  initialBilling,
  initialPatients = [],
  initialScheduleConfig = DEFAULT_SCHEDULE_CONFIG,
  initialBlockedSlots = [],
  pixSettings,
  whatsappNeutralCopy = false,
  whatsappVideoSettings = { enabled: false, defaultCallLink: null },
  googleCalendarConnected = false,
  googleCalendarEmail = null,
  geminiConfigured = false,
  checkoutSuccess = false,
  checkoutSessionId,
}: DashboardWorkspaceProps) {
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

  const { isOpen, setIsOpen, openWithVoice, setPendingCount, setIsDashboardActive } = useAssistantDrawer();

  // Persist today's UTC-3 schedule snapshot for offline PWA read-only resilience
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

  const pixExpirationBanner = getPixExpirationBannerState(billing);

  return (
    <div className="mx-auto max-w-7xl space-y-6 px-4 py-7 sm:px-6 lg:px-8">
      {pixExpirationBanner.show && pixExpirationBanner.formattedDate && (
        <div
          role="status"
          className="flex flex-col gap-2 rounded-2xl border border-amber-300/80 bg-amber-50/85 px-4 py-3 text-sm text-amber-950 sm:flex-row sm:items-center sm:justify-between"
        >
          <p className="text-xs leading-relaxed sm:text-sm">
            <strong>
              Seu {formatPlanLabel(billing.plan, billing.interval)} (Pix) vence em {pixExpirationBanner.formattedDate}.
            </strong>{" "}
            Pagamentos via Pix não têm renovação automática — será preciso pagar novamente após o vencimento.
          </p>
          <Link
            href="/planos"
            className="shrink-0 text-xs font-bold text-[#005EFF] hover:underline"
          >
            Ver detalhes em Planos →
          </Link>
        </div>
      )}
      {/* Section 1: Greeting, Primary CTA & Multi-Tone Metric Cards */}
      <section className="space-y-5">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-xs font-medium text-[#51607A]">{formatDateDDMMYY(new Date())} · Horário de Brasília</p>
              {billing.isUltra ? (
                <Link href="/planos">
                  <Badge
                    variant="ultraSoft"
                    className="gap-1 hover:bg-indigo-500/20"
                  >
                    <Zap className="h-3 w-3" />
                    Psiquia Ultra
                  </Badge>
                </Link>
              ) : billing.isPro ? (
                <Link href="/planos">
                  <Badge
                    variant="purpleSoft"
                    className="gap-1 hover:bg-[#005EFF]/15"
                  >
                    <Crown className="h-3 w-3" />
                    Psiquia Pro
                  </Badge>
                </Link>
              ) : (
                <Link
                  href="/planos"
                  className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition-colors ${
                    Math.max(billing.appointmentCount, appointments.length) >= FREE_APPOINTMENT_LIMIT
                      ? "border-[#C62828]/30 bg-[#C62828]/8 text-[#C62828] hover:bg-[#C62828]/12"
                      : "border-[#DFE6F2] bg-[#FFFFFF] text-[#51607A] hover:border-[#C2D1E8] hover:text-[#0F1D3A]"
                  }`}
                >
                  <span>
                    Plano Gratuito · {Math.max(billing.appointmentCount, appointments.length)}/{FREE_APPOINTMENT_LIMIT}
                  </span>
                  <span className="font-semibold text-[#005EFF]">Upgrade</span>
                </Link>
              )}
            </div>
            <h1 className="mt-1 text-2xl font-bold tracking-[-0.02em] text-[#0F1D3A] sm:text-3xl">Olá, {userName.split(" ")[0]}</h1>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              asChild
              variant="outline"
              className="h-10 px-3.5"
            >
              <Link href="/pacientes">
                <Users className="h-4 w-4 text-[#51607A]" />
                <span className="hidden sm:inline">Pacientes</span>
              </Link>
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => setScheduleDialogOpen(true)}
              className="h-10 px-3.5"
            >
              <SlidersHorizontal className="h-4 w-4 text-[#51607A]" />
              <span className="hidden sm:inline">Horários</span>
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => (billing.canUseAssistant ? openWithVoice() : setIsOpen(true))}
              aria-label="Agendar por voz com IA"
              title={billing.canUseAssistant ? "Agendar por voz com Copiloto IA" : "Recurso exclusivo Psiquia Ultra"}
              className="h-10 border-[#005EFF]/30 px-3 text-[#005EFF] hover:bg-[#005EFF]/6 hover:text-[#005EFF]"
            >
              <Mic className="h-4 w-4" />
              <span className="hidden md:inline">Voz</span>
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => setIsOpen(true)}
              className="h-10 px-3.5"
            >
              <Sparkles className="h-4 w-4 text-[#005EFF]" />
              Assistente Virtual
              {!billing.canUseAssistant && (
                <span className="inline-flex items-center gap-0.5 rounded-full bg-[#EBF3FF] px-1.5 py-0.5 text-[10px] font-semibold text-[#005EFF]">
                  <Lock className="h-2.5 w-2.5" />
                  PRO
                </span>
              )}
            </Button>
            <Button
              type="button"
              onClick={() => openCreateModal()}
              className="h-10 px-4.5 font-semibold"
            >
              <Plus className="h-4 w-4" />
              Novo Agendamento
            </Button>
          </div>
        </div>

        {/* 3 Layered Metric Cards with Supporting Colors (Neutral, Teal, Amber/Teal) */}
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
              onClick={() => setIsOpen(true)}
              className="flex h-full w-full items-center justify-between rounded-2xl border border-[#DFE6F2] bg-[#FFFFFF] p-5 text-left shadow-(--shadow-sm) transition-[transform,box-shadow,border-color] duration-200 ease-out hover:-translate-y-0.5 hover:border-[#C2D1E8] hover:shadow-(--shadow-md) active:scale-[0.99] cursor-pointer"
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
      </section>

      {/* Section 2: Week Navigator, Sliding View Switcher & Schedule */}
      <section className="space-y-4">
        {appointments.length > 0 ? (
          <>
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center gap-3">
                <div className="inline-flex items-center rounded-[10px] border border-[#DFE6F2] bg-[#FFFFFF] p-0.5 shadow-(--shadow-sm)">
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8 rounded-[8px]"
                    onClick={() => setWeekAnchor((d) => addDaysUTC3(d, -7))}
                    aria-label="Semana anterior"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-8 rounded-[8px] px-3 text-xs font-semibold text-[#0F1D3A]"
                    onClick={() => setWeekAnchor(new Date())}
                  >
                    Hoje
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8 rounded-[8px]"
                    onClick={() => setWeekAnchor((d) => addDaysUTC3(d, 7))}
                    aria-label="Próxima semana"
                  >
                    <ChevronRight className="h-4 w-4" />
                  </Button>
                </div>

                <span className="text-sm font-semibold text-[#0F1D3A] tabular-nums">{weekRangeLabel}</span>
              </div>

              {/* Sliding View Switcher */}
              <div
                role="tablist"
                aria-label="Visualização da agenda"
                className="relative inline-flex items-center rounded-[10px] border border-[#DFE6F2] bg-[#EBF0F8] p-1"
              >
                {(
                  [
                    { id: "grid", label: "Grade Semanal", Icon: LayoutGrid },
                    { id: "table", label: `Tabela (${appointments.length})`, Icon: List },
                  ] as const
                ).map(({ id, label, Icon }) => {
                  const active = viewMode === id;
                  return (
                    <button
                      key={id}
                      role="tab"
                      type="button"
                      aria-selected={active}
                      onClick={() => setViewMode(id)}
                      className={`relative z-10 inline-flex items-center gap-1.5 rounded-[8px] px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                        active ? "text-[#005EFF]" : "text-[#51607A] hover:text-[#0F1D3A]"
                      }`}
                    >
                      {active && (
                        <motion.span
                          layoutId="dashboard-view-pill"
                          transition={{ duration: 0.2, ease: MOTION_EASE_OUT }}
                          className="absolute inset-0 -z-10 rounded-[8px] bg-[#FFFFFF] shadow-(--shadow-sm)"
                        />
                      )}
                      <Icon className="h-3.5 w-3.5" />
                      {label}
                    </button>
                  );
                })}
              </div>
            </div>

            <AnimatePresence
              mode="wait"
              initial={false}
            >
              {viewMode === "grid" ? (
                <motion.div
                  key="grid"
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={{ duration: 0.18, ease: MOTION_EASE_OUT }}
                >
                  <WeeklyScheduleGrid
                    weekDays={weekDays}
                    appointments={appointments}
                    scheduleConfig={scheduleConfig}
                    blockedSlots={blockedSlots}
                    whatsappVideoSettings={whatsappVideoSettings}
                    onSelectEmptySlot={(iso, hour, minute) => openCreateModal(iso, hour, minute)}
                    onSelectAppointment={openEditModal}
                    onCreateFirst={() => openCreateModal()}
                  />
                </motion.div>
              ) : (
                <motion.div
                  key="table"
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={{ duration: 0.18, ease: MOTION_EASE_OUT }}
                >
                  <AppointmentsTable
                    appointments={appointments}
                    isPro={billing.isPro}
                    whatsappVideoSettings={whatsappVideoSettings}
                    whatsappNeutralCopy={whatsappNeutralCopy}
                    googleCalendarEmail={googleCalendarEmail}
                    onEdit={openEditModal}
                    onTogglePaid={handleTogglePaid}
                    onDelete={handleDeleteFromTable}
                    onCreateFirst={() => openCreateModal()}
                  />
                  {hasMoreHistorical && (
                    <div className="mt-4 flex justify-center">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={loadingHistory}
                        onClick={handleLoadFullHistory}
                        className="gap-2 rounded-xl text-xs"
                      >
                        {loadingHistory && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                        Carregar agendamentos anteriores (fora da janela de 90 dias)
                      </Button>
                    </div>
                  )}
                </motion.div>
              )}
            </AnimatePresence>
          </>
        ) : (
          <div className="space-y-4">
            <WeeklyScheduleGrid
              weekDays={weekDays}
              appointments={appointments}
              scheduleConfig={scheduleConfig}
              blockedSlots={blockedSlots}
              whatsappVideoSettings={whatsappVideoSettings}
              onSelectEmptySlot={(iso, hour, minute) => openCreateModal(iso, hour, minute)}
              onSelectAppointment={openEditModal}
              onCreateFirst={() => openCreateModal()}
            />
            {hasMoreHistorical && (
              <div className="flex justify-center">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={loadingHistory}
                  onClick={handleLoadFullHistory}
                  className="gap-2 rounded-xl text-xs"
                >
                  {loadingHistory && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  Carregar agendamentos anteriores (fora da janela de 90 dias)
                </Button>
              </div>
            )}
          </div>
        )}

        {isOffline && (
          <div className="mt-6 rounded-2xl border border-amber-300 bg-amber-50/90 p-4">
            <div className="flex items-center gap-2 text-sm font-semibold text-amber-950">
              <WifiOff className="h-4 w-4 text-amber-700" />
              Modo offline — Agenda de hoje (somente leitura)
            </div>
            <p className="mt-1 text-xs text-amber-900">
              Sem conexão com a internet. Exibindo o cache local da sua agenda de hoje ({offlineSnapshot?.dateIsoKey ?? "hoje"}).
            </p>
            {offlineSnapshot && offlineSnapshot.appointments.length > 0 && (
              <ul className="mt-3 space-y-1.5 text-xs">
                {offlineSnapshot.appointments.map((a) => (
                  <li
                    key={a.id}
                    className="flex items-center justify-between rounded-lg border border-amber-200 bg-white px-3 py-2"
                  >
                    <span className="discreet-blur font-semibold text-[#0F1D3A]">
                      {a.hourLabel} — {a.name} ({a.durationMinutes} min)
                    </span>
                    <Badge variant={a.isPaid ? "teal" : "warning"}>{a.isPaid ? "Pago" : "Pendente"}</Badge>
                  </li>
                ))}
              </ul>
            )}
          </div>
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
        whatsappVideoSettings={whatsappVideoSettings}
        whatsappNeutralCopy={whatsappNeutralCopy}
        googleCalendarConnected={googleCalendarConnected}
        googleCalendarEmail={googleCalendarEmail}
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
        scheduleConfig={scheduleConfig}
        blockedSlots={blockedSlots}
        pixSettings={pixSettings}
        whatsappNeutralCopy={whatsappNeutralCopy}
        whatsappVideoSettings={whatsappVideoSettings}
        onMarkAsPaid={handleMarkAsPaidFromAssistant}
        onSelectAppointment={openEditModal}
        onExecuteProposedAction={handleExecuteProposedAction}
        isPro={billing.canUseAssistant}
        geminiConfigured={geminiConfigured}
        busyInterval={busyUpgradeInterval}
        onUpgrade={(interval) => handleStartUpgrade(interval, "ULTRA")}
      />

      {/* Free Tier 25-Appointment Limit Upgrade Dialog */}
      <Dialog
        open={upgradeDialogOpen}
        onOpenChange={setUpgradeDialogOpen}
      >
        <DialogContent className="sm:max-w-115">
          <DialogHeader>
            <div className="mb-2 flex h-11 w-11 items-center justify-center rounded-xl bg-[#005EFF] text-[#FFFFFF]">
              <Crown className="h-5 w-5" />
            </div>
            <DialogTitle className="text-xl font-extrabold">Limite de {FREE_APPOINTMENT_LIMIT} agendamentos atingido</DialogTitle>
            <DialogDescription>
              O plano Gratuito inclui até {FREE_APPOINTMENT_LIMIT} agendamentos na sua agenda. Faça upgrade para o <strong>Psiquia Pro</strong> para
              liberar agendamentos ilimitados, prontuário criptografado e recibos em PDF.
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
              className="h-11 w-full rounded-xl border-[#005EFF]/35 text-[#005EFF] hover:bg-[#005EFF]/5 hover:text-[#005EFF]"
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
              href="/planos"
              onClick={() => setUpgradeDialogOpen(false)}
              className="text-xs font-semibold text-[#005EFF] hover:underline"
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
