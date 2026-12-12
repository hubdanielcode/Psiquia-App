"use server";

import { revalidatePath } from "next/cache";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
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
  const session = await auth();
  return session?.user?.id ?? null;
}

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

    revalidatePath("/dashboard");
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
    console.error("updateScheduleConfigAction error:", error);
    return {
      success: false,
      message: getFriendlyErrorMessage(
        error,
        "Não foi possível salvar os horários agora."
      ),
    };
  }
}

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

    revalidatePath("/dashboard");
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
    console.error("createBlockedSlotAction error:", error);
    return {
      success: false,
      message: getFriendlyErrorMessage(
        error,
        "Não foi possível criar o bloqueio agora."
      ),
    };
  }
}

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

    revalidatePath("/dashboard");
    return {
      success: true,
      message: `Bloqueio "${existing.title}" removido.`,
    };
  } catch (error) {
    console.error("deleteBlockedSlotAction error:", error);
    return {
      success: false,
      message: getFriendlyErrorMessage(
        error,
        "Não foi possível remover o bloqueio agora."
      ),
    };
  }
}
