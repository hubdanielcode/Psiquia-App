import { z } from "zod";

import { REGEX } from "@/shared/validation/masks-and-regex";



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
