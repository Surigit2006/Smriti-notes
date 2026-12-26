import { NextResponse } from "next/server";
import { getAuthenticatedUser } from "@/lib/auth-session";
import { getPrismaHttp } from "@/lib/db/prisma";
import { isR2Configured } from "@/lib/storage/r2";
import {
  classifyAssetCategory,
  getNoteStorageCategory,
  utf8ByteLength,
  type StorageAssetEntry,
  type StorageDocumentEntry,
  type StorageReport,
} from "@/lib/storageAnalyser";

export async function GET(request: Request) {
  const user = await getAuthenticatedUser(request);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const prisma = getPrismaHttp();

  const [notes, folders, stickyNotes, assets] = await Promise.all([
    prisma.note.findMany({
      where: { userId: user.id, deletedAt: null },
      select: {
        id: true,
        title: true,
        content: true,
        kind: true,
        cover: true,
        sketchbookData: true,
        isTrashed: true,
        updatedAt: true,
        createdAt: true,
      },
    }),
    prisma.folder.findMany({
      where: { userId: user.id, deletedAt: null },
      select: {
        id: true,
        name: true,
        isTrashed: true,
      },
    }),
    prisma.stickyNote.findMany({
      where: { userId: user.id, deletedAt: null },
      select: {
        id: true,
        content: true,
        color: true,
      },
    }),
    prisma.asset.findMany({
      where: { userId: user.id, deletedAt: null },
      select: {
        id: true,
        noteId: true,
        name: true,
        mime: true,
        size: true,
        storageKey: true,
        createdAt: true,
      },
    }),
  ]);

  const noteMap = new Map(notes.map((n) => [n.id, n]));

  let pages = 0;
  let sketchPages = 0;
  let workbenches = 0;
  let trashedNotes = 0;
  let pagesTextBytes = 0;
  let sketchDataBytes = 0;
  let workbenchDataBytes = 0;
  let trashedNotesBytes = 0;

  const largestDocuments: StorageDocumentEntry[] = [];

  for (const note of notes) {
    const noteBytes =
      utf8ByteLength(note.title) +
      utf8ByteLength(note.content) +
      utf8ByteLength(note.sketchbookData) +
      utf8ByteLength(note.cover);
    const kind = getNoteStorageCategory({
      kind: note.kind as "note" | "sketchbook",
      sketchbookData: note.sketchbookData,
    });

    if (note.isTrashed) {
      trashedNotes += 1;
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

    largestDocuments.push({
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
      isTrashed: note.isTrashed,
      updatedAt: (note.updatedAt ?? note.createdAt).toISOString(),
    });
  }

  let activeFolders = 0;
  let foldersBytes = 0;
  for (const f of folders) {
    if (!f.isTrashed) activeFolders += 1;
    foldersBytes += utf8ByteLength(f.name);
  }

  let stickiesBytes = 0;
  for (const s of stickyNotes) {
    stickiesBytes += utf8ByteLength(s.content) + utf8ByteLength(s.color);
  }

  let activeAssets = 0;
  let trashedAssets = 0;
  let imagesBytes = 0;
  let videoAudioBytes = 0;
  let filesBytes = 0;
  let trashedAssetsBytes = 0;
  let neonDbAssetsBytes = 0;
  let r2AssetsBytes = 0;

  const largestAssets: StorageAssetEntry[] = [];

  for (const asset of assets) {
    const size = Math.max(0, asset.size || 0);
    const owner = noteMap.get(asset.noteId);
    const ownerKind = owner
      ? getNoteStorageCategory({
          kind: owner.kind as "note" | "sketchbook",
          sketchbookData: owner.sketchbookData,
        })
      : "unknown";
    const isTrashed = Boolean(owner?.isTrashed);
    const storageProvider: StorageAssetEntry["storageProvider"] =
      asset.storageKey.startsWith("db:") ? "postgres" : "r2";

    if (storageProvider === "postgres") neonDbAssetsBytes += size;
    else r2AssetsBytes += size;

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

    largestAssets.push({
      id: asset.id,
      name: asset.name || "Untitled File",
      mime: asset.mime || "application/octet-stream",
      size,
      noteId: asset.noteId,
      ownerTitle:
        owner?.title?.trim() ||
        (ownerKind === "workbench"
          ? "Workbench"
          : ownerKind === "sketch"
            ? "Untitled Sketch Page"
            : ownerKind === "page"
              ? "Untitled Page"
              : "File"),
      ownerKind,
      isTrashed,
      storageProvider,
      createdAt: asset.createdAt.toISOString(),
    });
  }

  largestAssets.sort((a, b) => b.size - a.size);
  largestDocuments.sort((a, b) => b.bytes - a.bytes);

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

  const report: StorageReport = {
    source: "cloud+local",
    r2Configured: isR2Configured(),
    counts: {
      pages,
      sketchPages,
      workbenches,
      folders: activeFolders,
      stickyNotes: stickyNotes.length,
      trashedNotes,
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
      localAssetsBytes: 0,
      totalActiveBytes,
      totalTrashBytes,
      totalAccountBytes: totalActiveBytes + totalTrashBytes,
    },
    largestAssets: largestAssets.slice(0, 10),
    largestDocuments: largestDocuments.slice(0, 8),
  };

  return NextResponse.json(report);
}
