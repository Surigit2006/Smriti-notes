import {
  db,
  type LocalAsset,
  type LocalFolder,
  type LocalNote,
  type LocalStickyNote,
  type LocalWorkspace,
  type StickyColor,
  type SyncOutboxItem,
} from "@/database/dexie";
import {
  clearAllLocalWorkspaceData,
  getSyncMeta,
  prepareLocalWorkspaceForUser,
  setSyncMeta,
  subscribeOutboxChanges,
  toSyncAssetPayload,
  toSyncFolderPayload,
  toSyncNotePayload,
  toSyncWorkspacePayload,
} from "@/database/syncOutbox";
import type {
  SyncAssetPayload,
  SyncMutationInput,
  SyncPullResponse,
  SyncPushResponse,
} from "@/lib/sync/types";

export type CloudSyncState =
  | "unauthenticated"
  | "offline"
  | "idle"
  | "syncing"
  | "synced"
  | "error";

export interface SyncStatusSnapshot {
  state: CloudSyncState;
  pendingCount: number;
  lastSyncedAt: string | null;
  lastError: string | null;
  userId: string | null;
}

type StatusListener = (snapshot: SyncStatusSnapshot) => void;
type RemoteAppliedListener = () => void;

const SYNC_DEBOUNCE_MS = 1500;
const PUSH_BATCH_SIZE = 20;

let currentUserId: string | null = null;
let inFlightSync: Promise<void> | null = null;
let debounceTimer: ReturnType<typeof setTimeout> | null = null;
let outboxUnsubscribe: (() => void) | null = null;

let snapshot: SyncStatusSnapshot = {
  state: "unauthenticated",
  pendingCount: 0,
  lastSyncedAt: null,
  lastError: null,
  userId: null,
};

const statusListeners = new Set<StatusListener>();
const remoteAppliedListeners = new Set<RemoteAppliedListener>();

function emitStatus(patch: Partial<SyncStatusSnapshot>): void {
  snapshot = { ...snapshot, ...patch };
  for (const listener of statusListeners) {
    listener(snapshot);
  }
}

function emitRemoteApplied(): void {
  for (const listener of remoteAppliedListeners) {
    listener();
  }
}

export function getSyncStatusSnapshot(): SyncStatusSnapshot {
  return snapshot;
}

export function subscribeSyncStatus(listener: StatusListener): () => void {
  statusListeners.add(listener);
  listener(snapshot);
  return () => {
    statusListeners.delete(listener);
  };
}

export function subscribeRemoteSyncApplied(
  listener: RemoteAppliedListener,
): () => void {
  remoteAppliedListeners.add(listener);
  return () => {
    remoteAppliedListeners.delete(listener);
  };
}

export async function refreshPendingCount(): Promise<number> {
  const count = await db.syncOutbox.count();
  emitStatus({ pendingCount: count });
  return count;
}

async function uploadPendingAssetBlob(
  item: SyncOutboxItem,
): Promise<SyncAssetPayload | null> {
  const localAsset = await db.assets.get(item.entityId);
  if (!localAsset || !localAsset.blob || localAsset.needsDownload) {
    return null;
  }

  if (localAsset.storageKey) {
    return toSyncAssetPayload(localAsset, localAsset.storageKey);
  }

  const presignRes = await fetch("/api/assets/presign-upload", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      assetId: localAsset.id,
      noteId: localAsset.noteId,
      mime: localAsset.mime,
      size: localAsset.blob.size,
    }),
  });

  if (presignRes.status === 503) {
    // Object storage is unavailable; keep asset queued without failing note sync.
    return null;
  }

  if (!presignRes.ok) {
    throw new Error(`Presign upload failed (${presignRes.status})`);
  }

  const { mode, uploadUrl, storageKey } = (await presignRes.json()) as {
    mode?: "r2" | "db";
    uploadUrl: string;
    storageKey: string;
  };

  const headers: Record<string, string> = {
    "Content-Type": localAsset.mime || "application/octet-stream",
  };
  if (mode === "db" && localAsset.name) {
    headers["x-file-name"] = encodeURIComponent(localAsset.name);
  }

  const putRes = await fetch(uploadUrl, {
    method: "PUT",
    headers,
    body: localAsset.blob,
  });

  if (!putRes.ok) {
    throw new Error(`Object upload failed (${putRes.status})`);
  }

  await db.assets.update(localAsset.id, {
    storageKey,
    size: localAsset.blob.size,
  });

  const payload = toSyncAssetPayload(localAsset, storageKey);
  if (typeof item.seq === "number") {
    await db.syncOutbox.update(item.seq, { payload });
  }
  return payload;
}

