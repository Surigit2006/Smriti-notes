import { db } from "@/database/dexie";
import type {
  LocalFolder,
  LocalNote,
  NoteKind,
  SketchbookMode,
} from "@/database/dexie";
import {
  enqueueSyncMutation,
  notifyOutboxChanged,
  toSyncFolderPayload,
  toSyncNotePayload,
} from "@/database/syncOutbox";
import {
  createDefaultSketchbookData,
  serializeSketchbookData,
} from "@/lib/sketchbookHelpers";
import {
  deriveTitleFromNoteContent,
  deriveTitleFromSketchbook,
  hasNoteData,
  isEmptyUntitledNote,
  isUntitledPlaceholder,
} from "@/lib/noteNaming";

type NoteChanges = Partial<
  Pick<
    LocalNote,
    | "title"
    | "content"
    | "kind"
    | "icon"
    | "cover"
    | "sketchbookData"
    | "folderId"
    | "parentId"
    | "isPinned"
    | "isTrashed"
    | "lastOpenedAt"
    | "trashedAt"
    | "trashedWithFolderId"
  >
>;

function now(): string {
  return new Date().toISOString();
}

function sortNewest<T extends { updatedAt?: string; createdAt?: string }>(
  items: T[],
): T[] {
  return items.sort((a, b) => {
    const aDate = a.updatedAt ?? a.createdAt ?? "";
    const bDate = b.updatedAt ?? b.createdAt ?? "";
    return bDate.localeCompare(aDate);
  });
}

async function requireNote(id: string): Promise<LocalNote> {
  const note = await db.notes.get(id);
  if (!note) throw new Error(`Note not found: ${id}`);
  return note;
}

async function requireFolder(id: string): Promise<LocalFolder> {
  const folder = await db.folders.get(id);
  if (!folder) throw new Error(`Folder not found: ${id}`);
  return folder;
}

async function getCurrentOwnerId(): Promise<string | null> {
  const entry = await db.syncMeta.get("activeUserId");
  return entry?.value ?? null;
}

/* -------------------------------------------------------------------------- */
/* Notes                                                                       */
/* -------------------------------------------------------------------------- */

export async function createLocalNote(
  title = "",
  content = "",
  folderId: string | null = null,
  parentId: string | null = null,
  options?: {
    id?: string;
    workspaceId?: string | null;
    kind?: NoteKind;
    icon?: string | null;
    cover?: string | null;
    sketchbookMode?: SketchbookMode;
    sketchbookData?: string;
  },
): Promise<LocalNote> {
  let resolvedFolderId = folderId;
  let resolvedWorkspaceId = options?.workspaceId ?? null;

  let resolvedParentId = parentId;
  if (resolvedParentId !== null) {
    const parent = await db.notes.get(resolvedParentId);
    if (parent?.isTrashed) {
      throw new Error("Cannot create a subpage inside a trashed page.");
    }
    if (!parent) {
      resolvedParentId = null;
    } else if (resolvedWorkspaceId === null) {
      resolvedWorkspaceId = parent.workspaceId ?? null;
    }
    // Subpages belong strictly to their parent page, not directly to a collection folder.
    resolvedFolderId = null;
  }

  if (resolvedFolderId !== null) {
    const folder = await requireFolder(resolvedFolderId);
    if (folder.isTrashed) {
      throw new Error("Cannot create a note in a trashed folder.");
    }
    if (resolvedWorkspaceId === null) {
      resolvedWorkspaceId = folder.workspaceId ?? null;
    }
  }

  const timestamp = now();
  const kind: NoteKind = options?.kind ?? "note";
  const sketchbookData =
    kind === "sketchbook"
      ? options?.sketchbookData ??
        serializeSketchbookData(
          createDefaultSketchbookData(options?.sketchbookMode ?? "notebook"),
        )
      : undefined;

  let resolvedTitle = title.trim();
  const candidateForCheck: Pick<
    LocalNote,
    "title" | "kind" | "content" | "sketchbookData" | "icon" | "cover"
  > = {
    title: resolvedTitle,
    kind,
    content,
    ...(options?.icon !== undefined ? { icon: options.icon } : {}),
    ...(options?.cover !== undefined ? { cover: options.cover } : {}),
    ...(sketchbookData !== undefined ? { sketchbookData } : {}),
  };

  if (isUntitledPlaceholder(resolvedTitle) && hasNoteData(candidateForCheck)) {
    const derived =
      kind === "sketchbook"
        ? deriveTitleFromSketchbook(
            sketchbookData,
            options?.sketchbookMode ?? "notebook",
            timestamp,
          )
        : deriveTitleFromNoteContent(content);
    if (derived && !isUntitledPlaceholder(derived)) {
      resolvedTitle = derived;
    } else if (options?.icon?.trim()) {
      resolvedTitle = "Icon Page";
    } else if (options?.cover?.trim()) {
      resolvedTitle = "Covered Page";
    }
  }

  if (
    isEmptyUntitledNote({ ...candidateForCheck, title: resolvedTitle }) ||
    isUntitledPlaceholder(resolvedTitle)
  ) {
    throw new Error("Cannot create an untitled note without a title or data.");
  }

  let createdNote!: LocalNote;

  await db.transaction("rw", [db.notes, db.syncOutbox, db.syncMeta], async () => {
    const ownerId = await getCurrentOwnerId();
    createdNote = {
      id: options?.id ?? crypto.randomUUID(),
      ownerId,
      workspaceId: resolvedWorkspaceId,
      folderId: resolvedFolderId,
      parentId: resolvedParentId,
      title: resolvedTitle,
      content,
      kind,
      ...(options?.icon !== undefined ? { icon: options.icon } : {}),
      ...(options?.cover !== undefined ? { cover: options.cover } : {}),
      ...(sketchbookData !== undefined ? { sketchbookData } : {}),
      isPinned: false,
      isTrashed: false,
      createdAt: timestamp,
      updatedAt: timestamp,
      lastOpenedAt: timestamp,
      trashedAt: null,
      syncStatus: "pending",
    };

    await db.notes.add(createdNote);
    await enqueueSyncMutation(
      "note",
      createdNote.id,
      "upsert",
      toSyncNotePayload(createdNote),
      timestamp,
    );
  });

  notifyOutboxChanged();
  return createdNote;
}

