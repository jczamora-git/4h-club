import { Pool } from "pg";
import { drizzle, NodePgDatabase } from "drizzle-orm/node-postgres";
import * as schema from "./schema";

export type AppDatabase = NodePgDatabase<typeof schema>;

const globalForDb = globalThis as unknown as {
  __fourHDb?: AppDatabase;
  __fourHDbInitPromise?: Promise<AppDatabase>;
  __fourHPool?: Pool;
};

function sanitizeErrorMessage(message: string): string {
  return message.replace(/postgres(?:ql)?:\/\/[^\s'"]+/gi, "[REDACTED_DB_URI]");
}

function classifyDatabaseError(err: unknown): {
  category: "DB:CONFIG" | "DB:CONNECT" | "DB:SCHEMA" | "DB:SQL";
  code?: string;
  message: string;
} {
  const e = err as { code?: string; message?: string; errno?: string; syscall?: string };
  const code = e?.code || e?.errno;
  const rawMessage = e?.message || String(err);
  const message = sanitizeErrorMessage(rawMessage);

  if (
    message.includes("must be configured") ||
    message.includes("Invalid URL")
  ) {
    return { category: "DB:CONFIG", code, message };
  }
  if (
    code === "42P01" ||
    code === "42703" ||
    code === "42883" ||
    code === "42P07"
  ) {
    return { category: "DB:SCHEMA", code, message };
  }
  if (
    code === "ENOTFOUND" ||
    code === "EAI_AGAIN" ||
    code === "ENETUNREACH" ||
    code === "ECONNREFUSED" ||
    code === "ETIMEDOUT" ||
    code === "28P01" ||
    code === "28000" ||
    code === "SELF_SIGNED_CERT_IN_CHAIN" ||
    code === "DEPTH_ZERO_SELF_SIGNED_CERT" ||
    code === "UNABLE_TO_VERIFY_LEAF_SIGNATURE" ||
    /ssl|certificate|timeout|connect/i.test(message)
  ) {
    return { category: "DB:CONNECT", code, message };
  }
  return { category: "DB:SQL", code, message };
}

export function logDatabaseError(context: string, err: unknown): void {
  const { category, code, message } = classifyDatabaseError(err);
  console.error(
    `[${category}] (${context})${code ? ` code=${code}` : ""}: ${message}`
  );
}

function shouldUseSsl(connectionString: string): boolean {
  if (process.env.DATABASE_SSL === "false") return false;
  if (process.env.DATABASE_SSL === "true") return true;
  try {
    const parsed = new URL(connectionString);
    const host = parsed.hostname.toLowerCase();
    return host !== "localhost" && host !== "127.0.0.1" && host !== "::1";
  } catch {
    return process.env.NODE_ENV === "production";
  }
}

function normalizePgConnectionString(connectionString: string, useSsl: boolean): string {
  if (!useSsl) return connectionString;
  try {
    const parsed = new URL(connectionString);
    // Strip sslmode so pg's connection-string parser does not override explicit ssl options.
    parsed.searchParams.delete("sslmode");
    return parsed.toString();
  } catch {
    return connectionString;
  }
}

function getDatabaseUrl(): string | undefined {
  return (
    process.env.DATABASE_URL ||
    process.env.POSTGRES_URL ||
    process.env.POSTGRES_URL_NON_POOLING ||
    undefined
  );
}

async function initDb(): Promise<AppDatabase> {
  const rawConnectionString = getDatabaseUrl();
  if (!rawConnectionString) {
    const err = new Error(
      "DATABASE_URL (or POSTGRES_URL) must be configured for Supabase PostgreSQL."
    );
    logDatabaseError("initDb config", err);
    throw err;
  }

  const useSsl = shouldUseSsl(rawConnectionString);
  const connectionString = normalizePgConnectionString(rawConnectionString, useSsl);

  const pool =
    globalForDb.__fourHPool ??
    new Pool({
      connectionString,
      max: Number(process.env.PG_POOL_MAX) || (process.env.VERCEL ? 5 : 10),
      connectionTimeoutMillis: 10000,
      idleTimeoutMillis: 30000,
      ssl: useSsl ? { rejectUnauthorized: false } : undefined,
    });

  if (!globalForDb.__fourHPool) {
    pool.on("error", (err) => {
      logDatabaseError("pg.Pool idle client", err);
    });
    globalForDb.__fourHPool = pool;
  }

  try {
    await pool.query("SELECT 1");
  } catch (err) {
    logDatabaseError("initDb SELECT 1", err);
    globalForDb.__fourHPool = undefined;
    await pool.end().catch(() => {});
    throw err;
  }

  const db = drizzle(pool, { schema });
  globalForDb.__fourHDb = db;
  return db;
}

export async function getDb(): Promise<AppDatabase> {
  if (globalForDb.__fourHDb) {
    return globalForDb.__fourHDb;
  }
  if (!globalForDb.__fourHDbInitPromise) {
    globalForDb.__fourHDbInitPromise = initDb().catch((err) => {
      globalForDb.__fourHDbInitPromise = undefined;
      throw err;
    });
  }
  return globalForDb.__fourHDbInitPromise;
}

export { schema };
