import { z } from "zod";
import { formatDateDDMMYY, parseDDMMYYToUTC3Date } from "./date-utils";
import { MAX_APPOINTMENT_PRICE_CENTS, normalizeBrazilWhatsAppPhone } from "./assistant-utils";
import { ALLOWED_SLOT_DURATIONS, MAX_RECURRENCE_OCCURRENCES, cleanCPF, isValidCPF } from "./clinic-utils";
import { normalizeBookingSlug } from "./booking-utils";
import { normalizeCrpCode } from "./crp-validation";
import { isValidWhatsAppCallLink, normalizeWhatsAppCallLink } from "./whatsapp-video";
import { REGEX, isValidEmail, isValidProfessionalRegistry, isValidSpecialtyTitle } from "./masks-and-regex";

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

export const PASSWORD_MIN_LENGTH = 8;

/** bcrypt only reads the first 72 bytes, so the ceiling is measured in UTF-8 bytes. */
export const PASSWORD_MAX_BYTES = 72;

export const newPasswordSchema = z
  .string()
  .min(PASSWORD_MIN_LENGTH, "A senha deve ter pelo menos 8 caracteres.")
  .regex(/\p{Lu}/u, "Inclua pelo menos uma letra maiúscula.")
  .regex(/\p{Ll}/u, "Inclua pelo menos uma letra minúscula.")
  .regex(/\d/, "Inclua pelo menos um número.")
  .refine(
    (value) => new TextEncoder().encode(value).length <= PASSWORD_MAX_BYTES,
    "A senha é muito longa (máximo de 72 bytes; acentos e emojis ocupam mais de um)."
  );

export const signInSchema = z.object({
  email: z
    .string()
    .trim()
    .toLowerCase()
    .regex(REGEX.EMAIL, "Informe um endereço de e-mail válido."),
  // Sign-in never applies the password policy, so existing users are not locked out.
  password: z
    .string()
    .min(1, "Informe sua senha.")
    .refine(
      (value) => new TextEncoder().encode(value).length <= PASSWORD_MAX_BYTES,
      "A senha é muito longa."
    ),
});

export const signUpSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(3, "Informe nome e sobrenome.")
      .max(100, "Nome muito longo.")
      .regex(REGEX.FULL_NAME, "Informe nome e sobrenome válidos (apenas letras, sem repetições ou símbolos)."),
    cpf: z
      .string({ required_error: "O CPF é obrigatório." })
      .trim()
      .min(1, "O CPF é obrigatório.")
      .refine((value) => isValidCPF(value), "Informe um CPF válido (11 dígitos).")
      .transform((value) => cleanCPF(value)),
    phone: z
      .string({ required_error: "O telefone é obrigatório." })
      .trim()
      .min(1, "O telefone é obrigatório.")
      .max(30, "O telefone deve ter no máximo 30 caracteres.")
      .refine(
        (value) => Boolean(normalizeBrazilWhatsAppPhone(value)),
        "Informe um telefone válido com DDD (ex: (00) 90000-0000).",
      ),
    email: z
      .string()
      .trim()
      .toLowerCase()
      .regex(REGEX.EMAIL, "Informe um endereço de e-mail válido."),
    password: newPasswordSchema,
    confirmPassword: z.string(),
  })
  .refine((data) => data.password === data.confirmPassword, {
    path: ["confirmPassword"],
    message: "As senhas não coincidem.",
  });

/**
 * Validates mandatory professional credentials (CRP + Modulo-11 CPF) required when creating
 * or activating a psychologist account.
 */
export const professionalRegistrationSchema = z
  .object({
    crpCode: z
      .string({ required_error: "O número do CRP é obrigatório." })
      .trim()
      .min(1, "Informe um CRP válido no formato XX/NNNNN (ex.: 06/123456)."),
    cpf: z
      .string({ required_error: "O CPF é obrigatório para cadastro de psicólogo." })
      .trim()
      .min(1, "Informe seu CPF para criar uma conta de psicólogo."),
  })
  .superRefine((data, ctx) => {
    if (!normalizeCrpCode(data.crpCode)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["crpCode"],
        message: "Informe um CRP válido no formato XX/NNNNN (ex.: 06/123456).",
      });
    }
    if (!isValidCPF(data.cpf)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["cpf"],
        message: "Informe um CPF válido (11 dígitos).",
      });
    }
  })
  .transform((data) => ({
    crpCode: normalizeCrpCode(data.crpCode)!,
    cpf: cleanCPF(data.cpf),
  }));