export async function getLocalNotes(): Promise<LocalNote[]> {
  const notes = await db.notes.toArray();

  return notes
    .filter((note) => !note.isTrashed)
    .sort((a, b) => {
      const aDate = a.lastOpenedAt ?? a.updatedAt ?? a.createdAt;
      const bDate = b.lastOpenedAt ?? b.updatedAt ?? b.createdAt;
      return bDate.localeCompare(aDate);
    });
}

export async function getLocalNote(
  id: string,
): Promise<LocalNote | undefined> {
  return db.notes.get(id);
}

export async function updateLocalNote(
  id: string,
  changes: NoteChanges,
): Promise<void> {
  const existing = await requireNote(id);

  if (existing.isTrashed && changes.isTrashed !== false) {
    throw new Error("Restore the note before editing it.");
  }

  if (changes.folderId) {
    const folder = await requireFolder(changes.folderId);
    if (folder.isTrashed) {
      throw new Error("Cannot move a note into a trashed folder.");
    }
  }

  const timestamp = now();
  await db.transaction("rw", [db.notes, db.syncOutbox], async () => {
    const latest = (await db.notes.get(id)) ?? existing;
    const updated: LocalNote = {
      ...latest,
      ...changes,
      updatedAt: timestamp,
      syncStatus: "pending",
    };

    await db.notes.update(id, {
      ...changes,
      updatedAt: timestamp,
      syncStatus: "pending",
    });

    await enqueueSyncMutation(
      "note",
      id,
      "upsert",
      toSyncNotePayload(updated),
      timestamp,
    );
  });

  notifyOutboxChanged();
}

/**
 * Restores a previously deleted owned subpage snapshot cleanly (used by Undo after subpage removal).
 */
export async function restoreLocalNoteSnapshot(
  snapshot: LocalNote,
): Promise<LocalNote> {
  const timestamp = now();
  const restored: LocalNote = {
    ...snapshot,
    isTrashed: false,
    trashedAt: null,
    trashedWithFolderId: null,
    updatedAt: timestamp,
    syncStatus: "pending",
  };

  await db.transaction("rw", [db.notes, db.syncOutbox], async () => {
    await db.notes.put(restored);
    await enqueueSyncMutation(
      "note",
      restored.id,
      "upsert",
      toSyncNotePayload(restored),
      timestamp,
    );
  });

  notifyOutboxChanged();
  return restored;
}

