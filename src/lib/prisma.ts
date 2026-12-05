import { Pool } from "pg";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
  pgPool: Pool | undefined;
  prismaConnectionString: string | undefined;
};

function createPrismaClient(connectionString: string | undefined): PrismaClient {
  const isRemoteSupabase =
    typeof connectionString === "string" &&
    (connectionString.includes("supabase.com") ||
      connectionString.includes("supabase.co"));

  const pool = new Pool({
    connectionString,
    max: 10,
    ssl: isRemoteSupabase ? { rejectUnauthorized: false } : undefined,
  });

  if (process.env.NODE_ENV !== "production") {
    globalForPrisma.pgPool?.end().catch(() => {});
    globalForPrisma.pgPool = pool;
    globalForPrisma.prismaConnectionString = connectionString;
  }

  const adapter = new PrismaPg(pool);

  return new PrismaClient({
    adapter,
    log: process.env.NODE_ENV === "development" ? ["error", "warn"] : ["error"],
  });
}

const currentUrl = process.env.DATABASE_URL;

export const prisma =
  globalForPrisma.prisma && globalForPrisma.prismaConnectionString === currentUrl
    ? globalForPrisma.prisma
    : createPrismaClient(currentUrl);

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}