async function sendPushBatch(
  mutationsToSend: SyncMutationInput[],
): Promise<SyncPushResponse | null> {
  if (mutationsToSend.length === 0) return null;

  let shareToken: string | undefined;
  if (typeof window !== "undefined") {
    for (const m of mutationsToSend) {
      if (m.entityType === "note") {
        try {
          const tok = window.localStorage.getItem(
            `smriti-received-share-token:${m.entityId}`,
          );
          if (tok) {
            shareToken = tok;
            break;
          }
        } catch {
          // Ignore storage errors
        }
      }
    }
  }

  const res = await fetch("/api/sync/push", {
    method: "POST",
    credentials: "include",
    headers: {
      "Content-Type": "application/json",
      ...(shareToken ? { "x-share-token": shareToken } : {}),
    },
    body: JSON.stringify({
      mutations: mutationsToSend,
      ...(shareToken ? { shareToken } : {}),
    }),
  });

  if (!res.ok) {
    const errPayload = (await res.json().catch(() => ({}))) as {
      error?: string;
    };
    const detail = errPayload.error ? `: ${errPayload.error}` : "";
    throw new Error(`Sync push failed (${res.status})${detail}`);
  }

  const result = (await res.json()) as SyncPushResponse;
  const appliedSeqs: number[] = [];

  await db.transaction(
    "rw",
    [
      db.workspaces,
      db.folders,
      db.notes,
      db.stickyNotes,
      db.assets,
      db.syncOutbox,
    ],
    async () => {
      for (const applied of result.appliedIds) {
        if (typeof applied.seq === "number") {
          appliedSeqs.push(applied.seq);
        }

        if (applied.entityType === "workspace") {
          await db.workspaces.update(applied.entityId, {
            syncStatus: "synced",
            serverUpdatedAt: applied.serverUpdatedAt,
          });
        } else if (applied.entityType === "folder") {
          await db.folders.update(applied.entityId, {
            syncStatus: "synced",
            serverUpdatedAt: applied.serverUpdatedAt,
          });
        } else if (applied.entityType === "note") {
          await db.notes.update(applied.entityId, {
            syncStatus: "synced",
            serverUpdatedAt: applied.serverUpdatedAt,
          });
        } else if (applied.entityType === "stickyNote") {
          await db.stickyNotes.update(applied.entityId, {
            syncStatus: "synced",
            serverUpdatedAt: applied.serverUpdatedAt,
          });
        } else if (applied.entityType === "asset") {
          await db.assets.update(applied.entityId, {
            syncStatus: "synced",
            serverUpdatedAt: applied.serverUpdatedAt,
          });
        }
      }

      if (appliedSeqs.length > 0) {
        await db.syncOutbox.bulkDelete(appliedSeqs);
      }

      for (const rejected of result.rejected) {
        if (typeof rejected.seq === "number") {
          if (rejected.reason === "forbidden") {
            await db.syncOutbox.delete(rejected.seq);
          } else {
            await db.syncOutbox.update(rejected.seq, {
              lastError: rejected.reason,
            });
          }
        }
      }
    },
  );

  return result;
}

