import { neonConfig } from "@neondatabase/serverless";
import { PrismaNeon, PrismaNeonHttp } from "@prisma/adapter-neon";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";

type GlobalWithPrisma = typeof globalThis & {
  __smritiPrisma?: PrismaClient;
  __smritiPrismaUrl?: string;
  __smritiPrismaHttp?: PrismaClient;
  __smritiPrismaHttpUrl?: string;
};

export function isCloudflareWorkerRuntime(): boolean {
  return (
    typeof navigator !== "undefined" &&
    navigator.userAgent === "Cloudflare-Workers"
  );
}

function isLocalPostgresUrl(connectionString: string): boolean {
  try {
    const parsed = new URL(connectionString);
    const host = parsed.hostname.toLowerCase();
    return (
      host === "localhost" ||
      host === "127.0.0.1" ||
      host === "::1" ||
      host === "postgres" ||
      host === "db"
    );
  } catch {
    return false;
  }
}

function createPrismaClient(connectionString: string): PrismaClient {
  if (!isCloudflareWorkerRuntime() && isLocalPostgresUrl(connectionString)) {
    const adapter = new PrismaPg({ connectionString });
    return new PrismaClient({ adapter });
  }

  // Ensure WebSocket constructor exists when running @neondatabase/serverless on older Node runtimes.
  if (
    !isCloudflareWorkerRuntime() &&
    typeof globalThis.WebSocket === "undefined"
  ) {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const ws = require("ws") as typeof WebSocket;
    neonConfig.webSocketConstructor = ws;
  }

  const adapter = new PrismaNeon({ connectionString });
  return new PrismaClient({ adapter });
}

function createPrismaHttpClient(connectionString: string): PrismaClient {
  if (!isCloudflareWorkerRuntime() && isLocalPostgresUrl(connectionString)) {
    const adapter = new PrismaPg({ connectionString });
    return new PrismaClient({ adapter });
  }

  const adapter = new PrismaNeonHttp(connectionString, {});
  return new PrismaClient({ adapter });
}

/**
 * Returns a stateless HTTP-backed PrismaClient on Neon (safe to cache across
 * Cloudflare Worker requests — no WebSocket pool, no per-request WASM init).
 * Use for read-only and single-query routes (anything that does not call `$transaction`).
 */
export function getPrismaHttp(): PrismaClient {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error(
      "DATABASE_URL is not configured. Set it in .env or your deployment environment.",
    );
  }

  const g = globalThis as GlobalWithPrisma;
  if (!g.__smritiPrismaHttp || g.__smritiPrismaHttpUrl !== connectionString) {
    g.__smritiPrismaHttp = createPrismaHttpClient(connectionString);
    g.__smritiPrismaHttpUrl = connectionString;
  }

  return g.__smritiPrismaHttp;
}

/**
 * Returns a PrismaClient configured for either Neon (Cloudflare Workers / serverless)
 * or local Postgres (Node.js / Docker Compose), initialized lazily at request time.
 * Supports interactive `$transaction` via WebSocket on Neon.
 */
export function getPrisma(): PrismaClient {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error(
      "DATABASE_URL is not configured. Set it in .env or your deployment environment.",
    );
  }

  // Avoid sharing WebSocket/TCP pools across isolated Cloudflare Worker requests.
  if (isCloudflareWorkerRuntime()) {
    return createPrismaClient(connectionString);
  }

  const g = globalThis as GlobalWithPrisma;
  const hasCollabDelegates = Boolean(
    (g.__smritiPrisma as unknown as Record<string, unknown> | undefined)
      ?.shareInvite,
  );
  if (
    !g.__smritiPrisma ||
    g.__smritiPrismaUrl !== connectionString ||
    !hasCollabDelegates
  ) {
    g.__smritiPrisma = createPrismaClient(connectionString);
    g.__smritiPrismaUrl = connectionString;
  }

  return g.__smritiPrisma;
}
