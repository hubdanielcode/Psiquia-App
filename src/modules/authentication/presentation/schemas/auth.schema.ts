import { z } from "zod";

import { normalizeBrazilWhatsAppPhone } from "@/modules/assistant/domain/assistant-utils";

import { cleanCPF, isValidCPF } from "@/modules/clinical/domain/clinic-utils";

import { normalizeCrpCode } from "@/modules/directory/domain/crp-validation";

import { REGEX } from "@/shared/validation/masks-and-regex";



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
      .regex(REGEX.FULL_NAME, "Informe nome e sobrenome válidos (apenas letras, sem títulos, repetições ou símbolos)."),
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
