import "server-only";
import { prisma } from "@/shared/database";
import { logSafeError } from "@/shared/errors";
import type { ActionResult } from "@/shared/contracts/action-result";
import {
  serializeAppointment,
  type AppointmentDTO,
} from "@/shared/contracts/appointments.dto";
import { normalizeBrazilWhatsAppPhone } from "@/modules/assistant/domain/assistant-utils";
import { normalizePatientNameKey } from "../domain/patient-name";
import {
  serializePatient,
  type PatientDTO,
  type PatientHistoryDTO,
} from "../domain/patient-mappers";
import {
  linkUnlinkedAppointmentsToPatient,
  syncUnlinkedAgendaPatients,
} from "./patient-linking.application";

export interface ValidatedPatientData {
  name: string;
  phone: string | null;
  email: string | null;
  cpf: string | null;
  defaultPriceCents: number | null;
  packageCredits: number;
  packageTotal: number;
  notes: string | null;
}

export async function listPatientsForUser(userId: string): Promise<PatientDTO[]> {
  try {
    await syncUnlinkedAgendaPatients(userId);
  } catch (error) {
    logSafeError("syncUnlinkedAgendaPatients", error);
  }

  const [rows, unpaidGrouped] = await Promise.all([
    prisma.patient.findMany({
      where: { userId },
      orderBy: { name: "asc" },
      include: {
        _count: { select: { appointments: true } },
      },
    }),
    prisma.appointment.groupBy({
      by: ["patientId"],
      where: { userId, isPaid: false, patientId: { not: null } },
      _count: { _all: true },
    }),
  ]);

  const unpaidMap = new Map<string, number>();
  for (const entry of unpaidGrouped) {
    if (entry.patientId) unpaidMap.set(entry.patientId, entry._count._all);
  }

  return rows.map((row) =>
    serializePatient(row, {
      appointmentCount: row._count.appointments,
      unpaidCount: unpaidMap.get(row.id) ?? 0,
    }),
  );
}

export async function getPatientHistoryForUser(
  userId: string,
  patientId: string,
): Promise<ActionResult<PatientHistoryDTO>> {
  const existingPatient = await prisma.patient.findFirst({
    where: { id: patientId, userId },
    select: { id: true, name: true, phone: true },
  });

  if (!existingPatient) {
    return { success: false, message: "Paciente não encontrado." };
  }

  await linkUnlinkedAppointmentsToPatient(userId, existingPatient);

  const patient = await prisma.patient.findFirst({
    where: { id: patientId, userId },
    include: {
      appointments: {
        orderBy: { date: "desc" },
      },
    },
  });

  if (!patient) {
    return { success: false, message: "Paciente não encontrado." };
  }

  const appointments: AppointmentDTO[] =
    patient.appointments.map(serializeAppointment);

  return {
    success: true,
    message: "Histórico carregado.",
    data: {
      patient: serializePatient(patient, {
        appointmentCount: appointments.length,
        unpaidCount: appointments.filter((a) => !a.isPaid).length,
      }),
      appointments,
    },
  };
}

export async function createPatientForUser(
  userId: string,
  data: ValidatedPatientData,
): Promise<ActionResult<PatientDTO>> {
  const created = await prisma.patient.create({
    data: {
      userId,
      name: data.name,
      phone: data.phone,
      email: data.email,
      cpf: data.cpf,
      defaultPriceCents: data.defaultPriceCents,
      packageCredits: data.packageCredits,
      packageTotal: data.packageTotal,
      notes: data.notes,
    },
  });

  await linkUnlinkedAppointmentsToPatient(userId, {
    id: created.id,
    name: created.name,
    phone: created.phone,
  });

  const [appointmentCount, unpaidCount] = await Promise.all([
    prisma.appointment.count({ where: { userId, patientId: created.id } }),
    prisma.appointment.count({
      where: { userId, patientId: created.id, isPaid: false },
    }),
  ]);

  return {
    success: true,
    message: `Paciente ${created.name} cadastrado com sucesso!`,
    data: serializePatient(created, { appointmentCount, unpaidCount }),
  };
}

