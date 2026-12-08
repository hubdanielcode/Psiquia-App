"use client";

import * as React from "react";
import { Calendar, CheckCircle2, Clock, Loader2, Phone, ShieldCheck, User } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { BrandLogo } from "@/components/layout/brand-logo";
import { formatBRL } from "@/lib/assistant-utils";
import { isValidCPF } from "@/lib/clinic-utils";
import { isValidFullName, isValidPhoneBR } from "@/lib/masks-and-regex";
import { masks } from "@/lib/masks";
import {
  createPublicBookingAction,
  type PublicBookingConfirmationDTO,
  type PublicBookingPageDTO,
} from "@/actions/booking";
import { getFriendlyErrorMessage } from "@/lib/friendly-errors";

import type { AcquisitionSource } from "@/lib/directory-utils";

interface PublicBookingClientProps {
  data: PublicBookingPageDTO;
  acquisitionSource?: AcquisitionSource;
}

export function PublicBookingClient({
  data,
  acquisitionSource = "DIRECT_LINK",
}: PublicBookingClientProps) {
  const [selectedDayIso, setSelectedDayIso] = React.useState<string>(
    data.availableDays[0]?.isoKey ?? ""
  );
  const [selectedSlotMin, setSelectedSlotMin] = React.useState<number | null>(
    data.availableDays[0]?.slots[0]?.totalMinutes ?? null
  );
  const [name, setName] = React.useState("");
  const [phone, setPhone] = React.useState("");
  const [cpf, setCpf] = React.useState("");
  const [notes, setNotes] = React.useState("");
  const [submitting, setSubmitting] = React.useState(false);
  const [fieldErrors, setFieldErrors] = React.useState<Record<string, string[] | undefined>>({});
  const [formError, setFormError] = React.useState<string | null>(null);
  const [confirmation, setConfirmation] =
    React.useState<PublicBookingConfirmationDTO | null>(null);

  const selectedDay = React.useMemo(
    () => data.availableDays.find((d) => d.isoKey === selectedDayIso) ?? null,
    [data.availableDays, selectedDayIso]
  );

  const selectedSlot = React.useMemo(
    () =>
      selectedDay?.slots.find((s) => s.totalMinutes === selectedSlotMin) ?? null,
    [selectedDay, selectedSlotMin]
  );

  const handleSelectDay = (isoKey: string) => {
    setSelectedDayIso(isoKey);
    const day = data.availableDays.find((d) => d.isoKey === isoKey);
    setSelectedSlotMin(day?.slots[0]?.totalMinutes ?? null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedDay || !selectedSlot) {
      toast.error("Escolha uma data e horário disponíveis.");
      return;
    }

    const clientErrors: Record<string, string[]> = {};
    if (!isValidFullName(name)) {
      clientErrors.name = ["Informe nome e sobrenome válidos (apenas letras, sem repetições ou símbolos)."];
    }
    if (!isValidPhoneBR(phone)) {
      clientErrors.phone = ["Informe um WhatsApp válido com DDD (ex: (00) 90000-0000)."];
    }
    if (cpf.trim().length > 0 && !isValidCPF(cpf)) {
      clientErrors.cpf = ["CPF inválido. Confira os 11 dígitos."];
    }
    if (Object.keys(clientErrors).length > 0) {
      setFieldErrors(clientErrors);
      return;
    }

    setFieldErrors({});
    setFormError(null);
    setSubmitting(true);
    try {
      const res = await createPublicBookingAction({
        slug: data.slug,
        name,
        phone,
        cpf: cpf.trim() || null,
        dateFormatted: selectedDay.dateFormatted,
        hour: selectedSlot.hour,
        minute: selectedSlot.minute,
        notes: notes.trim() || null,
        source: acquisitionSource,
      });

      if (!res.success || !res.data) {
        setFieldErrors(res.fieldErrors ?? {});
        setFormError(res.message);
        toast.error(res.message);
        return;
      }

      toast.success(res.message);
      setConfirmation(res.data);
    } catch (error) {
      const msg = getFriendlyErrorMessage(
        error,
        "Não foi possível concluir seu agendamento agora."
      );
      setFormError(msg);
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F6F5FA] text-[#1E1B29]">
      <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
        {/* Professional Header */}
        <div className="rounded-2xl border border-[#E5E5E5] bg-[#FFFFFF] p-6 shadow-xs">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex items-start gap-4">
              {data.avatarUrl && (
                <div className="h-14 w-14 shrink-0 overflow-hidden rounded-2xl border border-[#E4E2EE] bg-[#F3E8FA] shadow-xs">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={data.avatarUrl}
                    alt={`Foto de ${data.displayName}`}
                    className="h-full w-full object-cover"
                  />
                </div>
              )}
              <div>
                <Badge variant="purpleSoft" className="mb-2">
                  Agendamento Online • Horário de Brasília
                </Badge>
                <h1 className="text-2xl font-extrabold tracking-tight text-[#282828]">
                  {data.displayName}
                </h1>
                <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-[#282828]/65">
                  {data.professionalTitle && <span>{data.professionalTitle}</span>}
                  {data.professionalRegistry && (
                    <span className="font-semibold text-[#7A00AA]">
                      {data.professionalRegistry}
                    </span>
                  )}
                </div>
              </div>
            </div>

            <div className="flex flex-col items-end gap-1">
              <Badge variant="secondary" className="gap-1">
                <Clock className="h-3.5 w-3.5 text-[#7A00AA]" />
                {data.slotDurationMinutes} min
              </Badge>
              {typeof data.defaultBookingPriceCents === "number" &&
                data.defaultBookingPriceCents > 0 && (
                  <span className="text-sm font-extrabold text-[#282828] tabular-nums">
                    {formatBRL(data.defaultBookingPriceCents)}
                  </span>
                )}
            </div>
          </div>

          {data.bookingDescription && (
            <p className="mt-4 border-t border-[#E5E5E5] pt-4 text-sm leading-relaxed text-[#282828]/75">
              {data.bookingDescription}
            </p>
          )}
        </div>

        {/* Main Content */}
        {confirmation ? (
          <div className="mt-6 rounded-2xl border-2 border-[#7A00AA]/30 bg-[#7A00AA]/4 p-8 text-center">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#7A00AA] text-[#FFFFFF]">
              <CheckCircle2 className="h-7 w-7" />
            </div>
            <h2 className="mt-4 text-2xl font-extrabold text-[#282828]">
              Horário confirmado!
            </h2>
            <p className="mt-2 text-sm text-[#282828]/75">
              Seu atendimento com <strong>{confirmation.professionalName}</strong> foi reservado com sucesso.
            </p>

            <div className="mx-auto mt-6 max-w-sm rounded-xl border border-[#E5E5E5] bg-[#FFFFFF] p-4 text-left text-sm space-y-1.5">
              <p>
                <span className="text-[#282828]/60">Paciente:</span>{" "}
                <strong>{confirmation.patientName}</strong>
              </p>
              <p>
                <span className="text-[#282828]/60">Data:</span>{" "}
                <strong>{confirmation.dateFormatted}</strong>
              </p>
              <p>
                <span className="text-[#282828]/60">Horário:</span>{" "}
                <strong className="text-[#7A00AA]">
                  {confirmation.hourLabel}
                </strong>{" "}
                • {confirmation.durationMinutes} min
              </p>
            </div>

            <Button
              type="button"
              variant="outline"
              onClick={() => window.location.reload()}
              className="mt-6 rounded-xl"
            >
              Agendar outro horário
            </Button>
          </div>
        ) : data.availableDays.length === 0 ? (
          <div className="mt-6 rounded-2xl border border-[#E5E5E5] bg-[#FFFFFF] p-10 text-center">
            <Calendar className="mx-auto h-10 w-10 text-[#7A00AA]/50" />
            <h2 className="mt-3 text-base font-bold text-[#282828]">
              Sem horários disponíveis nos próximos 14 dias
            </h2>
            <p className="mt-1 text-sm text-[#282828]/60">
              Entre em contato diretamente com {data.displayName} para consultar encaixes.
            </p>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-6 space-y-6">
            {/* Step 1: Date & Time */}
            <div className="rounded-2xl border border-[#E5E5E5] bg-[#FFFFFF] p-6 space-y-5">
              <div>
                <h2 className="text-sm font-extrabold uppercase tracking-wider text-[#7A00AA]">
                  1. Escolha o dia
                </h2>
                <div className="mt-3 flex gap-2 overflow-x-auto pb-2">
                  {data.availableDays.map((day) => {
                    const active = day.isoKey === selectedDayIso;
                    return (
                      <button
                        key={day.isoKey}
                        type="button"
                        onClick={() => handleSelectDay(day.isoKey)}
                        className={`flex min-w-20 shrink-0 flex-col items-center rounded-xl border px-3 py-2.5 transition-colors cursor-pointer ${
                          active
                            ? "border-[#7A00AA] bg-[#7A00AA] text-[#FFFFFF]"
                            : "border-[#E5E5E5] bg-[#FFFFFF] text-[#282828] hover:border-[#7A00AA]/40"
                        }`}
                      >
                        <span className="text-[11px] font-bold uppercase opacity-80">
                          {day.weekdayShort}
                        </span>
                        <span className="mt-0.5 text-lg font-extrabold tabular-nums">
                          {day.dayNumber}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {selectedDay && (
                <div>
                  <h2 className="text-sm font-extrabold uppercase tracking-wider text-[#7A00AA]">
                    2. Escolha o horário ({selectedDay.dateFormatted})
                  </h2>
                  <div className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-5">
                    {selectedDay.slots.map((slot) => {
                      const active = slot.totalMinutes === selectedSlotMin;
                      return (
                        <button
                          key={slot.totalMinutes}
                          type="button"
                          onClick={() => setSelectedSlotMin(slot.totalMinutes)}
                          className={`rounded-xl border px-3 py-2 text-xs font-bold tabular-nums transition-colors cursor-pointer ${
                            active
                              ? "border-[#7A00AA] bg-[#7A00AA] text-[#FFFFFF]"
                              : "border-[#E5E5E5] bg-[#FFFFFF] text-[#282828] hover:border-[#7A00AA]/40 hover:text-[#7A00AA]"
                          }`}
                        >
                          {slot.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            {/* Step 2: Patient Info */}
            <div className="rounded-2xl border border-[#E5E5E5] bg-[#FFFFFF] p-6 space-y-4">
              <h2 className="text-sm font-extrabold uppercase tracking-wider text-[#7A00AA]">
                3. Seus dados
              </h2>

              <div className="space-y-1.5">
                <Label htmlFor="pb-name">Nome completo</Label>
                <div className="relative">
                  <User className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-[#282828]/45" />
                  <Input
                    id="pb-name"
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
                    placeholder="Seu nome completo"
                    className="pl-9"
                    maxLength={120}
                    required
                  />
                </div>
                {fieldErrors.name?.[0] && <p className="text-xs font-medium text-[#C62828]">{fieldErrors.name[0]}</p>}
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="pb-phone">WhatsApp (com DDD)</Label>
                  <div className="relative">
                    <Phone className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-[#282828]/45" />
                    <Input
                      id="pb-phone"
                      type="tel"
                      inputMode="tel"
                      value={phone}
                      onChange={(e) => setPhone(masks.phoneNumber(e.target.value))}
                      placeholder="(00) 90000-0000"
                      maxLength={15}
                      className="pl-9 tabular-nums"
                      required
                    />
                  </div>
                  {fieldErrors.phone?.[0] && <p className="text-xs font-medium text-[#C62828]">{fieldErrors.phone[0]}</p>}
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="pb-cpf">CPF (opcional — para recibo)</Label>
                  <Input
                    id="pb-cpf"
                    inputMode="numeric"
                    value={cpf}
                    onChange={(e) => setCpf(masks.cpf(e.target.value))}
                    placeholder="000.000.000-00"
                    maxLength={14}
                    className="tabular-nums"
                  />
                  {fieldErrors.cpf?.[0] && <p className="text-xs font-medium text-[#C62828]">{fieldErrors.cpf[0]}</p>}
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="pb-notes">Observações (opcional)</Label>
                <Input
                  id="pb-notes"
                  value={notes}
                  onChange={(e) => setNotes(masks.appointmentNotes(e.target.value))}
                  placeholder="Ex: Primeira consulta, prefiro atendimento online"
                  maxLength={300}
                />
              </div>

              {formError && (
                <div role="alert" className="rounded-xl border border-[#C62828]/25 bg-[#C62828]/6 px-3.5 py-2.5 text-xs font-medium text-[#C62828]">
                  {formError}
                </div>
              )}

              <Button
                type="submit"
                size="lg"
                disabled={submitting || !selectedDay || !selectedSlot}
                className="w-full rounded-xl font-bold"
              >
                {submitting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Confirmando horário...
                  </>
                ) : selectedDay && selectedSlot ? (
                  `Confirmar em ${selectedDay.dateFormatted} às ${selectedSlot.label}`
                ) : (
                  "Confirmar Agendamento"
                )}
              </Button>
            </div>
          </form>
        )}

        {/* Footer */}
        <footer className="mt-10 flex flex-col items-center justify-between gap-3 border-t border-[#E5E5E5] pt-6 sm:flex-row">
          <BrandLogo size="sm" />
          <p className="inline-flex items-center gap-1.5 text-xs text-[#282828]/55">
            <ShieldCheck className="h-3.5 w-3.5 text-[#7A00AA]" />
            Agendamento seguro em horário oficial de Brasília
          </p>
        </footer>
      </div>
    </div>
  );
}