async function pushOutboxItems(): Promise<void> {
  const allItems = await db.syncOutbox.orderBy("seq").toArray();
  if (allItems.length === 0) return;

  // Phase 1: Push folders, notes, and sticky notes first so parent Note rows exist
  // in Postgres before asset binary uploads / metadata reference them.
  const nonAssetItems = allItems.filter((item) => item.entityType !== "asset");
  const assetItems = allItems.filter((item) => item.entityType === "asset");

  for (let i = 0; i < nonAssetItems.length; i += PUSH_BATCH_SIZE) {
    const batch = nonAssetItems.slice(i, i + PUSH_BATCH_SIZE);
    await sendPushBatch(
      batch.map((item) => ({
        seq: item.seq,
        entityType: item.entityType,
        entityId: item.entityId,
        operation: item.operation,
        payload: item.payload,
        clientUpdatedAt: item.clientUpdatedAt,
      })),
    );
  }

  // Phase 2: Upload pending asset blobs (R2 or Postgres Bytes fallback) and push metadata/deletes.
  for (let i = 0; i < assetItems.length; i += PUSH_BATCH_SIZE) {
    const batch = assetItems.slice(i, i + PUSH_BATCH_SIZE);
    const mutationsToSend: SyncMutationInput[] = [];

    for (const item of batch) {
      if (item.operation === "upsert") {
        try {
          const uploadedPayload = await uploadPendingAssetBlob(item);
          if (!uploadedPayload) continue;
          mutationsToSend.push({
            seq: item.seq,
            entityType: item.entityType,
            entityId: item.entityId,
            operation: item.operation,
            payload: uploadedPayload,
            clientUpdatedAt: item.clientUpdatedAt,
          });
        } catch (err) {
          if (typeof item.seq === "number") {
            await db.syncOutbox.update(item.seq, {
              attempts: item.attempts + 1,
              lastError:
                err instanceof Error ? err.message : "Asset upload failed",
            });
          }
        }
      } else {
        mutationsToSend.push({
          seq: item.seq,
          entityType: item.entityType,
          entityId: item.entityId,
          operation: item.operation,
          payload: item.payload,
          clientUpdatedAt: item.clientUpdatedAt,
        });
      }
    }

    await sendPushBatch(mutationsToSend);
  }
}

/**
 * Directly pushes a specific local note (and its parent workspace/folder when owned)
 * to `/api/sync/push`, throwing a descriptive error if sync fails or is rejected.
 */
export async function pushNoteToCloudNow(noteId: string): Promise<void> {
  if (!noteId) return;
  if (typeof navigator !== "undefined" && !navigator.onLine) {
    throw new Error("You appear to be offline. Connect to the internet to share.");
  }

  const localNote = await db.notes.get(noteId);
  if (!localNote || localNote.isTrashed) {
    return;
  }

  const activeOwnerId = currentUserId ?? (await getSyncMeta("activeUserId"));
  const mutations: SyncMutationInput[] = [];
  const isLocalOwner =
    !localNote.ownerId ||
    !activeOwnerId ||
    localNote.ownerId === activeOwnerId ||
    localNote.sharedRole === "OWNER";

  if (isLocalOwner && localNote.workspaceId) {
    const ws = await db.workspaces.get(localNote.workspaceId);
    if (ws && !ws.isTrashed) {
      mutations.push({
        entityType: "workspace",
        entityId: ws.id,
        operation: "upsert",
        payload: toSyncWorkspacePayload(ws),
        clientUpdatedAt: ws.updatedAt,
      });
    }
  }

  if (isLocalOwner && localNote.folderId) {
    const folder = await db.folders.get(localNote.folderId);
    if (folder && !folder.isTrashed) {
      mutations.push({
        entityType: "folder",
        entityId: folder.id,
        operation: "upsert",
        payload: toSyncFolderPayload(folder),
        clientUpdatedAt: folder.updatedAt,
      });
    }
  }

  const noteOutbox = await db.syncOutbox
    .where("[entityType+entityId]")
    .equals(["note", noteId])
    .first();

  mutations.push({
    ...(typeof noteOutbox?.seq === "number" ? { seq: noteOutbox.seq } : {}),
    entityType: "note",
    entityId: localNote.id,
    operation: "upsert",
    payload: toSyncNotePayload(localNote),
    clientUpdatedAt: localNote.updatedAt,
  });

  const result = await sendPushBatch(mutations);
  await refreshPendingCount();

  const noteRejected = result?.rejected.find(
    (r) => r.entityType === "note" && r.entityId === noteId,
  );
  if (noteRejected) {
    throw new Error(`Unable to sync document (${noteRejected.reason}).`);
  }
}

