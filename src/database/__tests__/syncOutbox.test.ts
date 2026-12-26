import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/database/dexie";
import {
  createLocalFolder,
  createLocalNote,
  getNotesInFolder,
  moveLocalNoteToFolder,
  permanentlyDeleteLocalNote,
  restoreLocalFolderFromTrash,
  trashLocalFolder,
  updateLocalNote,
} from "@/database/notes";
import { saveLocalAsset } from "@/database/assets";
import {
  createStickyNote,
  deleteStickyNote,
  updateStickyNote,
} from "@/database/stickyNotes";
import {
  configureSyncSession,
  pushNoteToCloudNow,
  syncNow,
} from "@/database/syncEngine";
import { prepareLocalWorkspaceForUser } from "@/database/syncOutbox";

describe("IndexedDB-first Outbox & Sync Engine", () => {
  beforeEach(async () => {
    await configureSyncSession(null);
    await Promise.all([
      db.notes.clear(),
      db.folders.clear(),
      db.stickyNotes.clear(),
      db.assets.clear(),
      db.syncOutbox.clear(),
      db.syncMeta.clear(),
    ]);
    vi.restoreAllMocks();
  });

  it("writes note creates and updates to IndexedDB and coalesces outbox mutations", async () => {
    const note = await createLocalNote("First Title", "<p>hello</p>");
    await updateLocalNote(note.id, { title: "Updated Title" });

    const stored = await db.notes.get(note.id);
    expect(stored?.title).toBe("Updated Title");
    expect(stored?.syncStatus).toBe("pending");

    const outbox = await db.syncOutbox.toArray();
    expect(outbox).toHaveLength(1);
    expect(outbox[0]?.entityType).toBe("note");
    expect(outbox[0]?.entityId).toBe(note.id);
    expect(outbox[0]?.operation).toBe("upsert");
    expect((outbox[0]?.payload as { title?: string })?.title).toBe(
      "Updated Title",
    );
  });

  it("records a delete tombstone in syncOutbox when a note is permanently deleted", async () => {
    const note = await createLocalNote("Temp Note", "");
    await permanentlyDeleteLocalNote(note.id);

    expect(await db.notes.get(note.id)).toBeUndefined();

    const outbox = await db.syncOutbox.toArray();
    expect(outbox).toHaveLength(1);
    expect(outbox[0]?.operation).toBe("delete");
    expect(outbox[0]?.payload).toBeNull();
  });

  it("tracks sticky note create, update, and delete in syncOutbox", async () => {
    const sticky = await createStickyNote("Buy milk", "amber");
    await updateStickyNote(sticky.id, { content: "Buy oat milk", isPinned: true });

    let outbox = await db.syncOutbox.toArray();
    expect(outbox).toHaveLength(1);
    expect(outbox[0]?.entityType).toBe("stickyNote");
    expect(outbox[0]?.operation).toBe("upsert");

    await deleteStickyNote(sticky.id);
    outbox = await db.syncOutbox.toArray();
    expect(outbox).toHaveLength(1);
    expect(outbox[0]?.operation).toBe("delete");
  });

  it("clears unlogged-in guest data on first login and isolates on account switch", async () => {
    const folder = await createLocalFolder("Ideas");
    await createLocalNote("Guest Note", "<p>draft</p>", folder.id);
    expect(await db.notes.count()).toBe(1);
    expect(await db.folders.count()).toBe(1);

    const prepared = await prepareLocalWorkspaceForUser("user_A");
    expect(prepared.switchedAccount).toBe(true);
    expect(prepared.claimedCount).toBe(0);
    expect(await db.notes.count()).toBe(0);
    expect(await db.folders.count()).toBe(0);
    expect(await db.syncOutbox.count()).toBe(0);
    expect((await db.syncMeta.get("activeUserId"))?.value).toBe("user_A");

    // Re-preparing for the same logged-in user preserves their data.
    const cloudNote = await createLocalNote("Cloud A", "<p>saved</p>");
    const sameUser = await prepareLocalWorkspaceForUser("user_A");
    expect(sameUser.switchedAccount).toBe(false);
    expect((await db.notes.get(cloudNote.id))?.ownerId).toBe("user_A");

    const switched = await prepareLocalWorkspaceForUser("user_B");
    expect(switched.switchedAccount).toBe(true);
    expect(await db.notes.count()).toBe(0);
    expect(await db.folders.count()).toBe(0);
    expect(await db.syncOutbox.count()).toBe(0);
  });

  it("pushes outbox to /api/sync/push, marks records synced, and pulls remote changes", async () => {
    vi.stubGlobal("window", globalThis);
    vi.stubGlobal("navigator", { onLine: true });

    await db.syncMeta.put({ key: "activeUserId", value: "user_sync_1" });
    const note = await createLocalNote("Offline Note", "<p>local</p>");
    const serverTime = new Date().toISOString();

    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.startsWith("/api/sync/push")) {
        return new Response(
          JSON.stringify({
            appliedIds: [
              {
                seq: (await db.syncOutbox.toArray())[0]?.seq,
                entityType: "note",
                entityId: note.id,
                serverUpdatedAt: serverTime,
              },
            ],
            rejected: [],
            serverTime,
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }

      if (url.startsWith("/api/sync/pull")) {
        return new Response(
          JSON.stringify({
            folders: [],
            notes: [
              {
                id: "remote-note-1",
                folderId: null,
                parentId: null,
                title: "From Cloud",
                content: "<p>hello from another device</p>",
                kind: "note",
                sketchbookData: null,
                isPinned: false,
                isTrashed: false,
                createdAt: serverTime,
                updatedAt: serverTime,
                lastOpenedAt: null,
                trashedAt: null,
                trashedWithFolderId: null,
                serverUpdatedAt: serverTime,
              },
            ],
            stickyNotes: [],
            assets: [],
            deleted: {
              folders: [],
              notes: [],
              stickyNotes: [],
              assets: [],
            },
            serverTime,
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }

      return new Response("Not Found", { status: 404 });
    });

    vi.stubGlobal("fetch", fetchMock);

    await configureSyncSession("user_sync_1");
    await syncNow();

    expect(await db.syncOutbox.count()).toBe(0);
    expect((await db.notes.get(note.id))?.syncStatus).toBe("synced");
    const remoteNote = await db.notes.get("remote-note-1");
    expect(remoteNote?.title).toBe("From Cloud");
    expect(remoteNote?.syncStatus).toBe("synced");
  });

  it("pushes notes before assets and supports Postgres db fallback asset upload", async () => {
    vi.stubGlobal("window", globalThis);
    vi.stubGlobal("navigator", { onLine: true });

    await db.syncMeta.put({ key: "activeUserId", value: "u1" });
    const note = await createLocalNote("Note with image", "");
    const blob = new Blob(["hello-image"], { type: "image/png" });
    const asset = await saveLocalAsset(note.id, blob, "image/png", "pic.png");
    const serverTime = new Date().toISOString();
    const callOrder: string[] = [];

    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url === "/api/sync/push") {
        const body = JSON.parse(String(init?.body)) as {
          mutations: Array<{ seq?: number; entityType: string; entityId: string }>;
        };
        callOrder.push(
          `push:${body.mutations.map((m) => m.entityType).join(",")}`,
        );
        return new Response(
          JSON.stringify({
            appliedIds: body.mutations.map((m) => ({
              seq: m.seq,
              entityType: m.entityType,
              entityId: m.entityId,
              serverUpdatedAt: serverTime,
            })),
            rejected: [],
            serverTime,
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }

      if (url === "/api/assets/presign-upload") {
        callOrder.push("presign");
        return new Response(
          JSON.stringify({
            mode: "db",
            uploadUrl: `/api/assets/${asset.id}/upload?noteId=${note.id}`,
            storageKey: `db:users/u1/notes/${note.id}/${asset.id}`,
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }

      if (url.startsWith(`/api/assets/${asset.id}/upload`)) {
        callOrder.push("upload-db");
        return new Response(
          JSON.stringify({
            storageKey: `db:users/u1/notes/${note.id}/${asset.id}`,
            size: blob.size,
            serverUpdatedAt: serverTime,
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }

      if (url.startsWith("/api/sync/pull")) {
        callOrder.push("pull");
        return new Response(
          JSON.stringify({
            folders: [],
            notes: [],
            stickyNotes: [],
            assets: [],
            deleted: { folders: [], notes: [], stickyNotes: [], assets: [] },
            serverTime,
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }

      return new Response("Not Found", { status: 404 });
    });

    vi.stubGlobal("fetch", fetchMock);

    await configureSyncSession("u1");

    expect(callOrder).toEqual([
      "pull",
      "push:note",
      "presign",
      "upload-db",
      "push:asset",
    ]);
    expect(await db.syncOutbox.count()).toBe(0);
    const savedAsset = await db.assets.get(asset.id);
    expect(savedAsset?.syncStatus).toBe("synced");
    expect(savedAsset?.storageKey).toBe(`db:users/u1/notes/${note.id}/${asset.id}`);
  });

  it("keeps subpages out of collections and cascades folder trash/restore", async () => {
    const folder = await createLocalFolder("Projects");
    const rootPage = await createLocalNote("Project Home", "<p>root</p>", folder.id);
    // Even if folder.id is passed, subpages belong strictly to their parent page.
    const childPage = await createLocalNote(
      "Nested Child",
      "<p>child</p>",
      folder.id,
      rootPage.id,
    );
    const grandchildPage = await createLocalNote(
      "Deep Child",
      "<p>grandchild</p>",
      null,
      childPage.id,
    );

    expect(rootPage.folderId).toBe(folder.id);
    expect(childPage.parentId).toBe(rootPage.id);
    expect(childPage.folderId).toBeNull();
    expect(grandchildPage.folderId).toBeNull();

    const folderNotes = await getNotesInFolder(folder.id);
    expect(folderNotes.map((n) => n.id)).toEqual([rootPage.id]);

    // Trashing the folder cascades to root pages and their nested subpages.
    await trashLocalFolder(folder.id);
    expect((await db.folders.get(folder.id))?.isTrashed).toBe(true);
    expect((await db.notes.get(rootPage.id))?.isTrashed).toBe(true);
    expect((await db.notes.get(childPage.id))?.isTrashed).toBe(true);
    expect((await db.notes.get(grandchildPage.id))?.isTrashed).toBe(true);

    // Restoring the folder restores root pages and nested subpages together.
    await restoreLocalFolderFromTrash(folder.id);
    expect((await db.folders.get(folder.id))?.isTrashed).toBe(false);
    expect((await db.notes.get(rootPage.id))?.isTrashed).toBe(false);
    expect((await db.notes.get(childPage.id))?.isTrashed).toBe(false);
    expect((await db.notes.get(grandchildPage.id))?.isTrashed).toBe(false);

    // Moving a subpage directly into a folder promotes it to a top-level page in that folder.
    await moveLocalNoteToFolder(childPage.id, folder.id);
    const promotedChild = await db.notes.get(childPage.id);
    expect(promotedChild?.folderId).toBe(folder.id);
    expect(promotedChild?.parentId).toBeNull();
  });

  it("blocks creating untitled empty notes and auto-derives title from data", async () => {
    await expect(createLocalNote("", "")).rejects.toThrow();
    await expect(createLocalNote("Untitled Page", "")).rejects.toThrow();

    const derived = await createLocalNote("", "<p>Actual note body</p>");
    expect(derived.title).toBe("Actual note body");
  });

  it("pushes a specific note + parent folder directly for Share recovery and surfaces server errors", async () => {
    vi.stubGlobal("window", globalThis);
    vi.stubGlobal("navigator", { onLine: true });

    await db.syncMeta.put({ key: "activeUserId", value: "user_share_1" });
    const folder = await createLocalFolder("Share Folder");
    const note = await createLocalNote("Share Target", "<p>body</p>", folder.id);
    const serverTime = new Date().toISOString();

    const fetchFail = vi.fn(async () => {
      return new Response(
        JSON.stringify({ error: "Cloud DB timeout" }),
        { status: 500, headers: { "Content-Type": "application/json" } },
      );
    });
    vi.stubGlobal("fetch", fetchFail);

    await expect(pushNoteToCloudNow(note.id)).rejects.toThrow(
      "Sync push failed (500): Cloud DB timeout",
    );

    const sentPayloads: Array<{ mutations: Array<{ entityType: string; entityId: string }> }> = [];
    const fetchOk = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      expect(init?.credentials).toBe("include");
      const url = String(input);
      if (url === "/api/sync/push") {
        const body = JSON.parse(String(init?.body)) as {
          mutations: Array<{ seq?: number; entityType: string; entityId: string }>;
        };
        sentPayloads.push(body);
        return new Response(
          JSON.stringify({
            appliedIds: body.mutations.map((m) => ({
              seq: m.seq,
              entityType: m.entityType,
              entityId: m.entityId,
              serverUpdatedAt: serverTime,
            })),
            rejected: [],
            serverTime,
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      return new Response("Not Found", { status: 404 });
    });
    vi.stubGlobal("fetch", fetchOk);

    await pushNoteToCloudNow(note.id);
    expect(sentPayloads).toHaveLength(1);
    expect(sentPayloads[0]?.mutations.map((m) => `${m.entityType}:${m.entityId}`)).toEqual([
      `folder:${folder.id}`,
      `note:${note.id}`,
    ]);
    expect((await db.notes.get(note.id))?.syncStatus).toBe("synced");
    expect(
      await db.syncOutbox
        .where("[entityType+entityId]")
        .equals(["note", note.id])
        .count(),
    ).toBe(0);
  });
});
