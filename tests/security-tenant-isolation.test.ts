import test from "node:test";
import assert from "node:assert/strict";
import Module from "node:module";

type Row = Record<string, unknown>;
type Args = { where?: Row };
type Loader = { _load: (request: string, parent: unknown, isMain: boolean) => unknown };

const A = "11111111-1111-4000-8000-111111111111";
const B = "22222222-2222-4000-8000-222222222222";

const loader = Module as unknown as Loader;
const originalLoad = loader._load;
loader._load = function (request, parent, isMain) {
  if (request === "@/auth") return { auth: async () => ({ user: { id: A } }) };
  return originalLoad.call(this, request, parent, isMain);
};

/** Applies the received `where`, so removing an owner filter leaks the other tenant's rows. */
function matches(row: Row, where: Row = {}): boolean {
  return Object.entries(where).every(([key, expected]) =>
    expected !== null && typeof expected === "object" ? true : row[key] === expected,
  );
}

const now = new Date("2026-01-10T13:00:00.000Z");

function patient(id: string, userId: string, name: string): Row {
  return {
    id, userId, name, phone: null, email: null, cpf: null, defaultPriceCents: null,
    packageCredits: 0, packageTotal: 0, notes: null, acquisitionSource: "MANUAL",
    created_at: now, updated_at: now, appointments: [], _count: { appointments: 0 },
  };
}

let patients: Row[] = [];
let extraAppointments: Row[] = [];
const writes: string[] = [];

async function setup(trapName?: string) {
  const { prisma } = await import("@/shared/database/prisma");
  patients = [patient("pa", A, "Paciente de A"), patient("pb", B, "Paciente de B")];
  writes.length = 0;

  const find = (rows: () => Row[]) => ({
    findMany: async (args: Args = {}) => rows().filter((r) => matches(r, args.where)),
    findFirst: async (args: Args = {}) => rows().find((r) => matches(r, args.where)) ?? null,
    findUnique: async (args: Args = {}) => rows().find((r) => matches(r, args.where)) ?? null,
    count: async () => 0,
    groupBy: async () => [],
    updateMany: async () => {
      writes.push("updateMany");
      return { count: 0 };
    },
    create: async (args: { data: Row }) => {
      writes.push("create");
      return { ...patient("novo", A, ""), ...args.data };
    },
    update: async (args: Args) => {
      writes.push(`update:${String(args.where?.id)}`);
      return rows().find((r) => matches(r, args.where));
    },
    delete: async (args: Args) => {
      writes.push(`delete:${String(args.where?.id)}`);
      return {};
    },
  });

  const appointment = (userId: string, name: string): Row => ({
    id: `ap-${name}`, userId, patientId: null, name, date: now, durationMinutes: 60,
    isPaid: true, priceCents: null, confirmationStatus: "PENDING", phone: null,
    meetLink: null, notes: null,
  });

  extraAppointments = trapName ? [appointment(A, trapName)] : [];

  const fake: Record<string, unknown> = {
    patient: find(() => patients),
    appointment: find(() => [
      appointment(A, "Consulta de A"),
      ...extraAppointments,
      appointment(B, "Consulta de B"),
    ]),
    user: find(() => [
      { id: A, name: "Psi A", email: "a@example.test" },
      { id: B, name: "Psi B", email: "b@example.test" },
    ]),
    clinicScheduleConfig: find(() => [{ userId: B, clinicName: "Clinica de B" }, { userId: A, clinicName: "Clinica de A" }]),
    clinicalNote: find(() => [A, B].map((userId) => ({
      id: `n-${userId}`, userId, patientId: "p", appointmentId: null, sessionDate: now, created_at: now,
      title: userId === A ? "Nota de A" : "Nota de B", patient: { name: "x" },
      encryptedContent: "x", iv: "x", authTag: "x",
    }))),
    clinicalDocument: find(() => [A, B].map((userId) => ({
      id: `d-${userId}`, userId, patientId: "p", appointmentId: null,
      documentType: "ATESTADO", documentCode: `COD-${userId}`, status: "ISSUED",
      title: userId === A ? "Documento de A" : "Documento de B",
      sessionDate: now, issuedAt: now, revokedAt: null,
      patient: { name: "x" }, encryptedPayload: "x", iv: "x", authTag: "x",
    }))),
    blockedSlot: find(() => [A, B].map((userId) => ({
      id: `s-${userId}`, userId, title: userId === A ? "Bloqueio de A" : "Bloqueio de B",
      dayOfWeek: 1, dateIso: null, startMinutes: 0, endMinutes: 60, created_at: now,
    }))),
  };
  fake.$transaction = async (run: (tx: Record<string, unknown>) => Promise<unknown>) => run(fake);

  for (const [key, value] of Object.entries(fake)) {
    Object.defineProperty(prisma, key, { value, configurable: true });
  }
}

test("psychologist A only lists their own patients", async () => {
  await setup();
  const { listPatientsForUser } = await import("@/modules/patients/application/patients.application");
  const result = await listPatientsForUser(A);
  assert.deepEqual(result.map((p) => p.name), ["Paciente de A"]);
});

test("psychologist A cannot read, edit, add credits to or delete B's patient", async (t) => {
  await setup("Paciente de B");
  const app = await import("@/modules/patients/application/patients.application");
  const data = {
    name: "Invadido", phone: null, email: null, cpf: null, defaultPriceCents: null,
    packageCredits: 0, packageTotal: 0, notes: null,
  };

  await t.test("history", async () => {
    assert.equal((await app.getPatientHistoryForUser(A, "pb")).success, false);
  });
  await t.test("update", async () => {
    assert.equal((await app.updatePatientForUser(A, "pb", data)).success, false);
  });
  await t.test("package", async () => {
    assert.equal((await app.addPatientPackageForUser(A, "pb", 5)).success, false);
  });
  await t.test("delete", async () => {
    assert.equal((await app.deletePatientForUser(A, "pb")).success, false);
  });
  assert.deepEqual(writes, []);
});

test("account export contains only the signed-in psychologist's data", async () => {
  await setup();
  const { GET } = await import("@/app/api/export/account/route");
  const response = await GET(new Request("https://localhost/api/export/account?format=json"));
  assert.equal(response.status, 200);
  const body = await response.text();
  for (const own of ["Paciente de A", "Consulta de A", "Nota de A", "Documento de A", "Bloqueio de A", "Clinica de A"]) {
    assert.ok(body.includes(own), `faltou: ${own}`);
  }
  for (const other of ["Paciente de B", "Consulta de B", "Nota de B", "Documento de B", "Bloqueio de B", "Clinica de B"]) {
    assert.ok(!body.includes(other), `vazou: ${other}`);
  }
});

test("converting A's appointment never links it to B's patient with the same name", async () => {
  await setup("Paciente de B");
  const { convertAppointmentToPatientForUser } = await import("@/modules/patients/application/patients.application");
  const result = await convertAppointmentToPatientForUser(A, "ap-Paciente de B");
  assert.equal(result.success, true);
  assert.ok(writes.includes("create"), "deveria criar um paciente novo para A");
});
