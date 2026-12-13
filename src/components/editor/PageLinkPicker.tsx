"use client";

import {
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { createPortal } from "react-dom";
import { FilePlus2, FileText, LayoutGrid, PenTool, Search } from "lucide-react";
import type { LocalNote } from "@/database/dexie";
import { isSketchbookNote, isWorkbenchSketchbook } from "@/lib/sketchbookHelpers";

interface PageLinkPickerProps {
  open: boolean;
  notes: LocalNote[];
  currentNoteId: string | null;
  initialQuery?: string;
  position: { x: number; y: number } | null;
  onSelectPage: (note: LocalNote) => void;
  onCreateSubpage?: (title: string) => void;
  onCreateSketchbookSubpage?: (title: string) => void;
  onClose: () => void;
}

const emptySubscribe = () => () => {};

export default function PageLinkPicker({
  open,
  notes,
  currentNoteId,
  initialQuery = "",
  position,
  onSelectPage,
  onCreateSubpage,
  onCreateSketchbookSubpage,
  onClose,
}: PageLinkPickerProps) {
  const isMounted = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false,
  );

  const [query, setQuery] = useState(initialQuery);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [prevOpen, setPrevOpen] = useState(open);
  const [prevInitialQuery, setPrevInitialQuery] = useState(initialQuery);

  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  if (open && (!prevOpen || initialQuery !== prevInitialQuery)) {
    setPrevOpen(true);
    setPrevInitialQuery(initialQuery);
    setQuery(initialQuery);
    setSelectedIndex(0);
  } else if (!open && prevOpen) {
    setPrevOpen(false);
  }

  const filteredNotes = useMemo(() => {
    const q = query.trim().toLowerCase();
    return notes
      .filter((n) => !n.isTrashed && n.id !== currentNoteId)
      .filter((n) => (n.title || "Untitled Page").toLowerCase().includes(q))
      .slice(0, 12);
  }, [notes, currentNoteId, query]);

  useEffect(() => {
    if (open) {
      setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;

    const handleMouseDown = (e: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        onClose();
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      }
    };

    window.addEventListener("mousedown", handleMouseDown);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("mousedown", handleMouseDown);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [open, onClose]);

  if (!isMounted || !open) return null;

  const width = 288;
  const maxHeight = 320;
  let left = position ? position.x : 120;
  let top = position ? position.y : 120;

  if (typeof window !== "undefined") {
    left = Math.max(12, Math.min(left, window.innerWidth - width - 12));
    if (top + maxHeight > window.innerHeight - 12) {
      top = Math.max(12, top - maxHeight - 28);
    }
  }

  const handleInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    const actionCount =
      (onCreateSubpage ? 1 : 0) + (onCreateSketchbookSubpage ? 1 : 0);
    const totalItems = filteredNotes.length + actionCount;
    if (totalItems === 0) return;

    if (e.key === "ArrowDown") {
      e.preventDefault();
      setSelectedIndex((prev) => (prev + 1) % totalItems);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setSelectedIndex((prev) => (prev - 1 + totalItems) % totalItems);
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (selectedIndex < filteredNotes.length) {
        onSelectPage(filteredNotes[selectedIndex]);
      } else {
        const actionIdx = selectedIndex - filteredNotes.length;
        if (actionIdx === 0 && onCreateSubpage) {
          onCreateSubpage(query.trim() || "Untitled Subpage");
        } else if (onCreateSketchbookSubpage) {
          onCreateSketchbookSubpage(query.trim() || "Untitled Sketchbook");
        }
      }
    }
  };

  return createPortal(
    <div
      ref={containerRef}
      style={{
        position: "fixed",
        top,
        left,
        width,
        zIndex: 10000,
      }}
      className="overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface)] text-[var(--foreground)] shadow-2xl animate-in fade-in-50 zoom-in-95 duration-100"
      onMouseDown={(e) => e.stopPropagation()}
    >
      <div className="flex items-center gap-2 border-b border-[var(--border)] px-3 py-2">
        <Search className="h-3.5 w-3.5 shrink-0 text-[var(--muted)]" />
        <input
          ref={inputRef}
          type="text"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setSelectedIndex(0);
          }}
          onKeyDown={handleInputKeyDown}
          placeholder="Link to a page..."
          className="w-full bg-transparent text-xs text-[var(--foreground)] placeholder:text-[var(--muted)] outline-none"
        />
      </div>

      <div className="max-h-60 overflow-y-auto p-1.5">
        {filteredNotes.length === 0 ? (
          <p className="px-2.5 py-2 text-xs text-[var(--muted)]">
            No matching pages
          </p>
        ) : (
          filteredNotes.map((note, idx) => (
            <button
              key={note.id}
              type="button"
              onClick={() => onSelectPage(note)}
              className={`flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs transition-colors ${
                idx === selectedIndex
                  ? "bg-[var(--active)] text-[var(--foreground)] font-medium"
                  : "text-[var(--foreground)] hover:bg-[var(--hover)]"
              }`}
            >
              {isWorkbenchSketchbook(note) ? (
                <LayoutGrid className="h-3.5 w-3.5 shrink-0 text-[var(--accent)]" />
              ) : isSketchbookNote(note) ? (
                <PenTool className="h-3.5 w-3.5 shrink-0 text-[var(--accent)]" />
              ) : (
                <FileText className="h-3.5 w-3.5 shrink-0 text-[var(--muted)]" />
              )}
              <span className="truncate">
                {note.title?.trim() ||
                  (isWorkbenchSketchbook(note)
                    ? "Untitled Workbench"
                    : isSketchbookNote(note)
                      ? "Untitled Sketchbook"
                      : "Untitled Page")}
              </span>
            </button>
          ))
        )}

        {(onCreateSubpage || onCreateSketchbookSubpage) && (
          <>
            <div className="my-1 border-t border-[var(--border)]" />
            {onCreateSubpage && (
              <button
                type="button"
                onClick={() =>
                  onCreateSubpage(query.trim() || "Untitled Subpage")
                }
                className={`flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs transition-colors ${
                  selectedIndex === filteredNotes.length
                    ? "bg-[var(--active)] text-[var(--accent)] font-medium"
                    : "text-[var(--accent)] hover:bg-[var(--hover)]"
                }`}
              >
                <FilePlus2 className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">
                  New subpage{query.trim() ? `: "${query.trim()}"` : ""}
                </span>
              </button>
            )}
            {onCreateSketchbookSubpage && (
              <button
                type="button"
                onClick={() =>
                  onCreateSketchbookSubpage(
                    query.trim() || "Untitled Sketchbook",
                  )
                }
                className={`flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs transition-colors ${
                  selectedIndex ===
                  filteredNotes.length + (onCreateSubpage ? 1 : 0)
                    ? "bg-[var(--active)] text-[var(--accent)] font-medium"
                    : "text-[var(--accent)] hover:bg-[var(--hover)]"
                }`}
              >
                <PenTool className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">
                  New sketchbook subpage
                  {query.trim() ? `: "${query.trim()}"` : ""}
                </span>
              </button>
            )}
          </>
        )}
      </div>
    </div>,
    document.body,
  );
}
