import { useState, useEffect } from "react";
import { db, type LocalAsset } from "./dexie";

/**
 * Saves an image or video file as a binary Blob in Dexie's assets table.
 * Returns the created LocalAsset record.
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

  const asset: LocalAsset = {
    id: assetId,
    noteId,
    blob: file,
    mime: mime || file.type || "application/octet-stream",
    name: name || (file instanceof File ? file.name : undefined),
    createdAt: new Date().toISOString(),
  };

  await db.assets.put(asset);
  return asset;
}

/**
 * Retrieves a LocalAsset by its unique ID.
 */
export async function getLocalAsset(
  id: string,
): Promise<LocalAsset | undefined> {
  return db.assets.get(id);
}

/**
 * Deletes all media assets associated with a specific note.
 * Called when a note is permanently deleted to avoid orphaned blobs.
 */
export async function deleteAssetsForNote(noteId: string): Promise<void> {
  await db.assets.where("noteId").equals(noteId).delete();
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
        if (asset?.blob) {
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

