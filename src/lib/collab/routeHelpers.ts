import { NextResponse } from "next/server";
import { AcidConflictError } from "./acidPersistence";
import { base64ToUint8Array, uint8ArrayToBase64 } from "./types";

export { base64ToUint8Array, uint8ArrayToBase64 };

export function parseShareTokenFromRequest(request: Request): string | null {
  const header = request.headers.get("x-share-token")?.trim();
  if (header) return header;
  try {
    const url = new URL(request.url);
    const param = url.searchParams.get("shareToken")?.trim();
    return param || null;
  } catch {
    return null;
  }
}

export function handleAcidError(error: unknown): NextResponse {
  if (error instanceof AcidConflictError) {
    return NextResponse.json(
      { error: error.message, code: error.code },
      { status: error.status },
    );
  }
  const code =
    error && typeof error === "object"
      ? (error as { code?: string }).code
      : undefined;
  const msg = error instanceof Error ? error.message : String(error ?? "");
  const lower = msg.toLowerCase();

  if (
    code === "P2021" ||
    code === "42P01" ||
    lower.includes("does not exist") ||
    lower.includes("42p01")
  ) {
    return NextResponse.json(
      {
        error:
          "Collaboration database tables have not been pushed yet. Run npx prisma db push against Neon Postgres.",
        code: "schema_not_migrated",
      },
      { status: 503 },
    );
  }
  if (
    code === "P1001" ||
    code === "P1002" ||
    lower.includes("econnrefused") ||
    lower.includes("fetch failed") ||
    lower.includes("timeout")
  ) {
    return NextResponse.json(
      {
        error: "Cloud database is currently unreachable.",
        code: "database_unreachable",
      },
      { status: 503 },
    );
  }
  console.error("[Collab API Error]", error);
  return NextResponse.json(
    { error: "Internal collaboration server error." },
    { status: 500 },
  );
}
