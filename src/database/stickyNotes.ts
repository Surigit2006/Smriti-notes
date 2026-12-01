import { db, type LocalStickyNote, type StickyColor } from "@/database/dexie";

function now(): string {
  return new Date().toISOString();
}

export async function getStickyNotes(): Promise<LocalStickyNote[]> {
  const items = await db.stickyNotes.toArray();
  return items.sort((a, b) => {
    if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1;
    return (b.updatedAt ?? b.createdAt).localeCompare(a.updatedAt ?? a.createdAt);
  });
}

export async function createStickyNote(
  content = "",
  color: StickyColor = "amber",
): Promise<LocalStickyNote> {
  const timestamp = now();
  const sticky: LocalStickyNote = {
    id: crypto.randomUUID(),
    content,
    color,
    isPinned: false,
    createdAt: timestamp,
    updatedAt: timestamp,
  };

  await db.stickyNotes.add(sticky);
  return sticky;
}

export async function updateStickyNote(
  id: string,
  changes: Partial<Pick<LocalStickyNote, "content" | "color" | "isPinned">>,
): Promise<void> {
  await db.stickyNotes.update(id, {
    ...changes,
    updatedAt: now(),
  });
}

export async function deleteStickyNote(id: string): Promise<void> {
  await db.stickyNotes.delete(id);
}