export async function openLocalNote(id: string): Promise<LocalNote> {
  const note = await requireNote(id);

  if (note.isTrashed) {
    throw new Error("This note is not available in the notes view.");
  }

  const lastOpenedAt = now();

  await db.notes.update(id, {
    lastOpenedAt,
    updatedAt: note.updatedAt,
  });

  return { ...note, lastOpenedAt };
}

export async function getRecentlyOpenedNotes(): Promise<LocalNote[]> {
  const notes = await getLocalNotes();

  return notes
    .filter((note) => note.lastOpenedAt !== null)
    .sort((a, b) =>
      (b.lastOpenedAt ?? "").localeCompare(a.lastOpenedAt ?? ""),
    );
}

export async function getPinnedNotes(): Promise<LocalNote[]> {
  const notes = await getLocalNotes();
  return notes.filter((note) => note.isPinned);
}

export async function togglePinLocalNote(id: string): Promise<void> {
  const note = await requireNote(id);

  if (note.isTrashed) {
    throw new Error("Restore the note before pinning it.");
  }

  const timestamp = now();
  await db.transaction("rw", [db.notes, db.syncOutbox], async () => {
    const latest = (await db.notes.get(id)) ?? note;
    const nextPinned = !latest.isPinned;
    await db.notes.update(id, {
      isPinned: nextPinned,
      updatedAt: timestamp,
      syncStatus: "pending",
    });
    await enqueueSyncMutation(
      "note",
      id,
      "upsert",
      toSyncNotePayload({
        ...latest,
        isPinned: nextPinned,
        updatedAt: timestamp,
      }),
      timestamp,
    );
  });

  notifyOutboxChanged();
}

async function collectDescendantIdsFromNotes(
  allNotes: LocalNote[],
  seedIds: Iterable<string>,
): Promise<string[]> {
  const childrenByParent = new Map<string, string[]>();
  for (const n of allNotes) {
    if (n.parentId) {
      const list = childrenByParent.get(n.parentId) ?? [];
      list.push(n.id);
      childrenByParent.set(n.parentId, list);
    }
  }

  const result: string[] = [];
  const stack = Array.from(seedIds);
  const visited = new Set<string>();

  while (stack.length > 0) {
    const current = stack.pop()!;
    if (visited.has(current)) continue;
    visited.add(current);
    result.push(current);
    const children = childrenByParent.get(current) ?? [];
    for (const childId of children) {
      stack.push(childId);
    }
  }

  return result;
}

async function collectDescendantIds(rootId: string): Promise<string[]> {
  const allNotes = await db.notes.toArray();
  return collectDescendantIdsFromNotes(allNotes, [rootId]);
}

export async function trashLocalNote(id: string): Promise<void> {
  await requireNote(id);
  const timestamp = now();

  await db.transaction("rw", [db.notes, db.syncOutbox], async () => {
    const allNotes = await db.notes.toArray();
    const idsToTrash = await collectDescendantIdsFromNotes(allNotes, [id]);
    const noteById = new Map(allNotes.map((n) => [n.id, n]));

    for (const targetId of idsToTrash) {
      const current = noteById.get(targetId);
      if (!current || current.isTrashed) continue;

      const patch: Partial<LocalNote> = {
        isTrashed: true,
        trashedAt: timestamp,
        trashedWithFolderId: null,
        updatedAt: timestamp,
        syncStatus: "pending",
      };

      await db.notes.update(targetId, patch);
      await enqueueSyncMutation(
        "note",
        targetId,
        "upsert",
        toSyncNotePayload({ ...current, ...patch }),
        timestamp,
      );
    }
  });

  notifyOutboxChanged();
}

export async function getTrashedNotes(): Promise<LocalNote[]> {
  const notes = await db.notes.toArray();
  return sortNewest(notes.filter((note) => note.isTrashed));
}

