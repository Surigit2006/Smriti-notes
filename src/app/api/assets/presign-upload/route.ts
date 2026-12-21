import { NextResponse } from "next/server";
import { getAuthenticatedUser } from "@/lib/auth-session";
import {
  buildAssetStorageKey,
  createPresignedUploadUrl,
  isR2Configured,
} from "@/lib/storage/r2";

const MAX_R2_ASSET_BYTES = 50 * 1024 * 1024; // 50 MB
const MAX_DB_ASSET_BYTES = 10 * 1024 * 1024; // 10 MB Neon bytea fallback

export async function POST(request: Request) {
  const user = await getAuthenticatedUser(request);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: {
    assetId?: unknown;
    noteId?: unknown;
    mime?: unknown;
    size?: unknown;
  };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const assetId = typeof body.assetId === "string" ? body.assetId.trim() : "";
  const noteId = typeof body.noteId === "string" ? body.noteId.trim() : "";
  const mime =
    typeof body.mime === "string" && body.mime.trim()
      ? body.mime.trim()
      : "application/octet-stream";
  const size = typeof body.size === "number" ? body.size : -1;

  if (!assetId || !noteId) {
    return NextResponse.json(
      { error: "assetId and noteId are required." },
      { status: 400 },
    );
  }

  const r2Enabled = isR2Configured();
  const maxAllowed = r2Enabled ? MAX_R2_ASSET_BYTES : MAX_DB_ASSET_BYTES;

  if (!Number.isFinite(size) || size < 0 || size > maxAllowed) {
    return NextResponse.json(
      {
        error: r2Enabled
          ? "Asset size exceeds 50 MB limit or is invalid."
          : "Asset exceeds 10 MB Postgres fallback limit. Configure Cloudflare R2 for larger files.",
      },
      { status: 413 },
    );
  }

  const baseKey = buildAssetStorageKey(user.id, noteId, assetId);

  if (r2Enabled) {
    const uploadUrl = await createPresignedUploadUrl({
      key: baseKey,
      contentType: mime,
    });
    return NextResponse.json({
      mode: "r2",
      uploadUrl,
      storageKey: baseKey,
    });
  }

  const dbStorageKey = `db:${baseKey}`;
  const uploadUrl = `/api/assets/${encodeURIComponent(assetId)}/upload?noteId=${encodeURIComponent(noteId)}`;

  return NextResponse.json({
    mode: "db",
    uploadUrl,
    storageKey: dbStorageKey,
  });
}
