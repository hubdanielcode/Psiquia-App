import "server-only";
import fs from "node:fs";
import path from "node:path";
import { Pool } from "pg";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/prisma/generated/prisma/client";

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

function resolveSupabaseCa(): string | undefined {
  const inline = process.env.DATABASE_SSL_CA?.trim();
  if (inline) {
    if (inline.includes("BEGIN CERTIFICATE")) {
      return inline.replace(/\\n/g, "\n");
    }
    const decoded = Buffer.from(inline, "base64").toString("utf8");
    if (decoded.includes("BEGIN CERTIFICATE")) {
      return decoded;
    }
  }

  const caPath =
    process.env.DATABASE_SSL_CA_PATH?.trim() ||
    path.join(process.cwd(), "src", "prisma", "prod-ca-2021.crt");
  if (fs.existsSync(caPath)) {
    return fs.readFileSync(caPath, "utf8");
  }

  return undefined;
}

function resolvePoolMax(): number {
  const parsed = Number(process.env.DATABASE_POOL_MAX);
  if (Number.isInteger(parsed) && parsed >= 1 && parsed <= 20) {
    return parsed;
  }
  return process.env.NODE_ENV === "production" ? 5 : 10;
}

function createPrismaClient(connectionString: string): PrismaClient {
  const useSsl = shouldUseSsl(connectionString);
  const ca = useSsl ? resolveSupabaseCa() : undefined;
  const pool = new Pool({
    connectionString,
    max: resolvePoolMax(),
    idleTimeoutMillis: 20_000,
    connectionTimeoutMillis: 10_000,
    ssl: useSsl ? { rejectUnauthorized: true, ...(ca ? { ca } : {}) } : undefined,
  });

  if (globalForPrisma.pgPool && globalForPrisma.prismaConnectionString !== connectionString) {
    globalForPrisma.pgPool.end().catch(() => undefined);
  }
  globalForPrisma.pgPool = pool;
  globalForPrisma.prismaConnectionString = connectionString;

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

// Cache singleton across warm serverless invocations as well as dev HMR.
globalForPrisma.prisma = prisma;
