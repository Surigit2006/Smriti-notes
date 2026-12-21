import { db, type LocalStickyNote, type StickyColor } from "@/database/dexie";
import {
  enqueueSyncMutation,
  notifyOutboxChanged,
  toSyncStickyPayload,
} from "@/database/syncOutbox";

function now(): string {
  return new Date().toISOString();
}

export async function getStickyNotes(): Promise<LocalStickyNote[]> {
  const items = await db.stickyNotes.toArray();
  return items.sort((a, b) => {
    if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1;
    return (b.createdAt ?? b.updatedAt).localeCompare(a.createdAt ?? a.updatedAt);
  });
}

export async function createStickyNote(
  content = "",
  color: StickyColor = "amber",
  workspaceId: string | null = null,
): Promise<LocalStickyNote> {
  const timestamp = now();
  let sticky!: LocalStickyNote;

  await db.transaction(
    "rw",
    [db.stickyNotes, db.syncOutbox, db.syncMeta],
    async () => {
      const ownerEntry = await db.syncMeta.get("activeUserId");
      sticky = {
        id: crypto.randomUUID(),
        ownerId: ownerEntry?.value ?? null,
        workspaceId,
        content,
        color,
        isPinned: false,
        createdAt: timestamp,
        updatedAt: timestamp,
        syncStatus: "pending",
      };

      await db.stickyNotes.add(sticky);
      await enqueueSyncMutation(
        "stickyNote",
        sticky.id,
        "upsert",
        toSyncStickyPayload(sticky),
        timestamp,
      );
    },
  );

  notifyOutboxChanged();
  return sticky;
}

export async function updateStickyNote(
  id: string,
  changes: Partial<Pick<LocalStickyNote, "content" | "color" | "isPinned">>,
): Promise<void> {
  const timestamp = now();

  await db.transaction("rw", [db.stickyNotes, db.syncOutbox], async () => {
    const existing = await db.stickyNotes.get(id);
    if (!existing) return;

    const updated: LocalStickyNote = {
      ...existing,
      ...changes,
      updatedAt: timestamp,
      syncStatus: "pending",
    };

    await db.stickyNotes.update(id, {
      ...changes,
      updatedAt: timestamp,
      syncStatus: "pending",
    });

    await enqueueSyncMutation(
      "stickyNote",
      id,
      "upsert",
      toSyncStickyPayload(updated),
      timestamp,
    );
  });

  notifyOutboxChanged();
}

export async function deleteStickyNote(id: string): Promise<void> {
  const timestamp = now();

  await db.transaction("rw", [db.stickyNotes, db.syncOutbox], async () => {
    await db.stickyNotes.delete(id);
    await enqueueSyncMutation("stickyNote", id, "delete", null, timestamp);
  });

  notifyOutboxChanged();
}
