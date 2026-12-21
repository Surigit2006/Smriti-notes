import {
  db,
  type LocalAsset,
  type LocalFolder,
  type LocalNote,
  type LocalStickyNote,
  type LocalWorkspace,
  type SyncOutboxItem,
} from "@/database/dexie";
import type {
  SyncAssetPayload,
  SyncEntityType,
  SyncFolderPayload,
  SyncMutationPayload,
  SyncNotePayload,
  SyncOperation,
  SyncStickyNotePayload,
  SyncWorkspacePayload,
} from "@/lib/sync/types";

type OutboxListener = () => void;

const outboxListeners = new Set<OutboxListener>();

export function subscribeOutboxChanges(listener: OutboxListener): () => void {
  outboxListeners.add(listener);
  return () => {
    outboxListeners.delete(listener);
  };
}

export function notifyOutboxChanged(): void {
  for (const listener of outboxListeners) {
    listener();
  }
}

export function toSyncWorkspacePayload(
  workspace: LocalWorkspace,
): SyncWorkspacePayload {
  return {
    id: workspace.id,
    name: workspace.name,
    ...(workspace.icon !== undefined ? { icon: workspace.icon } : {}),
    isDefault: Boolean(workspace.isDefault),
    createdAt: workspace.createdAt,
    updatedAt: workspace.updatedAt,
  };
}

export function toSyncFolderPayload(folder: LocalFolder): SyncFolderPayload {
  return {
    id: folder.id,
    workspaceId: folder.workspaceId ?? null,
    name: folder.name,
    isTrashed: folder.isTrashed,
    createdAt: folder.createdAt,
    updatedAt: folder.updatedAt,
  };
}

export function toSyncNotePayload(note: LocalNote): SyncNotePayload {
  return {
    id: note.id,
    workspaceId: note.workspaceId ?? null,
    folderId: note.folderId ?? null,
    parentId: note.parentId ?? null,
    title: note.title ?? "",
    content: note.content ?? "",
    kind: note.kind === "sketchbook" ? "sketchbook" : "note",
    ...(note.icon !== undefined ? { icon: note.icon } : {}),
    ...(note.cover !== undefined ? { cover: note.cover } : {}),
    sketchbookData: note.sketchbookData ?? null,
    isPinned: Boolean(note.isPinned),
    isTrashed: Boolean(note.isTrashed),
    createdAt: note.createdAt,
    updatedAt: note.updatedAt,
    lastOpenedAt: note.lastOpenedAt ?? null,
    trashedAt: note.trashedAt ?? null,
    trashedWithFolderId: note.trashedWithFolderId ?? null,
  };
}

export function toSyncStickyPayload(
  sticky: LocalStickyNote,
): SyncStickyNotePayload {
  return {
    id: sticky.id,
    workspaceId: sticky.workspaceId ?? null,
    content: sticky.content ?? "",
    color: sticky.color ?? "amber",
    isPinned: Boolean(sticky.isPinned),
    createdAt: sticky.createdAt,
    updatedAt: sticky.updatedAt,
  };
}

export function toSyncAssetPayload(
  asset: LocalAsset,
  storageKey = asset.storageKey ?? "",
): SyncAssetPayload {
  return {
    id: asset.id,
    noteId: asset.noteId,
    storageKey,
    mime: asset.mime || "application/octet-stream",
    name: asset.name ?? null,
    size: asset.size ?? asset.blob?.size ?? 0,
    createdAt: asset.createdAt,
  };
}

/**
 * Enqueues or coalesces a sync mutation inside the active Dexie transaction.
 * Repeated upserts for the same entity collapse into the latest snapshot;
 * a delete supersedes any prior queued upsert.
 */
export async function enqueueSyncMutation(
  entityType: SyncEntityType,
  entityId: string,
  operation: SyncOperation,
  payload: SyncMutationPayload,
  clientUpdatedAt = new Date().toISOString(),
): Promise<void> {
  const existing = await db.syncOutbox
    .where("[entityType+entityId]")
    .equals([entityType, entityId])
    .toArray();

  if (existing.length > 0) {
    const primary = existing[0]!;
    const duplicateSeqs = existing
      .slice(1)
      .map((item) => item.seq)
      .filter((seq): seq is number => typeof seq === "number");

    if (duplicateSeqs.length > 0) {
      await db.syncOutbox.bulkDelete(duplicateSeqs);
    }

    if (typeof primary.seq === "number") {
      await db.syncOutbox.update(primary.seq, {
        operation,
        payload,
        clientUpdatedAt,
        attempts: 0,
        lastError: null,
      });
      return;
    }
  }

  const item: SyncOutboxItem = {
    entityType,
    entityId,
    operation,
    payload,
    clientUpdatedAt,
    createdAt: new Date().toISOString(),
    attempts: 0,
    lastError: null,
  };

  await db.syncOutbox.add(item);
}

