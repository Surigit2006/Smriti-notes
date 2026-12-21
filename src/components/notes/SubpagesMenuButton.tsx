"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  ChevronDown,
  FilePlus2,
  FileText,
  Layers,
  LayoutGrid,
} from "lucide-react";
import { SketchPageIcon } from "@/components/icons/SketchPageIcon";

import type { LocalNote, NoteKind } from "@/database/dexie";
import { isSketchbookNote, isWorkbenchSketchbook } from "@/lib/sketchbookHelpers";
import { useOptionalSmritiSettings } from "@/settings/SettingsProvider";

interface SubpagesMenuButtonProps {
  parentId: string;
  notes: LocalNote[];
  onOpenNoteById?: (noteId: string) => void;
  onCreateSubpage?: (
    parentId: string,
    title?: string,
    options?: { openAfterCreate?: boolean; kind?: NoteKind },
  ) => Promise<LocalNote | null>;
}

export function SubpagesMenuButton({
  parentId,
  notes,
  onOpenNoteById,
  onCreateSubpage,
}: SubpagesMenuButtonProps) {
  const showItemCounts =
    useOptionalSmritiSettings()?.settings.showItemCounts ?? false;
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState({ left: 0, top: 0 });
  const btnRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const children = useMemo(
    () => notes.filter((n) => !n.isTrashed && n.parentId === parentId),
    [notes, parentId],
  );

  useEffect(() => {
    if (!open) return;

    const updatePosition = () => {
      const btn = btnRef.current;
      if (!btn) return;
      const rect = btn.getBoundingClientRect();
      const menuWidth = 256;
      const left = Math.max(
        12,
        Math.min(rect.left, window.innerWidth - menuWidth - 12),
      );
      const top = Math.min(rect.bottom + 6, window.innerHeight - 280);
      setPos({ left, top });
    };

    updatePosition();

    const onMouseDown = (e: MouseEvent) => {
      if (
        menuRef.current?.contains(e.target as Node) ||
        btnRef.current?.contains(e.target as Node)
      ) {
        return;
      }
      setOpen(false);
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };

    window.addEventListener("mousedown", onMouseDown);
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("resize", updatePosition);
    return () => {
      window.removeEventListener("mousedown", onMouseDown);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("resize", updatePosition);
    };
  }, [open]);

  if (!onCreateSubpage && children.length === 0) return null;

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        onClick={() => setOpen((v) => !v)}
        title="View or add subpages & sub-sketchbooks"
        className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--background)] px-2 py-1 text-xs font-medium text-[var(--muted)] transition-colors hover:bg-[var(--hover)] hover:text-[var(--foreground)]"
      >
        <Layers className="h-3.5 w-3.5" />
        <span className="hidden sm:inline">Subpages</span>
        {showItemCounts && children.length > 0 && (
          <span className="rounded-full bg-[var(--surface)] px-1.5 py-0 text-[10px] font-semibold tabular-nums text-[var(--foreground)]">
            {children.length}
          </span>
        )}
        <ChevronDown className="h-3 w-3 opacity-70" />
      </button>

      {open &&
        createPortal(
          <div
            ref={menuRef}
            style={{
              position: "fixed",
              left: pos.left,
              top: pos.top,
              width: 256,
              zIndex: 10000,
            }}
            onPointerDown={(e) => e.stopPropagation()}
            className="overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface)] p-1.5 text-[var(--foreground)] shadow-2xl"
          >
            <div className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-[var(--muted)]">
              Subpages{showItemCounts ? ` (${children.length})` : ""}
            </div>

            {children.length === 0 ? (
              <p className="px-2.5 py-2 text-xs text-[var(--muted)]">
                No subpages yet
              </p>
            ) : (
              <div className="max-h-48 space-y-0.5 overflow-y-auto py-0.5">
                {children.map((child) => {
                  const isWb = isWorkbenchSketchbook(child);
                  const isSketch = isSketchbookNote(child);
                  return (
                    <button
                      key={child.id}
                      type="button"
                      onClick={() => {
                        setOpen(false);
                        onOpenNoteById?.(child.id);
                      }}
                      className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs transition-colors hover:bg-[var(--hover)]"
                    >
                      {isWb ? (
                        <LayoutGrid className="h-3.5 w-3.5 shrink-0 text-[var(--accent)]" />
                      ) : isSketch ? (
                        <SketchPageIcon size={14} className="shrink-0 text-[var(--accent)]" />
                      ) : (
                        <FileText className="h-3.5 w-3.5 shrink-0 text-[var(--muted)]" />
                      )}
                      <span className="min-w-0 flex-1 truncate font-medium">
                        {child.title?.trim() ||
                          (isWb
                            ? "Untitled Workbench"
                            : isSketch
                              ? "Untitled Sketch Page"
                              : "Untitled Page")}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}

            {onCreateSubpage && (
              <>
                <div className="my-1 border-t border-[var(--border)]" />
                <button
                  type="button"
                  onClick={() => {
                    setOpen(false);
                    void onCreateSubpage(parentId, "", {
                      openAfterCreate: true,
                      kind: "note",
                    });
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs text-[var(--foreground)] transition-colors hover:bg-[var(--hover)]"
                >
                  <FilePlus2 className="h-3.5 w-3.5 shrink-0 text-[var(--muted)]" />
                  <span>New subpage</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setOpen(false);
                    void onCreateSubpage(parentId, "", {
                      openAfterCreate: true,
                      kind: "sketchbook",
                    });
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs text-[var(--accent)] transition-colors hover:bg-[var(--hover)]"
                >
                  <SketchPageIcon size={14} className="shrink-0" />
                  <span>New sketch page</span>
                </button>
              </>
            )}
          </div>,
          document.body,
        )}
    </>
  );
}