export async function convertAppointmentToPatientForUser(
  userId: string,
  appointmentId: string,
): Promise<ActionResult<PatientDTO>> {
  const appt = await prisma.appointment.findFirst({
    where: { id: appointmentId, userId },
    select: {
      id: true,
      name: true,
      phone: true,
      priceCents: true,
      patientId: true,
      acquisitionSource: true,
    },
  });

  if (!appt) {
    return { success: false, message: "Agendamento não encontrado." };
  }

  const cleanName = appt.name.trim().replace(/\s+/g, " ");
  const normPhone = normalizeBrazilWhatsAppPhone(appt.phone);
  const normName = normalizePatientNameKey(cleanName);

  let patient = appt.patientId
    ? await prisma.patient.findFirst({ where: { id: appt.patientId, userId } })
    : null;

  if (!patient) {
    const existingPatients = await prisma.patient.findMany({
      where: { userId },
    });
    patient =
      (normPhone
        ? existingPatients.find(
            (p) => normalizeBrazilWhatsAppPhone(p.phone) === normPhone,
          )
        : undefined) ??
      existingPatients.find(
        (p) => normalizePatientNameKey(p.name) === normName,
      ) ??
      null;
  }

  if (!patient) {
    patient = await prisma.patient.create({
      data: {
        userId,
        name: cleanName,
        phone: appt.phone,
        defaultPriceCents: appt.priceCents,
        acquisitionSource: appt.acquisitionSource || "MANUAL",
      },
    });
  }

  await prisma.appointment.update({
    where: { id: appt.id },
    data: { patientId: patient.id },
  });

  await linkUnlinkedAppointmentsToPatient(userId, {
    id: patient.id,
    name: patient.name,
    phone: patient.phone,
  });

  const [appointmentCount, unpaidCount] = await Promise.all([
    prisma.appointment.count({ where: { userId, patientId: patient.id } }),
    prisma.appointment.count({
      where: { userId, patientId: patient.id, isPaid: false },
    }),
  ]);

  return {
    success: true,
    message: `${patient.name} convertido para Pacientes Cadastrados!`,
    data: serializePatient(patient, { appointmentCount, unpaidCount }),
  };
}

export async function updatePatientForUser(
  userId: string,
  id: string,
  data: ValidatedPatientData,
): Promise<ActionResult<PatientDTO>> {
  const existing = await prisma.patient.findFirst({
    where: { id, userId },
    include: { appointments: { select: { isPaid: true } } },
  });

  if (!existing) {
    return { success: false, message: "Paciente não encontrado." };
  }

  const updated = await prisma.patient.update({
    where: { id: existing.id },
    data: {
      name: data.name,
      phone: data.phone,
      email: data.email,
      cpf: data.cpf,
      defaultPriceCents: data.defaultPriceCents,
      packageCredits: data.packageCredits,
      packageTotal: data.packageTotal,
      notes: data.notes,
    },
  });

  await linkUnlinkedAppointmentsToPatient(userId, {
    id: updated.id,
    name: updated.name,
    phone: updated.phone,
  });

  const [appointmentCount, unpaidCount] = await Promise.all([
    prisma.appointment.count({ where: { userId, patientId: updated.id } }),
    prisma.appointment.count({
      where: { userId, patientId: updated.id, isPaid: false },
    }),
  ]);

  return {
    success: true,
    message: `Cadastro de ${updated.name} atualizado.`,
    data: serializePatient(updated, {
      appointmentCount,
      unpaidCount,
    }),
  };
}

export async function addPatientPackageForUser(
  userId: string,
  id: string,
  sessionsToAdd: number,
): Promise<ActionResult<PatientDTO>> {
  const result = await prisma.$transaction(async (tx) => {
    const existing = await tx.patient.findFirst({
      where: { id, userId },
      select: { id: true, packageCredits: true, packageTotal: true },
    });

    if (!existing) return null;

    // Atomic credit increment avoids lost updates under concurrent session debits.
    const incremented = await tx.patient.update({
      where: { id: existing.id },
      data: {
        packageCredits: { increment: sessionsToAdd },
        packageTotal:
          existing.packageCredits === 0
            ? sessionsToAdd
            : { increment: sessionsToAdd },
      },
    });

    const [appointmentCount, unpaidCount] = await Promise.all([
      tx.appointment.count({ where: { userId, patientId: existing.id } }),
      tx.appointment.count({
        where: { userId, patientId: existing.id, isPaid: false },
      }),
    ]);

    return { updated: incremented, appointmentCount, unpaidCount };
  });

  if (!result) {
    return { success: false, message: "Paciente não encontrado." };
  }

  const { updated, appointmentCount, unpaidCount } = result;
  return {
    success: true,
    message: `Pacote de +${sessionsToAdd} ${sessionsToAdd === 1 ? "sessão" : "sessões"} adicionado para ${updated.name}!`,
    data: serializePatient(updated, {
      appointmentCount,
      unpaidCount,
    }),
  };
}

export async function deletePatientForUser(
  userId: string,
  id: string,
): Promise<ActionResult> {
  const existing = await prisma.patient.findFirst({
    where: { id, userId },
  });

  if (!existing) {
    return { success: false, message: "Paciente não encontrado." };
  }

  await prisma.patient.delete({
    where: { id: existing.id },
  });

  return {
    success: true,
    message: `Cadastro de ${existing.name} removido. O histórico de agendamentos foi preservado.`,
  };
}
