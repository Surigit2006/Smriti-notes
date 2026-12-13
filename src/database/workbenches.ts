import {
  db,
  type LocalWorkbench,
} from "@/database/dexie";
import {
  createLocalNote,
  trashLocalNote,
  updateLocalNote,
} from "@/database/notes";
import {
  isWorkbenchSketchbook,
  noteToWorkbench,
  parseSketchbookData,
  serializeSketchbookData,
} from "@/lib/sketchbookHelpers";

export async function getWorkbenches(): Promise<LocalWorkbench[]> {
  const allNotes = await db.notes.toArray();
  return allNotes
    .filter((note) => !note.isTrashed && isWorkbenchSketchbook(note))
    .map(noteToWorkbench)
    .sort((a, b) =>
      (b.updatedAt ?? b.createdAt).localeCompare(a.updatedAt ?? a.createdAt),
    );
}

export async function createWorkbench(
  title = "Untitled Workbench",
): Promise<LocalWorkbench> {
  const note = await createLocalNote(
    title.trim() || "Untitled Workbench",
    "",
    null,
    null,
    {
      kind: "sketchbook",
      sketchbookMode: "workbench",
    },
  );
  return noteToWorkbench(note);
}

export async function updateWorkbench(
  id: string,
  changes: Partial<
    Pick<LocalWorkbench, "title" | "cards" | "edges" | "strokes" | "viewport">
  >,
): Promise<void> {
  const existing = await db.notes.get(id);
  if (!existing) return;

  const data = parseSketchbookData(existing.sketchbookData, "workbench");
  const nextData = {
    ...data,
    mode: "workbench" as const,
    cards: changes.cards ?? data.cards,
    edges: changes.edges ?? data.edges,
    strokes: changes.strokes ?? data.strokes,
    viewport: changes.viewport ?? data.viewport,
  };

  await updateLocalNote(id, {
    ...(changes.title !== undefined ? { title: changes.title } : {}),
    kind: "sketchbook",
    sketchbookData: serializeSketchbookData(nextData),
  });
}

export async function deleteWorkbench(id: string): Promise<void> {
  await trashLocalNote(id);
}
