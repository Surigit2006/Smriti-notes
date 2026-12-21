import { useState, useEffect } from "react";
import { db, type LocalAsset } from "./dexie";
import {
  enqueueSyncMutation,
  notifyOutboxChanged,
  toSyncAssetPayload,
} from "./syncOutbox";

const inFlightAssets = new Map<string, LocalAsset>();
const inFlightDownloads = new Map<string, Promise<LocalAsset | undefined>>();

async function hydrateAssetFromCloud(
  id: string,
  existingMeta?: LocalAsset,
): Promise<LocalAsset | undefined> {
  if (typeof window === "undefined" || !navigator.onLine) {
    return existingMeta;
  }

  const pendingDownload = inFlightDownloads.get(id);
  if (pendingDownload) return pendingDownload;

  const task = (async () => {
    try {
      const res = await fetch(`/api/assets/${encodeURIComponent(id)}/download`, {
        method: "GET",
      });
      if (!res.ok) return existingMeta;

      const data = (await res.json()) as {
        downloadUrl?: string;
        mime?: string;
        name?: string | null;
        size?: number;
      };
      if (!data.downloadUrl) return existingMeta;

      const blobRes = await fetch(data.downloadUrl);
      if (!blobRes.ok) return existingMeta;

      const blob = await blobRes.blob();
      const hydrated: LocalAsset = {
        id,
        ownerId: existingMeta?.ownerId ?? null,
        noteId: existingMeta?.noteId ?? "",
        blob,
        mime: data.mime || existingMeta?.mime || blob.type || "application/octet-stream",
        name: data.name ?? existingMeta?.name,
        size: data.size ?? blob.size,
        storageKey: existingMeta?.storageKey ?? null,
        needsDownload: false,
        createdAt: existingMeta?.createdAt ?? new Date().toISOString(),
        serverUpdatedAt: existingMeta?.serverUpdatedAt ?? null,
        syncStatus: "synced",
      };

      if (hydrated.noteId) {
        await db.assets.put(hydrated);
      }
      return hydrated;
    } catch {
      return existingMeta;
    } finally {
      inFlightDownloads.delete(id);
    }
  })();

  inFlightDownloads.set(id, task);
  return task;
}

/**
 * Saves an image or video file as a binary Blob in Dexie's assets table.
 * Synchronously registers the asset in memory before awaiting IndexedDB so
 * immediate NodeView mounts never race against the DB write.
 */
export async function saveLocalAsset(
  noteId: string,
  file: File | Blob,
  mime?: string,
  name?: string,
  customAssetId?: string,
): Promise<LocalAsset> {
  const assetId =
    customAssetId ||
    (typeof crypto !== "undefined" && crypto.randomUUID
      ? crypto.randomUUID()
      : `asset_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`);

  const createdAt = new Date().toISOString();
  const resolvedMime = mime || file.type || "application/octet-stream";
  const resolvedName = name || (file instanceof File ? file.name : undefined);

  const asset: LocalAsset = {
    id: assetId,
    noteId,
    blob: file,
    mime: resolvedMime,
    name: resolvedName,
    size: file.size,
    needsDownload: false,
    createdAt,
    syncStatus: "pending",
  };

  inFlightAssets.set(assetId, asset);
  try {
    await db.transaction(
      "rw",
      [db.assets, db.syncOutbox, db.syncMeta],
      async () => {
        const ownerEntry = await db.syncMeta.get("activeUserId");
        asset.ownerId = ownerEntry?.value ?? null;
        await db.assets.put(asset);
        await enqueueSyncMutation(
          "asset",
          assetId,
          "upsert",
          toSyncAssetPayload(asset),
          createdAt,
        );
      },
    );
    notifyOutboxChanged();
    return asset;
  } finally {
    inFlightAssets.delete(assetId);
  }
}

/**
 * Retrieves a LocalAsset by its unique ID, hydrating from cloud storage on cache miss.
 */
export async function getLocalAsset(
  id: string,
): Promise<LocalAsset | undefined> {
  const pending = inFlightAssets.get(id);
  if (pending) return pending;

  const local = await db.assets.get(id);
  if (local && !local.needsDownload) {
    return local;
  }

  return hydrateAssetFromCloud(id, local);
}

/**
 * Returns all locally stored media and file assets ordered newest-first.
 */
export async function getAllLocalAssets(): Promise<LocalAsset[]> {
  const items = await db.assets.toArray();
  return items.sort((a, b) =>
    (b.createdAt ?? "").localeCompare(a.createdAt ?? ""),
  );
}

/**
 * Deletes a single LocalAsset by its unique ID.
 */
export async function deleteLocalAsset(id: string): Promise<void> {
  const timestamp = new Date().toISOString();
  await db.transaction("rw", [db.assets, db.syncOutbox], async () => {
    await db.assets.delete(id);
    await enqueueSyncMutation("asset", id, "delete", null, timestamp);
  });
  notifyOutboxChanged();
}

/**
 * Deletes all media assets associated with a specific note.
 * Called when a note is permanently deleted to avoid orphaned blobs.
 */
export async function deleteAssetsForNote(noteId: string): Promise<void> {
  const timestamp = new Date().toISOString();
  await db.transaction("rw", [db.assets, db.syncOutbox], async () => {
    const assets = await db.assets.where("noteId").equals(noteId).toArray();
    await db.assets.where("noteId").equals(noteId).delete();
    for (const asset of assets) {
      await enqueueSyncMutation("asset", asset.id, "delete", null, timestamp);
    }
  });
  notifyOutboxChanged();
}

/**
 * React hook that resolves an assetId into a temporary Object URL.
 * Automatically revokes the Object URL when the component unmounts or assetId changes.
 */
export function useLocalAssetUrl(assetId: string | null): {
  url: string | null;
  loading: boolean;
} {
  const [url, setUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(Boolean(assetId));

  useEffect(() => {
    if (!assetId) return;

    let active = true;
    let objectUrl: string | null = null;

    getLocalAsset(assetId)
      .then((asset) => {
        if (!active) return;
        if (asset?.blob && !asset.needsDownload) {
          objectUrl = URL.createObjectURL(asset.blob);
          setUrl(objectUrl);
        } else {
          setUrl(null);
        }
      })
      .catch(() => {
        if (active) setUrl(null);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
      if (objectUrl) {
        URL.revokeObjectURL(objectUrl);
      }
    };
  }, [assetId]);

  return {
    url: assetId ? url : null,
    loading: assetId ? loading : false,
  };
}
