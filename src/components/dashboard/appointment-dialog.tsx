"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Calendar,
  Clock,
  Crown,
  ExternalLink,
  FileText,
  Loader2,
  MessageCircle,
  Package,
  Phone,
  PhoneCall,
  Repeat,
  Trash2,
  User,
  Users,
  Video,
} from "lucide-react";
import { toast } from "sonner";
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
import { formatDateDDMMYY, formatDateISOKeyUTC3, formatHourLabel, getUTC3Parts, isoDateToDDMMYY } from "@/lib/date-utils";
import { buildWhatsAppUrl, formatCentsForInput, normalizeBrazilWhatsAppPhone, parseBRLInputToCents } from "@/lib/assistant-utils";
import { isValidFullName, isValidPhoneBR } from "@/lib/masks-and-regex";
import { masks } from "@/lib/masks";
import {
  ALLOWED_SLOT_DURATIONS,
  DEFAULT_SCHEDULE_CONFIG,
  generateScheduleSlots,
  type RecurrenceFrequency,
  type ScheduleConfigDTO,
} from "@/lib/clinic-utils";
import {
  buildGoogleMeetHostUrl,
  buildGoogleMeetInviteUrl,
  buildWhatsAppCallInviteUrl,
  isValidWhatsAppCallLink,
  normalizeWhatsAppCallLink,
  type WhatsAppVideoSettingsDTO,
} from "@/lib/whatsapp-video";
import {
  createAppointmentAction,
  createAppointmentSeriesAction,
  deleteAppointmentAction,
  generateAppointmentMeetLinkAction,
  updateAppointmentAction,
  type AppointmentDTO,
} from "@/actions/appointments";
import { convertAppointmentToPatientAction, type PatientDTO } from "@/actions/patients";
import type { ClinicalDocumentDTO } from "@/actions/clinical-documents";
import { ClinicalDocumentDialog } from "@/components/patients/clinical-document-dialog";
import { DocumentSendDialog } from "@/components/patients/document-send-dialog";
import { getFriendlyErrorMessage } from "@/lib/friendly-errors";
import { cn } from "@/lib/utils";

interface AppointmentDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  appointment?: AppointmentDTO | null;
  defaultDateIso?: string; // YYYY-MM-DD in UTC-3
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

interface TelehealthBannerCardProps {
  tone: "purple" | "green";
  icon: React.ReactNode;
  title: string;
  subtitle: string;
  meta?: React.ReactNode;
  actions: React.ReactNode;
}

const TELEHEALTH_CARD_STYLES = {
  purple: {
    container: "border-[#005EFF]/25 bg-[#EBF3FF]/75",
    title: "text-[#005EFF]",
  },
  green: {
    container: "border-green-200 bg-green-50/75",
    title: "text-green-800",
  },
} as const;

