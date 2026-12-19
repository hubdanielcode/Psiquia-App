"use server";

import { logSafeError } from "@/lib/log-safe-error";

import { revalidatePath } from "next/cache";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { requireProfessionalActionContext } from "@/lib/professional-access.server";
import {
  DEFAULT_SCHEDULE_CONFIG,
  type BlockedSlotDTO,
  type ScheduleConfigDTO,
} from "@/lib/clinic-utils";
import { blockedSlotSchema, scheduleConfigSchema } from "@/lib/validations";
import { getFriendlyErrorMessage } from "@/lib/friendly-errors";
import type { ActionResult } from "@/actions/auth";

export interface ScheduleSettingsDTO {
  config: ScheduleConfigDTO;
  blockedSlots: BlockedSlotDTO[];
}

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
    return { config: DEFAULT_SCHEDULE_CONFIG, blockedSlots: [] };
  }

  const [configRow, blockRows] = await Promise.all([
    prisma.clinicScheduleConfig.findUnique({ where: { userId } }),
    prisma.blockedSlot.findMany({
      where: { userId },
      orderBy: [{ dateIso: "asc" }, { dayOfWeek: "asc" }, { startMinutes: "asc" }],
    }),
  ]);

  const config: ScheduleConfigDTO = configRow
    ? {
        workStartMinutes: configRow.workStartMinutes,
        workEndMinutes: configRow.workEndMinutes,
        slotDurationMinutes: configRow.slotDurationMinutes,
        workingDays:
          configRow.workingDays.length > 0
            ? configRow.workingDays
            : DEFAULT_SCHEDULE_CONFIG.workingDays,
      }
    : DEFAULT_SCHEDULE_CONFIG;

  const blockedSlots: BlockedSlotDTO[] = blockRows.map((b) => ({
    id: b.id,
    title: b.title,
    dayOfWeek: b.dayOfWeek,
    dateIso: b.dateIso,
    startMinutes: b.startMinutes,
    endMinutes: b.endMinutes,
  }));

  return { config, blockedSlots };
}

/**
 * Saves the signed-in professional's working hours and slot duration.
 *
 * @param input - The validated schedule configuration.
 * @returns The saved configuration on success, or a PT-BR failure message.
 */
export async function updateScheduleConfigAction(
  input: ScheduleConfigDTO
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
    const uniqueDays = Array.from(new Set(parsed.data.workingDays));
    const saved = await prisma.clinicScheduleConfig.upsert({
      where: { userId },
      create: {
        userId,
        workStartMinutes: parsed.data.workStartMinutes,
        workEndMinutes: parsed.data.workEndMinutes,
        slotDurationMinutes: parsed.data.slotDurationMinutes,
        workingDays: uniqueDays,
      },
      update: {
        workStartMinutes: parsed.data.workStartMinutes,
        workEndMinutes: parsed.data.workEndMinutes,
        slotDurationMinutes: parsed.data.slotDurationMinutes,
        workingDays: uniqueDays,
      },
    });

    revalidatePath("/painel");
    return {
      success: true,
      message: "Configuração da agenda salva com sucesso!",
      data: {
        workStartMinutes: saved.workStartMinutes,
        workEndMinutes: saved.workEndMinutes,
        slotDurationMinutes: saved.slotDurationMinutes,
        workingDays: saved.workingDays,
      },
    };
  } catch (error) {
    logSafeError("updateScheduleConfigAction", error);
    return {
      success: false,
      message: getFriendlyErrorMessage(
        error,
        "Não foi possível salvar os horários agora."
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
    const created = await prisma.blockedSlot.create({
      data: {
        userId,
        title: parsed.data.title,
        dayOfWeek: parsed.data.dateIso ? null : (parsed.data.dayOfWeek ?? null),
        dateIso: parsed.data.dateIso ?? null,
        startMinutes: parsed.data.startMinutes,
        endMinutes: parsed.data.endMinutes,
      },
    });

    revalidatePath("/painel");
    return {
      success: true,
      message: `Bloqueio "${created.title}" adicionado à agenda.`,
      data: {
        id: created.id,
        title: created.title,
        dayOfWeek: created.dayOfWeek,
        dateIso: created.dateIso,
        startMinutes: created.startMinutes,
        endMinutes: created.endMinutes,
      },
    };
  } catch (error) {
    logSafeError("createBlockedSlotAction", error);
    return {
      success: false,
      message: getFriendlyErrorMessage(
        error,
        "Não foi possível criar o bloqueio agora."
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
    const existing = await prisma.blockedSlot.findFirst({
      where: { id, userId },
    });

    if (!existing) {
      return { success: false, message: "Bloqueio não encontrado." };
    }

    await prisma.blockedSlot.delete({ where: { id: existing.id } });

    revalidatePath("/painel");
    return {
      success: true,
      message: `Bloqueio "${existing.title}" removido.`,
    };
  } catch (error) {
    logSafeError("deleteBlockedSlotAction", error);
    return {
      success: false,
      message: getFriendlyErrorMessage(
        error,
        "Não foi possível remover o bloqueio agora."
      ),
    };
  }
}