export async function restoreLocalNoteFromTrash(
  id: string,
): Promise<void> {
  const note = await requireNote(id);

  await db.transaction("rw", [db.notes, db.folders, db.syncOutbox], async () => {
    const allNotes = await db.notes.toArray();
    const idsToRestore = await collectDescendantIdsFromNotes(allNotes, [id]);
    const noteById = new Map(allNotes.map((n) => [n.id, n]));

    // If the parent is still trashed, detach to top-level on restore
    let parentId = note.parentId ?? null;
    if (parentId) {
      const parent = noteById.get(parentId);
      if (!parent || parent.isTrashed) {
        parentId = null;
      }
    }

    // If the note's folder was trashed or removed, detach folderId so it appears in loose notes
    let detachTrashedFolder = false;
    if (note.folderId) {
      const folder = await db.folders.get(note.folderId);
      if (!folder || folder.isTrashed) {
        detachTrashedFolder = true;
      }
    }

    const timestamp = now();
    for (const targetId of idsToRestore) {
      const targetNote = noteById.get(targetId);
      if (!targetNote) continue;

      const patch: Partial<LocalNote> = {
        isTrashed: false,
        trashedAt: null,
        trashedWithFolderId: null,
        ...(targetId === id ? { parentId } : {}),
        ...(detachTrashedFolder && targetNote.folderId === note.folderId
          ? { folderId: null }
          : {}),
        updatedAt: timestamp,
        syncStatus: "pending",
      };

      await db.notes.update(targetId, patch);
      await enqueueSyncMutation(
        "note",
        targetId,
        "upsert",
        toSyncNotePayload({ ...targetNote, ...patch }),
        timestamp,
      );
    }
  });

  notifyOutboxChanged();
}

export async function permanentlyDeleteLocalNote(
  id: string,
): Promise<void> {
  const timestamp = now();

  await db.transaction("rw", [db.notes, db.assets, db.syncOutbox], async () => {
    const idsToDelete = await collectDescendantIds(id);
    if (idsToDelete.length === 0) return;

    const assetsToDelete = await db.assets
      .where("noteId")
      .anyOf(idsToDelete)
      .toArray();

    await db.assets.where("noteId").anyOf(idsToDelete).delete();
    await db.notes.bulkDelete(idsToDelete);

    for (const asset of assetsToDelete) {
      await enqueueSyncMutation("asset", asset.id, "delete", null, timestamp);
    }
    for (const noteId of idsToDelete) {
      await enqueueSyncMutation("note", noteId, "delete", null, timestamp);
    }
  });

  notifyOutboxChanged();
}

export async function emptyLocalTrash(): Promise<void> {
  const timestamp = now();

  await db.transaction("rw", [db.notes, db.assets, db.syncOutbox], async () => {
    const allNotes = await db.notes.toArray();
    const trashedSeeds = allNotes.filter((n) => n.isTrashed).map((n) => n.id);
    if (trashedSeeds.length === 0) return;

    const idsToDelete = await collectDescendantIdsFromNotes(
      allNotes,
      trashedSeeds,
    );
    const assetsToDelete = await db.assets
      .where("noteId")
      .anyOf(idsToDelete)
      .toArray();

    await db.assets.where("noteId").anyOf(idsToDelete).delete();
    await db.notes.bulkDelete(idsToDelete);

    for (const asset of assetsToDelete) {
      await enqueueSyncMutation("asset", asset.id, "delete", null, timestamp);
    }
    for (const noteId of idsToDelete) {
      await enqueueSyncMutation("note", noteId, "delete", null, timestamp);
    }
  });

  notifyOutboxChanged();
}

export async function moveLocalNoteToFolder(
  noteId: string,
  folderId: string | null,
): Promise<void> {
  const note = await requireNote(noteId);

  if (note.isTrashed) {
    throw new Error("Only active notes can be moved.");
  }

  if (folderId !== null) {
    const folder = await requireFolder(folderId);
    if (folder.isTrashed) {
      throw new Error("Cannot move a note into a trashed folder.");
    }
  }

  // Moving a subpage into a folder promotes it to a top-level page in that folder.
  await updateLocalNote(noteId, {
    folderId,
    ...(folderId !== null && note.parentId !== null ? { parentId: null } : {}),
  });
}

export async function getNotesInFolder(
  folderId: string,
): Promise<LocalNote[]> {
  const notes = await getLocalNotes();
  return notes.filter((note) => note.folderId === folderId);
}

/* -------------------------------------------------------------------------- */
/* Folders                                                                     */
/* -------------------------------------------------------------------------- */