function TelehealthBannerCard({ tone, icon, title, subtitle, meta, actions }: TelehealthBannerCardProps) {
  const styles = TELEHEALTH_CARD_STYLES[tone];
  return (
    <div
      className={cn("flex min-h-18 w-full min-w-0 flex-wrap items-center justify-between gap-2.5 rounded-xl border px-3.5 py-2.5", styles.container)}
    >
      <div className="flex min-w-0 flex-1 items-center gap-2.5">
        <span className="shrink-0">{icon}</span>
        <div className="min-w-0 flex-1">
          <p className={cn("truncate text-xs font-semibold leading-4", styles.title)}>{title}</p>
          <p className="mt-0.5 truncate text-[11px] leading-4 text-[#51607A]">{subtitle}</p>
          {meta}
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-1.5">{actions}</div>
    </div>
  );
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
  const router = useRouter();
  const isEditing = Boolean(appointment);
  const [convertingPatient, setConvertingPatient] = React.useState(false);

  const [selectedPatientId, setSelectedPatientId] = React.useState<string>("none");
  const [name, setName] = React.useState("");
  const [dateIso, setDateIso] = React.useState("");
  const [slotValue, setSlotValue] = React.useState("540"); // totalMinutes (e.g. 9*60)
  const [durationMinutes, setDurationMinutes] = React.useState<number>(scheduleConfig.slotDurationMinutes);
  const [isPaid, setIsPaid] = React.useState(false);
  const [usePackageCredit, setUsePackageCredit] = React.useState(false);
  const [priceInput, setPriceInput] = React.useState("");
  const [phone, setPhone] = React.useState("");
  const [whatsappCallLink, setWhatsappCallLink] = React.useState("");
  const [notes, setNotes] = React.useState("");

  // Pro recurring series state
  const [isRecurring, setIsRecurring] = React.useState(false);
  const [frequency, setFrequency] = React.useState<RecurrenceFrequency>("WEEKLY");
  const [occurrences, setOccurrences] = React.useState("4");

  const [isSubmitting, setIsSubmitting] = React.useState(false);
  const [isDeleting, setIsDeleting] = React.useState(false);
  const [docDialogOpen, setDocDialogOpen] = React.useState(false);
  const [sendDialogOpen, setSendDialogOpen] = React.useState(false);
  const [createdDoc, setCreatedDoc] = React.useState<ClinicalDocumentDTO | null>(null);
  const [createdDocShareUrl, setCreatedDocShareUrl] = React.useState<string | null>(null);
  const [createdDocWaCloud, setCreatedDocWaCloud] = React.useState(false);
  const [isGeneratingMeet, setIsGeneratingMeet] = React.useState(false);
  const [liveMeetLink, setLiveMeetLink] = React.useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = React.useState<Record<string, string[] | undefined>>({});
  const [formError, setFormError] = React.useState<string | null>(null);

  const slotOptions = React.useMemo(() => {
    const base = generateScheduleSlots(scheduleConfig);
    const currentMin = Number(slotValue);
    if (Number.isFinite(currentMin) && !base.some((s) => s.totalMinutes === currentMin)) {
      const h = Math.floor(currentMin / 60);
      const m = currentMin % 60;
      return [...base, { totalMinutes: currentMin, hour: h, minute: m, label: formatHourLabel(h, m) }].sort(
        (a, b) => a.totalMinutes - b.totalMinutes,
      );
    }
    return base;
  }, [scheduleConfig, slotValue]);

  const savedWhatsAppCallLink = React.useMemo(
    () =>
      normalizeWhatsAppCallLink(appointment?.whatsappCallLink) ??
      (whatsappVideoSettings?.enabled ? normalizeWhatsAppCallLink(whatsappVideoSettings.defaultCallLink) : null),
    [appointment?.whatsappCallLink, whatsappVideoSettings],
  );

  const selectedPatient = React.useMemo(() => patients.find((p) => p.id === selectedPatientId) ?? null, [patients, selectedPatientId]);

  React.useEffect(() => {
    if (!open) return;
    setFieldErrors({});
    setFormError(null);
    setIsRecurring(false);
    setFrequency("WEEKLY");
    setOccurrences("4");
    setUsePackageCredit(false);

    if (appointment) {
      const apptDate = new Date(appointment.date);
      const parts = getUTC3Parts(apptDate);
      setLiveMeetLink(appointment.meetLink ?? null);
      setSelectedPatientId(appointment.patientId ?? "none");
      setName(appointment.name);
      setDateIso(formatDateISOKeyUTC3(apptDate));
      setSlotValue(String(parts.hour * 60 + parts.minute));
      setDurationMinutes(appointment.durationMinutes || scheduleConfig.slotDurationMinutes);
      setIsPaid(appointment.isPaid);
      setPriceInput(masks.sessionPrice(formatCentsForInput(appointment.priceCents)));
      setPhone(appointment.phone ? masks.phoneNumber(appointment.phone) : "");
      setWhatsappCallLink(appointment.whatsappCallLink ?? "");
      setNotes(appointment.notes ?? "");
    } else {
      const h = defaultHour ?? Math.floor(scheduleConfig.workStartMinutes / 60);
      const m = defaultMinute ?? 0;
      setLiveMeetLink(null);
      setSelectedPatientId("none");
      setName("");
      setDateIso(defaultDateIso || formatDateISOKeyUTC3(new Date()));
      setSlotValue(String(h * 60 + m));
      setDurationMinutes(scheduleConfig.slotDurationMinutes);
      setIsPaid(false);
      setPriceInput("");
      setPhone("");
      setWhatsappCallLink(whatsappVideoSettings?.enabled && whatsappVideoSettings.defaultCallLink ? whatsappVideoSettings.defaultCallLink : "");
      setNotes("");
    }
  }, [open, appointment, defaultDateIso, defaultHour, defaultMinute, scheduleConfig, whatsappVideoSettings]);

  const handleConvertToPatient = async () => {
    if (!appointment) return;
    setConvertingPatient(true);
    try {
      const res = await convertAppointmentToPatientAction(appointment.id);
      if (!res.success || !res.data) {
        toast.error(res.message);
        return;
      }
      setSelectedPatientId(res.data.id);
      toast.success(res.message);
      router.refresh();
    } catch (error) {
      toast.error(getFriendlyErrorMessage(error, "Não foi possível converter o paciente agora."));
    } finally {
      setConvertingPatient(false);
    }
  };

  const handleSelectPatient = (patientId: string) => {
    setSelectedPatientId(patientId);
    setUsePackageCredit(false);
    if (patientId === "none") return;
    const found = patients.find((p) => p.id === patientId);
    if (!found) return;
    setName(found.name);
    if (found.phone) setPhone(masks.phoneNumber(found.phone));
    if (typeof found.defaultPriceCents === "number") {
      setPriceInput(masks.sessionPrice(formatCentsForInput(found.defaultPriceCents)));
    }
    if (found.packageCredits > 0) {
      setUsePackageCredit(true);
      setIsPaid(true);
    }
  };

  const formattedPreview = React.useMemo(() => {
    return isoDateToDDMMYY(dateIso) ?? "Data inválida";
  }, [dateIso]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFieldErrors({});
    setFormError(null);

    if (!isValidFullName(name)) {
      setFieldErrors({
        name: ["Informe nome e sobrenome válidos (apenas letras, sem repetições ou símbolos)."],
      });
      return;
    }

    if (phone.trim().length > 0 && !isValidPhoneBR(phone)) {
      setFieldErrors({
        phone: ["Informe um WhatsApp válido com DDD (ex: (00) 90000-0000)."],
      });
      return;
    }

    const dateFormatted = isoDateToDDMMYY(dateIso);
    if (!dateFormatted) {
      setFieldErrors({
        dateFormatted: ["Selecione uma data válida no formato DD/MM/YY."],
      });
      return;
    }

    const parsedPrice = parseBRLInputToCents(priceInput);
    if (!parsedPrice.valid) {
      setFieldErrors({
        priceCents: ["Informe um valor válido em reais (ex: 200,00)."],
      });
      return;
    }

    if (whatsappCallLink.trim().length > 0 && !isValidWhatsAppCallLink(whatsappCallLink)) {
      setFieldErrors({
        whatsappCallLink: ["Informe um link válido do WhatsApp (ex: https://call.whatsapp.com/video/...)."],
      });
      return;
    }

    const totalMin = Number(slotValue);
    const hour = Math.floor(totalMin / 60);
    const minute = totalMin % 60;
    const patientId = selectedPatientId !== "none" ? selectedPatientId : null;

    setIsSubmitting(true);
    try {
      if (!isEditing && isRecurring) {
        const count = Number.parseInt(occurrences, 10) || 4;
        const res = await createAppointmentSeriesAction({
          name,
          dateFormatted,
          hour,
          minute,
          durationMinutes,
          isPaid,
          priceCents: parsedPrice.cents,
          phone: phone.trim() || null,
          notes: notes.trim() || null,
          patientId,
          whatsappCallLink: whatsappCallLink.trim() || null,
          recurrence: {
            frequency,
            occurrences: count,
          },
        });

        if (!res.success || !res.data) {
          setFieldErrors(res.fieldErrors ?? {});
          setFormError(res.message);
          toast.error(res.message);
          return;
        }

        toast.success(res.message);
        onSeriesSaved?.(res.data);
        onOpenChange(false);
        return;
      }

      const payload = {
        name,
        dateFormatted,
        hour,
        minute,
        durationMinutes,
        isPaid: usePackageCredit ? true : isPaid,
        priceCents: parsedPrice.cents,
        phone: phone.trim() || null,
        notes: notes.trim() || null,
        patientId,
        whatsappCallLink: whatsappCallLink.trim() || null,
        usePackageCredit: !isEditing && usePackageCredit,
      };

      const res = isEditing && appointment ? await updateAppointmentAction(appointment.id, payload) : await createAppointmentAction(payload);

      if (!res.success || !res.data) {
        setFieldErrors(res.fieldErrors ?? {});
        setFormError(res.message);
        toast.error(res.message);
        return;
      }

      toast.success(res.message);
      onSaved(res.data, !isEditing, !isEditing && usePackageCredit ? patientId : null);
      onOpenChange(false);
    } catch (error) {
      const msg = getFriendlyErrorMessage(error, "Não foi possível salvar o agendamento agora. Tente novamente em instantes.");
      setFormError(msg);
      toast.error(msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleGenerateMeetLink = async () => {
    if (!appointment) return;
    setIsGeneratingMeet(true);
    try {
      const res = await generateAppointmentMeetLinkAction(appointment.id);
      if (!res.success || !res.data) {
        toast.error(res.message);
        return;
      }
      setLiveMeetLink(res.data.meetLink);
      onSaved(res.data, false, null);
      toast.success(res.message);
    } catch (error) {
      toast.error(getFriendlyErrorMessage(error, "Não foi possível gerar o link do Google Meet agora."));
    } finally {
      setIsGeneratingMeet(false);
    }
  };

  const handleDelete = async (scope: "single" | "future" = "single") => {
    if (!appointment) return;
    setFormError(null);
    setIsDeleting(true);
    try {
      const res = await deleteAppointmentAction(appointment.id, scope);
      if (!res.success) {
        setFormError(res.message);
        toast.error(res.message);
        return;
      }
      toast.success(res.message);
      const ids = res.data?.deletedIds ?? [appointment.id];
      if (ids.length > 1 && onDeletedMany) {
        onDeletedMany(ids);
      } else {
        onDeleted(appointment.id);
      }
      onOpenChange(false);
    } catch (error) {
      const msg = getFriendlyErrorMessage(error, "Não foi possível excluir o agendamento agora. Tente novamente em instantes.");
      setFormError(msg);
      toast.error(msg);
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
    >
      <DialogContent className="sm:max-w-125 max-h-[92vh] grid-cols-[minmax(0,1fr)] overflow-x-hidden overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="text-xl font-extrabold">{isEditing ? "Editar agendamento" : "Agendar novo paciente"}</DialogTitle>
          <DialogDescription>
            {isEditing
              ? `Altere a data, horário ou pagamento de ${appointment?.name}.`
              : "Preencha os dados ou selecione um paciente cadastrado para preenchimento automático."}
          </DialogDescription>
        </DialogHeader>

        {isEditing &&
          appointment &&
          (() => {
            const activeMeetLink = liveMeetLink ?? appointment.meetLink;
            const effectiveCallLink =
              normalizeWhatsAppCallLink(whatsappCallLink) ??
              normalizeWhatsAppCallLink(appointment.whatsappCallLink) ??
              (whatsappVideoSettings?.enabled ? normalizeWhatsAppCallLink(whatsappVideoSettings.defaultCallLink) : null);
            const effectivePhoneRaw = phone.trim() || appointment.phone || "";
            const hasValidPhone = Boolean(normalizeBrazilWhatsAppPhone(effectivePhoneRaw));
            const patientDisplayName = name.trim() || appointment.name;
            const firstName = patientDisplayName.split(/\s+/)[0] || appointment.name;
            const directMessage = whatsappNeutralCopy
              ? `Olá ${firstName}, tudo bem? Já estou disponível para nossa chamada de vídeo.`
              : `Olá ${firstName}, tudo bem? Já estou pronto(a) para iniciarmos nossa sessão por chamada de vídeo no WhatsApp!`;
            const whatsappLaunchHref = effectiveCallLink ?? buildWhatsAppUrl(effectivePhoneRaw || null, directMessage);

            return (
              <div className="space-y-2.5">
                <TelehealthBannerCard
                  tone="purple"
                  icon={<Video className="h-4 w-4 text-[#005EFF]" />}
                  title="Sala de teleatendimento Google Meet"
                  subtitle={
                    activeMeetLink
                      ? activeMeetLink
                      : googleCalendarConnected
                        ? "Gere a sala desta consulta no Google Meet em 1 clique"
                        : "Abra uma sala instantânea ou conecte o Google Calendar"
                  }
                  meta={
                    activeMeetLink && googleCalendarEmail ? (
                      <p className="mt-0.5 truncate text-[10px] leading-3.5 font-semibold text-[#005EFF]/80">
                        Organizador: <span className="font-normal text-[#51607A]">{googleCalendarEmail}</span>
                      </p>
                    ) : null
                  }
                  actions={
                    activeMeetLink ? (
                      <>
                        <Button
                          asChild
                          size="sm"
                          variant="outline"
                          className="h-8 shrink-0 gap-1 border-[#005EFF]/25 bg-white px-2.5 text-xs text-[#005EFF] hover:bg-[#EBF3FF]"
                        >
                          <a
                            href={buildGoogleMeetInviteUrl({
                              meetLink: activeMeetLink,
                              phone: effectivePhoneRaw || null,
                              patientName: patientDisplayName,
                              date: appointment.date,
                              neutralCopy: whatsappNeutralCopy,
                            })}
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            <MessageCircle className="h-3.5 w-3.5" />
                            Enviar link
                          </a>
                        </Button>
                        <Button
                          asChild
                          size="sm"
                          className="h-8 shrink-0 gap-1 bg-[#005EFF] px-2.5 text-xs font-semibold text-white hover:bg-[#004AD4]"
                        >
                          <a
                            href={buildGoogleMeetHostUrl(activeMeetLink, googleCalendarEmail)}
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            <ExternalLink className="h-3.5 w-3.5" />
                            Entrar
                          </a>
                        </Button>
                      </>
                    ) : (
                      <>
                        {googleCalendarConnected && (
                          <Button
                            type="button"
                            size="sm"
                            disabled={isGeneratingMeet}
                            onClick={handleGenerateMeetLink}
                            className="h-8 shrink-0 gap-1.5 bg-[#005EFF] px-2.5 text-xs font-semibold text-white hover:bg-[#004AD4]"
                          >
                            {isGeneratingMeet ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Video className="h-3.5 w-3.5" />}
                            Gerar sala Meet
                          </Button>
                        )}
                        <Button
                          asChild
                          size="sm"
                          variant="outline"
                          className="h-8 shrink-0 gap-1 border-[#005EFF]/25 bg-white px-2.5 text-xs text-[#005EFF] hover:bg-[#EBF3FF]"
                        >
                          <a
                            href={buildGoogleMeetHostUrl("https://meet.google.com/new", googleCalendarEmail)}
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            <ExternalLink className="h-3.5 w-3.5" />
                            Abrir Meet
                          </a>
                        </Button>
                      </>
                    )
                  }
                />

                <TelehealthBannerCard
                  tone="green"
                  icon={<PhoneCall className="h-4 w-4 text-green-600" />}
                  title="Chamada de vídeo WhatsApp"
                  subtitle={
                    effectiveCallLink
                      ? effectiveCallLink
                      : hasValidPhone
                        ? `WhatsApp: ${masks.phoneNumber(effectivePhoneRaw)}`
                        : "Abre o WhatsApp para iniciar a chamada de vídeo"
                  }
                  actions={
                    <>
                      {effectiveCallLink && (
                        <Button
                          asChild
                          size="sm"
                          variant="outline"
                          className="h-8 shrink-0 gap-1 border-green-200 bg-white px-2.5 text-xs text-green-700 hover:bg-green-50"
                        >
                          <a
                            href={buildWhatsAppCallInviteUrl({
                              whatsappCallLink: effectiveCallLink,
                              phone: effectivePhoneRaw || null,
                              patientName: patientDisplayName,
                              date: appointment.date,
                              neutralCopy: whatsappNeutralCopy,
                            })}
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            <MessageCircle className="h-3.5 w-3.5" />
                            Enviar link
                          </a>
                        </Button>
                      )}
                      <Button
                        asChild
                        size="sm"
                        className="h-8 shrink-0 gap-1 bg-green-600 px-2.5 text-xs font-semibold text-white hover:bg-green-700"
                      >
                        <a
                          href={whatsappLaunchHref}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                          {effectiveCallLink ? "Entrar" : "Iniciar"}
                        </a>
                      </Button>
                    </>
                  }
                />
              </div>
            );
          })()}

        {isEditing && appointment && !appointment.patientId && selectedPatientId === "none" && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#0D9488]/30 bg-[#ECFDFB]/70 px-3.5 py-2.5">
            <div className="flex items-center gap-2 text-xs text-[#0F1D3A]">
              <Users className="h-4 w-4 shrink-0 text-[#0D9488]" />
              <span>Este paciente ainda não está em <strong>Pacientes Cadastrados</strong>.</span>
            </div>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={convertingPatient}
              onClick={handleConvertToPatient}
              className="h-8 gap-1.5 border-[#0D9488]/40 bg-white text-xs font-semibold text-[#0F766E] hover:bg-[#ECFDFB]"
            >
              {convertingPatient ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Users className="h-3.5 w-3.5" />}
              Converter em paciente
            </Button>
          </div>
        )}

        {isEditing && appointment && appointment.patientId && isPro && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#005EFF]/20 bg-[#F5F8FD] px-3.5 py-2.5">
            <div className="flex items-center gap-2 text-xs text-[#0F1D3A]">
              <FileText className="h-4 w-4 shrink-0 text-[#005EFF]" />
              <span>Emitir Declaração, Atestado, Encaminhamento ou Laudo Psicológico para esta sessão</span>
            </div>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setDocDialogOpen(true)}
              className="h-8 gap-1.5 border-[#005EFF]/30 bg-white text-xs font-semibold text-[#005EFF] hover:bg-[#EBF3FF]"
            >
              <FileText className="h-3.5 w-3.5" />
              Emitir Documento
            </Button>
          </div>
        )}

        <form
          onSubmit={handleSubmit}
          className="space-y-4 pt-1"
        >
          {/* Patient Profile Picker (Auto-fill) */}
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
                value={selectedPatientId}
                onValueChange={handleSelectPatient}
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
                value={name}
                onChange={(e) => {
                  const masked = masks.name(e.target.value);
                  setName(masked);
                  if (fieldErrors.name && isValidFullName(masked)) {
                    setFieldErrors((prev) => ({ ...prev, name: undefined }));
                  }
                }}
                onBlur={() => {
                  if (name.trim().length > 0 && !isValidFullName(name)) {
                    setFieldErrors((prev) => ({
                      ...prev,
                      name: ["Informe nome e sobrenome válidos (apenas letras, sem repetições ou símbolos)."],
                    }));
                  }
                }}
                aria-invalid={Boolean(fieldErrors.name?.[0])}
                className="discreet-blur pl-9"
                maxLength={120}
                autoFocus={!patients.length}
                required
              />
            </div>
            {fieldErrors.name?.[0] && <p className="text-xs font-medium text-[#C62828]">{fieldErrors.name[0]}</p>}
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="space-y-1.5 sm:col-span-1">
              <Label htmlFor="appt-date">Data</Label>
              <CalendarDatePicker
                id="appt-date"
                value={dateIso}
                onChange={setDateIso}
                ariaInvalid={Boolean(fieldErrors.dateFormatted?.[0])}
              />
              <p className="text-[11px] font-semibold text-[#005EFF] truncate">{formattedPreview}</p>
              {fieldErrors.dateFormatted?.[0] && <p className="text-xs font-medium text-[#C62828]">{fieldErrors.dateFormatted[0]}</p>}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="appt-hour">Horário</Label>
              <Select
                value={slotValue}
                onValueChange={setSlotValue}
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
                  {slotOptions.map((s) => (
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
              {fieldErrors.hour?.[0] && <p className="text-xs font-medium text-[#C62828]">{fieldErrors.hour[0]}</p>}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="appt-duration">Duração</Label>
              <Select
                value={String(durationMinutes)}
                onValueChange={(v) => setDurationMinutes(Number(v))}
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
                  value={phone}
                  onChange={(e) => setPhone(masks.phoneNumber(e.target.value))}
                  className="discreet-blur pl-9 tabular-nums"
                  maxLength={15}
                />
              </div>
              {fieldErrors.phone?.[0] && <p className="text-xs font-medium text-[#C62828]">{fieldErrors.phone[0]}</p>}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="appt-price">Valor da sessão (opcional)</Label>
              <div className="relative">
                <span className="pointer-events-none absolute left-3 top-2.5 text-xs font-bold text-[#282828]/50">R$</span>
                <Input
                  id="appt-price"
                  inputMode="numeric"
                  placeholder="200,00"
                  value={priceInput}
                  onChange={(e) => setPriceInput(masks.sessionPrice(e.target.value))}
                  className="discreet-blur pl-9 tabular-nums"
                  maxLength={14}
                />
              </div>
              {fieldErrors.priceCents?.[0] && <p className="text-xs font-medium text-[#C62828]">{fieldErrors.priceCents[0]}</p>}
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="appt-notes">Observações (opcional)</Label>
            <Input
              id="appt-notes"
              placeholder="Ex: Primeira consulta, retorno, plano particular"
              value={notes}
              onChange={(e) => setNotes(masks.appointmentNotes(e.target.value))}
              maxLength={300}
              className="discreet-blur"
            />
          </div>

          {/* Package Credit Switch (when selected patient has credits) */}
          {!isEditing && !isRecurring && selectedPatient && selectedPatient.packageCredits > 0 && (
            <div className="flex items-center justify-between rounded-xl border border-[#005EFF]/25 bg-[#005EFF]/5 px-4 py-3">
              <div className="flex items-start gap-2.5">
                <Package className="mt-0.5 h-4 w-4 shrink-0 text-[#005EFF]" />
                <div>
                  <p className="text-sm font-semibold text-[#282828]">Usar 1 crédito do pacote ({selectedPatient.packageCredits} disponíveis)</p>
                  <p className="text-xs text-[#282828]/60">Desconta 1 sessão do pacote e agenda automaticamente como paga.</p>
                </div>
              </div>
              <Switch
                checked={usePackageCredit}
                onCheckedChange={(checked) => {
                  setUsePackageCredit(checked);
                  if (checked) setIsPaid(true);
                }}
                aria-label="Usar crédito do pacote"
              />
            </div>
          )}

          {/* Optional WhatsApp Video Call Link (hidden when editing and link is already shown in the top banner) */}
          {(!isEditing || !savedWhatsAppCallLink) && (
            <div className="space-y-1.5">
              <Label htmlFor="appt-wa-call-link">Link de chamada de vídeo WhatsApp (opcional)</Label>
              <div className="relative">
                <PhoneCall className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-green-600" />
                <Input
                  id="appt-wa-call-link"
                  type="url"
                  value={whatsappCallLink}
                  onChange={(e) => setWhatsappCallLink(e.target.value)}
                  placeholder="https://call.whatsapp.com/video/..."
                  maxLength={240}
                  className="pl-9 text-xs"
                />
              </div>
              {fieldErrors.whatsappCallLink?.[0] && <p className="text-xs font-medium text-[#C62828]">{fieldErrors.whatsappCallLink[0]}</p>}
            </div>
          )}

          {/* Pro Recurring Series Toggle */}
          {!isEditing && (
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
                    checked={isRecurring}
                    onCheckedChange={(checked) => {
                      setIsRecurring(checked);
                      if (checked) setUsePackageCredit(false);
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

              {isPro && isRecurring && (
                <div className="grid grid-cols-2 gap-3 border-t border-[#E5E5E5] pt-3">
                  <div className="space-y-1">
                    <Label
                      htmlFor="rec-freq"
                      className="text-xs"
                    >
                      Frequência
                    </Label>
                    <Select
                      value={frequency}
                      onValueChange={(v) => setFrequency(v as RecurrenceFrequency)}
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
                      value={occurrences}
                      onChange={(e) => setOccurrences(masks.recurrenceCount(e.target.value))}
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
              checked={usePackageCredit ? true : isPaid}
              disabled={usePackageCredit}
              onCheckedChange={setIsPaid}
              aria-label="Pagamento já realizado"
            />
          </div>

          {formError && (
            <div
              role="alert"
              className="rounded-xl border border-[#C62828]/25 bg-[#C62828]/6 px-3.5 py-2.5 text-xs font-medium text-[#C62828]"
            >
              {formError}
            </div>
          )}

          <DialogFooter className="flex-col-reverse gap-2 pt-2 sm:flex-row sm:items-center sm:justify-between">
            {isEditing && appointment ? (
              <AlertDialog>
                <AlertDialogTrigger asChild>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={isDeleting || isSubmitting}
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
                      <AlertDialogAction onClick={() => handleDelete("future")}>
                        {isDeleting ? "Excluindo..." : "Esta e próximas da série"}
                      </AlertDialogAction>
                    )}
                    <AlertDialogAction onClick={() => handleDelete("single")}>
                      {isDeleting ? "Excluindo..." : appointment.seriesId ? "Apenas esta" : "Sim, excluir"}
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
                disabled={isSubmitting}
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                disabled={isSubmitting}
              >
                {isSubmitting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Salvando...
                  </>
                ) : isEditing ? (
                  "Salvar alterações"
                ) : isRecurring ? (
                  `Criar série (${occurrences}x)`
                ) : (
                  "Confirmar agendamento"
                )}
              </Button>
            </div>
          </DialogFooter>
        </form>
      </DialogContent>

      {isEditing &&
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
                open={docDialogOpen}
                onOpenChange={setDocDialogOpen}
                patientId={appointment.patientId}
                patientName={linkedPatient?.name || appointment.name}
                appointmentId={appointment.id}
                defaultSessionDateIso={formatDateISOKeyUTC3(startDate)}
                defaultStartTime={startHHMM}
                defaultEndTime={endHHMM}
                onCreated={(doc, shareUrl, waCloud) => {
                  setCreatedDoc(doc);
                  setCreatedDocShareUrl(shareUrl);
                  setCreatedDocWaCloud(waCloud);
                  setSendDialogOpen(true);
                }}
              />

              <DocumentSendDialog
                open={sendDialogOpen}
                onOpenChange={setSendDialogOpen}
                document={createdDoc}
                initialShareUrl={createdDocShareUrl}
                patientName={linkedPatient?.name || appointment.name}
                patientPhone={linkedPatient?.phone || appointment.phone}
                patientEmail={linkedPatient?.email || null}
                patientHasCpf={Boolean(linkedPatient?.cpf && linkedPatient.cpf.replace(/\D/g, "").length === 11)}
                whatsappCloudConfigured={createdDocWaCloud}
              />
            </>
          );
        })()}
    </Dialog>
  );
}
