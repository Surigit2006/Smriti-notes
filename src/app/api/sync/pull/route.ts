import { NextResponse } from "next/server";
import { getAuthenticatedUser } from "@/lib/auth-session";
import { getPrismaHttp } from "@/lib/db/prisma";
import type { CollaboratorRole } from "@/lib/collab/types";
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

  const prisma = getPrismaHttp();
  const serverTime = new Date().toISOString();

  const where = {
    userId: user.id,
    ...(sinceDate ? { serverUpdatedAt: { gt: sinceDate } } : {}),
  };

  // Fetch explicit note & folder collaborator memberships so shared notes (and their assets) pull smoothly.
  const now = new Date();
  const [memberships, folderMemberships] = await Promise.all([
    prisma.noteCollaborator.findMany({
      where: {
        userId: user.id,
        OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
      },
      select: { noteId: true, role: true, createdAt: true, updatedAt: true },
    }),
    prisma.folderCollaborator.findMany({
      where: { userId: user.id },
      select: { folderId: true, role: true, createdAt: true, updatedAt: true },
    }),
  ]);

  const sharedRoleByNoteId = new Map<string, CollaboratorRole>();
  const newlySharedIds: string[] = [];
  for (const m of memberships) {
    sharedRoleByNoteId.set(m.noteId, m.role as CollaboratorRole);
    if (!sinceDate || m.updatedAt > sinceDate || m.createdAt > sinceDate) {
      newlySharedIds.push(m.noteId);
    }
  }
  const directSharedIds = Array.from(sharedRoleByNoteId.keys());

  const sharedRoleByFolderId = new Map<string, CollaboratorRole>();
  const newlySharedFolderIds: string[] = [];
  for (const fm of folderMemberships) {
    sharedRoleByFolderId.set(fm.folderId, fm.role as CollaboratorRole);
    if (!sinceDate || fm.updatedAt > sinceDate || fm.createdAt > sinceDate) {
      newlySharedFolderIds.push(fm.folderId);
    }
  }
  const directSharedFolderIds = Array.from(sharedRoleByFolderId.keys());

  const noteInclude = {
    user: { select: { name: true } },
    folder: { select: { isPrivate: true, sharePolicy: true, isPublic: true } },
    _count: {
      select: {
        collaborators: {
          where: { OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] },
        },
      },
    },
  };

  const [
    workspaceRows,
    folderRows,
    sharedFolderRows,
    ownedNoteRows,
    sharedNoteRows,
    folderSharedNoteRows,
    childSharedRows,
    stickyRows,
    ownedAssetRows,
  ] = await Promise.all([
    prisma.workspace.findMany({ where, orderBy: { serverUpdatedAt: "asc" } }),
    prisma.folder.findMany({ where, orderBy: { serverUpdatedAt: "asc" } }),
    directSharedFolderIds.length > 0
      ? prisma.folder.findMany({
          where: {
            id: { in: directSharedFolderIds },
            userId: { not: user.id },
            ...(sinceDate
              ? {
                  OR: [
                    { serverUpdatedAt: { gt: sinceDate } },
                    ...(newlySharedFolderIds.length > 0
                      ? [{ id: { in: newlySharedFolderIds } }]
                      : []),
                  ],
                }
              : {}),
          },
          orderBy: { serverUpdatedAt: "asc" },
        })
      : Promise.resolve([]),
    prisma.note.findMany({
      where,
      orderBy: { serverUpdatedAt: "asc" },
      include: noteInclude,
    }),
    directSharedIds.length > 0
      ? prisma.note.findMany({
          where: {
            id: { in: directSharedIds },
            userId: { not: user.id },
            ...(sinceDate
              ? {
                  OR: [
                    { serverUpdatedAt: { gt: sinceDate } },
                    ...(newlySharedIds.length > 0
                      ? [{ id: { in: newlySharedIds } }]
                      : []),
                  ],
                }
              : {}),
          },
          orderBy: { serverUpdatedAt: "asc" },
          include: noteInclude,
        })
      : Promise.resolve([]),
    directSharedFolderIds.length > 0
      ? prisma.note.findMany({
          where: {
            folderId: { in: directSharedFolderIds },
            userId: { not: user.id },
            ...(sinceDate
              ? {
                  OR: [
                    { serverUpdatedAt: { gt: sinceDate } },
                    ...(newlySharedFolderIds.length > 0
                      ? [{ folderId: { in: newlySharedFolderIds } }]
                      : []),
                  ],
                }
              : {}),
          },
          orderBy: { serverUpdatedAt: "asc" },
          include: noteInclude,
        })
      : Promise.resolve([]),
    directSharedIds.length > 0
      ? prisma.note.findMany({
          where: {
            parentId: { in: directSharedIds },
            userId: { not: user.id },
            ...(sinceDate
              ? {
                  OR: [
                    { serverUpdatedAt: { gt: sinceDate } },
                    ...(newlySharedIds.length > 0
                      ? [{ parentId: { in: newlySharedIds } }]
                      : []),
                  ],
                }
              : {}),
          },
          orderBy: { serverUpdatedAt: "asc" },
          include: noteInclude,
        })
      : Promise.resolve([]),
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

  const sharedNoteIdsAll = Array.from(
    new Set([
      ...sharedNoteRows.map((n) => n.id),
      ...folderSharedNoteRows.map((n) => n.id),
      ...childSharedRows.map((n) => n.id),
    ]),
  );

  const newlySharedNoteIdsAll = Array.from(
    new Set([
      ...newlySharedIds,
      ...folderSharedNoteRows
        .filter((n) => n.folderId && newlySharedFolderIds.includes(n.folderId))
        .map((n) => n.id),
      ...childSharedRows
        .filter((n) => n.parentId && newlySharedIds.includes(n.parentId))
        .map((n) => n.id),
    ]),
  );

  const sharedAssetRows =
    sharedNoteIdsAll.length > 0
      ? await prisma.asset.findMany({
          where: {
            noteId: { in: sharedNoteIdsAll },
            userId: { not: user.id },
            ...(sinceDate
              ? {
                  OR: [
                    { serverUpdatedAt: { gt: sinceDate } },
                    ...(newlySharedNoteIdsAll.length > 0
                      ? [{ noteId: { in: newlySharedNoteIdsAll } }]
                      : []),
                  ],
                }
              : {}),
          },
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
        })
      : [];

  for (const fNote of folderSharedNoteRows) {
    if (!sharedRoleByNoteId.has(fNote.id) && fNote.folderId) {
      const inherited = sharedRoleByFolderId.get(fNote.folderId);
      if (inherited) {
        sharedRoleByNoteId.set(fNote.id, inherited);
      }
    }
  }

  // Inherit role from shared parent for subpages without an explicit membership row
  for (const child of childSharedRows) {
    if (!sharedRoleByNoteId.has(child.id) && child.parentId) {
      const inherited = sharedRoleByNoteId.get(child.parentId);
      if (inherited) {
        sharedRoleByNoteId.set(child.id, inherited);
      }
    }
  }

  const combinedFoldersMap = new Map<string, (typeof folderRows)[number]>();
  for (const f of folderRows) combinedFoldersMap.set(f.id, f);
  for (const f of sharedFolderRows) {
    if (!combinedFoldersMap.has(f.id)) combinedFoldersMap.set(f.id, f);
  }
  const allFolders = Array.from(combinedFoldersMap.values());

  const combinedNotesMap = new Map<string, (typeof ownedNoteRows)[number]>();
  for (const n of ownedNoteRows) combinedNotesMap.set(n.id, n);
  for (const n of sharedNoteRows) {
    if (!combinedNotesMap.has(n.id)) combinedNotesMap.set(n.id, n);
  }
  for (const n of folderSharedNoteRows) {
    if (!combinedNotesMap.has(n.id)) combinedNotesMap.set(n.id, n);
  }
  for (const n of childSharedRows) {
    if (!combinedNotesMap.has(n.id)) combinedNotesMap.set(n.id, n);
  }
  const noteRows = Array.from(combinedNotesMap.values());

  const combinedAssetsMap = new Map<string, (typeof ownedAssetRows)[number]>();
  for (const a of ownedAssetRows) combinedAssetsMap.set(a.id, a);
  for (const a of sharedAssetRows) {
    if (!combinedAssetsMap.has(a.id)) combinedAssetsMap.set(a.id, a);
  }
  const assetRows = Array.from(combinedAssetsMap.values());

  const response: SyncPullResponse = {
    workspaces: workspaceRows
      .filter((row) => row.deletedAt === null)
      .map((row) => ({
        id: row.id,
        name: row.name,
        icon: row.icon,
        isDefault: row.isDefault,
        createdAt: row.createdAt.toISOString(),
        updatedAt: row.updatedAt.toISOString(),
        serverUpdatedAt: row.serverUpdatedAt.toISOString(),
      })),
    folders: allFolders
      .filter((row) => row.deletedAt === null)
      .map((row) => ({
        id: row.id,
        workspaceId: row.userId === user.id ? row.workspaceId : null,
        name: row.name,
        isTrashed: row.isTrashed,
        isPrivate: row.isPrivate,
        sharePolicy: row.sharePolicy,
        isPublic: row.isPublic,
        sharedRole:
          row.userId === user.id
            ? "OWNER"
            : (sharedRoleByFolderId.get(row.id) ?? "VIEWER"),
        createdAt: row.createdAt.toISOString(),
        updatedAt: row.updatedAt.toISOString(),
        serverUpdatedAt: row.serverUpdatedAt.toISOString(),
      })),
    notes: noteRows
      .filter((row) => row.deletedAt === null)
      .map((row) => {
        const folderShared =
          Boolean(row.folder) &&
          (!row.folder!.isPrivate ||
            row.folder!.isPublic ||
            row.folder!.sharePolicy !== "PRIVATE");
        const noteSharedOrPublic =
          row.userId !== user.id ||
          row._count.collaborators > 0 ||
          row.isPublic ||
          row.sharePolicy !== "PRIVATE" ||
          folderShared;
        return {
          id: row.id,
          ownerId: row.userId,
          ownerName: row.user.name,
          sharedRole:
            row.userId === user.id
              ? "OWNER"
              : (sharedRoleByNoteId.get(row.id) ?? "VIEWER"),
          isLocked: row.isLocked,
          isPublic: row.isPublic,
          isSharedOrPublic: noteSharedOrPublic,
          workspaceId: row.userId === user.id ? row.workspaceId : null,
          folderId: row.userId === user.id ? row.folderId : null,
          parentId: row.parentId,
          title: row.title,
          content: row.content,
          kind: row.kind === "sketchbook" ? "sketchbook" : "note",
          icon: row.icon,
          cover: row.cover,
          sketchbookData: row.sketchbookData,
          isPinned: row.isPinned,
          isTrashed: row.isTrashed,
          createdAt: row.createdAt.toISOString(),
          updatedAt: row.updatedAt.toISOString(),
          lastOpenedAt: row.lastOpenedAt ? row.lastOpenedAt.toISOString() : null,
          trashedAt: row.trashedAt ? row.trashedAt.toISOString() : null,
          trashedWithFolderId: row.trashedWithFolderId,
          serverUpdatedAt: row.serverUpdatedAt.toISOString(),
        };
      }),
    stickyNotes: stickyRows
      .filter((row) => row.deletedAt === null)
      .map((row) => ({
        id: row.id,
        workspaceId: row.workspaceId,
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
      workspaces: workspaceRows
        .filter((row) => row.deletedAt !== null)
        .map((row) => row.id),
      folders: allFolders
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