export async function createLocalFolder(
  name: string,
  workspaceId: string | null = null,
): Promise<LocalFolder> {
  const trimmedName = name.trim();
  if (!trimmedName) throw new Error("Folder name cannot be empty.");

  const existingFolders = await getLocalFolders();
  if (
    existingFolders.some(
      (folder) =>
        (folder.workspaceId ?? null) === workspaceId &&
        folder.name.toLowerCase() === trimmedName.toLowerCase(),
    )
  ) {
    throw new Error("A folder with this name already exists.");
  }

  const timestamp = now();
  let folder!: LocalFolder;

  await db.transaction(
    "rw",
    [db.folders, db.syncOutbox, db.syncMeta],
    async () => {
      const ownerId = await getCurrentOwnerId();
      folder = {
        id: crypto.randomUUID(),
        ownerId,
        workspaceId,
        name: trimmedName,
        createdAt: timestamp,
        updatedAt: timestamp,
        isTrashed: false,
        syncStatus: "pending",
      };

      await db.folders.add(folder);
      await enqueueSyncMutation(
        "folder",
        folder.id,
        "upsert",
        toSyncFolderPayload(folder),
        timestamp,
      );
    },
  );

  notifyOutboxChanged();
  return folder;
}

export async function getLocalFolders(): Promise<LocalFolder[]> {
  const folders = await db.folders.toArray();

  return sortNewest(
    folders.filter((folder) => !folder.isTrashed),
  );
}

export async function renameLocalFolder(
  id: string,
  name: string,
): Promise<void> {
  const trimmedName = name.trim();
  if (!trimmedName) throw new Error("Folder name cannot be empty.");

  const folder = await requireFolder(id);
  if (folder.isTrashed) {
    throw new Error("Restore the folder before renaming it.");
  }

  const folders = await getLocalFolders();
  if (
    folders.some(
      (item) =>
        item.id !== id &&
        (item.workspaceId ?? null) === (folder.workspaceId ?? null) &&
        item.name.toLowerCase() === trimmedName.toLowerCase(),
    )
  ) {
    throw new Error("A folder with this name already exists.");
  }

  const timestamp = now();
  await db.transaction("rw", [db.folders, db.syncOutbox], async () => {
    const latest = (await db.folders.get(id)) ?? folder;
    await db.folders.update(id, {
      name: trimmedName,
      updatedAt: timestamp,
      syncStatus: "pending",
    });
    await enqueueSyncMutation(
      "folder",
      id,
      "upsert",
      toSyncFolderPayload({
        ...latest,
        name: trimmedName,
        updatedAt: timestamp,
      }),
      timestamp,
    );
  });

  notifyOutboxChanged();
}

export async function deleteLocalFolder(id: string): Promise<void> {
  await requireFolder(id);
  const timestamp = now();

  await db.transaction("rw", [db.notes, db.folders, db.syncOutbox], async () => {
    const notes = await db.notes.where("folderId").equals(id).toArray();

    for (const note of notes) {
      const patch: Partial<LocalNote> = {
        folderId: null,
        updatedAt: timestamp,
        syncStatus: "pending",
      };
      await db.notes.update(note.id, patch);
      await enqueueSyncMutation(
        "note",
        note.id,
        "upsert",
        toSyncNotePayload({ ...note, ...patch }),
        timestamp,
      );
    }

    await db.folders.delete(id);
    await enqueueSyncMutation("folder", id, "delete", null, timestamp);
  });

  notifyOutboxChanged();
}

export async function trashLocalFolder(id: string): Promise<void> {
  const folder = await requireFolder(id);

  const timestamp = now();

  await db.transaction("rw", [db.notes, db.folders, db.syncOutbox], async () => {
    const latestFolder = (await db.folders.get(id)) ?? folder;
    await db.folders.update(id, {
      isTrashed: true,
      updatedAt: timestamp,
      syncStatus: "pending",
    });
    await enqueueSyncMutation(
      "folder",
      id,
      "upsert",
      toSyncFolderPayload({
        ...latestFolder,
        isTrashed: true,
        updatedAt: timestamp,
      }),
      timestamp,
    );

    const allNotes = await db.notes.toArray();
    const folderNoteSeeds = allNotes
      .filter((n) => n.folderId === id && !n.isTrashed)
      .map((n) => n.id);
    const idsToTrash = await collectDescendantIdsFromNotes(
      allNotes,
      folderNoteSeeds,
    );
    const noteById = new Map(allNotes.map((n) => [n.id, n]));

    for (const targetId of idsToTrash) {
      const current = noteById.get(targetId);
      // Preserve notes that were already individually trashed prior to folder trash
      if (!current || current.isTrashed) continue;

      const patch: Partial<LocalNote> = {
        isTrashed: true,
        trashedAt: timestamp,
        trashedWithFolderId: id,
        updatedAt: timestamp,
        syncStatus: "pending",
      };

      await db.notes.update(targetId, patch);
      await enqueueSyncMutation(
        "note",
        targetId,
        "upsert",
        toSyncNotePayload({ ...current, ...patch }),
        timestamp,
      );
    }
  });

  notifyOutboxChanged();
}

