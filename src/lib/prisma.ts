import "server-only";
import { Pool } from "pg";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
  pgPool: Pool | undefined;
  prismaConnectionString: string | undefined;
};

function getDatabaseUrl(): string {
  const connectionString = process.env.DATABASE_URL?.trim();
  if (!connectionString) {
    throw new Error("Invalid server environment configuration: DATABASE_URL");
  }
  return connectionString;
}

function shouldUseSsl(connectionString: string): boolean {
  return /supabase\.com|supabase\.co|pooler\.supabase\.com/i.test(connectionString);
}

function createPrismaClient(connectionString: string): PrismaClient {
  const pool = new Pool({
    connectionString,
    max: 10,
    ssl: shouldUseSsl(connectionString) ? true : undefined,
  });

  if (process.env.NODE_ENV !== "production") {
    globalForPrisma.pgPool?.end().catch(() => undefined);
    globalForPrisma.pgPool = pool;
    globalForPrisma.prismaConnectionString = connectionString;
  }

  const adapter = new PrismaPg(pool);

  return new PrismaClient({
    adapter,
    log: process.env.NODE_ENV === "development" ? ["error", "warn"] : ["error"],
  });
}

const currentUrl = getDatabaseUrl();

export const prisma =
  globalForPrisma.prisma && globalForPrisma.prismaConnectionString === currentUrl
    ? globalForPrisma.prisma
    : createPrismaClient(currentUrl);

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}
