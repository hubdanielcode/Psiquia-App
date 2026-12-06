import { z } from "zod";
import {
  formatDateDDMMMMYYYY,
  parseDDMMMMYYYYToUTC3Date,
} from "./date-utils";
import {
  MAX_APPOINTMENT_PRICE_CENTS,
  normalizeBrazilWhatsAppPhone,
} from "./assistant-utils";

/**
 * Validates that:
 * 1. Patient name is non-empty.
 * 2. Date is a valid Date formatted as DD/MMMM/YYYY in UTC-3.
 * 3. Hour is within working hours 08:00h - 20:00h (1h intervals).
 */
export const appointmentInputSchema = z
  .object({
    name: z
      .string({ required_error: "O nome do paciente é obrigatório." })
      .trim()
      .min(1, "O nome do paciente não pode ficar vazio.")
      .max(120, "O nome deve ter no máximo 120 caracteres."),
    dateFormatted: z
      .string({ required_error: "A data é obrigatória." })
      .trim()
      .regex(
        /^\d{2}\/[A-Za-zÀ-ÿ]+\/\d{4}$/,
        "A data deve estar no formato DD/MMMM/YYYY (ex: 05/Dezembro/2026) em UTC-3."
      ),
    hour: z.coerce
      .number({ invalid_type_error: "Selecione um horário válido." })
      .int("O horário deve ser em intervalos inteiros de 1 hora.")
      .min(8, "O horário de atendimento começa às 08:00h.")
      .max(20, "O horário de atendimento vai até às 20:00h."),
    isPaid: z.boolean().optional().default(false),
    priceCents: z
      .number({ invalid_type_error: "Informe um valor em reais válido." })
      .int("O valor deve ser informado em centavos inteiros.")
      .min(0, "O valor não pode ser negativo.")
      .max(
        MAX_APPOINTMENT_PRICE_CENTS,
        "O valor máximo permitido é R$ 100.000,00."
      )
      .optional()
      .nullable(),
    phone: z
      .string()
      .trim()
      .max(30, "O WhatsApp deve ter no máximo 30 caracteres.")
      .optional()
      .nullable(),
    notes: z
      .string()
      .trim()
      .max(300, "As observações devem ter no máximo 300 caracteres.")
      .optional()
      .nullable(),
  })
  .superRefine((data, ctx) => {
    const parsed = parseDDMMMMYYYYToUTC3Date(data.dateFormatted, data.hour);
    if (!parsed || Number.isNaN(parsed.getTime())) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["dateFormatted"],
        message:
          "Data inválida. Informe uma data real no formato DD/MMMM/YYYY (UTC-3).",
      });
    }

    if (data.phone && data.phone.trim().length > 0) {
      if (!normalizeBrazilWhatsAppPhone(data.phone)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["phone"],
          message:
            "Informe um WhatsApp válido com DDD (ex: (11) 99999-9999).",
        });
      }
    }
  })
  .transform((data) => {
    const parsedDate = parseDDMMMMYYYYToUTC3Date(
      data.dateFormatted,
      data.hour
    )!;
    return {
      name: data.name,
      date: parsedDate,
      dateFormatted: formatDateDDMMMMYYYY(parsedDate),
      hour: data.hour,
      isPaid: data.isPaid,
      priceCents:
        typeof data.priceCents === "number" ? data.priceCents : null,
      phone: data.phone && data.phone.length > 0 ? data.phone : null,
      notes: data.notes && data.notes.length > 0 ? data.notes : null,
    };
  });

export type AppointmentInput = z.input<typeof appointmentInputSchema>;
export type ValidatedAppointment = z.output<typeof appointmentInputSchema>;

export const signInSchema = z.object({
  email: z
    .string()
    .trim()
    .toLowerCase()
    .email("Informe um endereço de e-mail válido."),
  password: z
    .string()
    .min(6, "A senha deve ter pelo menos 6 caracteres."),
});

export const signUpSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(2, "Informe seu nome (mínimo de 2 caracteres).")
      .max(100, "Nome muito longo."),
    email: z
      .string()
      .trim()
      .toLowerCase()
      .email("Informe um endereço de e-mail válido."),
    password: z
      .string()
      .min(6, "A senha deve ter pelo menos 6 caracteres.")
      .max(72, "A senha deve ter no máximo 72 caracteres."),
    confirmPassword: z.string(),
  })
  .refine((data) => data.password === data.confirmPassword, {
    path: ["confirmPassword"],
    message: "As senhas não coincidem.",
  });

export const requestPasswordResetSchema = z.object({
  email: z
    .string()
    .trim()
    .toLowerCase()
    .email("Informe um endereço de e-mail válido."),
});

export const confirmPasswordResetSchema = z
  .object({
    token: z.string().min(10, "Token de recuperação inválido."),
    password: z
      .string()
      .min(6, "A nova senha deve ter pelo menos 6 caracteres.")
      .max(72, "A senha deve ter no máximo 72 caracteres."),
    confirmPassword: z.string(),
  })
  .refine((data) => data.password === data.confirmPassword, {
    path: ["confirmPassword"],
    message: "As senhas não coincidem.",
  });
