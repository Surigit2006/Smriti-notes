import type {
  LocalAsset,
  LocalFolder,
  LocalNote,
  LocalStickyNote,
} from "@/database/dexie";
import { isSketchbookNote, isWorkbenchSketchbook } from "@/lib/sketchbookHelpers";

export interface StorageBreakdownBytes {
  pagesTextBytes: number;
  sketchDataBytes: number;
  workbenchDataBytes: number;
  foldersBytes: number;
  stickiesBytes: number;
  imagesBytes: number;
  videoAudioBytes: number;
  filesBytes: number;
  trashedNotesBytes: number;
  trashedAssetsBytes: number;
  neonDbAssetsBytes: number;
  r2AssetsBytes: number;
  localAssetsBytes: number;
  totalActiveBytes: number;
  totalTrashBytes: number;
  totalAccountBytes: number;
}

export interface StorageAssetEntry {
  id: string;
  name: string;
  mime: string;
  size: number;
  noteId: string;
  ownerTitle: string;
  ownerKind: "page" | "sketch" | "workbench" | "unknown";
  isTrashed: boolean;
  storageProvider: "r2" | "postgres" | "local";
  createdAt: string;
}

export interface StorageDocumentEntry {
  id: string;
  title: string;
  kind: "page" | "sketch" | "workbench";
  bytes: number;
  isTrashed: boolean;
  updatedAt: string;
}

export interface StorageReport {
  source: "cloud+local" | "local";
  r2Configured?: boolean;
  counts: {
    pages: number;
    sketchPages: number;
    workbenches: number;
    folders: number;
    stickyNotes: number;
    trashedNotes: number;
    activeAssets: number;
    trashedAssets: number;
  };
  bytes: StorageBreakdownBytes;
  largestAssets: StorageAssetEntry[];
  largestDocuments: StorageDocumentEntry[];
}

export function utf8ByteLength(text?: string | null): number {
  if (!text) return 0;
  if (typeof TextEncoder !== "undefined") {
    return new TextEncoder().encode(text).length;
  }
  return Buffer.byteLength(text, "utf8");
}

export function classifyAssetCategory(
  mime?: string | null,
): "image" | "media" | "file" {
  const normalized = (mime || "").toLowerCase();
  if (normalized.startsWith("image/")) return "image";
  if (normalized.startsWith("video/") || normalized.startsWith("audio/")) {
    return "media";
  }
  return "file";
}

export function getNoteStorageCategory(
  note: { kind?: LocalNote["kind"] | string | null; sketchbookData?: string | null },
): "page" | "sketch" | "workbench" {
  const normalized = {
    kind: note.kind === "sketchbook" ? ("sketchbook" as const) : ("note" as const),
    sketchbookData: note.sketchbookData ?? undefined,
  };
  if (isWorkbenchSketchbook(normalized)) return "workbench";
  if (isSketchbookNote(normalized)) return "sketch";
  return "page";
}

