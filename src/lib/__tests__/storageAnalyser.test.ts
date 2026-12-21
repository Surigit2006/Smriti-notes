import { describe, expect, it } from "vitest";
import { analyzeLocalWorkspaceStorage } from "../storageAnalyser";
import type {
  LocalAsset,
  LocalFolder,
  LocalNote,
  LocalStickyNote,
} from "@/database/dexie";

describe("analyzeLocalWorkspaceStorage", () => {
  it("computes byte breakdown across pages, sketch pages, workbenches, assets, and trash", () => {
    const now = "2026-12-21T00:00:00.000Z";
    const notes: LocalNote[] = [
      {
        id: "p1",
        title: "Architecture",
        content: "<p>Hello world from Smriti</p>",
        folderId: "f1",
        kind: "note",
        isPinned: false,
        isTrashed: false,
        createdAt: now,
        updatedAt: now,
        lastOpenedAt: now,
        trashedAt: null,
        syncStatus: "synced",
      },
      {
        id: "s1",
        title: "Flow Diagram",
        content: "",
        folderId: null,
        kind: "sketchbook",
        sketchbookData: JSON.stringify({ mode: "notebook", strokes: [{ id: "1" }] }),
        isPinned: false,
        isTrashed: false,
        createdAt: now,
        updatedAt: now,
        lastOpenedAt: now,
        trashedAt: null,
        syncStatus: "synced",
      },
      {
        id: "w1",
        title: "Research Board",
        content: "",
        folderId: null,
        kind: "sketchbook",
        sketchbookData: JSON.stringify({ mode: "workbench", cards: [{ id: "c1" }] }),
        isPinned: false,
        isTrashed: false,
        createdAt: now,
        updatedAt: now,
        lastOpenedAt: now,
        trashedAt: null,
        syncStatus: "synced",
      },
    ];

    const trashedNotes: LocalNote[] = [
      {
        id: "t1",
        title: "Old Draft",
        content: "<p>Discarded text content here</p>",
        folderId: null,
        kind: "note",
        isPinned: false,
        isTrashed: true,
        createdAt: now,
        updatedAt: now,
        lastOpenedAt: now,
        trashedAt: now,
        syncStatus: "synced",
      },
    ];

    const folders: LocalFolder[] = [
      {
        id: "f1",
        name: "Engineering",
        isTrashed: false,
        createdAt: now,
        updatedAt: now,
        syncStatus: "synced",
      },
    ];

    const stickyNotes: LocalStickyNote[] = [
      {
        id: "st1",
        content: "Buy milk",
        color: "amber",
        isPinned: false,
        createdAt: now,
        updatedAt: now,
      },
    ];

    const assets: LocalAsset[] = [
      {
        id: "a1",
        noteId: "p1",
        blob: new Blob([new Uint8Array(1200)]),
        mime: "image/png",
        name: "mockup.png",
        size: 1200,
        storageKey: "db:users/u1/p1/a1",
        createdAt: now,
      },
      {
        id: "a2",
        noteId: "w1",
        blob: new Blob([new Uint8Array(4500)]),
        mime: "video/mp4",
        name: "demo.mp4",
        size: 4500,
        storageKey: "users/u1/w1/a2",
        createdAt: now,
      },
      {
        id: "a3",
        noteId: "t1",
        blob: new Blob([new Uint8Array(800)]),
        mime: "application/pdf",
        name: "old.pdf",
        size: 800,
        createdAt: now,
      },
    ];

    const report = analyzeLocalWorkspaceStorage({
      notes,
      trashedNotes,
      folders,
      stickyNotes,
      assets,
    });

    expect(report.counts).toEqual({
      pages: 1,
      sketchPages: 1,
      workbenches: 1,
      folders: 1,
      stickyNotes: 1,
      trashedNotes: 1,
      activeAssets: 2,
      trashedAssets: 1,
    });

    expect(report.bytes.imagesBytes).toBe(1200);
    expect(report.bytes.videoAudioBytes).toBe(4500);
    expect(report.bytes.filesBytes).toBe(0);
    expect(report.bytes.trashedAssetsBytes).toBe(800);
    expect(report.bytes.neonDbAssetsBytes).toBe(1200);
    expect(report.bytes.r2AssetsBytes).toBe(4500);
    expect(report.bytes.localAssetsBytes).toBe(800);
    expect(report.bytes.totalAccountBytes).toBe(
      report.bytes.totalActiveBytes + report.bytes.totalTrashBytes,
    );
    expect(report.largestAssets[0]?.id).toBe("a2");
    expect(report.largestAssets[2]?.isTrashed).toBe(true);
    expect(report.largestDocuments[0]?.bytes).toBeGreaterThan(0);
  });
});
