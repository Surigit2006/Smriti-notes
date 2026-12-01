import {
  db,
  type LocalWorkbench,
} from "@/database/dexie";

function now(): string {
  return new Date().toISOString();
}

export async function getWorkbenches(): Promise<LocalWorkbench[]> {
  const items = await db.workbenches.toArray();
  return items.sort((a, b) =>
    (b.updatedAt ?? b.createdAt).localeCompare(a.updatedAt ?? a.createdAt),
  );
}

export async function createWorkbench(
  title = "Untitled Workbench",
): Promise<LocalWorkbench> {
  const timestamp = now();
  const workbench: LocalWorkbench = {
    id: crypto.randomUUID(),
    title: title.trim() || "Untitled Workbench",
    cards: [],
    edges: [],
    strokes: [],
    viewport: { x: 0, y: 0, zoom: 1 },
    createdAt: timestamp,
    updatedAt: timestamp,
  };

  await db.workbenches.add(workbench);
  return workbench;
}

export async function updateWorkbench(
  id: string,
  changes: Partial<
    Pick<LocalWorkbench, "title" | "cards" | "edges" | "strokes" | "viewport">
  >,
): Promise<void> {
  await db.workbenches.update(id, {
    ...changes,
    updatedAt: now(),
  });
}

export async function deleteWorkbench(id: string): Promise<void> {
  await db.transaction("rw", [db.workbenches, db.assets], async () => {
    await db.assets.where("noteId").equals(`workbench_${id}`).delete();
    await db.workbenches.delete(id);
  });
}
