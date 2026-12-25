import { z } from "zod";

import { MAX_APPOINTMENT_PRICE_CENTS, normalizeBrazilWhatsAppPhone } from "@/modules/assistant/domain/assistant-utils";

import { cleanCPF, isValidCPF } from "@/modules/clinical/domain/clinic-utils";

import { REGEX, isValidEmail } from "@/shared/validation/masks-and-regex";



export const patientInputSchema = z
  .object({
    name: z
      .string({ required_error: "O nome do paciente é obrigatório." })
      .trim()
      .min(3, "Informe nome e sobrenome do paciente.")
      .max(120, "O nome deve ter no máximo 120 caracteres.")
      .regex(REGEX.FULL_NAME, "Informe nome e sobrenome válidos (apenas letras, sem títulos, repetições ou símbolos)."),
    phone: z
      .string({ required_error: "O WhatsApp do paciente é obrigatório." })
      .trim()
      .min(1, "O WhatsApp do paciente é obrigatório.")
      .max(30, "O WhatsApp deve ter no máximo 30 caracteres."),
    email: z
      .string({ required_error: "O e-mail do paciente é obrigatório." })
      .trim()
      .toLowerCase()
      .min(1, "O e-mail do paciente é obrigatório.")
      .max(120, "E-mail muito longo."),
    cpf: z
      .string({ required_error: "O CPF do paciente é obrigatório." })
      .trim()
      .min(1, "O CPF do paciente é obrigatório.")
      .max(20, "CPF inválido."),
    defaultPriceCents: z
      .number()
      .int()
      .min(0, "O valor padrão não pode ser negativo.")
      .max(MAX_APPOINTMENT_PRICE_CENTS, "O valor máximo permitido é R$ 100.000,00.")
      .optional()
      .nullable(),
    packageCredits: z.coerce.number().int().min(0).max(200).optional().default(0),
    packageTotal: z.coerce.number().int().min(0).max(200).optional().default(0),
    notes: z
      .string()
      .trim()
      .max(500, "As observações devem ter no máximo 500 caracteres.")
      .regex(REGEX.NO_EMOJI, "As observações não podem conter emojis.")
      .optional()
      .nullable(),
  })
  .superRefine((data, ctx) => {
    if (!normalizeBrazilWhatsAppPhone(data.phone)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["phone"],
        message: "Informe um WhatsApp válido com DDD (ex: (00) 90000-0000).",
      });
    }
    if (!isValidEmail(data.email)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["email"],
        message: "Informe um e-mail válido.",
      });
    }
    if (!isValidCPF(data.cpf)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["cpf"],
        message: "CPF inválido. Confira os 11 dígitos.",
      });
    }
  })
  .transform((data) => ({
    name: data.name,
    phone: data.phone,
    email: data.email,
    cpf: cleanCPF(data.cpf),
    defaultPriceCents: typeof data.defaultPriceCents === "number" ? data.defaultPriceCents : null,
    packageCredits: data.packageCredits,
    packageTotal: Math.max(data.packageTotal, data.packageCredits),
    notes: data.notes && data.notes.length > 0 ? data.notes : null,
  }));
