"use client";

import * as React from "react";
import { Calendar, Clock, Loader2, Phone, Trash2, User } from "lucide-react";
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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { WORKING_HOURS, formatDateDDMMMMYYYY, formatDateISOKeyUTC3, formatHourLabel, getUTC3Parts, isoDateToDDMMMMYYYY } from "@/lib/date-utils";
import { formatCentsForInput, parseBRLInputToCents } from "@/lib/assistant-utils";
import { createAppointmentAction, deleteAppointmentAction, updateAppointmentAction, type AppointmentDTO } from "@/actions/appointments";
import { getFriendlyErrorMessage } from "@/lib/friendly-errors";

interface AppointmentDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  appointment?: AppointmentDTO | null;
  defaultDateIso?: string; // YYYY-MM-DD in UTC-3
  defaultHour?: number;
  onSaved: (saved: AppointmentDTO, isNew: boolean) => void;
  onDeleted: (deletedId: string) => void;
}

export function AppointmentDialog({ open, onOpenChange, appointment, defaultDateIso, defaultHour, onSaved, onDeleted }: AppointmentDialogProps) {
  const isEditing = Boolean(appointment);

  const [name, setName] = React.useState("");
  const [dateIso, setDateIso] = React.useState("");
  const [hour, setHour] = React.useState<number>(9);
  const [isPaid, setIsPaid] = React.useState(false);
  const [priceInput, setPriceInput] = React.useState("");
  const [phone, setPhone] = React.useState("");
  const [notes, setNotes] = React.useState("");
  const [isSubmitting, setIsSubmitting] = React.useState(false);
  const [isDeleting, setIsDeleting] = React.useState(false);
  const [fieldErrors, setFieldErrors] = React.useState<Record<string, string[] | undefined>>({});
  const [formError, setFormError] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!open) return;
    setFieldErrors({});
    setFormError(null);

    if (appointment) {
      const apptDate = new Date(appointment.date);
      const parts = getUTC3Parts(apptDate);
      setName(appointment.name);
      setDateIso(formatDateISOKeyUTC3(apptDate));
      setHour(parts.hour >= 8 && parts.hour <= 20 ? parts.hour : 8);
      setIsPaid(appointment.isPaid);
      setPriceInput(formatCentsForInput(appointment.priceCents));
      setPhone(appointment.phone ?? "");
      setNotes(appointment.notes ?? "");
    } else {
      setName("");
      setDateIso(defaultDateIso || formatDateISOKeyUTC3(new Date()));
      setHour(defaultHour ?? 9);
      setIsPaid(false);
      setPriceInput("");
      setPhone("");
      setNotes("");
    }
  }, [open, appointment, defaultDateIso, defaultHour]);

  const formattedPreview = React.useMemo(() => {
    return isoDateToDDMMMMYYYY(dateIso) ?? "Data inválida";
  }, [dateIso]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFieldErrors({});
    setFormError(null);

    const dateFormatted = isoDateToDDMMMMYYYY(dateIso);
    if (!dateFormatted) {
      setFieldErrors({
        dateFormatted: ["Selecione uma data válida no formato DD/MMMM/YYYY."],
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

    setIsSubmitting(true);
    try {
      const payload = {
        name,
        dateFormatted,
        hour,
        isPaid,
        priceCents: parsedPrice.cents,
        phone: phone.trim() || null,
        notes: notes.trim() || null,
      };

      const res = isEditing && appointment ? await updateAppointmentAction(appointment.id, payload) : await createAppointmentAction(payload);

      if (!res.success || !res.data) {
        setFieldErrors(res.fieldErrors ?? {});
        setFormError(res.message);
        toast.error(res.message);
        return;
      }

      toast.success(res.message);
      onSaved(res.data, !isEditing);
      onOpenChange(false);
    } catch (error) {
      const msg = getFriendlyErrorMessage(error, "Não foi possível salvar o agendamento agora. Tente novamente em instantes.");
      setFormError(msg);
      toast.error(msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDelete = async () => {
    if (!appointment) return;
    setFormError(null);
    setIsDeleting(true);
    try {
      const res = await deleteAppointmentAction(appointment.id);
      if (!res.success) {
        setFormError(res.message);
        toast.error(res.message);
        return;
      }
      toast.success(res.message);
      onDeleted(appointment.id);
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
      <DialogContent className="sm:max-w-115">
        <DialogHeader>
          <DialogTitle className="text-xl font-extrabold">{isEditing ? "Editar agendamento" : "Agendar novo paciente"}</DialogTitle>
          <DialogDescription>
            {isEditing
              ? `Altere a data, horário ou pagamento de ${appointment?.name}.`
              : "Preencha os dados abaixo para reservar um horário na sua agenda (UTC-3)."}
          </DialogDescription>
        </DialogHeader>

        <form
          onSubmit={handleSubmit}
          className="space-y-4 pt-1"
        >
          <div className="space-y-1.5">
            <Label htmlFor="patient-name">Nome do paciente</Label>
            <div className="relative">
              <User className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-[#282828]/45" />
              <Input
                id="patient-name"
                placeholder="Ex: Maria Clara Oliveira"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="pl-9"
                autoFocus
                required
              />
            </div>
            {fieldErrors.name?.[0] && <p className="text-xs font-medium text-[#C62828]">{fieldErrors.name[0]}</p>}
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="appt-date">Data (UTC-3)</Label>
              <div className="relative">
                <Calendar className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-[#282828]/45" />
                <Input
                  id="appt-date"
                  type="date"
                  value={dateIso}
                  onChange={(e) => setDateIso(e.target.value)}
                  className="pl-9 tabular-nums"
                  required
                />
              </div>
              <p className="text-[11px] font-semibold text-[#7A00AA]">Formato: {formattedPreview}</p>
              {fieldErrors.dateFormatted?.[0] && <p className="text-xs font-medium text-[#C62828]">{fieldErrors.dateFormatted[0]}</p>}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="appt-hour">Horário (08h – 20h)</Label>
              <Select
                value={String(hour)}
                onValueChange={(val) => setHour(Number(val))}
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
                  {WORKING_HOURS.map((h) => (
                    <SelectItem
                      key={h}
                      value={String(h)}
                      className="tabular-nums"
                    >
                      {formatHourLabel(h)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {fieldErrors.hour?.[0] && <p className="text-xs font-medium text-[#C62828]">{fieldErrors.hour[0]}</p>}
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
                  placeholder="(11) 99999-9999"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="pl-9 tabular-nums"
                  maxLength={30}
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
                  inputMode="decimal"
                  placeholder="200,00"
                  value={priceInput}
                  onChange={(e) => setPriceInput(e.target.value)}
                  className="pl-9 tabular-nums"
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
              onChange={(e) => setNotes(e.target.value)}
              maxLength={300}
            />
          </div>

          <div className="flex items-center justify-between rounded-xl border border-[#E5E5E5] bg-[#E5E5E5]/25 px-4 py-3">
            <div>
              <p className="text-sm font-semibold text-[#282828]">Pagamento já realizado?</p>
              <p className="text-xs text-[#282828]/60">Se pendente, o Assistente Virtual lembrará você de cobrar.</p>
            </div>
            <Switch
              checked={isPaid}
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
                      O agendamento de <strong>{appointment.name}</strong> em <strong>{formatDateDDMMMMYYYY(new Date(appointment.date))}</strong> será
                      removido permanentemente da sua agenda.
                    </AlertDialogDescription>
                  </AlertDialogHeader>
                  <AlertDialogFooter>
                    <AlertDialogCancel>Cancelar</AlertDialogCancel>
                    <AlertDialogAction onClick={handleDelete}>{isDeleting ? "Excluindo..." : "Sim, excluir"}</AlertDialogAction>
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
                ) : (
                  "Confirmar agendamento"
                )}
              </Button>
            </div>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
