import { NextResponse } from "next/server";
import { getAuthenticatedUser } from "@/lib/auth-session";
import { getPrisma } from "@/lib/db/prisma";
import type { SyncPullResponse } from "@/lib/sync/types";

export async function GET(request: Request) {
  const user = await getAuthenticatedUser(request);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const url = new URL(request.url);
  const sinceParam = url.searchParams.get("since");
  let sinceDate: Date | undefined;

  if (sinceParam) {
    const parsed = new Date(sinceParam);
    if (Number.isNaN(parsed.getTime())) {
      return NextResponse.json(
        { error: "Invalid since timestamp." },
        { status: 400 },
      );
    }
    sinceDate = parsed;
  }

  const prisma = getPrisma();
  const serverTime = new Date().toISOString();

  const where = {
    userId: user.id,
    ...(sinceDate ? { serverUpdatedAt: { gt: sinceDate } } : {}),
  };

  const [folderRows, noteRows, stickyRows, assetRows] = await Promise.all([
    prisma.folder.findMany({ where, orderBy: { serverUpdatedAt: "asc" } }),
    prisma.note.findMany({ where, orderBy: { serverUpdatedAt: "asc" } }),
    prisma.stickyNote.findMany({ where, orderBy: { serverUpdatedAt: "asc" } }),
    prisma.asset.findMany({
      where,
      orderBy: { serverUpdatedAt: "asc" },
      select: {
        id: true,
        noteId: true,
        storageKey: true,
        mime: true,
        name: true,
        size: true,
        createdAt: true,
        serverUpdatedAt: true,
        deletedAt: true,
      },
    }),
  ]);

  const response: SyncPullResponse = {
    folders: folderRows
      .filter((row) => row.deletedAt === null)
      .map((row) => ({
        id: row.id,
        name: row.name,
        isTrashed: row.isTrashed,
        createdAt: row.createdAt.toISOString(),
        updatedAt: row.updatedAt.toISOString(),
        serverUpdatedAt: row.serverUpdatedAt.toISOString(),
      })),
    notes: noteRows
      .filter((row) => row.deletedAt === null)
      .map((row) => ({
        id: row.id,
        folderId: row.folderId,
        parentId: row.parentId,
        title: row.title,
        content: row.content,
        kind: row.kind === "sketchbook" ? "sketchbook" : "note",
        sketchbookData: row.sketchbookData,
        isPinned: row.isPinned,
        isTrashed: row.isTrashed,
        createdAt: row.createdAt.toISOString(),
        updatedAt: row.updatedAt.toISOString(),
        lastOpenedAt: row.lastOpenedAt ? row.lastOpenedAt.toISOString() : null,
        trashedAt: row.trashedAt ? row.trashedAt.toISOString() : null,
        trashedWithFolderId: row.trashedWithFolderId,
        serverUpdatedAt: row.serverUpdatedAt.toISOString(),
      })),
    stickyNotes: stickyRows
      .filter((row) => row.deletedAt === null)
      .map((row) => ({
        id: row.id,
        content: row.content,
        color: row.color,
        isPinned: row.isPinned,
        createdAt: row.createdAt.toISOString(),
        updatedAt: row.updatedAt.toISOString(),
        serverUpdatedAt: row.serverUpdatedAt.toISOString(),
      })),
    assets: assetRows
      .filter((row) => row.deletedAt === null)
      .map((row) => ({
        id: row.id,
        noteId: row.noteId,
        storageKey: row.storageKey,
        mime: row.mime,
        name: row.name,
        size: row.size,
        createdAt: row.createdAt.toISOString(),
        serverUpdatedAt: row.serverUpdatedAt.toISOString(),
      })),
    deleted: {
      folders: folderRows
        .filter((row) => row.deletedAt !== null)
        .map((row) => row.id),
      notes: noteRows
        .filter((row) => row.deletedAt !== null)
        .map((row) => row.id),
      stickyNotes: stickyRows
        .filter((row) => row.deletedAt !== null)
        .map((row) => row.id),
      assets: assetRows
        .filter((row) => row.deletedAt !== null)
        .map((row) => row.id),
    },
    serverTime,
  };

  return NextResponse.json(response);
}
