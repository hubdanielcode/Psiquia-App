import { z } from "zod";

import { parseDDMMYYToUTC3Date } from "@/shared/datetime/date-utils";

import { MAX_APPOINTMENT_PRICE_CENTS, normalizeBrazilWhatsAppPhone } from "@/modules/assistant/domain/assistant-utils";

import { cleanCPF, isValidCPF } from "@/modules/clinical/domain/clinic-utils";

import { normalizeBookingSlug } from "@/modules/booking/domain/booking-utils";

import { REGEX, isValidProfessionalRegistry, isValidSpecialtyTitle } from "@/shared/validation/masks-and-regex";



export const bookingAndFiscalProfileSchema = z
  .object({
    bookingEnabled: z.boolean().optional().default(false),
    bookingSlug: z.string().trim().max(60).optional().nullable(),
    clinicName: z
      .string()
      .trim()
      .max(120)
      .regex(REGEX.NO_EMOJI, "O nome da clínica não pode conter emojis.")
      .optional()
      .nullable(),
    professionalTitle: z.string().trim().max(100).optional().nullable(),
    professionalRegistry: z.string().trim().max(60).optional().nullable(),
    professionalCpf: z.string().trim().max(20).optional().nullable(),
    defaultBookingPriceCents: z.number().int().min(0).max(MAX_APPOINTMENT_PRICE_CENTS).optional().nullable(),
    bookingDescription: z
      .string()
      .trim()
      .max(400)
      .regex(REGEX.NO_EMOJI, "A descrição não pode conter emojis.")
      .optional()
      .nullable(),
  })
  .superRefine((data, ctx) => {
    if (data.bookingSlug && data.bookingSlug.length > 0) {
      if (!normalizeBookingSlug(data.bookingSlug)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["bookingSlug"],
          message: "Link inválido. Use de 3 a 50 letras/números (ex: dra-camila-silva).",
        });
      }
    }
    if (data.bookingEnabled && (!data.bookingSlug || !normalizeBookingSlug(data.bookingSlug))) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["bookingSlug"],
        message: "Defina um link personalizado antes de ativar o agendamento online.",
      });
    }
    if (data.professionalTitle && data.professionalTitle.length > 0 && !isValidSpecialtyTitle(data.professionalTitle)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["professionalTitle"],
        message: "Especialidade inválida (use apenas letras, sem números ou símbolos).",
      });
    }
    if (data.professionalRegistry && data.professionalRegistry.length > 0 && !isValidProfessionalRegistry(data.professionalRegistry)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["professionalRegistry"],
        message: "Registro CRP inválido (ex.: CRP 06/123456).",
      });
    }
    if (data.professionalCpf && data.professionalCpf.length > 0 && !isValidCPF(data.professionalCpf)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["professionalCpf"],
        message: "CPF do profissional inválido. Confira os 11 dígitos.",
      });
    }
  })
  .transform((data) => ({
    bookingEnabled: data.bookingEnabled,
    bookingSlug: data.bookingSlug && data.bookingSlug.length > 0 ? normalizeBookingSlug(data.bookingSlug) : null,
    clinicName: data.clinicName && data.clinicName.length > 0 ? data.clinicName : null,
    professionalTitle: data.professionalTitle && data.professionalTitle.length > 0 ? data.professionalTitle : null,
    professionalRegistry: data.professionalRegistry && data.professionalRegistry.length > 0 ? data.professionalRegistry : null,
    professionalCpf: data.professionalCpf && data.professionalCpf.length > 0 ? cleanCPF(data.professionalCpf) : null,
    defaultBookingPriceCents: typeof data.defaultBookingPriceCents === "number" ? data.defaultBookingPriceCents : null,
    bookingDescription: data.bookingDescription && data.bookingDescription.length > 0 ? data.bookingDescription : null,
  }));



export const publicBookingRequestSchema = z
  .object({
    slug: z.string().trim().min(3).max(60),
    name: z
      .string({ required_error: "Informe seu nome completo." })
      .trim()
      .min(3, "Informe seu nome e sobrenome.")
      .max(120, "Nome muito longo.")
      .regex(REGEX.FULL_NAME, "Informe nome e sobrenome válidos (apenas letras, sem títulos, repetições ou símbolos)."),
    phone: z.string({ required_error: "Informe seu WhatsApp com DDD." }).trim().min(8, "Informe seu WhatsApp com DDD.").max(30),
    cpf: z.string({ required_error: "Informe seu CPF." }).trim().min(1, "Informe seu CPF.").max(20),
    dateFormatted: z
      .string()
      .trim()
      .regex(REGEX.DATE_DD_MM_YY, "Data inválida."),
    hour: z.coerce.number().int().min(6).max(22),
    minute: z.coerce.number().int().min(0).max(59).optional().default(0),
    notes: z
      .string()
      .trim()
      .max(300)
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
    if (!isValidCPF(data.cpf)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["cpf"],
        message: "CPF inválido. Confira os 11 dígitos.",
      });
    }
    const parsed = parseDDMMYYToUTC3Date(data.dateFormatted, data.hour, data.minute);
    if (!parsed || Number.isNaN(parsed.getTime())) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["dateFormatted"],
        message: "Data ou horário inválido.",
      });
    }
  })
  .transform((data) => ({
    slug: normalizeBookingSlug(data.slug) ?? data.slug.toLowerCase(),
    name: data.name,
    phone: data.phone,
    cpf: data.cpf && data.cpf.length > 0 ? cleanCPF(data.cpf) : null,
    date: parseDDMMYYToUTC3Date(data.dateFormatted, data.hour, data.minute)!,
    dateFormatted: data.dateFormatted,
    hour: data.hour,
    minute: data.minute,
    notes: data.notes && data.notes.length > 0 ? data.notes : null,
  }));
