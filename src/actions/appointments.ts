"use server";

import { revalidatePath } from "next/cache";
import { requireProfessionalActionContext } from "@/shared/auth/access-context.server";
import { getFriendlyErrorMessage, logSafeError } from "@/shared/errors";
import type { ActionResult } from "@/shared/contracts/action-result";
import type { AppointmentDTO } from "@/shared/contracts/appointments.dto";
import type { RecurrenceFrequency } from "@/modules/clinical/domain/clinic-utils";
import { flexibleAppointmentInputSchema } from "@/modules/appointments/presentation/schemas/appointment.schema";
import {
  getAppointmentsInRangeForUser,
  getDashboardAppointmentsForUser,
  type DashboardAppointmentsWindowDTO,
} from "@/modules/appointments/application/appointments-queries.application";
import {
  createAppointmentForUser,
  createAppointmentSeriesForUser,
  deleteAppointmentForUser,
  generateAppointmentMeetLinkForUser,
  toggleAppointmentPaidForUser,
  updateAppointmentForUser,
} from "@/modules/appointments/application/appointments-mutations.application";

export type { AppointmentDTO, DashboardAppointmentsWindowDTO };

async function requireUserId(): Promise<string | null> {
  const check = await requireProfessionalActionContext();
  return check.ok ? check.userId : null;
}

/**
 * Bounded appointment fetch for `/painel` SSR: loads `[today - 90d, today + 180d]`
 * plus any unpaid balances (capped at 500 rows).
 */
export async function getDashboardAppointmentsForCurrentUser(): Promise<DashboardAppointmentsWindowDTO> {
  const userId = await requireUserId();
  return getDashboardAppointmentsForUser(userId);
}

/**
 * On-demand paginated/range fetch when the clinician navigates outside the initial
 * dashboard date window or requests older historical appointments.
 */
export async function getAppointmentsInRangeAction(input?: {
  startIso?: string;
  endIso?: string;
  take?: number;
}): Promise<ActionResult<AppointmentDTO[]>> {
  const userId = await requireUserId();
  if (!userId) {
    return { success: false, message: "Sessão expirada. Faça login novamente." };
  }

  const appointments = await getAppointmentsInRangeForUser(userId, input);
  return {
    success: true,
    message: "Agendamentos carregados.",
    data: appointments,
  };
}

/**
 * Reads the signed-in professional's appointments for the interface.
 */
export async function getAppointmentsForCurrentUser(): Promise<AppointmentDTO[]> {
  const { appointments } = await getDashboardAppointmentsForCurrentUser();
  return appointments;
}

/**
 * Creates one appointment, enforcing ownership, the Free limit, working hours, conflicts, and packages.
 */
export async function createAppointmentAction(input: {
  name: string;
  dateFormatted: string;
  hour: number;
  minute?: number;
  durationMinutes?: number;
  isPaid?: boolean;
  priceCents?: number | null;
  phone?: string | null;
  notes?: string | null;
  patientId?: string | null;
  whatsappCallLink?: string | null;
  usePackageCredit?: boolean;
}): Promise<ActionResult<AppointmentDTO>> {
  const profCheck = await requireProfessionalActionContext();
  if (!profCheck.ok) {
    return { success: false, message: profCheck.message };
  }

  const parsed = flexibleAppointmentInputSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      message: "Revise os dados do agendamento.",
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }

  try {
    const result = await createAppointmentForUser({
      userId: profCheck.userId,
      isAdmin: profCheck.isAdmin,
      data: parsed.data,
      hasExplicitDuration: input.durationMinutes !== undefined,
    });
    if (result.success) {
      revalidatePath("/painel");
      revalidatePath("/planos");
      revalidatePath("/pacientes");
    }
    return result;
  } catch (error) {
    logSafeError("createAppointmentAction", error);
    return {
      success: false,
      message: getFriendlyErrorMessage(
        error,
        "Não foi possível salvar o agendamento agora. Tente novamente em instantes.",
      ),
    };
  }
}

/**
 * Creates a Pro recurring series, validating every occurrence for working hours and conflicts.
 */
export async function createAppointmentSeriesAction(input: {
  name: string;
  dateFormatted: string;
  hour: number;
  minute?: number;
  durationMinutes?: number;
  isPaid?: boolean;
  priceCents?: number | null;
  phone?: string | null;
  notes?: string | null;
  patientId?: string | null;
  whatsappCallLink?: string | null;
  recurrence: {
    frequency: RecurrenceFrequency;
    occurrences: number;
  };
}): Promise<ActionResult<AppointmentDTO[]>> {
  const profCheck = await requireProfessionalActionContext();
  if (!profCheck.ok) {
    return { success: false, message: profCheck.message };
  }

  const parsed = flexibleAppointmentInputSchema.safeParse(input);
  if (!parsed.success || !parsed.data.recurrence) {
    return {
      success: false,
      message: "Revise os dados da série recorrente.",
      fieldErrors: parsed.success
        ? undefined
        : parsed.error.flatten().fieldErrors,
    };
  }

  try {
    const result = await createAppointmentSeriesForUser({
      userId: profCheck.userId,
      isAdmin: profCheck.isAdmin,
      data: { ...parsed.data, recurrence: parsed.data.recurrence },
      hasExplicitDuration: input.durationMinutes !== undefined,
    });
    if (result.success) {
      revalidatePath("/painel");
      revalidatePath("/planos");
      revalidatePath("/pacientes");
    }
    return result;
  } catch (error) {
    logSafeError("createAppointmentSeriesAction", error);
    return {
      success: false,
      message: getFriendlyErrorMessage(
        error,
        "Não foi possível criar a série recorrente agora.",
      ),
    };
  }
}