async function pullRemoteChanges(userId: string): Promise<boolean> {
  const since = await getSyncMeta("lastPulledAt");
  const query = since ? `?since=${encodeURIComponent(since)}` : "";

  const res = await fetch(`/api/sync/pull${query}`, {
    method: "GET",
    credentials: "include",
  });
  if (!res.ok) {
    throw new Error(`Sync pull failed (${res.status})`);
  }

  const data = (await res.json()) as SyncPullResponse;

  const remoteWorkspaces = data.workspaces ?? [];
  const deletedWorkspaces = data.deleted.workspaces ?? [];

  const hasChanges =
    remoteWorkspaces.length > 0 ||
    data.folders.length > 0 ||
    data.notes.length > 0 ||
    data.stickyNotes.length > 0 ||
    data.assets.length > 0 ||
    deletedWorkspaces.length > 0 ||
    data.deleted.folders.length > 0 ||
    data.deleted.notes.length > 0 ||
    data.deleted.stickyNotes.length > 0 ||
    data.deleted.assets.length > 0;

  if (hasChanges) {
    await db.transaction(
      "rw",
      [
        db.workspaces,
        db.folders,
        db.notes,
        db.stickyNotes,
        db.assets,
        db.syncMeta,
      ],
      async () => {
        for (const remoteWs of remoteWorkspaces) {
          const local = await db.workspaces.get(remoteWs.id);
          if (local?.syncStatus === "pending") continue;

          const merged: LocalWorkspace = {
            id: remoteWs.id,
            ownerId: userId,
            name: remoteWs.name,
            ...(remoteWs.icon !== undefined ? { icon: remoteWs.icon } : {}),
            isDefault: Boolean(remoteWs.isDefault),
            isTrashed: false,
            createdAt: remoteWs.createdAt,
            updatedAt: remoteWs.updatedAt,
            serverUpdatedAt: remoteWs.serverUpdatedAt,
            syncStatus: "synced",
          };
          await db.workspaces.put(merged);
        }

        for (const remoteFolder of data.folders) {
          const local = await db.folders.get(remoteFolder.id);
          if (local?.syncStatus === "pending") continue;

          const merged: LocalFolder = {
            id: remoteFolder.id,
            ownerId: userId,
            workspaceId: remoteFolder.workspaceId ?? null,
            name: remoteFolder.name,
            isTrashed: remoteFolder.isTrashed,
            ...(remoteFolder.isPrivate !== undefined
              ? { isPrivate: remoteFolder.isPrivate }
              : {}),
            ...(remoteFolder.sharePolicy !== undefined
              ? { sharePolicy: remoteFolder.sharePolicy }
              : {}),
            ...(remoteFolder.isPublic !== undefined
              ? { isPublic: remoteFolder.isPublic }
              : {}),
            ...(remoteFolder.sharedRole !== undefined
              ? { sharedRole: remoteFolder.sharedRole }
              : {}),
            createdAt: remoteFolder.createdAt,
            updatedAt: remoteFolder.updatedAt,
            serverUpdatedAt: remoteFolder.serverUpdatedAt,
            syncStatus: "synced",
          };
          await db.folders.put(merged);
        }

        for (const remoteNote of data.notes) {
          const local = await db.notes.get(remoteNote.id);
          if (local?.syncStatus === "pending") continue;

          const merged: LocalNote = {
            id: remoteNote.id,
            ownerId: remoteNote.ownerId ?? userId,
            ownerName: remoteNote.ownerName ?? null,
            sharedRole: remoteNote.sharedRole ?? null,
            ...(remoteNote.isLocked !== undefined
              ? { isLocked: remoteNote.isLocked }
              : {}),
            ...(remoteNote.isPublic !== undefined
              ? { isPublic: remoteNote.isPublic }
              : {}),
            ...(remoteNote.isSharedOrPublic !== undefined
              ? { isSharedOrPublic: remoteNote.isSharedOrPublic }
              : {}),
            folderId: remoteNote.folderId,
            workspaceId: remoteNote.workspaceId ?? null,
            parentId: remoteNote.parentId,
            title: remoteNote.title,
            content: remoteNote.content,
            kind: remoteNote.kind,
            ...(remoteNote.icon !== undefined ? { icon: remoteNote.icon } : {}),
            ...(remoteNote.cover !== undefined
              ? { cover: remoteNote.cover }
              : {}),
            ...(remoteNote.sketchbookData !== null
              ? { sketchbookData: remoteNote.sketchbookData }
              : {}),
            isPinned: remoteNote.isPinned,
            isTrashed: remoteNote.isTrashed,
            createdAt: remoteNote.createdAt,
            updatedAt: remoteNote.updatedAt,
            lastOpenedAt: local?.lastOpenedAt ?? remoteNote.lastOpenedAt,
            trashedAt: remoteNote.trashedAt,
            trashedWithFolderId: remoteNote.trashedWithFolderId,
            serverUpdatedAt: remoteNote.serverUpdatedAt,
            syncStatus: "synced",
          };
          await db.notes.put(merged);
        }

        for (const remoteSticky of data.stickyNotes) {
          const local = await db.stickyNotes.get(remoteSticky.id);
          if (local?.syncStatus === "pending") continue;

          const merged: LocalStickyNote = {
            id: remoteSticky.id,
            ownerId: userId,
            workspaceId: remoteSticky.workspaceId ?? null,
            content: remoteSticky.content,
            color: (remoteSticky.color as StickyColor) || "amber",
            isPinned: remoteSticky.isPinned,
            createdAt: remoteSticky.createdAt,
            updatedAt: remoteSticky.updatedAt,
            serverUpdatedAt: remoteSticky.serverUpdatedAt,
            syncStatus: "synced",
          };
          await db.stickyNotes.put(merged);
        }

        for (const remoteAsset of data.assets) {
          const local = await db.assets.get(remoteAsset.id);
          if (local?.syncStatus === "pending") continue;

          const hasLocalBlob = Boolean(local?.blob && !local.needsDownload);
          const merged: LocalAsset = {
            id: remoteAsset.id,
            ownerId: userId,
            noteId: remoteAsset.noteId,
            blob: hasLocalBlob
              ? local!.blob
              : new Blob([], { type: remoteAsset.mime }),
            mime: remoteAsset.mime,
            name: remoteAsset.name ?? undefined,
            size: remoteAsset.size,
            storageKey: remoteAsset.storageKey,
            needsDownload: !hasLocalBlob,
            createdAt: remoteAsset.createdAt,
            serverUpdatedAt: remoteAsset.serverUpdatedAt,
            syncStatus: "synced",
          };
          await db.assets.put(merged);
        }

        for (const deletedWorkspaceId of deletedWorkspaces) {
          const local = await db.workspaces.get(deletedWorkspaceId);
          if (local?.syncStatus !== "pending") {
            await db.workspaces.delete(deletedWorkspaceId);
          }
        }

        for (const deletedFolderId of data.deleted.folders) {
          const local = await db.folders.get(deletedFolderId);
          if (local?.syncStatus !== "pending") {
            await db.folders.delete(deletedFolderId);
          }
        }

        for (const deletedNoteId of data.deleted.notes) {
          const local = await db.notes.get(deletedNoteId);
          if (local?.syncStatus !== "pending") {
            await db.notes.delete(deletedNoteId);
          }
        }

        for (const deletedStickyId of data.deleted.stickyNotes) {
          const local = await db.stickyNotes.get(deletedStickyId);
          if (local?.syncStatus !== "pending") {
            await db.stickyNotes.delete(deletedStickyId);
          }
        }

        for (const deletedAssetId of data.deleted.assets) {
          const local = await db.assets.get(deletedAssetId);
          if (local?.syncStatus !== "pending") {
            await db.assets.delete(deletedAssetId);
          }
        }

        await db.syncMeta.put({ key: "lastPulledAt", value: data.serverTime });
      },
    );
  } else {
    await setSyncMeta("lastPulledAt", data.serverTime);
  }

  return hasChanges;
}

