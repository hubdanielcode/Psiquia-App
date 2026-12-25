import { z } from "zod";

import { formatDateDDMMYY, parseDDMMYYToUTC3Date } from "@/shared/datetime/date-utils";

import { MAX_APPOINTMENT_PRICE_CENTS, normalizeBrazilWhatsAppPhone } from "@/modules/assistant/domain/assistant-utils";

import { ALLOWED_SLOT_DURATIONS, MAX_RECURRENCE_OCCURRENCES } from "@/modules/clinical/domain/clinic-utils";

import { isValidWhatsAppCallLink, normalizeWhatsAppCallLink } from "@/modules/integrations/domain/whatsapp-video";

import { REGEX } from "@/shared/validation/masks-and-regex";



/**
 * Validates that:
 * 1. Patient name is non-empty.
 * 2. Date is a valid Date formatted as DD/MM/YY in UTC-3.
 * 3. Hour is within working hours 08:00h - 20:00h (1h intervals).
 */
export const appointmentInputSchema = z
  .object({
    name: z
      .string({ required_error: "O nome do paciente é obrigatório." })
      .trim()
      .min(1, "O nome do paciente não pode ficar vazio.")
      .max(120, "O nome deve ter no máximo 120 caracteres.")
      .regex(REGEX.PERSON_NAME, "Informe um nome válido (apenas letras, sem números ou símbolos)."),
    dateFormatted: z
      .string({ required_error: "A data é obrigatória." })
      .trim()
      .regex(REGEX.DATE_DD_MM_YY, "A data deve estar no formato DD/MM/YY (ex: 05/12/26)."),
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
      .max(MAX_APPOINTMENT_PRICE_CENTS, "O valor máximo permitido é R$ 100.000,00.")
      .optional()
      .nullable(),
    phone: z.string().trim().max(30, "O WhatsApp deve ter no máximo 30 caracteres.").optional().nullable(),
    notes: z
      .string()
      .trim()
      .max(300, "As observações devem ter no máximo 300 caracteres.")
      .regex(REGEX.NO_EMOJI, "As observações não podem conter emojis.")
      .optional()
      .nullable(),
  })
  .superRefine((data, ctx) => {
    const parsed = parseDDMMYYToUTC3Date(data.dateFormatted, data.hour);
    if (!parsed || Number.isNaN(parsed.getTime())) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["dateFormatted"],
        message: "Data inválida. Informe uma data real no formato DD/MM/YY.",
      });
    }

    if (data.phone && data.phone.trim().length > 0) {
      if (!normalizeBrazilWhatsAppPhone(data.phone)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["phone"],
          message: "Informe um WhatsApp válido com DDD (ex: (00) 90000-0000).",
        });
      }
    }
  })
  .transform((data) => {
    const parsedDate = parseDDMMYYToUTC3Date(data.dateFormatted, data.hour)!;
    return {
      name: data.name,
      date: parsedDate,
      dateFormatted: formatDateDDMMYY(parsedDate),
      hour: data.hour,
      isPaid: data.isPaid,
      priceCents: typeof data.priceCents === "number" ? data.priceCents : null,
      phone: data.phone && data.phone.length > 0 ? data.phone : null,
      notes: data.notes && data.notes.length > 0 ? data.notes : null,
    };
  });



export type AppointmentInput = z.input<typeof appointmentInputSchema>;


export type ValidatedAppointment = z.output<typeof appointmentInputSchema>;



/**
 * Flexible appointment schema supporting custom working hours (06:00h–22:00h),
 * custom durations (30/45/50/60 min), patient profile linking, package credits,
 * and Pro recurring series (WEEKLY / BIWEEKLY / MONTHLY).
 */
