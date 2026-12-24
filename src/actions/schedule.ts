"use server";

import { revalidatePath } from "next/cache";
import { requireProfessionalActionContext } from "@/shared/auth/access-context.server";
import { getFriendlyErrorMessage, logSafeError } from "@/shared/errors";
import type { ActionResult } from "@/shared/contracts/action-result";
import type { BlockedSlotDTO, ScheduleConfigDTO } from "@/modules/clinical/domain/clinic-utils";
import { blockedSlotSchema, scheduleConfigSchema } from "@/modules/schedule/presentation/schemas/schedule.schema";
import {
  createBlockedSlotForUser,
  deleteBlockedSlotForUser,
  getDefaultScheduleSettings,
  getScheduleSettingsForUser,
  updateScheduleConfigForUser,
  type ScheduleSettingsDTO,
} from "@/modules/schedule/application/schedule.application";

export type { ScheduleSettingsDTO };

async function requireUserId(): Promise<string | null> {
  const check = await requireProfessionalActionContext();
  return check.ok ? check.userId : null;
}

/**
 * Reads the signed-in professional's schedule configuration and blocked slots.
 *
 * @returns The settings, or the default schedule when there is no session.
 */
export async function getScheduleSettingsForCurrentUser(): Promise<ScheduleSettingsDTO> {
  const userId = await requireUserId();
  if (!userId) {
    return getDefaultScheduleSettings();
  }
  return getScheduleSettingsForUser(userId);
}

/**
 * Saves the signed-in professional's working hours and slot duration.
 *
 * @param input - The validated schedule configuration.
 * @returns The saved configuration on success, or a PT-BR failure message.
 */
export async function updateScheduleConfigAction(
  input: ScheduleConfigDTO,
): Promise<ActionResult<ScheduleConfigDTO>> {
  const userId = await requireUserId();
  if (!userId) {
    return { success: false, message: "Sessão expirada. Faça login novamente." };
  }

  const parsed = scheduleConfigSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      message:
        parsed.error.issues[0]?.message ?? "Revise os horários configurados.",
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }

  try {
    const saved = await updateScheduleConfigForUser(userId, parsed.data);
    revalidatePath("/painel");
    return {
      success: true,
      message: "Configuração da agenda salva com sucesso!",
      data: saved,
    };
  } catch (error) {
    logSafeError("updateScheduleConfigAction", error);
    return {
      success: false,
      message: getFriendlyErrorMessage(
        error,
        "Não foi possível salvar os horários agora.",
      ),
    };
  }
}

/**
 * Creates a weekly or date-specific blocked slot for the signed-in professional.
 *
 * @param input - The block title, weekly day or date, and time range.
 * @returns The created block on success, or a PT-BR failure message.
 */
export async function createBlockedSlotAction(input: {
  title: string;
  dayOfWeek?: number | null;
  dateIso?: string | null;
  startMinutes: number;
  endMinutes: number;
}): Promise<ActionResult<BlockedSlotDTO>> {
  const userId = await requireUserId();
  if (!userId) {
    return { success: false, message: "Sessão expirada. Faça login novamente." };
  }

  const parsed = blockedSlotSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      message:
        parsed.error.issues[0]?.message ?? "Revise os dados do bloqueio.",
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }

  try {
    const created = await createBlockedSlotForUser(userId, parsed.data);
    revalidatePath("/painel");
    return {
      success: true,
      message: `Bloqueio "${created.title}" adicionado à agenda.`,
      data: created,
    };
  } catch (error) {
    logSafeError("createBlockedSlotAction", error);
    return {
      success: false,
      message: getFriendlyErrorMessage(
        error,
        "Não foi possível criar o bloqueio agora.",
      ),
    };
  }
}

/**
 * Deletes an owned blocked slot.
 *
 * @param id - The blocked slot to delete.
 * @returns A PT-BR success or failure message.
 */
export async function deleteBlockedSlotAction(id: string): Promise<ActionResult> {
  const userId = await requireUserId();
  if (!userId) {
    return { success: false, message: "Sessão expirada. Faça login novamente." };
  }

  try {
    const result = await deleteBlockedSlotForUser(userId, id);
    if (result.success) {
      revalidatePath("/painel");
    }
    return result;
  } catch (error) {
    logSafeError("deleteBlockedSlotAction", error);
    return {
      success: false,
      message: getFriendlyErrorMessage(
        error,
        "Não foi possível remover o bloqueio agora.",
      ),
    };
  }
}
