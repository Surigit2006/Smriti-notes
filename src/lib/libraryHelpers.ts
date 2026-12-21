import type {
  LocalAsset,
  LocalNote,
  LocalWorkbench,
} from "@/database/dexie";
import { getLocalAsset } from "@/database/assets";

/**
 * Strips HTML tags and normalizes whitespace for plain-text previews and search.
 */
export function stripHtml(html?: string | null): string {
  if (!html) return "";
  return html
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Formats byte sizes into a compact human-readable string.
 */
export function formatBytes(bytes?: number): string {
  if (!bytes || bytes <= 0) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export function formatStorageBytes(bytes?: number): string {
  if (!bytes || bytes <= 0) return "0 B";
  return formatBytes(bytes) || "0 B";
}

/**
 * Formats an ISO timestamp into a concise relative label.
 */
export function formatRelativeTime(iso: string | null | undefined): string {
  if (!iso) return "";
  const time = new Date(iso).getTime();
  if (Number.isNaN(time)) return "";
  const diffSec = Math.max(0, Math.floor((Date.now() - time) / 1000));
  if (diffSec < 60) return "Just now";
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 7) return `${diffDay}d ago`;
  return new Date(iso).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
  });
}

export type AssetOwner =
  | { kind: "workbench"; workbench: LocalWorkbench }
  | { kind: "note"; note: LocalNote }
  | { kind: "unknown" };

/**
 * Resolves the owning workbench or page for a LocalAsset.
 */
export function resolveAssetOwner(
  asset: LocalAsset,
  noteMap: Map<string, LocalNote>,
  workbenchMap: Map<string, LocalWorkbench>,
): AssetOwner {
  if (asset.noteId.startsWith("workbench_")) {
    const wbId = asset.noteId.slice("workbench_".length);
    const wb = workbenchMap.get(wbId);
    if (wb) return { kind: "workbench", workbench: wb };
    const migratedNote = noteMap.get(wbId);
    if (migratedNote && !migratedNote.isTrashed) {
      return { kind: "note", note: migratedNote };
    }
    return { kind: "unknown" };
  }
  const wb = workbenchMap.get(asset.noteId);
  if (wb) {
    return { kind: "workbench", workbench: wb };
  }
  const note = noteMap.get(asset.noteId);
  if (note && !note.isTrashed) {
    return { kind: "note", note };
  }
  return { kind: "unknown" };
}

/**
 * Triggers a client-side download for a LocalAsset Blob and revokes the URL cleanly.
 */
export async function downloadLocalAsset(asset: LocalAsset): Promise<void> {
  const resolved = asset.needsDownload ? await getLocalAsset(asset.id) : asset;
  if (!resolved?.blob) return;
  const url = URL.createObjectURL(resolved.blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = resolved.name || "asset";
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

