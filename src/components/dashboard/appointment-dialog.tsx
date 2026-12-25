"use client";

import * as React from "react";
import Link from "next/link";
import { Clock, Crown, FileText, Loader2, Package, Phone, PhoneCall, Repeat, Trash2, User, Users } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { CalendarDatePicker } from "@/components/ui/calendar-date-picker";
import { formatDateDDMMYY, formatDateISOKeyUTC3, getUTC3Parts } from "@/shared/datetime/date-utils";
import { isValidFullName } from "@/shared/validation/masks-and-regex";
import { masks } from "@/shared/validation/masks";
import { ALLOWED_SLOT_DURATIONS, DEFAULT_SCHEDULE_CONFIG, type RecurrenceFrequency, type ScheduleConfigDTO } from "@/modules/clinical/domain/clinic-utils";
import type { WhatsAppVideoSettingsDTO } from "@/modules/integrations/domain/whatsapp-video";
import type { AppointmentDTO } from "@/actions/appointments";
import type { PatientDTO } from "@/actions/patients";
import { ClinicalDocumentDialog } from "@/components/patients/clinical-document-dialog";
import { DocumentSendDialog } from "@/components/patients/document-send-dialog";
import { AppointmentTelehealthBanners } from "@/components/dashboard/appointment-telehealth-banners";
import { useAppointmentDialog } from "@/components/dashboard/use-appointment-dialog";

interface AppointmentDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  appointment?: AppointmentDTO | null;
  defaultDateIso?: string;
  defaultHour?: number;
  defaultMinute?: number;
  patients?: PatientDTO[];
  scheduleConfig?: ScheduleConfigDTO;
  whatsappVideoSettings?: WhatsAppVideoSettingsDTO;
  whatsappNeutralCopy?: boolean;
  googleCalendarConnected?: boolean;
  googleCalendarEmail?: string | null;
  isPro?: boolean;
  onSaved: (saved: AppointmentDTO, isNew: boolean, usedPackageForPatientId?: string | null) => void;
  onSeriesSaved?: (created: AppointmentDTO[]) => void;
  onDeleted: (deletedId: string) => void;
  onDeletedMany?: (deletedIds: string[]) => void;
}

