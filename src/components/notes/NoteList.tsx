"use client";

import type React from "react";
import { useSyncExternalStore } from "react";

import type { LocalNote } from "@/database/dexie";
import NoteCard from "./NoteCard";

interface NoteListProps {
  notes: LocalNote[];
  allNotes?: LocalNote[];
  selectedNoteId: string | null;
  onSelectNote: (note: LocalNote) => void;
  onContextMenu: (
    event: React.MouseEvent<HTMLButtonElement>,
    note: LocalNote,
  ) => void;
  onCreateSubpage?: (parentId: string) => void;

  /** When provided, notes become draggable (drop them on a collection). */
  onMoveNoteToFolder?: (
    noteId: string,
    folderId: string | null,
  ) => Promise<void> | void;

  /** Wrapper classes. Defaults to the original spacing. */
  className?: string;

  /** Text shown when empty. Pass null to render nothing. */
  emptyMessage?: string | null;

  /** Render as a flat list (kept for compatibility; all pages render separately). */
  flat?: boolean;
}

/** Custom drag type so only notes (not random text) can be dropped on collections. */
export const NOTE_DRAG_TYPE = "application/x-smriti-note";

const emptySubscribe = () => () => {};

export default function NoteList({
  notes,
  selectedNoteId,
  onSelectNote,
  onContextMenu,
  onMoveNoteToFolder,
  className,
  emptyMessage,
}: NoteListProps) {
  const canDrag = useSyncExternalStore(
    emptySubscribe,
    () => !window.matchMedia("(hover: none)").matches,
    () => false,
  );

  if (notes.length === 0) {
    if (emptyMessage === null) return null;

    return (
      <div className="px-2.5 py-2">
        <p className="text-xs text-[var(--muted)]">
          {emptyMessage ?? "No notes yet."}
        </p>
      </div>
    );
  }

  return (
    <div className={className ?? "space-y-1 px-2 pb-2"}>
      {notes.map((note) => {
        if (!note) return null;

        return (
          <div
            key={note.id}
            draggable={Boolean(onMoveNoteToFolder) && canDrag}
            onDragStart={(event) => {
              if (!onMoveNoteToFolder) return;

              event.dataTransfer.effectAllowed = "move";
              event.dataTransfer.setData(NOTE_DRAG_TYPE, note.id);
              event.dataTransfer.setData("text/plain", note.id);
            }}
            className="active:cursor-grabbing"
          >
            <NoteCard
              note={note}
              selected={selectedNoteId === note.id}
              onClick={() => onSelectNote(note)}
              onContextMenu={onContextMenu}
            />
          </div>
        );
      })}
    </div>
  );
}