/**
 * Updates an owned appointment, re-checking working hours and conflicts when the slot moves.
 */
export async function updateAppointmentAction(
  id: string,
  input: {
    name: string;
    dateFormatted: string;
    hour: number;
    minute?: number;
    durationMinutes?: number;
    isPaid?: boolean;
    priceCents?: number | null;
    phone?: string | null;
    notes?: string | null;
    patientId?: string | null;
    whatsappCallLink?: string | null;
  },
): Promise<ActionResult<AppointmentDTO>> {
  const userId = await requireUserId();
  if (!userId) {
    return { success: false, message: "Sessão expirada. Faça login novamente." };
  }

  const parsed = flexibleAppointmentInputSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      message: "Revise os dados do agendamento.",
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }

  try {
    const result = await updateAppointmentForUser({
      userId,
      id,
      data: parsed.data,
      hasExplicitDuration: input.durationMinutes !== undefined,
      hasExplicitPatientId: input.patientId !== undefined,
      hasExplicitWhatsappCallLink: input.whatsappCallLink !== undefined,
    });
    if (result.success) {
      revalidatePath("/painel");
      revalidatePath("/pacientes");
      revalidatePath("/divulgacao");
    }
    return result;
  } catch (error) {
    logSafeError("updateAppointmentAction", error);
    return {
      success: false,
      message: getFriendlyErrorMessage(
        error,
        "Não foi possível atualizar o agendamento agora. Tente novamente em instantes.",
      ),
    };
  }
}

/**
 * Marks an owned appointment as paid or unpaid and keeps the referral lead in sync.
 */
export async function toggleAppointmentPaidAction(
  id: string,
  isPaid: boolean,
): Promise<ActionResult<AppointmentDTO>> {
  const userId = await requireUserId();
  if (!userId) {
    return { success: false, message: "Sessão expirada. Faça login novamente." };
  }

  try {
    const result = await toggleAppointmentPaidForUser(userId, id, isPaid);
    if (result.success) {
      revalidatePath("/painel");
      revalidatePath("/pacientes");
      revalidatePath("/divulgacao");
    }
    return result;
  } catch (error) {
    logSafeError("toggleAppointmentPaidAction", error);
    return {
      success: false,
      message: getFriendlyErrorMessage(
        error,
        "Não foi possível atualizar o pagamento agora. Tente novamente em instantes.",
      ),
    };
  }
}

/**
 * Deletes an owned appointment, or every future occurrence of its series, and its Google events.
 */
export async function deleteAppointmentAction(
  id: string,
  scope: "single" | "future" = "single",
): Promise<ActionResult<{ deletedIds: string[] }>> {
  const userId = await requireUserId();
  if (!userId) {
    return { success: false, message: "Sessão expirada. Faça login novamente." };
  }

  try {
    const result = await deleteAppointmentForUser(userId, id, scope);
    if (result.success) {
      revalidatePath("/painel");
      revalidatePath("/planos");
      revalidatePath("/pacientes");
      revalidatePath("/divulgacao");
    }
    return result;
  } catch (error) {
    logSafeError("deleteAppointmentAction", error);
    return {
      success: false,
      message: getFriendlyErrorMessage(
        error,
        "Não foi possível excluir o agendamento agora. Tente novamente em instantes.",
      ),
    };
  }
}

/**
 * Generates (or refreshes) a Google Meet telehealth room for an existing appointment
 * via the clinician's connected Google Calendar integration.
 */
export async function generateAppointmentMeetLinkAction(
  id: string,
): Promise<ActionResult<AppointmentDTO>> {
  const profCheck = await requireProfessionalActionContext();
  if (!profCheck.ok) {
    return { success: false, message: profCheck.message };
  }

  try {
    const result = await generateAppointmentMeetLinkForUser({
      userId: profCheck.userId,
      isAdmin: profCheck.isAdmin,
      id,
    });
    if (result.success) {
      revalidatePath("/painel");
    }
    return result;
  } catch (error) {
    logSafeError("generateAppointmentMeetLinkAction", error);
    return {
      success: false,
      message: getFriendlyErrorMessage(
        error,
        "Não foi possível gerar o link do Google Meet agora.",
      ),
    };
  }
}
