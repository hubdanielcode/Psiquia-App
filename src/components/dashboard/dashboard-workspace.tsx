"use client";

import * as React from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import {
  ChevronLeft,
  ChevronRight,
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
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { MOTION_EASE_OUT } from "@/components/motion/motion-primitives";
import { formatGreetingFirstName } from "@/shared/validation/masks-and-regex";
import { WeeklyScheduleGrid } from "@/components/dashboard/weekly-schedule-grid";
import { AppointmentsTable } from "@/components/dashboard/appointments-table";
import { DashboardMetricsRow } from "@/components/dashboard/dashboard-metrics-row";
import { DashboardUpgradeDialog } from "@/components/dashboard/dashboard-upgrade-dialog";
import { useDashboardWorkspace } from "@/components/dashboard/use-dashboard-workspace";
import { addDaysUTC3, formatDateDDMMYY } from "@/shared/datetime/date-utils";
import { DEFAULT_SCHEDULE_CONFIG, type BlockedSlotDTO, type ScheduleConfigDTO } from "@/modules/clinical/domain/clinic-utils";
import type { PatientDTO } from "@/actions/patients";
import type { AppointmentDTO } from "@/actions/appointments";
import { FREE_APPOINTMENT_LIMIT, formatPlanLabel, getPixExpirationBannerState, type BillingSummaryDTO } from "@/modules/billing/domain/billing";
import type { PixSettingsDTO } from "@/modules/billing/domain/pix-brcode";
import type { WhatsAppVideoSettingsDTO } from "@/modules/integrations/domain/whatsapp-video";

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

interface DashboardWorkspaceProps {
  userName: string;
  isAdmin?: boolean;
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
  isAdmin = false,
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
  const ws = useDashboardWorkspace({
    initialAppointments,
    initialHasMoreHistorical,
    initialBilling,
    initialPatients,
    initialScheduleConfig,
    initialBlockedSlots,
    checkoutSuccess,
    checkoutSessionId,
  });

  const pixExpirationBanner = getPixExpirationBannerState(ws.billing);

  return (
    <div className="mx-auto max-w-7xl space-y-6 px-4 py-7 sm:px-6 lg:px-8">
      {pixExpirationBanner.show && pixExpirationBanner.formattedDate && (
        <div
          role="status"
          className="flex flex-col gap-2 rounded-2xl border border-amber-300/80 bg-amber-50/85 px-4 py-3 text-sm text-amber-950 sm:flex-row sm:items-center sm:justify-between"
        >
          <p className="text-xs leading-relaxed sm:text-sm">
            <strong>
              Seu {formatPlanLabel(ws.billing.plan, ws.billing.interval)} (Pix) vence em {pixExpirationBanner.formattedDate}.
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

      <section className="space-y-5">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-xs font-medium text-[#51607A]">{formatDateDDMMYY(new Date())} · Horário de Brasília</p>
              {ws.billing.isUltra ? (
                <Link href="/planos">
                  <Badge
                    variant="ultraSoft"
                    className="gap-1 hover:bg-indigo-500/20"
                  >
                    <Zap className="h-3 w-3" />
                    Psiquia Ultra
                  </Badge>
                </Link>
              ) : ws.billing.isPro ? (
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
                    Math.max(ws.billing.appointmentCount, ws.appointments.length) >= FREE_APPOINTMENT_LIMIT
                      ? "border-[#C62828]/30 bg-[#C62828]/8 text-[#C62828] hover:bg-[#C62828]/12"
                      : "border-[#DFE6F2] bg-[#FFFFFF] text-[#51607A] hover:border-[#C2D1E8] hover:text-[#0F1D3A]"
                  }`}
                >
                  <span>
                    Plano Gratuito · {Math.max(ws.billing.appointmentCount, ws.appointments.length)}/{FREE_APPOINTMENT_LIMIT}
                  </span>
                  <span className="font-semibold text-[#005EFF]">Upgrade</span>
                </Link>
              )}
            </div>
            <h1 className="mt-1 text-2xl font-bold tracking-[-0.02em] text-[#0F1D3A] sm:text-3xl">
              Olá, {isAdmin ? "" : "Dr(a). "}
              {formatGreetingFirstName(userName)}
            </h1>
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
              onClick={() => ws.setScheduleDialogOpen(true)}
              className="h-10 px-3.5"
            >
              <SlidersHorizontal className="h-4 w-4 text-[#51607A]" />
              <span className="hidden sm:inline">Horários</span>
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => (ws.billing.canUseAssistant ? ws.openWithVoice() : ws.setIsOpen(true))}
              aria-label="Agendar por voz com IA"
              title={ws.billing.canUseAssistant ? "Agendar por voz com Copiloto IA" : "Recurso exclusivo Psiquia Ultra"}
              className="h-10 border-[#005EFF]/30 px-3 text-[#005EFF] hover:bg-[#005EFF]/6 hover:text-[#005EFF]"
            >
              <Mic className="h-4 w-4" />
              <span className="hidden md:inline">Voz</span>
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => ws.setIsOpen(true)}
              className="h-10 px-3.5"
            >
              <Sparkles className="h-4 w-4 text-[#005EFF]" />
              Assistente Virtual
              {!ws.billing.canUseAssistant && (
                <span className="inline-flex items-center gap-0.5 rounded-full bg-[#EBF3FF] px-1.5 py-0.5 text-[10px] font-semibold text-[#005EFF]">
                  <Lock className="h-2.5 w-2.5" />
                  ULTRA
                </span>
              )}
            </Button>
            <Button
              type="button"
              onClick={() => ws.openCreateModal()}
              className="h-10 px-4.5 font-semibold"
            >
              <Plus className="h-4 w-4" />
              Novo Agendamento
            </Button>
          </div>
        </div>

        <DashboardMetricsRow
          weekAppointmentsCount={ws.weekAppointmentsCount}
          nextUpcoming={ws.nextUpcoming}
          unpaidCount={ws.unpaidCount}
          onOpenAssistant={() => ws.setIsOpen(true)}
        />
      </section>

      <section className="space-y-4">
        {ws.appointments.length > 0 ? (
          <>
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center gap-3">
                <div className="inline-flex items-center rounded-[10px] border border-[#DFE6F2] bg-[#FFFFFF] p-0.5 shadow-(--shadow-sm)">
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8 rounded-[8px]"
                    onClick={() => ws.setWeekAnchor((d) => addDaysUTC3(d, -7))}
                    aria-label="Semana anterior"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-8 rounded-[8px] px-3 text-xs font-semibold text-[#0F1D3A]"
                    onClick={() => ws.setWeekAnchor(new Date())}
                  >
                    Hoje
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8 rounded-[8px]"
                    onClick={() => ws.setWeekAnchor((d) => addDaysUTC3(d, 7))}
                    aria-label="Próxima semana"
                  >
                    <ChevronRight className="h-4 w-4" />
                  </Button>
                </div>

                <span className="text-sm font-semibold tabular-nums text-[#0F1D3A]">{ws.weekRangeLabel}</span>
              </div>

              <div
                role="tablist"
                aria-label="Visualização da agenda"
                className="relative inline-flex items-center rounded-[10px] border border-[#DFE6F2] bg-[#EBF0F8] p-1"
              >
                {(
                  [
                    { id: "grid", label: "Grade Semanal", Icon: LayoutGrid },
                    { id: "table", label: `Tabela (${ws.appointments.length})`, Icon: List },
                  ] as const
                ).map(({ id, label, Icon }) => {
                  const active = ws.viewMode === id;
                  return (
                    <button
                      key={id}
                      role="tab"
                      type="button"
                      aria-selected={active}
                      onClick={() => ws.setViewMode(id)}
                      className={`relative z-10 inline-flex cursor-pointer items-center gap-1.5 rounded-[8px] px-3 py-1.5 text-xs font-semibold transition-colors ${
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
              {ws.viewMode === "grid" ? (
                <motion.div
                  key="grid"
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={{ duration: 0.18, ease: MOTION_EASE_OUT }}
                >
                  <WeeklyScheduleGrid
                    weekDays={ws.weekDays}
                    appointments={ws.appointments}
                    scheduleConfig={ws.scheduleConfig}
                    blockedSlots={ws.blockedSlots}
                    whatsappVideoSettings={whatsappVideoSettings}
                    onSelectEmptySlot={(iso, hour, minute) => ws.openCreateModal(iso, hour, minute)}
                    onSelectAppointment={ws.openEditModal}
                    onCreateFirst={() => ws.openCreateModal()}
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
                    appointments={ws.appointments}
                    isPro={ws.billing.isPro}
                    whatsappVideoSettings={whatsappVideoSettings}
                    whatsappNeutralCopy={whatsappNeutralCopy}
                    googleCalendarEmail={googleCalendarEmail}
                    onEdit={ws.openEditModal}
                    onTogglePaid={ws.handleTogglePaid}
                    onDelete={ws.handleDeleteFromTable}
                    onCreateFirst={() => ws.openCreateModal()}
                  />
                  {ws.hasMoreHistorical && (
                    <div className="mt-4 flex justify-center">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={ws.loadingHistory}
                        onClick={ws.handleLoadFullHistory}
                        className="gap-2 rounded-xl text-xs"
                      >
                        {ws.loadingHistory && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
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
              weekDays={ws.weekDays}
              appointments={ws.appointments}
              scheduleConfig={ws.scheduleConfig}
              blockedSlots={ws.blockedSlots}
              whatsappVideoSettings={whatsappVideoSettings}
              onSelectEmptySlot={(iso, hour, minute) => ws.openCreateModal(iso, hour, minute)}
              onSelectAppointment={ws.openEditModal}
              onCreateFirst={() => ws.openCreateModal()}
            />
            {ws.hasMoreHistorical && (
              <div className="flex justify-center">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={ws.loadingHistory}
                  onClick={ws.handleLoadFullHistory}
                  className="gap-2 rounded-xl text-xs"
                >
                  {ws.loadingHistory && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  Carregar agendamentos anteriores (fora da janela de 90 dias)
                </Button>
              </div>
            )}
          </div>
        )}

        {ws.isOffline && (
          <div className="mt-6 rounded-2xl border border-amber-300 bg-amber-50/90 p-4">
            <div className="flex items-center gap-2 text-sm font-semibold text-amber-950">
              <WifiOff className="h-4 w-4 text-amber-700" />
              Modo offline — Agenda de hoje (somente leitura)
            </div>
            <p className="mt-1 text-xs text-amber-900">
              Sem conexão com a internet. Exibindo o cache local da sua agenda de hoje ({ws.offlineSnapshot?.dateIsoKey ?? "hoje"}).
            </p>
            {ws.offlineSnapshot && ws.offlineSnapshot.appointments.length > 0 && (
              <ul className="mt-3 space-y-1.5 text-xs">
                {ws.offlineSnapshot.appointments.map((a) => (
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

      <AppointmentDialog
        open={ws.dialogOpen}
        onOpenChange={ws.setDialogOpen}
        appointment={ws.selectedAppointment}
        defaultDateIso={ws.prefillDateIso}
        defaultHour={ws.prefillHour}
        defaultMinute={ws.prefillMinute}
        patients={ws.patients}
        scheduleConfig={ws.scheduleConfig}
        whatsappVideoSettings={whatsappVideoSettings}
        whatsappNeutralCopy={whatsappNeutralCopy}
        googleCalendarConnected={googleCalendarConnected}
        googleCalendarEmail={googleCalendarEmail}
        isPro={ws.billing.isPro}
        onSaved={ws.handleSaved}
        onSeriesSaved={ws.handleSeriesSaved}
        onDeleted={ws.handleDeleted}
        onDeletedMany={ws.handleDeletedMany}
      />

      <ScheduleSettingsDialog
        open={ws.scheduleDialogOpen}
        onOpenChange={ws.setScheduleDialogOpen}
        config={ws.scheduleConfig}
        blockedSlots={ws.blockedSlots}
        onConfigSaved={ws.setScheduleConfig}
        onBlockedSlotsChanged={ws.setBlockedSlots}
      />

      <VirtualAssistantDrawer
        open={ws.isOpen}
        onOpenChange={ws.setIsOpen}
        appointments={ws.appointments}
        scheduleConfig={ws.scheduleConfig}
        blockedSlots={ws.blockedSlots}
        pixSettings={pixSettings}
        whatsappNeutralCopy={whatsappNeutralCopy}
        whatsappVideoSettings={whatsappVideoSettings}
        onMarkAsPaid={ws.handleMarkAsPaidFromAssistant}
        onSelectAppointment={ws.openEditModal}
        onExecuteProposedAction={ws.handleExecuteProposedAction}
        isPro={ws.billing.canUseAssistant}
        geminiConfigured={geminiConfigured}
        busyInterval={ws.busyUpgradeInterval}
        onUpgrade={(interval) => ws.handleStartUpgrade(interval, "ULTRA")}
      />

      <DashboardUpgradeDialog
        open={ws.upgradeDialogOpen}
        onOpenChange={ws.setUpgradeDialogOpen}
        busyUpgradeInterval={ws.busyUpgradeInterval}
        onStartUpgrade={(interval) => ws.handleStartUpgrade(interval)}
      />
    </div>
  );
}
