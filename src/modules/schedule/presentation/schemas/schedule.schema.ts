import { z } from "zod";

import { ALLOWED_SLOT_DURATIONS } from "@/modules/clinical/domain/clinic-utils";

import { REGEX } from "@/shared/validation/masks-and-regex";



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
