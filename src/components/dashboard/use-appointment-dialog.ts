"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { formatDateISOKeyUTC3, formatHourLabel, getUTC3Parts, isoDateToDDMMYY } from "@/shared/datetime/date-utils";
import { formatCentsForInput, parseBRLInputToCents } from "@/modules/assistant/domain/assistant-utils";
import { isValidFullName, isValidPhoneBR } from "@/shared/validation/masks-and-regex";
import { masks } from "@/shared/validation/masks";
import {
  generateScheduleSlots,
  type RecurrenceFrequency,
  type ScheduleConfigDTO,
} from "@/modules/clinical/domain/clinic-utils";
import {
  isValidWhatsAppCallLink,
  normalizeWhatsAppCallLink,
  type WhatsAppVideoSettingsDTO,
} from "@/modules/integrations/domain/whatsapp-video";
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
import { getFriendlyErrorMessage } from "@/shared/errors/friendly-errors";

interface UseAppointmentDialogParams {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  appointment?: AppointmentDTO | null;
  defaultDateIso?: string;
  defaultHour?: number;
  defaultMinute?: number;
  patients: PatientDTO[];
  scheduleConfig: ScheduleConfigDTO;
  whatsappVideoSettings?: WhatsAppVideoSettingsDTO;
  onSaved: (saved: AppointmentDTO, isNew: boolean, usedPackageForPatientId?: string | null) => void;
  onSeriesSaved?: (created: AppointmentDTO[]) => void;
  onDeleted: (deletedId: string) => void;
  onDeletedMany?: (deletedIds: string[]) => void;
}

export function useAppointmentDialog({
  open,
  onOpenChange,
  appointment,
  defaultDateIso,
  defaultHour,
  defaultMinute = 0,
  patients,
  scheduleConfig,
  whatsappVideoSettings,
  onSaved,
  onSeriesSaved,
  onDeleted,
  onDeletedMany,
}: UseAppointmentDialogParams) {
  const router = useRouter();
  const isEditing = Boolean(appointment);
  const [convertingPatient, setConvertingPatient] = React.useState(false);

  const [selectedPatientId, setSelectedPatientId] = React.useState<string>("none");
  const [name, setName] = React.useState("");
  const [dateIso, setDateIso] = React.useState("");
  const [slotValue, setSlotValue] = React.useState("540");
  const [durationMinutes, setDurationMinutes] = React.useState<number>(scheduleConfig.slotDurationMinutes);
  const [isPaid, setIsPaid] = React.useState(false);
  const [usePackageCredit, setUsePackageCredit] = React.useState(false);
  const [priceInput, setPriceInput] = React.useState("");
  const [phone, setPhone] = React.useState("");
  const [whatsappCallLink, setWhatsappCallLink] = React.useState("");
  const [notes, setNotes] = React.useState("");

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

  const formattedPreview = React.useMemo(() => isoDateToDDMMYY(dateIso) ?? "Data inválida", [dateIso]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFieldErrors({});
    setFormError(null);

    if (!isValidFullName(name)) {
      setFieldErrors({ name: ["Informe nome e sobrenome válidos (apenas letras, sem títulos, repetições ou símbolos)."] });
      return;
    }

    if (phone.trim().length > 0 && !isValidPhoneBR(phone)) {
      setFieldErrors({ phone: ["Informe um WhatsApp válido com DDD (ex: (00) 90000-0000)."] });
      return;
    }

    const dateFormatted = isoDateToDDMMYY(dateIso);
    if (!dateFormatted) {
      setFieldErrors({ dateFormatted: ["Selecione uma data válida no formato DD/MM/YY."] });
      return;
    }

    const parsedPrice = parseBRLInputToCents(priceInput);
    if (!parsedPrice.valid) {
      setFieldErrors({ priceCents: ["Informe um valor válido em reais (ex: 200,00)."] });
      return;
    }

    if (whatsappCallLink.trim().length > 0 && !isValidWhatsAppCallLink(whatsappCallLink)) {
      setFieldErrors({ whatsappCallLink: ["Informe um link válido do WhatsApp (ex: https://call.whatsapp.com/video/...)."] });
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
          recurrence: { frequency, occurrences: count },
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

  return {
    isEditing,
    convertingPatient,
    selectedPatientId,
    selectedPatient,
    name,
    setName,
    dateIso,
    setDateIso,
    slotValue,
    setSlotValue,
    durationMinutes,
    setDurationMinutes,
    isPaid,
    setIsPaid,
    usePackageCredit,
    setUsePackageCredit,
    priceInput,
    setPriceInput,
    phone,
    setPhone,
    whatsappCallLink,
    setWhatsappCallLink,
    notes,
    setNotes,
    isRecurring,
    setIsRecurring,
    frequency,
    setFrequency,
    occurrences,
    setOccurrences,
    isSubmitting,
    isDeleting,
    docDialogOpen,
    setDocDialogOpen,
    sendDialogOpen,
    setSendDialogOpen,
    createdDoc,
    setCreatedDoc,
    createdDocShareUrl,
    setCreatedDocShareUrl,
    createdDocWaCloud,
    setCreatedDocWaCloud,
    isGeneratingMeet,
    liveMeetLink,
    fieldErrors,
    setFieldErrors,
    formError,
    slotOptions,
    savedWhatsAppCallLink,
    formattedPreview,
    handleConvertToPatient,
    handleSelectPatient,
    handleSubmit,
    handleGenerateMeetLink,
    handleDelete,
  };
}
