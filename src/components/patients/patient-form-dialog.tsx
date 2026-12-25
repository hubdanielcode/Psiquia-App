"use client";

import * as React from "react";
import { Loader2, User } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { createPatientAction, updatePatientAction, type PatientDTO } from "@/actions/patients";
import { formatCentsForInput, parseBRLInputToCents } from "@/modules/assistant/domain/assistant-utils";
import { formatCPF, isValidCPF } from "@/modules/clinical/domain/clinic-utils";
import { isValidEmail, isValidFullName, isValidPhoneBR } from "@/shared/validation/masks-and-regex";
import { masks } from "@/shared/validation/masks";
import { getFriendlyErrorMessage } from "@/shared/errors/friendly-errors";

interface PatientFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  editing: PatientDTO | null;
  onSaved: (patient: PatientDTO, isEdit: boolean) => void;
}

export function PatientFormDialog({ open, onOpenChange, editing, onSaved }: PatientFormDialogProps) {
  const [name, setName] = React.useState("");
  const [phone, setPhone] = React.useState("");
  const [email, setEmail] = React.useState("");
  const [cpf, setCpf] = React.useState("");
  const [priceInput, setPriceInput] = React.useState("");
  const [packageCredits, setPackageCredits] = React.useState("0");
  const [notes, setNotes] = React.useState("");
  const [submitting, setSubmitting] = React.useState(false);
  const [fieldErrors, setFieldErrors] = React.useState<Record<string, string[] | undefined>>({});
  const [formError, setFormError] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!open) return;
    setFieldErrors({});
    setFormError(null);
    if (editing) {
      setName(editing.name);
      setPhone(editing.phone ? masks.phoneNumber(editing.phone) : "");
      setEmail(editing.email ?? "");
      setCpf(editing.cpf ? formatCPF(editing.cpf) : "");
      setPriceInput(masks.sessionPrice(formatCentsForInput(editing.defaultPriceCents)));
      setPackageCredits(String(editing.packageCredits));
      setNotes(editing.notes ?? "");
    } else {
      setName("");
      setPhone("");
      setEmail("");
      setCpf("");
      setPriceInput("");
      setPackageCredits("0");
      setNotes("");
    }
  }, [open, editing]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFieldErrors({});
    setFormError(null);

    const clientErrors: Record<string, string[]> = {};
    if (!isValidFullName(name)) {
      clientErrors.name = ["Informe nome e sobrenome válidos (apenas letras, sem títulos, repetições ou símbolos)."];
    }
    if (!phone.trim()) {
      clientErrors.phone = ["O WhatsApp do paciente é obrigatório."];
    } else if (!isValidPhoneBR(phone)) {
      clientErrors.phone = ["Informe um WhatsApp válido com DDD (ex: (00) 90000-0000)."];
    }
    if (!cpf.trim()) {
      clientErrors.cpf = ["O CPF do paciente é obrigatório."];
    } else if (!isValidCPF(cpf)) {
      clientErrors.cpf = ["CPF inválido. Confira os 11 dígitos."];
    }
    if (!email.trim()) {
      clientErrors.email = ["O e-mail do paciente é obrigatório."];
    } else if (!isValidEmail(email)) {
      clientErrors.email = ["Informe um e-mail válido."];
    }

    const parsedPrice = parseBRLInputToCents(priceInput);
    if (!parsedPrice.valid) {
      clientErrors.defaultPriceCents = ["Informe um valor válido em reais (ex: 200,00)."];
    }

    if (Object.keys(clientErrors).length > 0 || !parsedPrice.valid) {
      setFieldErrors(clientErrors);
      return;
    }

    const creditsNum = Math.max(0, Number.parseInt(packageCredits || "0", 10) || 0);

    setSubmitting(true);
    try {
      const payload = {
        name,
        phone: phone.trim(),
        email: email.trim(),
        cpf: cpf.trim(),
        defaultPriceCents: parsedPrice.cents,
        packageCredits: creditsNum,
        packageTotal: editing ? Math.max(editing.packageTotal, creditsNum) : creditsNum,
        notes: notes.trim() || null,
      };

      const res = editing ? await updatePatientAction(editing.id, payload) : await createPatientAction(payload);

      if (!res.success || !res.data) {
        setFieldErrors(res.fieldErrors ?? {});
        setFormError(res.message);
        toast.error(res.message);
        return;
      }

      toast.success(res.message);
      onSaved(res.data, Boolean(editing));
      onOpenChange(false);
    } catch (error) {
      const msg = getFriendlyErrorMessage(error, "Não foi possível salvar o paciente.");
      setFormError(msg);
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
    >
      <DialogContent className="sm:max-w-125">
        <DialogHeader>
          <DialogTitle className="text-xl font-extrabold">{editing ? "Editar paciente" : "Cadastrar novo paciente"}</DialogTitle>
          <DialogDescription>Os dados abaixo preenchem automaticamente os novos agendamentos deste paciente.</DialogDescription>
        </DialogHeader>

        <form
          onSubmit={handleSubmit}
          className="space-y-4 pt-1"
        >
          <div className="space-y-1.5">
            <Label htmlFor="p-name">Nome completo *</Label>
            <div className="relative">
              <User className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-[#282828]/45" />
              <Input
                id="p-name"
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
                      name: ["Informe nome e sobrenome válidos (apenas letras, sem títulos, repetições ou símbolos)."],
                    }));
                  }
                }}
                aria-invalid={Boolean(fieldErrors.name?.[0])}
                placeholder="Ex: Marina Albuquerque"
                className="discreet-blur pl-9"
                maxLength={120}
                required
              />
            </div>
            {fieldErrors.name?.[0] && <p className="text-xs font-medium text-[#C62828]">{fieldErrors.name[0]}</p>}
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="p-phone">WhatsApp *</Label>
              <Input
                id="p-phone"
                type="tel"
                inputMode="tel"
                value={phone}
                onChange={(e) => {
                  setPhone(masks.phoneNumber(e.target.value));
                  if (fieldErrors.phone) setFieldErrors((prev) => ({ ...prev, phone: undefined }));
                }}
                aria-invalid={Boolean(fieldErrors.phone?.[0])}
                placeholder="(00) 90000-0000"
                maxLength={15}
                className="discreet-blur tabular-nums"
                required
              />
              {fieldErrors.phone?.[0] && <p className="text-xs font-medium text-[#C62828]">{fieldErrors.phone[0]}</p>}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="p-cpf">CPF *</Label>
              <Input
                id="p-cpf"
                inputMode="numeric"
                value={cpf}
                onChange={(e) => {
                  setCpf(masks.cpf(e.target.value));
                  if (fieldErrors.cpf) setFieldErrors((prev) => ({ ...prev, cpf: undefined }));
                }}
                aria-invalid={Boolean(fieldErrors.cpf?.[0])}
                placeholder="000.000.000-00"
                maxLength={14}
                className="discreet-blur tabular-nums"
                required
              />
              {fieldErrors.cpf?.[0] && <p className="text-xs font-medium text-[#C62828]">{fieldErrors.cpf[0]}</p>}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="p-price">Valor padrão da sessão (R$)</Label>
              <div className="relative">
                <span className="pointer-events-none absolute left-3 top-2.5 text-xs font-bold text-[#282828]/50">R$</span>
                <Input
                  id="p-price"
                  inputMode="numeric"
                  value={priceInput}
                  onChange={(e) => setPriceInput(masks.sessionPrice(e.target.value))}
                  placeholder="200,00"
                  maxLength={14}
                  className="discreet-blur pl-9 tabular-nums"
                />
              </div>
              {fieldErrors.defaultPriceCents?.[0] && <p className="text-xs font-medium text-[#C62828]">{fieldErrors.defaultPriceCents[0]}</p>}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="p-credits">Créditos de pacote</Label>
              <Input
                id="p-credits"
                type="number"
                inputMode="numeric"
                min={0}
                max={200}
                value={packageCredits}
                onChange={(e) => setPackageCredits(masks.packageCredits(e.target.value))}
                className="tabular-nums"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="p-email">E-mail *</Label>
            <Input
              id="p-email"
              type="email"
              value={email}
              onChange={(e) => {
                setEmail(masks.email(e.target.value));
                if (fieldErrors.email) setFieldErrors((prev) => ({ ...prev, email: undefined }));
              }}
              aria-invalid={Boolean(fieldErrors.email?.[0])}
              placeholder="paciente@email.com"
              maxLength={120}
              className="discreet-blur"
              required
            />
            {fieldErrors.email?.[0] && <p className="text-xs font-medium text-[#C62828]">{fieldErrors.email[0]}</p>}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="p-notes">Observações gerais (opcional)</Label>
            <Input
              id="p-notes"
              value={notes}
              onChange={(e) => setNotes(masks.patientNotes(e.target.value))}
              placeholder="Ex: Prefere horários à tarde, convênio particular"
              maxLength={500}
              className="discreet-blur"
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

          <DialogFooter className="pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={submitting}
            >
              Cancelar
            </Button>
            <Button
              type="submit"
              disabled={submitting}
            >
              {submitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Salvando...
                </>
              ) : editing ? (
                "Salvar alterações"
              ) : (
                "Cadastrar paciente"
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