export async function syncNow(): Promise<void> {
  if (typeof window === "undefined") return;

  if (!currentUserId) {
    const pendingCount = await db.syncOutbox.count();
    emitStatus({
      state: "unauthenticated",
      pendingCount,
      userId: null,
    });
    return;
  }

  if (!navigator.onLine) {
    const pendingCount = await db.syncOutbox.count();
    emitStatus({
      state: "offline",
      pendingCount,
      userId: currentUserId,
    });
    return;
  }

  if (inFlightSync) return inFlightSync;

  const userId = currentUserId;
  inFlightSync = (async () => {
    emitStatus({
      state: "syncing",
      lastError: null,
      userId,
    });

    try {
      const lastPulledAt = await getSyncMeta("lastPulledAt");
      let pulledChanges = false;

      if (!lastPulledAt) {
        // First sync for this user on this device: pull existing cloud workspaces/notes
        // BEFORE pushing anything local so we never duplicate the user's default workspace.
        pulledChanges = await pullRemoteChanges(userId);
        await pushOutboxItems();
      } else {
        await pushOutboxItems();
        pulledChanges = await pullRemoteChanges(userId);
      }

      const pendingCount = await db.syncOutbox.count();
      const now = new Date().toISOString();
      await setSyncMeta("lastSyncedAt", now);

      emitStatus({
        state: "synced",
        pendingCount,
        lastSyncedAt: now,
        lastError: null,
        userId,
      });

      if (pulledChanges) {
        emitRemoteApplied();
      }
    } catch (err) {
      const pendingCount = await db.syncOutbox.count();
      emitStatus({
        state: "error",
        pendingCount,
        lastError: err instanceof Error ? err.message : "Sync failed",
        userId,
      });
    } finally {
      inFlightSync = null;
    }
  })();

  return inFlightSync;
}

