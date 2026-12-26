import { NextResponse } from "next/server";
import { getPrismaHttp } from "@/lib/db/prisma";

export const dynamic = "force-dynamic";

/**
 * Production liveness & readiness health check.
 * - `?quick=1` returns process liveness immediately without hitting Postgres.
 * - Default runs a lightweight `SELECT 1` probe against Postgres/Neon.
 */
export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const quick = searchParams.get("quick") === "1";

  const authConfigured = Boolean(process.env.BETTER_AUTH_SECRET?.trim());
  const dbConfigured = Boolean(process.env.DATABASE_URL?.trim());
  const timestamp = new Date().toISOString();

  if (quick) {
    return NextResponse.json(
      {
        ok: true,
        status: "alive",
        env: { authConfigured, dbConfigured },
        timestamp,
      },
      {
        status: 200,
        headers: { "Cache-Control": "no-store" },
      },
    );
  }

  if (!dbConfigured) {
    return NextResponse.json(
      {
        ok: false,
        status: "degraded",
        database: "unconfigured",
        env: { authConfigured, dbConfigured },
        timestamp,
      },
      {
        status: 503,
        headers: { "Cache-Control": "no-store" },
      },
    );
  }

  try {
    const prisma = getPrismaHttp();
    await prisma.$queryRaw`SELECT 1`;
    return NextResponse.json(
      {
        ok: true,
        status: "healthy",
        database: "connected",
        env: { authConfigured, dbConfigured },
        timestamp,
      },
      {
        status: 200,
        headers: { "Cache-Control": "no-store" },
      },
    );
  } catch {
    return NextResponse.json(
      {
        ok: false,
        status: "unhealthy",
        database: "error",
        env: { authConfigured, dbConfigured },
        timestamp,
      },
      {
        status: 503,
        headers: { "Cache-Control": "no-store" },
      },
    );
  }
}