export function AppointmentDialog({
  open,
  onOpenChange,
  appointment,
  defaultDateIso,
  defaultHour,
  defaultMinute = 0,
  patients = [],
  scheduleConfig = DEFAULT_SCHEDULE_CONFIG,
  whatsappVideoSettings,
  whatsappNeutralCopy = false,
  googleCalendarConnected = false,
  googleCalendarEmail = null,
  isPro = false,
  onSaved,
  onSeriesSaved,
  onDeleted,
  onDeletedMany,
}: AppointmentDialogProps) {
  const d = useAppointmentDialog({
    open,
    onOpenChange,
    appointment,
    defaultDateIso,
    defaultHour,
    defaultMinute,
    patients,
    scheduleConfig,
    whatsappVideoSettings,
    onSaved,
    onSeriesSaved,
    onDeleted,
    onDeletedMany,
  });

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
    >
      <DialogContent className="sm:max-w-125 max-h-[92vh] grid-cols-[minmax(0,1fr)] overflow-x-hidden overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="text-xl font-extrabold">{d.isEditing ? "Editar agendamento" : "Agendar novo paciente"}</DialogTitle>
          <DialogDescription>
            {d.isEditing
              ? `Altere a data, horário ou pagamento de ${appointment?.name}.`
              : "Preencha os dados ou selecione um paciente cadastrado para preenchimento automático."}
          </DialogDescription>
        </DialogHeader>

        {d.isEditing && appointment && (
          <AppointmentTelehealthBanners
            appointment={appointment}
            liveMeetLink={d.liveMeetLink}
            whatsappCallLink={d.whatsappCallLink}
            whatsappVideoSettings={whatsappVideoSettings}
            phone={d.phone}
            name={d.name}
            whatsappNeutralCopy={whatsappNeutralCopy}
            googleCalendarConnected={googleCalendarConnected}
            googleCalendarEmail={googleCalendarEmail}
            isGeneratingMeet={d.isGeneratingMeet}
            onGenerateMeetLink={d.handleGenerateMeetLink}
          />
        )}

        {d.isEditing && appointment && !appointment.patientId && d.selectedPatientId === "none" && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#0D9488]/30 bg-[#ECFDFB]/70 px-3.5 py-2.5">
            <div className="flex items-center gap-2 text-xs text-[#0F1D3A]">
              <Users className="h-4 w-4 shrink-0 text-[#0D9488]" />
              <span>
                Este paciente ainda não está em <strong>Pacientes Cadastrados</strong>.
              </span>
            </div>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={d.convertingPatient}
              onClick={d.handleConvertToPatient}
              className="h-8 gap-1.5 border-[#0D9488]/40 bg-white text-xs font-semibold text-[#0F766E] hover:bg-[#ECFDFB]"
            >
              {d.convertingPatient ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Users className="h-3.5 w-3.5" />}
              Converter em paciente
            </Button>
          </div>
        )}

        {d.isEditing && appointment && appointment.patientId && isPro && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#005EFF]/20 bg-[#F5F8FD] px-3.5 py-2.5">
            <div className="flex items-center gap-2 text-xs text-[#0F1D3A]">
              <FileText className="h-4 w-4 shrink-0 text-[#005EFF]" />
              <span>Emitir Declaração, Atestado, Encaminhamento ou Laudo Psicológico para esta sessão</span>
            </div>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => d.setDocDialogOpen(true)}
              className="h-8 gap-1.5 border-[#005EFF]/30 bg-white text-xs font-semibold text-[#005EFF] hover:bg-[#EBF3FF]"
            >
              <FileText className="h-3.5 w-3.5" />
              Emitir Documento
            </Button>
          </div>
        )}

        <form
          onSubmit={d.handleSubmit}
          className="space-y-4 pt-1"
        >
          {patients.length > 0 && (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <Label htmlFor="appt-patient-select">Paciente cadastrado (opcional)</Label>
                <Link
                  href="/pacientes"
                  className="text-[11px] font-semibold text-[#005EFF] hover:underline"
                >
                  Gerenciar pacientes
                </Link>
              </div>
              <Select
                value={d.selectedPatientId}
                onValueChange={d.handleSelectPatient}
              >
                <SelectTrigger id="appt-patient-select">
                  <div className="flex min-w-0 items-center gap-2">
                    <Users className="h-4 w-4 shrink-0 text-[#005EFF]" />
                    <SelectValue placeholder="Digitar manualmente" />
                  </div>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Digitar manualmente</SelectItem>
                  {patients.map((p) => (
                    <SelectItem
                      key={p.id}
                      value={p.id}
                    >
                      {p.name}
                      {p.packageCredits > 0 ? ` • Pacote: ${p.packageCredits} cred.` : ""}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}

          <div className="space-y-1.5">
            <Label htmlFor="patient-name">Nome do paciente</Label>
            <div className="relative">
              <User className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-[#282828]/45" />
              <Input
                id="patient-name"
                placeholder="Ex: Maria Clara Oliveira"
                value={d.name}
                onChange={(e) => {
                  const masked = masks.name(e.target.value);
                  d.setName(masked);
                  if (d.fieldErrors.name && isValidFullName(masked)) {
                    d.setFieldErrors((prev) => ({ ...prev, name: undefined }));
                  }
                }}
                onBlur={() => {
                  if (d.name.trim().length > 0 && !isValidFullName(d.name)) {
                    d.setFieldErrors((prev) => ({
                      ...prev,
                      name: ["Informe nome e sobrenome válidos (apenas letras, sem títulos, repetições ou símbolos)."],
                    }));
                  }
                }}
                aria-invalid={Boolean(d.fieldErrors.name?.[0])}
                className="discreet-blur pl-9"
                maxLength={120}
                autoFocus={!patients.length}
                required
              />
            </div>
            {d.fieldErrors.name?.[0] && <p className="text-xs font-medium text-[#C62828]">{d.fieldErrors.name[0]}</p>}
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="space-y-1.5 sm:col-span-1">
              <Label htmlFor="appt-date">Data</Label>
              <CalendarDatePicker
                id="appt-date"
                value={d.dateIso}
                onChange={d.setDateIso}
                ariaInvalid={Boolean(d.fieldErrors.dateFormatted?.[0])}
              />
              <p className="truncate text-[11px] font-semibold text-[#005EFF]">{d.formattedPreview}</p>
              {d.fieldErrors.dateFormatted?.[0] && <p className="text-xs font-medium text-[#C62828]">{d.fieldErrors.dateFormatted[0]}</p>}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="appt-hour">Horário</Label>
              <Select
                value={d.slotValue}
                onValueChange={d.setSlotValue}
              >
                <SelectTrigger
                  id="appt-hour"
                  className="tabular-nums"
                >
                  <div className="flex min-w-0 items-center gap-2">
                    <Clock className="h-4 w-4 shrink-0 text-[#282828]/50" />
                    <SelectValue placeholder="Selecione" />
                  </div>
                </SelectTrigger>
                <SelectContent>
                  {d.slotOptions.map((s) => (
                    <SelectItem
                      key={s.totalMinutes}
                      value={String(s.totalMinutes)}
                      className="tabular-nums"
                    >
                      {s.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {d.fieldErrors.hour?.[0] && <p className="text-xs font-medium text-[#C62828]">{d.fieldErrors.hour[0]}</p>}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="appt-duration">Duração</Label>
              <Select
                value={String(d.durationMinutes)}
                onValueChange={(v) => d.setDurationMinutes(Number(v))}
              >
                <SelectTrigger
                  id="appt-duration"
                  className="tabular-nums"
                >
                  <div className="flex min-w-0 items-center gap-2">
                    <SelectValue placeholder="60 min" />
                  </div>
                </SelectTrigger>
                <SelectContent>
                  {ALLOWED_SLOT_DURATIONS.map((mins) => (
                    <SelectItem
                      key={mins}
                      value={String(mins)}
                    >
                      {mins} min
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="appt-phone">WhatsApp (opcional)</Label>
              <div className="relative">
                <Phone className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-[#282828]/45" />
                <Input
                  id="appt-phone"
                  type="tel"
                  inputMode="tel"
                  placeholder="(00) 90000-0000"
                  value={d.phone}
                  onChange={(e) => d.setPhone(masks.phoneNumber(e.target.value))}
                  className="discreet-blur pl-9 tabular-nums"
                  maxLength={15}
                />
              </div>
              {d.fieldErrors.phone?.[0] && <p className="text-xs font-medium text-[#C62828]">{d.fieldErrors.phone[0]}</p>}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="appt-price">Valor da sessão (opcional)</Label>
              <div className="relative">
                <span className="pointer-events-none absolute left-3 top-2.5 text-xs font-bold text-[#282828]/50">R$</span>
                <Input
                  id="appt-price"
                  inputMode="numeric"
                  placeholder="200,00"
                  value={d.priceInput}
                  onChange={(e) => d.setPriceInput(masks.sessionPrice(e.target.value))}
                  className="discreet-blur pl-9 tabular-nums"
                  maxLength={14}
                />
              </div>
              {d.fieldErrors.priceCents?.[0] && <p className="text-xs font-medium text-[#C62828]">{d.fieldErrors.priceCents[0]}</p>}
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="appt-notes">Observações (opcional)</Label>
            <Input
              id="appt-notes"
              placeholder="Ex: Primeira consulta, retorno, plano particular"
              value={d.notes}
              onChange={(e) => d.setNotes(masks.appointmentNotes(e.target.value))}
              maxLength={300}
              className="discreet-blur"
            />
          </div>

          {!d.isEditing && !d.isRecurring && d.selectedPatient && d.selectedPatient.packageCredits > 0 && (
            <div className="flex items-center justify-between rounded-xl border border-[#005EFF]/25 bg-[#005EFF]/5 px-4 py-3">
              <div className="flex items-start gap-2.5">
                <Package className="mt-0.5 h-4 w-4 shrink-0 text-[#005EFF]" />
                <div>
                  <p className="text-sm font-semibold text-[#282828]">
                    Usar 1 crédito do pacote ({d.selectedPatient.packageCredits} disponíveis)
                  </p>
                  <p className="text-xs text-[#282828]/60">Desconta 1 sessão do pacote e agenda automaticamente como paga.</p>
                </div>
              </div>
              <Switch
                checked={d.usePackageCredit}
                onCheckedChange={(checked) => {
                  d.setUsePackageCredit(checked);
                  if (checked) d.setIsPaid(true);
                }}
                aria-label="Usar crédito do pacote"
              />
            </div>
          )}

          {(!d.isEditing || !d.savedWhatsAppCallLink) && (
            <div className="space-y-1.5">
              <Label htmlFor="appt-wa-call-link">Link de chamada de vídeo WhatsApp (opcional)</Label>
              <div className="relative">
                <PhoneCall className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-green-600" />
                <Input
                  id="appt-wa-call-link"
                  type="url"
                  value={d.whatsappCallLink}
                  onChange={(e) => d.setWhatsappCallLink(e.target.value)}
                  placeholder="https://call.whatsapp.com/video/..."
                  maxLength={240}
                  className="pl-9 text-xs"
                />
              </div>
              {d.fieldErrors.whatsappCallLink?.[0] && (
                <p className="text-xs font-medium text-[#C62828]">{d.fieldErrors.whatsappCallLink[0]}</p>
              )}
            </div>
          )}

          {!d.isEditing && (
            <div className="space-y-3 rounded-xl border border-[#E5E5E5] bg-[#FFFFFF] px-4 py-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-start gap-2">
                  <Repeat className="mt-0.5 h-4 w-4 shrink-0 text-[#005EFF]" />
                  <div>
                    <div className="flex items-center gap-1.5">
                      <p className="text-sm font-semibold text-[#282828]">Repetir agendamento</p>
                      <Badge
                        variant="purpleSoft"
                        className="gap-0.5 text-[10px]"
                      >
                        <Crown className="h-2.5 w-2.5" />
                        PRO
                      </Badge>
                    </div>
                    <p className="text-xs text-[#282828]/60">Crie uma série semanal, quinzenal ou mensal automaticamente.</p>
                  </div>
                </div>
                {isPro ? (
                  <Switch
                    checked={d.isRecurring}
                    onCheckedChange={(checked) => {
                      d.setIsRecurring(checked);
                      if (checked) d.setUsePackageCredit(false);
                    }}
                    aria-label="Repetir agendamento"
                  />
                ) : (
                  <Link
                    href="/planos"
                    className="text-xs font-bold text-[#005EFF] hover:underline"
                  >
                    Liberar Pro
                  </Link>
                )}
              </div>

              {isPro && d.isRecurring && (
                <div className="grid grid-cols-2 gap-3 border-t border-[#E5E5E5] pt-3">
                  <div className="space-y-1">
                    <Label
                      htmlFor="rec-freq"
                      className="text-xs"
                    >
                      Frequência
                    </Label>
                    <Select
                      value={d.frequency}
                      onValueChange={(v) => d.setFrequency(v as RecurrenceFrequency)}
                    >
                      <SelectTrigger id="rec-freq">
                        <div className="flex min-w-0 items-center gap-2">
                          <SelectValue />
                        </div>
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="WEEKLY">{masks.recurrenceFrequency("WEEKLY")}</SelectItem>
                        <SelectItem value="BIWEEKLY">{masks.recurrenceFrequency("BIWEEKLY")}</SelectItem>
                        <SelectItem value="MONTHLY">{masks.recurrenceFrequency("MONTHLY")}</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1">
                    <Label
                      htmlFor="rec-count"
                      className="text-xs"
                    >
                      Nº de sessões (2–24)
                    </Label>
                    <Input
                      id="rec-count"
                      type="number"
                      inputMode="numeric"
                      min={2}
                      max={24}
                      value={d.occurrences}
                      onChange={(e) => d.setOccurrences(masks.recurrenceCount(e.target.value))}
                      className="tabular-nums"
                    />
                  </div>
                </div>
              )}
            </div>
          )}

          <div className="flex items-center justify-between rounded-xl border border-[#E5E5E5] bg-[#E5E5E5]/25 px-4 py-3">
            <div>
              <p className="text-sm font-semibold text-[#282828]">Pagamento já realizado?</p>
              <p className="text-xs text-[#282828]/60">Se pendente, o Assistente Virtual lembrará você de cobrar.</p>
            </div>
            <Switch
              checked={d.usePackageCredit ? true : d.isPaid}
              disabled={d.usePackageCredit}
              onCheckedChange={d.setIsPaid}
              aria-label="Pagamento já realizado"
            />
          </div>

          {d.formError && (
            <div
              role="alert"
              className="rounded-xl border border-[#C62828]/25 bg-[#C62828]/6 px-3.5 py-2.5 text-xs font-medium text-[#C62828]"
            >
              {d.formError}
            </div>
          )}

          <DialogFooter className="flex-col-reverse gap-2 pt-2 sm:flex-row sm:items-center sm:justify-between">
            {d.isEditing && appointment ? (
              <AlertDialog>
                <AlertDialogTrigger asChild>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={d.isDeleting || d.isSubmitting}
                    className="text-[#C62828] hover:bg-red-50 hover:text-[#C62828]"
                  >
                    <Trash2 className="h-4 w-4" />
                    Excluir
                  </Button>
                </AlertDialogTrigger>
                <AlertDialogContent>
                  <AlertDialogHeader>
                    <AlertDialogTitle>Excluir agendamento?</AlertDialogTitle>
                    <AlertDialogDescription>
                      O agendamento de <strong>{appointment.name}</strong> em <strong>{formatDateDDMMYY(new Date(appointment.date))}</strong> será
                      removido permanentemente.
                    </AlertDialogDescription>
                  </AlertDialogHeader>
                  <AlertDialogFooter className="flex-col gap-2 sm:flex-row">
                    <AlertDialogCancel>Cancelar</AlertDialogCancel>
                    {appointment.seriesId && (
                      <AlertDialogAction onClick={() => d.handleDelete("future")}>
                        {d.isDeleting ? "Excluindo..." : "Esta e próximas da série"}
                      </AlertDialogAction>
                    )}
                    <AlertDialogAction onClick={() => d.handleDelete("single")}>
                      {d.isDeleting ? "Excluindo..." : appointment.seriesId ? "Apenas esta" : "Sim, excluir"}
                    </AlertDialogAction>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
            ) : (
              <div />
            )}

            <div className="flex items-center justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => onOpenChange(false)}
                disabled={d.isSubmitting}
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                disabled={d.isSubmitting}
              >
                {d.isSubmitting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Salvando...
                  </>
                ) : d.isEditing ? (
                  "Salvar alterações"
                ) : d.isRecurring ? (
                  `Criar série (${d.occurrences}x)`
                ) : (
                  "Confirmar agendamento"
                )}
              </Button>
            </div>
          </DialogFooter>
        </form>
      </DialogContent>

      {d.isEditing &&
        appointment &&
        appointment.patientId &&
        isPro &&
        (() => {
          const linkedPatient = patients.find((p) => p.id === appointment.patientId);
          const startDate = new Date(appointment.date);
          const endDate = new Date(startDate.getTime() + (appointment.durationMinutes || 50) * 60_000);
          const startParts = getUTC3Parts(startDate);
          const endParts = getUTC3Parts(endDate);
          const startHHMM = `${String(startParts.hour).padStart(2, "0")}:${String(startParts.minute).padStart(2, "0")}`;
          const endHHMM = `${String(endParts.hour).padStart(2, "0")}:${String(endParts.minute).padStart(2, "0")}`;

          return (
            <>
              <ClinicalDocumentDialog
                open={d.docDialogOpen}
                onOpenChange={d.setDocDialogOpen}
                patientId={appointment.patientId}
                patientName={linkedPatient?.name || appointment.name}
                appointmentId={appointment.id}
                defaultSessionDateIso={formatDateISOKeyUTC3(startDate)}
                defaultStartTime={startHHMM}
                defaultEndTime={endHHMM}
                onCreated={(doc, shareUrl, waCloud) => {
                  d.setCreatedDoc(doc);
                  d.setCreatedDocShareUrl(shareUrl);
                  d.setCreatedDocWaCloud(waCloud);
                  d.setSendDialogOpen(true);
                }}
              />

              <DocumentSendDialog
                open={d.sendDialogOpen}
                onOpenChange={d.setSendDialogOpen}
                document={d.createdDoc}
                initialShareUrl={d.createdDocShareUrl}
                patientName={linkedPatient?.name || appointment.name}
                patientPhone={linkedPatient?.phone || appointment.phone}
                patientEmail={linkedPatient?.email || null}
                patientHasCpf={Boolean(linkedPatient?.cpf && linkedPatient.cpf.replace(/\D/g, "").length === 11)}
                whatsappCloudConfigured={d.createdDocWaCloud}
              />
            </>
          );
        })()}
    </Dialog>
  );
}
