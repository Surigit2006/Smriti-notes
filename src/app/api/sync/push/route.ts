import { NextResponse } from "next/server";
import type { Prisma, PrismaClient } from "@/generated/prisma/client";
import { getAuthenticatedUser } from "@/lib/auth-session";
import {
  getPrisma,
  getPrismaHttp,
  isCloudflareWorkerRuntime,
} from "@/lib/db/prisma";
import {
  canManageSharing,
  canModifyContent,
  resolveEffectiveRole,
} from "@/lib/collab/permissions";
import { deleteR2Object, isR2Configured } from "@/lib/storage/r2";
import type {
  SyncAssetPayload,
  SyncEntityType,
  SyncFolderPayload,
  SyncMutationInput,
  SyncNotePayload,
  SyncPushRequest,
  SyncPushResponse,
  SyncStickyNotePayload,
  SyncWorkspacePayload,
} from "@/lib/sync/types";

export const dynamic = "force-dynamic";

const ENTITY_ORDER: Record<SyncEntityType, number> = {
  workspace: 0,
  folder: 1,
  note: 2,
  stickyNote: 3,
  asset: 4,
};

function parseIsoDate(value: string | null | undefined, fallback: Date): Date {
  if (!value) return fallback;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? fallback : parsed;
}

function parseOptionalIsoDate(
  value: string | null | undefined,
): Date | null {
  if (!value) return null;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function sortMutations(mutations: SyncMutationInput[]): SyncMutationInput[] {
  const upserts = mutations
    .filter((m) => m.operation === "upsert")
    .sort((a, b) => ENTITY_ORDER[a.entityType] - ENTITY_ORDER[b.entityType]);
  const deletes = mutations
    .filter((m) => m.operation === "delete")
    .sort((a, b) => ENTITY_ORDER[b.entityType] - ENTITY_ORDER[a.entityType]);
  return [...upserts, ...deletes];
}

export async function POST(request: Request) {
  const user = await getAuthenticatedUser(request);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: SyncPushRequest;
  try {
    body = (await request.json()) as SyncPushRequest;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  if (!Array.isArray(body?.mutations)) {
    return NextResponse.json(
      { error: "mutations array is required." },
      { status: 400 },
    );
  }

  const shareToken =
    body.shareToken?.trim() ||
    request.headers.get("x-share-token")?.trim() ||
    null;

  const useHttpClient = isCloudflareWorkerRuntime();
  const appliedIds: SyncPushResponse["appliedIds"] = [];
  const rejected: SyncPushResponse["rejected"] = [];
  const r2KeysToDelete: string[] = [];

  const ordered = sortMutations(body.mutations);
  const now = new Date();

  const workspaceIdsToFetch = new Set<string>();
  const folderIdsToFetch = new Set<string>();
  const noteIdsToFetch = new Set<string>();
  const stickyIdsToFetch = new Set<string>();
  const assetIdsToFetch = new Set<string>();

  for (const m of ordered) {
    if (!m.entityId) continue;
    if (m.entityType === "workspace") {
      workspaceIdsToFetch.add(m.entityId);
    } else if (m.entityType === "folder") {
      folderIdsToFetch.add(m.entityId);
      const folderPayload = m.payload as SyncFolderPayload | null;
      if (folderPayload?.workspaceId) workspaceIdsToFetch.add(folderPayload.workspaceId);
    } else if (m.entityType === "note") {
      noteIdsToFetch.add(m.entityId);
      const notePayload = m.payload as SyncNotePayload | null;
      if (notePayload?.folderId) folderIdsToFetch.add(notePayload.folderId);
      if (notePayload?.workspaceId) workspaceIdsToFetch.add(notePayload.workspaceId);
    } else if (m.entityType === "stickyNote") {
      stickyIdsToFetch.add(m.entityId);
      const stickyPayload = m.payload as SyncStickyNotePayload | null;
      if (stickyPayload?.workspaceId) workspaceIdsToFetch.add(stickyPayload.workspaceId);
    } else if (m.entityType === "asset") {
      assetIdsToFetch.add(m.entityId);
      const assetPayload = m.payload as SyncAssetPayload | null;
      if (assetPayload?.noteId) noteIdsToFetch.add(assetPayload.noteId);
    }
  }

  const applyOrderedMutations = async (
    tx: PrismaClient | Prisma.TransactionClient,
  ) => {
      // Preload all referenced records in batched queries to avoid N+1 round-trips.
      const [
        existingWorkspaces,
        existingFolders,
        existingNotes,
        existingStickies,
        existingAssets,
      ] = await Promise.all([
          workspaceIdsToFetch.size > 0
            ? tx.workspace.findMany({
                where: { id: { in: Array.from(workspaceIdsToFetch) } },
                select: {
                  id: true,
                  userId: true,
                  updatedAt: true,
                  deletedAt: true,
                  serverUpdatedAt: true,
                },
              })
            : Promise.resolve([]),
          folderIdsToFetch.size > 0
            ? tx.folder.findMany({
                where: { id: { in: Array.from(folderIdsToFetch) } },
                select: {
                  id: true,
                  userId: true,
                  updatedAt: true,
                  deletedAt: true,
                  serverUpdatedAt: true,
                },
              })
            : Promise.resolve([]),
          noteIdsToFetch.size > 0
            ? tx.note.findMany({
                where: { id: { in: Array.from(noteIdsToFetch) } },
                select: {
                  id: true,
                  userId: true,
                  updatedAt: true,
                  deletedAt: true,
                  serverUpdatedAt: true,
                },
              })
            : Promise.resolve([]),
          stickyIdsToFetch.size > 0
            ? tx.stickyNote.findMany({
                where: { id: { in: Array.from(stickyIdsToFetch) } },
                select: {
                  id: true,
                  userId: true,
                  updatedAt: true,
                  deletedAt: true,
                  serverUpdatedAt: true,
                },
              })
            : Promise.resolve([]),
          assetIdsToFetch.size > 0
            ? tx.asset.findMany({
                where: { id: { in: Array.from(assetIdsToFetch) } },
                select: {
                  id: true,
                  userId: true,
                  storageKey: true,
                  deletedAt: true,
                  serverUpdatedAt: true,
                },
              })
            : Promise.resolve([]),
        ]);

      const workspaceMap = new Map(existingWorkspaces.map((w) => [w.id, w]));
      const folderMap = new Map(existingFolders.map((f) => [f.id, f]));
      const noteMap = new Map(existingNotes.map((n) => [n.id, n]));
      const stickyMap = new Map(existingStickies.map((s) => [s.id, s]));
      const assetMap = new Map(existingAssets.map((a) => [a.id, a]));

      for (const mutation of ordered) {
        const {
          seq,
          entityType,
          entityId,
          operation,
          payload,
          clientUpdatedAt,
        } = mutation;
        const clientDate = parseIsoDate(clientUpdatedAt, now);

        if (!entityId) {
          rejected.push({
            seq,
            entityType,
            entityId: "",
            reason: "missing_entity_id",
          });
          continue;
        }

        if (entityType === "workspace") {
          const existing = workspaceMap.get(entityId);
          if (existing && existing.userId !== user.id) {
            rejected.push({ seq, entityType, entityId, reason: "forbidden" });
            continue;
          }

          if (operation === "delete") {
            if (existing) {
              const updated = await tx.workspace.update({
                where: { id: entityId },
                data: { deletedAt: now },
              });
              workspaceMap.set(entityId, { ...existing, deletedAt: now });
              appliedIds.push({
                seq,
                entityType,
                entityId,
                serverUpdatedAt: updated.serverUpdatedAt.toISOString(),
              });
            } else {
              appliedIds.push({
                seq,
                entityType,
                entityId,
                serverUpdatedAt: now.toISOString(),
              });
            }
            continue;
          }

          const ws = payload as SyncWorkspacePayload | null;
          if (!ws) {
            rejected.push({
              seq,
              entityType,
              entityId,
              reason: "missing_payload",
            });
            continue;
          }

          if (
            existing &&
            (existing.deletedAt !== null ||
              existing.updatedAt.getTime() > clientDate.getTime())
          ) {
            appliedIds.push({
              seq,
              entityType,
              entityId,
              serverUpdatedAt: existing.serverUpdatedAt.toISOString(),
            });
            continue;
          }

          const saved = await tx.workspace.upsert({
            where: { id: entityId },
            create: {
              id: entityId,
              userId: user.id,
              name: ws.name,
              icon: ws.icon ?? null,
              isDefault: Boolean(ws.isDefault),
              createdAt: parseIsoDate(ws.createdAt, clientDate),
              updatedAt: parseIsoDate(ws.updatedAt, clientDate),
            },
            update: {
              name: ws.name,
              ...(ws.icon !== undefined ? { icon: ws.icon } : {}),
              isDefault: Boolean(ws.isDefault),
              updatedAt: parseIsoDate(ws.updatedAt, clientDate),
              deletedAt: null,
            },
          });

          workspaceMap.set(entityId, {
            id: saved.id,
            userId: saved.userId,
            updatedAt: saved.updatedAt,
            deletedAt: saved.deletedAt,
            serverUpdatedAt: saved.serverUpdatedAt,
          });
          appliedIds.push({
            seq,
            entityType,
            entityId,
            serverUpdatedAt: saved.serverUpdatedAt.toISOString(),
          });
          continue;
        }

        const resolveOwnedWorkspaceId = (
          candidate: string | null | undefined,
        ): string | null => {
          if (!candidate) return null;
          const wsRow = workspaceMap.get(candidate);
          if (!wsRow || wsRow.userId !== user.id || wsRow.deletedAt !== null) {
            return null;
          }
          return candidate;
        };

        if (entityType === "folder") {
          const existing = folderMap.get(entityId);
          if (existing && existing.userId !== user.id) {
            rejected.push({ seq, entityType, entityId, reason: "forbidden" });
            continue;
          }

          if (operation === "delete") {
            if (existing) {
              const updated = await tx.folder.update({
                where: { id: entityId },
                data: { deletedAt: now },
              });
              await tx.note.updateMany({
                where: { userId: user.id, folderId: entityId, deletedAt: null },
                data: { folderId: null },
              });
              folderMap.set(entityId, { ...existing, deletedAt: now });
              appliedIds.push({
                seq,
                entityType,
                entityId,
                serverUpdatedAt: updated.serverUpdatedAt.toISOString(),
              });
            } else {
              appliedIds.push({
                seq,
                entityType,
                entityId,
                serverUpdatedAt: now.toISOString(),
              });
            }
            continue;
          }

          const folder = payload as SyncFolderPayload | null;
          if (!folder) {
            rejected.push({
              seq,
              entityType,
              entityId,
              reason: "missing_payload",
            });
            continue;
          }

          if (
            existing &&
            (existing.deletedAt !== null ||
              existing.updatedAt.getTime() > clientDate.getTime())
          ) {
            appliedIds.push({
              seq,
              entityType,
              entityId,
              serverUpdatedAt: existing.serverUpdatedAt.toISOString(),
            });
            continue;
          }

          const folderWorkspaceId = resolveOwnedWorkspaceId(folder.workspaceId);
          const saved = await tx.folder.upsert({
            where: { id: entityId },
            create: {
              id: entityId,
              userId: user.id,
              workspaceId: folderWorkspaceId,
              name: folder.name,
              isTrashed: Boolean(folder.isTrashed),
              createdAt: parseIsoDate(folder.createdAt, clientDate),
              updatedAt: parseIsoDate(folder.updatedAt, clientDate),
            },
            update: {
              workspaceId: folderWorkspaceId,
              name: folder.name,
              isTrashed: Boolean(folder.isTrashed),
              updatedAt: parseIsoDate(folder.updatedAt, clientDate),
              deletedAt: null,
            },
          });

          folderMap.set(entityId, {
            id: saved.id,
            userId: saved.userId,
            updatedAt: saved.updatedAt,
            deletedAt: saved.deletedAt,
            serverUpdatedAt: saved.serverUpdatedAt,
          });
          appliedIds.push({
            seq,
            entityType,
            entityId,
            serverUpdatedAt: saved.serverUpdatedAt.toISOString(),
          });
          continue;
        }

        if (entityType === "note") {
          const existing = noteMap.get(entityId);
          let hasEditAccess = !existing || existing.userId === user.id;
          let isOwner = !existing || existing.userId === user.id;

          if (existing && existing.userId !== user.id) {
            const access = await resolveEffectiveRole(
              tx,
              entityId,
              user.id,
              shareToken,
            );
            hasEditAccess = canModifyContent(access);
            isOwner = canManageSharing(access.role);
          }

          if (!hasEditAccess) {
            rejected.push({ seq, entityType, entityId, reason: "forbidden" });
            continue;
          }

          if (operation === "delete") {
            if (existing) {
              if (!isOwner) {
                rejected.push({
                  seq,
                  entityType,
                  entityId,
                  reason: "forbidden",
                });
                continue;
              }
              const linkedAssets = await tx.asset.findMany({
                where: { noteId: entityId, deletedAt: null },
                select: { id: true, storageKey: true },
              });
              for (const asset of linkedAssets) {
                if (asset.storageKey && !asset.storageKey.startsWith("db:")) {
                  r2KeysToDelete.push(asset.storageKey);
                }
              }
              if (linkedAssets.length > 0) {
                await tx.asset.updateMany({
                  where: { noteId: entityId },
                  data: { deletedAt: now, data: null },
                });
              }
              const updated = await tx.note.update({
                where: { id: entityId },
                data: { deletedAt: now },
              });
              noteMap.set(entityId, { ...existing, deletedAt: now });
              appliedIds.push({
                seq,
                entityType,
                entityId,
                serverUpdatedAt: updated.serverUpdatedAt.toISOString(),
              });
            } else {
              appliedIds.push({
                seq,
                entityType,
                entityId,
                serverUpdatedAt: now.toISOString(),
              });
            }
            continue;
          }

          const note = payload as SyncNotePayload | null;
          if (!note) {
            rejected.push({
              seq,
              entityType,
              entityId,
              reason: "missing_payload",
            });
            continue;
          }

          if (
            existing &&
            (existing.deletedAt !== null ||
              existing.updatedAt.getTime() > clientDate.getTime())
          ) {
            appliedIds.push({
              seq,
              entityType,
              entityId,
              serverUpdatedAt: existing.serverUpdatedAt.toISOString(),
            });
            continue;
          }

          let resolvedFolderId: string | null = note.folderId ?? null;
          if (resolvedFolderId) {
            const folderRow = folderMap.get(resolvedFolderId);
            if (
              !folderRow ||
              folderRow.userId !== user.id ||
              folderRow.deletedAt !== null
            ) {
              resolvedFolderId = null;
            }
          }

          const noteWorkspaceId = resolveOwnedWorkspaceId(note.workspaceId);
          const saved = await tx.note.upsert({
            where: { id: entityId },
            create: {
              id: entityId,
              userId: user.id,
              workspaceId: noteWorkspaceId,
              folderId: resolvedFolderId,
              parentId: note.parentId ?? null,
              title: note.title ?? "",
              content: note.content ?? "",
              kind: note.kind === "sketchbook" ? "sketchbook" : "note",
              icon: note.icon ?? null,
              cover: note.cover ?? null,
              sketchbookData: note.sketchbookData ?? null,
              isPinned: Boolean(note.isPinned),
              isTrashed: Boolean(note.isTrashed),
              createdAt: parseIsoDate(note.createdAt, clientDate),
              updatedAt: parseIsoDate(note.updatedAt, clientDate),
              lastOpenedAt: parseOptionalIsoDate(note.lastOpenedAt),
              trashedAt: parseOptionalIsoDate(note.trashedAt),
              trashedWithFolderId: note.trashedWithFolderId ?? null,
              lastEditedById: user.id,
            },
            update: {
              ...(existing && existing.userId === user.id
                ? { folderId: resolvedFolderId, workspaceId: noteWorkspaceId }
                : {}),
              parentId: note.parentId ?? null,
              title: note.title ?? "",
              content: note.content ?? "",
              kind: note.kind === "sketchbook" ? "sketchbook" : "note",
              ...(note.icon !== undefined ? { icon: note.icon } : {}),
              ...(note.cover !== undefined ? { cover: note.cover } : {}),
              sketchbookData: note.sketchbookData ?? null,
              isPinned: Boolean(note.isPinned),
              isTrashed: Boolean(note.isTrashed),
              updatedAt: parseIsoDate(note.updatedAt, clientDate),
              lastOpenedAt: parseOptionalIsoDate(note.lastOpenedAt),
              trashedAt: parseOptionalIsoDate(note.trashedAt),
              trashedWithFolderId: note.trashedWithFolderId ?? null,
              lastEditedById: user.id,
              deletedAt: null,
            },
          });

          noteMap.set(entityId, {
            id: saved.id,
            userId: saved.userId,
            updatedAt: saved.updatedAt,
            deletedAt: saved.deletedAt,
            serverUpdatedAt: saved.serverUpdatedAt,
          });
          appliedIds.push({
            seq,
            entityType,
            entityId,
            serverUpdatedAt: saved.serverUpdatedAt.toISOString(),
          });
          continue;
        }

        if (entityType === "stickyNote") {
          const existing = stickyMap.get(entityId);
          if (existing && existing.userId !== user.id) {
            rejected.push({ seq, entityType, entityId, reason: "forbidden" });
            continue;
          }

          if (operation === "delete") {
            if (existing) {
              const updated = await tx.stickyNote.update({
                where: { id: entityId },
                data: { deletedAt: now },
              });
              stickyMap.set(entityId, { ...existing, deletedAt: now });
              appliedIds.push({
                seq,
                entityType,
                entityId,
                serverUpdatedAt: updated.serverUpdatedAt.toISOString(),
              });
            } else {
              appliedIds.push({
                seq,
                entityType,
                entityId,
                serverUpdatedAt: now.toISOString(),
              });
            }
            continue;
          }

          const sticky = payload as SyncStickyNotePayload | null;
          if (!sticky) {
            rejected.push({
              seq,
              entityType,
              entityId,
              reason: "missing_payload",
            });
            continue;
          }

          if (
            existing &&
            (existing.deletedAt !== null ||
              existing.updatedAt.getTime() > clientDate.getTime())
          ) {
            appliedIds.push({
              seq,
              entityType,
              entityId,
              serverUpdatedAt: existing.serverUpdatedAt.toISOString(),
            });
            continue;
          }

          const stickyWorkspaceId = resolveOwnedWorkspaceId(sticky.workspaceId);
          const saved = await tx.stickyNote.upsert({
            where: { id: entityId },
            create: {
              id: entityId,
              userId: user.id,
              workspaceId: stickyWorkspaceId,
              content: sticky.content ?? "",
              color: sticky.color || "amber",
              isPinned: Boolean(sticky.isPinned),
              createdAt: parseIsoDate(sticky.createdAt, clientDate),
              updatedAt: parseIsoDate(sticky.updatedAt, clientDate),
            },
            update: {
              workspaceId: stickyWorkspaceId,
              content: sticky.content ?? "",
              color: sticky.color || "amber",
              isPinned: Boolean(sticky.isPinned),
              updatedAt: parseIsoDate(sticky.updatedAt, clientDate),
              deletedAt: null,
            },
          });

          stickyMap.set(entityId, {
            id: saved.id,
            userId: saved.userId,
            updatedAt: saved.updatedAt,
            deletedAt: saved.deletedAt,
            serverUpdatedAt: saved.serverUpdatedAt,
          });
          appliedIds.push({
            seq,
            entityType,
            entityId,
            serverUpdatedAt: saved.serverUpdatedAt.toISOString(),
          });
          continue;
        }

        if (entityType === "asset") {
          const existing = assetMap.get(entityId);
          if (existing && existing.userId !== user.id) {
            rejected.push({ seq, entityType, entityId, reason: "forbidden" });
            continue;
          }

          if (operation === "delete") {
            if (existing) {
              if (existing.storageKey && !existing.storageKey.startsWith("db:")) {
                r2KeysToDelete.push(existing.storageKey);
              }
              const updated = await tx.asset.update({
                where: { id: entityId },
                data: { deletedAt: now, data: null },
              });
              assetMap.set(entityId, { ...existing, deletedAt: now });
              appliedIds.push({
                seq,
                entityType,
                entityId,
                serverUpdatedAt: updated.serverUpdatedAt.toISOString(),
              });
            } else {
              appliedIds.push({
                seq,
                entityType,
                entityId,
                serverUpdatedAt: now.toISOString(),
              });
            }
            continue;
          }

          const asset = payload as SyncAssetPayload | null;
          if (!asset) {
            rejected.push({
              seq,
              entityType,
              entityId,
              reason: "missing_payload",
            });
            continue;
          }

          if (existing?.deletedAt !== null && existing !== undefined) {
            appliedIds.push({
              seq,
              entityType,
              entityId,
              serverUpdatedAt: existing.serverUpdatedAt.toISOString(),
            });
            continue;
          }

          const parentNote = noteMap.get(asset.noteId);
          let canAttachToParent =
            Boolean(parentNote) &&
            parentNote?.deletedAt === null &&
            parentNote?.userId === user.id;
          if (!canAttachToParent && parentNote && parentNote.deletedAt === null) {
            const access = await resolveEffectiveRole(
              tx,
              asset.noteId,
              user.id,
              shareToken,
            );
            canAttachToParent = canModifyContent(access);
          }
          if (!canAttachToParent) {
            rejected.push({
              seq,
              entityType,
              entityId,
              reason: "missing_parent_note",
            });
            continue;
          }

          const saved = await tx.asset.upsert({
            where: { id: entityId },
            create: {
              id: entityId,
              userId: user.id,
              noteId: asset.noteId,
              storageKey: asset.storageKey,
              mime: asset.mime || "application/octet-stream",
              name: asset.name ?? null,
              size: Math.max(0, Math.floor(asset.size || 0)),
              createdAt: parseIsoDate(asset.createdAt, clientDate),
            },
            update: {
              storageKey: asset.storageKey,
              mime: asset.mime || "application/octet-stream",
              name: asset.name ?? null,
              size: Math.max(0, Math.floor(asset.size || 0)),
              deletedAt: null,
            },
            select: {
              id: true,
              userId: true,
              storageKey: true,
              deletedAt: true,
              serverUpdatedAt: true,
            },
          });

          assetMap.set(entityId, saved);
          appliedIds.push({
            seq,
            entityType,
            entityId,
            serverUpdatedAt: saved.serverUpdatedAt.toISOString(),
          });
        }
      }
  };

  try {
    if (useHttpClient) {
      // Cloudflare Workers: use stateless Neon HTTP client (no WebSocket Pool or per-request WASM init).
      await applyOrderedMutations(getPrismaHttp());
    } else {
      const prisma = getPrisma();
      await prisma.$transaction(applyOrderedMutations, {
        maxWait: 10_000,
        timeout: 30_000,
      });
    }
  } catch (error) {
    console.error("[Sync Push Error]", error);
    const message =
      error instanceof Error ? error.message : "Failed to sync changes to cloud database.";
    return NextResponse.json(
      { error: message },
      { status: 500 },
    );
  }

  if (r2KeysToDelete.length > 0 && isR2Configured()) {
    await Promise.allSettled(r2KeysToDelete.map((key) => deleteR2Object(key)));
  }

  return NextResponse.json({
    appliedIds,
    rejected,
    serverTime: new Date().toISOString(),
  } satisfies SyncPushResponse);
}