export function scheduleSync(): void {
  if (typeof window === "undefined" || !currentUserId) return;
  if (debounceTimer) clearTimeout(debounceTimer);
  debounceTimer = setTimeout(() => {
    debounceTimer = null;
    void syncNow();
  }, SYNC_DEBOUNCE_MS);
}

export async function configureSyncSession(userId: string | null): Promise<void> {
  currentUserId = userId;

  if (!outboxUnsubscribe) {
    outboxUnsubscribe = subscribeOutboxChanges(() => {
      void refreshPendingCount().then(() => {
        if (currentUserId && navigator.onLine) {
          scheduleSync();
        }
      });
    });
  }

  if (!userId) {
    if (debounceTimer) {
      clearTimeout(debounceTimer);
      debounceTimer = null;
    }
    const pendingCount = await db.syncOutbox.count();
    emitStatus({
      state: "unauthenticated",
      pendingCount,
      userId: null,
      lastError: null,
    });
    return;
  }

  const { switchedAccount } = await prepareLocalWorkspaceForUser(userId);

  const [pendingCount, lastSyncedAt] = await Promise.all([
    db.syncOutbox.count(),
    getSyncMeta("lastSyncedAt"),
  ]);

  emitStatus({
    state: navigator.onLine ? "idle" : "offline",
    pendingCount,
    lastSyncedAt,
    userId,
  });

  if (navigator.onLine) {
    await syncNow();
    if (switchedAccount) {
      // Always notify UI after an account switch + initial pull so state refreshes
      // even when the new account has 0 remote records yet.
      emitRemoteApplied();
    }
  } else if (switchedAccount) {
    emitRemoteApplied();
  }
}

export async function clearWorkspaceDataLocally(options?: {
  preserveActiveUserId?: boolean;
}): Promise<void> {
  if (debounceTimer) {
    clearTimeout(debounceTimer);
    debounceTimer = null;
  }
  await clearAllLocalWorkspaceData(options);
  emitStatus({
    pendingCount: 0,
    lastSyncedAt: null,
    lastError: null,
  });
  emitRemoteApplied();
}