export const flexibleAppointmentInputSchema = z
  .object({
    name: z
      .string({ required_error: "O nome do paciente é obrigatório." })
      .trim()
      .min(3, "Informe nome e sobrenome do paciente.")
      .max(120, "O nome deve ter no máximo 120 caracteres.")
      .regex(REGEX.FULL_NAME, "Informe nome e sobrenome válidos (apenas letras, sem títulos, repetições ou símbolos)."),
    dateFormatted: z
      .string({ required_error: "A data é obrigatória." })
      .trim()
      .regex(REGEX.DATE_DD_MM_YY, "A data deve estar no formato DD/MM/YY (ex: 05/12/26)."),
    hour: z.coerce
      .number({ invalid_type_error: "Selecione um horário válido." })
      .int("A hora deve ser um número inteiro.")
      .min(6, "O horário de atendimento começa a partir das 06:00h.")
      .max(22, "O horário de atendimento vai até às 22:00h."),
    minute: z.coerce
      .number({ invalid_type_error: "Selecione minutos válidos." })
      .int("Os minutos devem ser inteiros.")
      .min(0, "Minuto inválido.")
      .max(59, "Minuto inválido.")
      .optional()
      .default(0),
    durationMinutes: z.coerce
      .number()
      .int()
      .refine((v) => (ALLOWED_SLOT_DURATIONS as readonly number[]).includes(v), "A duração da sessão deve ser de 30, 45, 50 ou 60 minutos.")
      .optional()
      .default(60),
    isPaid: z.boolean().optional().default(false),
    priceCents: z
      .number({ invalid_type_error: "Informe um valor em reais válido." })
      .int("O valor deve ser informado em centavos inteiros.")
      .min(0, "O valor não pode ser negativo.")
      .max(MAX_APPOINTMENT_PRICE_CENTS, "O valor máximo permitido é R$ 100.000,00.")
      .optional()
      .nullable(),
    phone: z.string().trim().max(30, "O WhatsApp deve ter no máximo 30 caracteres.").optional().nullable(),
    notes: z
      .string()
      .trim()
      .max(300, "As observações devem ter no máximo 300 caracteres.")
      .regex(REGEX.NO_EMOJI, "As observações não podem conter emojis.")
      .optional()
      .nullable(),
    patientId: z.string().uuid("Paciente inválido.").optional().nullable(),
    whatsappCallLink: z
      .string()
      .trim()
      .max(240, "O link de chamada do WhatsApp é muito longo.")
      .optional()
      .nullable(),
    usePackageCredit: z.boolean().optional().default(false),
    recurrence: z
      .object({
        frequency: z.enum(["WEEKLY", "BIWEEKLY", "MONTHLY"]),
        occurrences: z.coerce
          .number()
          .int()
          .min(2, "A série deve ter pelo menos 2 sessões.")
          .max(MAX_RECURRENCE_OCCURRENCES, `A série pode ter no máximo ${MAX_RECURRENCE_OCCURRENCES} sessões.`),
      })
      .optional()
      .nullable(),
  })
  .superRefine((data, ctx) => {
    const parsed = parseDDMMYYToUTC3Date(data.dateFormatted, data.hour, data.minute);
    if (!parsed || Number.isNaN(parsed.getTime())) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["dateFormatted"],
        message: "Data inválida. Informe uma data real no formato DD/MM/YY.",
      });
    }

    if (data.phone && data.phone.trim().length > 0) {
      if (!normalizeBrazilWhatsAppPhone(data.phone)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["phone"],
          message: "Informe um WhatsApp válido com DDD (ex: (00) 90000-0000).",
        });
      }
    }

    if (data.whatsappCallLink && data.whatsappCallLink.trim().length > 0) {
      if (!isValidWhatsAppCallLink(data.whatsappCallLink)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["whatsappCallLink"],
          message:
            "Informe um link válido de chamada do WhatsApp (ex: https://call.whatsapp.com/video/...).",
        });
      }
    }
  })
  .transform((data) => {
    const parsedDate = parseDDMMYYToUTC3Date(data.dateFormatted, data.hour, data.minute)!;
    return {
      name: data.name,
      date: parsedDate,
      dateFormatted: formatDateDDMMYY(parsedDate),
      hour: data.hour,
      minute: data.minute,
      durationMinutes: data.durationMinutes,
      isPaid: data.isPaid,
      priceCents: typeof data.priceCents === "number" ? data.priceCents : null,
      phone: data.phone && data.phone.length > 0 ? data.phone : null,
      notes: data.notes && data.notes.length > 0 ? data.notes : null,
      patientId: data.patientId ?? null,
      whatsappCallLink: normalizeWhatsAppCallLink(data.whatsappCallLink),
      usePackageCredit: data.usePackageCredit,
      recurrence: data.recurrence ?? null,
    };
  });
