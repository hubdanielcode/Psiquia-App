import { z } from "zod";
import { isValidFullName } from "@/lib/masks-and-regex";
import { BRAZIL_UF_LIST, DIRECTORY_MODALITIES } from "@/lib/directory-utils";

/**
 * Pure, browser-safe helpers and Zod schemas for the professional profile (/profile)
 * and client-side resized profile photos stored in User.image.
 */

export const MAX_AVATAR_DATA_URL_LENGTH = 150_000;
export const MAX_AVATAR_REMOTE_URL_LENGTH = 500;
export const AVATAR_TARGET_SIZE_PX = 256;

const ALLOWED_AVATAR_DATA_URL_REGEX =
  /^data:image\/(webp|jpeg|png);base64,[A-Za-z0-9+/=]+$/;

export function isValidAvatarImage(value: string | null | undefined): boolean {
  if (value === null || value === undefined || value === "") {
    return true;
  }

  const trimmed = value.trim();
  if (!trimmed) return true;

  if (trimmed.startsWith("data:")) {
    if (trimmed.length > MAX_AVATAR_DATA_URL_LENGTH) {
      return false;
    }
    return ALLOWED_AVATAR_DATA_URL_REGEX.test(trimmed);
  }

  if (trimmed.length > MAX_AVATAR_REMOTE_URL_LENGTH) {
    return false;
  }

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "https:") return false;
    if (parsed.username || parsed.password) return false;
    return true;
  } catch {
    return false;
  }
}

export function getUserInitials(
  name?: string | null,
  email?: string | null,
  fallback = "M"
): string {
  const source = name?.trim() || email?.trim() || "";
  if (!source) return fallback;
  return (
    source
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() ?? "")
      .join("") || fallback
  );
}

export const profileUpdateSchema = z.object({
  name: z
    .string()
    .trim()
    .min(3, "Informe seu nome e sobrenome.")
    .max(80, "Nome muito longo (máx. 80 caracteres).")
    .refine(
      (val) => isValidFullName(val),
      "Informe nome e sobrenome válidos (apenas letras, sem repetições ou símbolos)."
    ),
  image: z
    .string()
    .trim()
    .nullable()
    .optional()
    .refine(
      (val) => isValidAvatarImage(val),
      "Formato de foto inválido ou imagem muito grande. Envie uma foto JPG, PNG ou WebP."
    )
    .transform((val) => (val && val.length > 0 ? val : null)),
});

export type ProfileUpdateInput = z.infer<typeof profileUpdateSchema>;

export const professionalProfileUpdateSchema = z.object({
  professionalTitle: z
    .string()
    .trim()
    .max(100, "Título profissional muito longo (máx. 100 caracteres).")
    .optional()
    .or(z.literal("")),
  professionalRegistry: z
    .string()
    .trim()
    .max(30, "Registro profissional muito longo (máx. 30 caracteres).")
    .optional()
    .or(z.literal("")),
  defaultBookingPriceCents: z
    .number()
    .int("Informe um valor de consulta válido.")
    .min(0, "O valor da consulta não pode ser negativo.")
    .max(999_999, "Valor máximo permitido é R$ 9.999,99.")
    .nullable()
    .optional(),
  modality: z.enum(DIRECTORY_MODALITIES).default("ONLINE"),
  approach: z
    .string()
    .trim()
    .max(80, "Abordagem muito longa.")
    .optional()
    .or(z.literal("")),
  city: z
    .string()
    .trim()
    .max(60, "Nome da cidade muito longo.")
    .optional()
    .or(z.literal("")),
  state: z
    .string()
    .trim()
    .toUpperCase()
    .refine(
      (val) => val === "" || (BRAZIL_UF_LIST as readonly string[]).includes(val),
      "Selecione um estado válido."
    )
    .optional()
    .or(z.literal("")),
  bookingDescription: z
    .string()
    .trim()
    .max(400, "Apresentação muito longa (máx. 400 caracteres).")
    .optional()
    .or(z.literal("")),
  specialties: z
    .array(z.string().trim().min(2).max(60))
    .max(6, "Selecione no máximo 6 especialidades.")
    .default([]),
});

export type ProfessionalProfileUpdateInput = z.infer<
  typeof professionalProfileUpdateSchema
>;
