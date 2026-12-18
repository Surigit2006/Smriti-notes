import { neonConfig } from "@neondatabase/serverless";
import { PrismaNeon } from "@prisma/adapter-neon";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";

type GlobalWithPrisma = typeof globalThis & {
  __smritiPrisma?: PrismaClient;
  __smritiPrismaUrl?: string;
};

function isCloudflareWorkerRuntime(): boolean {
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

/**
 * Returns a PrismaClient configured for either Neon (Cloudflare Workers / serverless)
 * or local Postgres (Node.js / Docker Compose), initialized lazily at request time.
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