export async function getTrashedFolders(): Promise<LocalFolder[]> {
  const folders = await db.folders.toArray();
  return sortNewest(folders.filter((folder) => folder.isTrashed));
}

export async function restoreLocalFolderFromTrash(
  id: string,
): Promise<void> {
  const folder = await requireFolder(id);

  const timestamp = now();

  await db.transaction("rw", [db.notes, db.folders, db.syncOutbox], async () => {
    const latestFolder = (await db.folders.get(id)) ?? folder;
    await db.folders.update(id, {
      isTrashed: false,
      updatedAt: timestamp,
      syncStatus: "pending",
    });
    await enqueueSyncMutation(
      "folder",
      id,
      "upsert",
      toSyncFolderPayload({
        ...latestFolder,
        isTrashed: false,
        updatedAt: timestamp,
      }),
      timestamp,
    );

    const allNotes = await db.notes.toArray();
    for (const note of allNotes) {
      if (!note.isTrashed) continue;
      const shouldRestore =
        note.trashedWithFolderId === id ||
        (note.folderId === id && note.trashedWithFolderId === undefined);
      if (!shouldRestore) continue;

      const patch: Partial<LocalNote> = {
        isTrashed: false,
        trashedAt: null,
        trashedWithFolderId: null,
        updatedAt: timestamp,
        syncStatus: "pending",
      };

      await db.notes.update(note.id, patch);
      await enqueueSyncMutation(
        "note",
        note.id,
        "upsert",
        toSyncNotePayload({ ...note, ...patch }),
        timestamp,
      );
    }
  });

  notifyOutboxChanged();
}

export async function permanentlyDeleteLocalFolder(
  id: string,
): Promise<void> {
  const timestamp = now();

  await db.transaction(
    "rw",
    [db.notes, db.folders, db.assets, db.syncOutbox],
    async () => {
      const allNotes = await db.notes.toArray();
      const folderNoteSeeds = allNotes
        .filter((n) => n.folderId === id)
        .map((n) => n.id);
      const idsToDelete = await collectDescendantIdsFromNotes(
        allNotes,
        folderNoteSeeds,
      );

      if (idsToDelete.length > 0) {
        const assetsToDelete = await db.assets
          .where("noteId")
          .anyOf(idsToDelete)
          .toArray();
        await db.assets.where("noteId").anyOf(idsToDelete).delete();
        await db.notes.bulkDelete(idsToDelete);

        for (const asset of assetsToDelete) {
          await enqueueSyncMutation("asset", asset.id, "delete", null, timestamp);
        }
        for (const noteId of idsToDelete) {
          await enqueueSyncMutation("note", noteId, "delete", null, timestamp);
        }
      }

      await db.folders.delete(id);
      await enqueueSyncMutation("folder", id, "delete", null, timestamp);
    },
  );

  notifyOutboxChanged();
}

type RemoteCollabNotePatchListener = (
  id: string,
  changes: Partial<
    Pick<LocalNote, "title" | "content" | "icon" | "cover" | "sketchbookData">
  >,
) => void;

const remoteCollabPatchListeners = new Set<RemoteCollabNotePatchListener>();

export function subscribeRemoteCollabNotePatched(
  listener: RemoteCollabNotePatchListener,
): () => void {
  remoteCollabPatchListeners.add(listener);
  return () => {
    remoteCollabPatchListeners.delete(listener);
  };
}

/**
 * Updates local IndexedDB note state from a verified remote CRDT update
 * without marking the row as a local pending mutation or re-enqueuing syncOutbox.
 */
export async function updateLocalNoteFromRemoteCollab(
  id: string,
  changes: Partial<
    Pick<LocalNote, "title" | "content" | "icon" | "cover" | "sketchbookData">
  >,
): Promise<void> {
  const existing = await db.notes.get(id);
  if (!existing) return;

  await db.notes.update(id, {
    ...changes,
    updatedAt: now(),
  });

  for (const listener of remoteCollabPatchListeners) {
    listener(id, changes);
  }
}
