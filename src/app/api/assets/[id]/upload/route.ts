import { NextResponse } from "next/server";
import { getAuthenticatedUser } from "@/lib/auth-session";
import { getPrismaHttp } from "@/lib/db/prisma";
import { canEdit, resolveEffectiveRole } from "@/lib/collab/permissions";
import { buildAssetStorageKey } from "@/lib/storage/r2";

const MAX_DB_ASSET_BYTES = 10 * 1024 * 1024; // 10 MB

export async function PUT(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const user = await getAuthenticatedUser(request);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await context.params;
  const url = new URL(request.url);
  const noteId =
    url.searchParams.get("noteId")?.trim() ||
    request.headers.get("x-note-id")?.trim() ||
    "";

  if (!id || !noteId) {
    return NextResponse.json(
      { error: "assetId and noteId are required." },
      { status: 400 },
    );
  }

  const prisma = getPrismaHttp();
  const note = await prisma.note.findFirst({
    where: { id: noteId, deletedAt: null },
    select: { id: true, userId: true },
  });

  if (!note) {
    return NextResponse.json(
      { error: "Parent note not found in cloud database yet." },
      { status: 409 },
    );
  }

  if (note.userId !== user.id) {
    const access = await resolveEffectiveRole(prisma, noteId, user.id);
    if (!canEdit(access.role)) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
  }

  const buffer = await request.arrayBuffer();
  if (buffer.byteLength > MAX_DB_ASSET_BYTES) {
    return NextResponse.json(
      { error: "Asset exceeds 10 MB Postgres fallback limit." },
      { status: 413 },
    );
  }

  const bytes = new Uint8Array(buffer);
  const mime =
    request.headers.get("content-type")?.trim() || "application/octet-stream";
  const rawName = request.headers.get("x-file-name");
  const name = rawName ? decodeURIComponent(rawName) : null;
  const storageKey = `db:${buildAssetStorageKey(user.id, noteId, id)}`;

  const existing = await prisma.asset.findUnique({
    where: { id },
    select: { userId: true },
  });
  if (existing && existing.userId !== user.id) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const saved = await prisma.asset.upsert({
    where: { id },
    create: {
      id,
      userId: user.id,
      noteId,
      storageKey,
      mime,
      name,
      size: bytes.byteLength,
      data: bytes,
      createdAt: new Date(),
    },
    update: {
      storageKey,
      mime,
      ...(name !== null ? { name } : {}),
      size: bytes.byteLength,
      data: bytes,
      deletedAt: null,
    },
    select: {
      storageKey: true,
      size: true,
      serverUpdatedAt: true,
    },
  });

  return NextResponse.json({
    storageKey: saved.storageKey,
    size: saved.size,
    serverUpdatedAt: saved.serverUpdatedAt.toISOString(),
  });
}
