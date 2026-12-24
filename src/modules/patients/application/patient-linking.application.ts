import "server-only";
import { prisma } from "@/shared/database";
import { normalizeBrazilWhatsAppPhone } from "@/modules/assistant/domain/assistant-utils";
import { normalizePatientNameKey } from "../domain/patient-name";

/**
 * Links any unlinked appointments (`patientId === null`, including retroactive/past sessions)
 * belonging to `userId` that match the given patient by normalized phone or accent-insensitive name.
 */
export async function linkUnlinkedAppointmentsToPatient(
  userId: string,
  patient: { id: string; name: string; phone: string | null },
): Promise<void> {
  const unlinked = await prisma.appointment.findMany({
    where: { userId, patientId: null },
    select: { id: true, name: true, phone: true },
  });
  if (unlinked.length === 0) return;

  const targetPhone = normalizeBrazilWhatsAppPhone(patient.phone);
  const targetName = normalizePatientNameKey(patient.name);

  const matchingIds: string[] = [];
  for (const appt of unlinked) {
    const apptPhone = normalizeBrazilWhatsAppPhone(appt.phone);
    const apptName = normalizePatientNameKey(appt.name);
    if (
      (targetPhone && apptPhone && targetPhone === apptPhone) ||
      (targetName && apptName === targetName)
    ) {
      matchingIds.push(appt.id);
    }
  }

  if (matchingIds.length > 0) {
    await prisma.appointment.updateMany({
      where: { id: { in: matchingIds }, userId, patientId: null },
      data: { patientId: patient.id },
    });
  }
}

/**
 * Detects appointments on the professional's agenda (past/retroactive and future)
 * that are not yet linked to a registered patient (`patientId === null`) and links them
 * to an existing patient (matching by normalized phone or accent-insensitive name)
 * or automatically creates a Patient record.
 */
export async function syncUnlinkedAgendaPatients(userId: string): Promise<void> {
  const unlinked = await prisma.appointment.findMany({
    where: { userId, patientId: null },
    select: {
      id: true,
      name: true,
      phone: true,
      priceCents: true,
      acquisitionSource: true,
      bookedByUserId: true,
    },
    orderBy: { date: "desc" },
  });

  if (unlinked.length === 0) return;

  const bookedUserIds = Array.from(
    new Set(
      unlinked
        .map((a) => a.bookedByUserId)
        .filter((id): id is string => Boolean(id)),
    ),
  );

  const [existingPatients, bookedUsers] = await Promise.all([
    prisma.patient.findMany({
      where: { userId },
      select: { id: true, name: true, phone: true },
    }),
    bookedUserIds.length > 0
      ? prisma.user.findMany({
          where: { id: { in: bookedUserIds } },
          select: { id: true, email: true },
        })
      : Promise.resolve([]),
  ]);

  const userById = new Map(bookedUsers.map((u) => [u.id, u]));
  const patientByPhone = new Map<string, string>();
  const patientByName = new Map<string, string>();

  for (const p of existingPatients) {
    const normPhone = normalizeBrazilWhatsAppPhone(p.phone);
    if (normPhone && !patientByPhone.has(normPhone)) {
      patientByPhone.set(normPhone, p.id);
    }
    const normName = normalizePatientNameKey(p.name);
    if (normName && !patientByName.has(normName)) {
      patientByName.set(normName, p.id);
    }
  }

  interface AgendaGroup {
    appointmentIds: string[];
    name: string;
    phone: string | null;
    email: string | null;
    defaultPriceCents: number | null;
    acquisitionSource: string;
    normPhone: string | null;
    normName: string;
  }

  const groups = new Map<string, AgendaGroup>();

  for (const appt of unlinked) {
    const cleanName = appt.name.trim().replace(/\s+/g, " ");
    if (!cleanName) continue;

    const bookedUser = appt.bookedByUserId
      ? userById.get(appt.bookedByUserId)
      : undefined;
    const rawPhone = appt.phone?.trim() || null;
    const normPhone = normalizeBrazilWhatsAppPhone(rawPhone);
    const normName = normalizePatientNameKey(cleanName);
    const groupKey = normPhone ? `phone:${normPhone}` : `name:${normName}`;

    const existingGroup = groups.get(groupKey);
    if (existingGroup) {
      existingGroup.appointmentIds.push(appt.id);
      if (!existingGroup.phone && rawPhone) existingGroup.phone = rawPhone;
      if (!existingGroup.email && bookedUser?.email) {
        existingGroup.email = bookedUser.email;
      }
      if (
        existingGroup.defaultPriceCents === null &&
        typeof appt.priceCents === "number"
      ) {
        existingGroup.defaultPriceCents = appt.priceCents;
      }
    } else {
      groups.set(groupKey, {
        appointmentIds: [appt.id],
        name: cleanName,
        phone: rawPhone,
        email: bookedUser?.email ?? null,
        defaultPriceCents: appt.priceCents ?? null,
        acquisitionSource: appt.acquisitionSource || "MANUAL",
        normPhone,
        normName,
      });
    }
  }

  for (const group of groups.values()) {
    let targetPatientId =
      (group.normPhone ? patientByPhone.get(group.normPhone) : undefined) ??
      patientByName.get(group.normName);

    if (!targetPatientId) {
      const created = await prisma.patient.create({
        data: {
          userId,
          name: group.name,
          phone: group.phone,
          email: group.email,
          defaultPriceCents: group.defaultPriceCents,
          acquisitionSource: group.acquisitionSource,
        },
        select: { id: true },
      });
      targetPatientId = created.id;
      if (group.normPhone) patientByPhone.set(group.normPhone, targetPatientId);
      patientByName.set(group.normName, targetPatientId);
    }

    await prisma.appointment.updateMany({
      where: { id: { in: group.appointmentIds }, userId, patientId: null },
      data: { patientId: targetPatientId },
    });
  }
}

/**
 * Matches an existing owned patient by normalized WhatsApp phone or accent-insensitive
 * name inside a transaction, creating a new patient record when no match exists.
 * Shared by both `appointments` and `patients`.
 */
export async function resolveOrCreatePatientIdInTx(
  tx: Pick<typeof prisma, "patient">,
  userId: string,
  input: {
    name: string;
    phone: string | null;
    priceCents: number | null;
  },
): Promise<string | null> {
  const cleanName = input.name.trim().replace(/\s+/g, " ");
  if (!cleanName) return null;

  const normPhone = normalizeBrazilWhatsAppPhone(input.phone);
  const existingPatients = await tx.patient.findMany({
    where: { userId },
    select: { id: true, name: true, phone: true },
  });

  if (normPhone) {
    const byPhone = existingPatients.find(
      (p) => normalizeBrazilWhatsAppPhone(p.phone) === normPhone,
    );
    if (byPhone) return byPhone.id;
  }

  const normalizedName = normalizePatientNameKey(cleanName);
  const byName = existingPatients.find(
    (p) => normalizePatientNameKey(p.name) === normalizedName,
  );
  if (byName) return byName.id;

  const created = await tx.patient.create({
    data: {
      userId,
      name: cleanName,
      phone: input.phone,
      defaultPriceCents: input.priceCents,
      acquisitionSource: "MANUAL",
    },
    select: { id: true },
  });
  return created.id;
}