export function analyzeLocalWorkspaceStorage(params: {
  notes: LocalNote[];
  trashedNotes?: LocalNote[];
  folders: LocalFolder[];
  stickyNotes: LocalStickyNote[];
  assets: LocalAsset[];
}): StorageReport {
  const { notes, trashedNotes = [], folders, stickyNotes, assets } = params;

  const allNoteMap = new Map<string, LocalNote>();
  for (const n of notes) allNoteMap.set(n.id, n);
  for (const t of trashedNotes) allNoteMap.set(t.id, t);

  const combinedNotes = Array.from(allNoteMap.values());

  let pages = 0;
  let sketchPages = 0;
  let workbenches = 0;
  let trashedCount = 0;

  let pagesTextBytes = 0;
  let sketchDataBytes = 0;
  let workbenchDataBytes = 0;
  let trashedNotesBytes = 0;

  const documentEntries: StorageDocumentEntry[] = [];

  for (const note of combinedNotes) {
    const noteBytes =
      utf8ByteLength(note.title) +
      utf8ByteLength(note.content) +
      utf8ByteLength(note.sketchbookData) +
      utf8ByteLength(note.cover);
    const kind = getNoteStorageCategory(note);

    if (note.isTrashed) {
      trashedCount += 1;
      trashedNotesBytes += noteBytes;
    } else if (kind === "workbench") {
      workbenches += 1;
      workbenchDataBytes += noteBytes;
    } else if (kind === "sketch") {
      sketchPages += 1;
      sketchDataBytes += noteBytes;
    } else {
      pages += 1;
      pagesTextBytes += noteBytes;
    }

    documentEntries.push({
      id: note.id,
      title:
        note.title?.trim() ||
        (kind === "workbench"
          ? "Untitled Workbench"
          : kind === "sketch"
            ? "Untitled Sketch Page"
            : "Untitled Page"),
      kind,
      bytes: noteBytes,
      isTrashed: Boolean(note.isTrashed),
      updatedAt: note.updatedAt ?? note.createdAt,
    });
  }

  let activeFoldersCount = 0;
  let foldersBytes = 0;
  for (const folder of folders) {
    if (!folder.isTrashed) activeFoldersCount += 1;
    foldersBytes += utf8ByteLength(folder.name);
  }

  let stickiesBytes = 0;
  for (const sticky of stickyNotes) {
    stickiesBytes += utf8ByteLength(sticky.content) + utf8ByteLength(sticky.color);
  }

  let activeAssets = 0;
  let trashedAssets = 0;
  let imagesBytes = 0;
  let videoAudioBytes = 0;
  let filesBytes = 0;
  let trashedAssetsBytes = 0;
  let neonDbAssetsBytes = 0;
  let r2AssetsBytes = 0;
  let localAssetsBytes = 0;

  const assetEntries: StorageAssetEntry[] = [];

  for (const asset of assets) {
    const size = Math.max(0, asset.size || asset.blob?.size || 0);
    const rawNoteId = asset.noteId.startsWith("workbench_")
      ? asset.noteId.slice("workbench_".length)
      : asset.noteId;
    const ownerNote = allNoteMap.get(rawNoteId);
    const ownerKind = ownerNote ? getNoteStorageCategory(ownerNote) : "unknown";
    const isTrashed = Boolean(ownerNote?.isTrashed);

    const storageProvider: StorageAssetEntry["storageProvider"] =
      asset.storageKey?.startsWith("db:")
        ? "postgres"
        : asset.storageKey
          ? "r2"
          : "local";

    if (storageProvider === "postgres") neonDbAssetsBytes += size;
    else if (storageProvider === "r2") r2AssetsBytes += size;
    else localAssetsBytes += size;

    if (isTrashed) {
      trashedAssets += 1;
      trashedAssetsBytes += size;
    } else {
      activeAssets += 1;
      const cat = classifyAssetCategory(asset.mime);
      if (cat === "image") imagesBytes += size;
      else if (cat === "media") videoAudioBytes += size;
      else filesBytes += size;
    }

    assetEntries.push({
      id: asset.id,
      name: asset.name || "Untitled File",
      mime: asset.mime || "application/octet-stream",
      size,
      noteId: rawNoteId,
      ownerTitle:
        ownerNote?.title?.trim() ||
        (ownerKind === "workbench"
          ? "Workbench"
          : ownerKind === "sketch"
            ? "Untitled Sketch Page"
            : ownerKind === "page"
              ? "Untitled Page"
              : "Local file"),
      ownerKind,
      isTrashed,
      storageProvider,
      createdAt: asset.createdAt ?? "",
    });
  }

  const totalActiveBytes =
    pagesTextBytes +
    sketchDataBytes +
    workbenchDataBytes +
    foldersBytes +
    stickiesBytes +
    imagesBytes +
    videoAudioBytes +
    filesBytes;

  const totalTrashBytes = trashedNotesBytes + trashedAssetsBytes;
  const totalAccountBytes = totalActiveBytes + totalTrashBytes;

  assetEntries.sort((a, b) => b.size - a.size);
  documentEntries.sort((a, b) => b.bytes - a.bytes);

  return {
    source: "local",
    counts: {
      pages,
      sketchPages,
      workbenches,
      folders: activeFoldersCount,
      stickyNotes: stickyNotes.length,
      trashedNotes: trashedCount,
      activeAssets,
      trashedAssets,
    },
    bytes: {
      pagesTextBytes,
      sketchDataBytes,
      workbenchDataBytes,
      foldersBytes,
      stickiesBytes,
      imagesBytes,
      videoAudioBytes,
      filesBytes,
      trashedNotesBytes,
      trashedAssetsBytes,
      neonDbAssetsBytes,
      r2AssetsBytes,
      localAssetsBytes,
      totalActiveBytes,
      totalTrashBytes,
      totalAccountBytes,
    },
    largestAssets: assetEntries.slice(0, 10),
    largestDocuments: documentEntries.slice(0, 8),
  };
}
