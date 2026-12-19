import { beforeEach, vi } from "vitest";

const { prismaMock, installDefaults } = vi.hoisted(() => {
  const modelNames = [
    "account",
    "acquisitionLead",
    "appointment",
    "appointmentSeries",
    "blockedSlot",
    "clinicalNote",
    "clinicScheduleConfig",
    "googleCalendarIntegration",
    "passwordResetToken",
    "patient",
    "subscription",
    "user",
    "whatsAppReminderLog",
  ];
  const methodNames = [
    "findUnique",
    "findUniqueOrThrow",
    "findFirst",
    "findFirstOrThrow",
    "findMany",
    "create",
    "createMany",
    "update",
    "updateMany",
    "upsert",
    "delete",
    "deleteMany",
    "count",
    "aggregate",
    "groupBy",
  ];

  const prismaMock: Record<string, unknown> = {};
  for (const model of modelNames) {
    prismaMock[model] = Object.fromEntries(methodNames.map((method) => [method, vi.fn()]));
  }

  const transaction = vi.fn();
  prismaMock.$transaction = transaction;
  prismaMock.$queryRaw = vi.fn();
  prismaMock.$executeRaw = vi.fn();

  // Runs interactive transactions against the same mock and batches as plain promises.
  const installDefaults = () => {
    transaction.mockImplementation(async (input: unknown) =>
      typeof input === "function" ? (input as (tx: unknown) => unknown)(prismaMock) : Promise.all(input as Promise<unknown>[]),
    );
  };

  return { prismaMock, installDefaults };
});

vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));
vi.mock("server-only", () => ({}));

beforeEach(() => {
  vi.resetAllMocks();
  installDefaults();
});