export const requestPasswordResetSchema = z.object({
  email: z
    .string()
    .trim()
    .toLowerCase()
    .regex(REGEX.EMAIL, "Informe um endereço de e-mail válido."),
});

export const confirmPasswordResetSchema = z
  .object({
    token: z.string().regex(/^[0-9a-f]{64}$/, "Token de recuperação inválido."),
    password: newPasswordSchema,
    confirmPassword: z.string(),
  })
  .refine((data) => data.password === data.confirmPassword, {
    path: ["confirmPassword"],
    message: "As senhas não coincidem.",
  });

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
      .regex(REGEX.FULL_NAME, "Informe nome e sobrenome válidos (apenas letras, sem repetições ou símbolos)."),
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

export const patientInputSchema = z
  .object({
    name: z
      .string({ required_error: "O nome do paciente é obrigatório." })
      .trim()
      .min(3, "Informe nome e sobrenome do paciente.")
      .max(120, "O nome deve ter no máximo 120 caracteres.")
      .regex(REGEX.FULL_NAME, "Informe nome e sobrenome válidos (apenas letras, sem repetições ou símbolos)."),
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

export const scheduleConfigSchema = z
  .object({
    workStartMinutes: z.coerce
      .number()
      .int()
      .min(360, "Início mínimo às 06:00h.")
      .max(21 * 60, "Início máximo às 21:00h."),
    workEndMinutes: z.coerce
      .number()
      .int()
      .min(420, "Fim mínimo às 07:00h.")
      .max(22 * 60, "Fim máximo às 22:00h."),
    slotDurationMinutes: z.coerce
      .number()
      .int()
      .refine((v) => (ALLOWED_SLOT_DURATIONS as readonly number[]).includes(v), "Escolha 30, 45, 50 ou 60 minutos."),
    workingDays: z.array(z.number().int().min(0).max(6)).min(1, "Selecione pelo menos um dia de atendimento."),
  })
  .refine((d) => d.workEndMinutes > d.workStartMinutes, {
    path: ["workEndMinutes"],
    message: "O horário final deve ser posterior ao inicial.",
  });

export const blockedSlotSchema = z
  .object({
    title: z
      .string()
      .trim()
      .min(1, "Informe um motivo (ex: Almoço, Feriado).")
      .max(60, "Máximo de 60 caracteres.")
      .regex(REGEX.NO_EMOJI, "O motivo não pode conter emojis."),
    dayOfWeek: z.number().int().min(0).max(6).nullable().optional(),
    dateIso: z
      .string()
      .regex(REGEX.DATE_ISO, "Data inválida.")
      .nullable()
      .optional(),
    startMinutes: z.coerce
      .number()
      .int()
      .min(0)
      .max(23 * 60 + 59),
    endMinutes: z.coerce
      .number()
      .int()
      .min(1)
      .max(24 * 60),
  })
  .refine((d) => d.endMinutes > d.startMinutes, {
    path: ["endMinutes"],
    message: "O término do bloqueio deve ser posterior ao início.",
  })
  .refine((d) => (d.dayOfWeek !== null && d.dayOfWeek !== undefined) || Boolean(d.dateIso), {
    path: ["dayOfWeek"],
    message: "Escolha um dia da semana ou uma data específica.",
  });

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
      .regex(REGEX.FULL_NAME, "Informe nome e sobrenome válidos (apenas letras, sem repetições ou símbolos)."),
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

export const clinicalNoteInputSchema = z.object({
  patientId: z.string().uuid("Paciente inválido."),
  appointmentId: z.string().uuid().optional().nullable(),
  sessionDateIso: z.string().regex(REGEX.DATE_ISO, "Informe a data da sessão."),
  title: z
    .string()
    .trim()
    .min(2, "Informe um título breve (ex: Sessão 1 — Acolhimento).")
    .max(120, "Título muito longo.")
    .regex(REGEX.NO_EMOJI, "O título não pode conter emojis."),
  content: z.string().trim().min(3, "Escreva a evolução clínica da sessão.").max(10000, "A nota clínica deve ter no máximo 10.000 caracteres."),
});