export async function getSyncMeta(key: string): Promise<string | null> {
  const entry = await db.syncMeta.get(key);
  return entry?.value ?? null;
}

export async function setSyncMeta(
  key: string,
  value: string | null,
): Promise<void> {
  await db.syncMeta.put({ key, value });
}

function clearBrowserWorkspaceStorage(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem("smriti-last-opened-note-id");
    window.localStorage.removeItem("smriti-active-workspace");
    const keysToRemove: string[] = [];
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const k = window.localStorage.key(i);
      if (
        k &&
        (k.startsWith("smriti-received-share-token:") ||
          k.startsWith("smriti-share-link:"))
      ) {
        keysToRemove.push(k);
      }
    }
    for (const k of keysToRemove) {
      window.localStorage.removeItem(k);
    }
  } catch {
    // Ignore storage errors
  }
}

/**
 * Completely clears all workspace data stored in local IndexedDB (and cached note keys).
 */
export async function clearAllLocalWorkspaceData(options?: {
  preserveActiveUserId?: boolean;
}): Promise<void> {
  await db.transaction(
    "rw",
    [
      db.workspaces,
      db.notes,
      db.folders,
      db.stickyNotes,
      db.assets,
      db.syncOutbox,
      db.syncMeta,
      db.collabDocs,
      db.collabMessages,
    ],
    async () => {
      await Promise.all([
        db.workspaces.clear(),
        db.notes.clear(),
        db.folders.clear(),
        db.stickyNotes.clear(),
        db.assets.clear(),
        db.syncOutbox.clear(),
        db.collabDocs.clear(),
        db.collabMessages.clear(),
      ]);
      await db.syncMeta.put({ key: "lastPulledAt", value: null });
      await db.syncMeta.put({ key: "lastSyncedAt", value: null });
      if (!options?.preserveActiveUserId) {
        await db.syncMeta.put({ key: "activeUserId", value: null });
      }
    },
  );

  clearBrowserWorkspaceStorage();
  notifyOutboxChanged();
}

/**
 * Prepares the local IndexedDB workspace for an authenticated user:
 * - Clears any unlogged-in (guest) or prior user's local IndexedDB data so
 *   unauthenticated data is never uploaded or merged into the logged-in account.
 */
export async function prepareLocalWorkspaceForUser(
  userId: string,
): Promise<{ switchedAccount: boolean; claimedCount: number }> {
  let switchedAccount = false;

  await db.transaction(
    "rw",
    [
      db.workspaces,
      db.notes,
      db.folders,
      db.stickyNotes,
      db.assets,
      db.syncOutbox,
      db.syncMeta,
      db.collabDocs,
      db.collabMessages,
    ],
    async () => {
      const prevUserEntry = await db.syncMeta.get("activeUserId");
      const prevUserId = prevUserEntry?.value ?? null;

      if (prevUserId !== userId) {
        switchedAccount = true;
        await Promise.all([
          db.workspaces.clear(),
          db.notes.clear(),
          db.folders.clear(),
          db.stickyNotes.clear(),
          db.assets.clear(),
          db.syncOutbox.clear(),
          db.collabDocs.clear(),
          db.collabMessages.clear(),
        ]);
        await db.syncMeta.put({ key: "lastPulledAt", value: null });
        await db.syncMeta.put({ key: "lastSyncedAt", value: null });
        await db.syncMeta.put({ key: "activeUserId", value: userId });
        return;
      }

      // Discard any stray unowned (unlogged-in) local records rather than uploading them.
      const [workspaces, folders, notes, stickies, assets] = await Promise.all([
        db.workspaces.toArray(),
        db.folders.toArray(),
        db.notes.toArray(),
        db.stickyNotes.toArray(),
        db.assets.toArray(),
      ]);

      for (const ws of workspaces) {
        if (!ws.ownerId) {
          await db.workspaces.delete(ws.id);
        }
      }

      for (const folder of folders) {
        if (!folder.ownerId) {
          await db.folders.delete(folder.id);
        }
      }
      for (const note of notes) {
        if (!note.ownerId) {
          await db.notes.delete(note.id);
        }
      }
      for (const sticky of stickies) {
        if (!sticky.ownerId) {
          await db.stickyNotes.delete(sticky.id);
        }
      }
      for (const asset of assets) {
        if (!asset.ownerId) {
          await db.assets.delete(asset.id);
        }
      }
    },
  );

  if (switchedAccount) {
    clearBrowserWorkspaceStorage();
    notifyOutboxChanged();
  }

  return { switchedAccount, claimedCount: 0 };
}
