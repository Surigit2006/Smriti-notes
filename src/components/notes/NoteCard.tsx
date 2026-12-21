"use client";

import type React from "react";
import { FileText, Layers, LayoutGrid, MoreHorizontal } from "lucide-react";
import { SketchPageIcon } from "@/components/icons/SketchPageIcon";

import type { LocalNote } from "@/database/dexie";
import { isSketchbookNote, isWorkbenchSketchbook } from "@/lib/sketchbookHelpers";
import { useOptionalSmritiSettings } from "@/settings/SettingsProvider";

interface NoteCardProps {
  note: LocalNote;
  subpageCount?: number;
  selected: boolean;
  onClick: () => void;
  onOpenMenu: (
    event: React.MouseEvent<HTMLElement>,
    note: LocalNote,
  ) => void;
}

export default function NoteCard({
  note,
  subpageCount = 0,
  selected,
  onClick,
  onOpenMenu,
}: NoteCardProps) {
  const settingsCtx = useOptionalSmritiSettings();
  const showItemCounts = settingsCtx?.settings.showItemCounts ?? false;
  return (
    <div
      className="group relative"
      onContextMenu={(event) => {
        event.preventDefault();
        event.stopPropagation();
        onOpenMenu(event, note);
      }}
    >
      {/*
        A div (not a <button>) on purpose: Firefox will not start a drag
        from inside a <button>, which breaks drag-and-drop into collections.
      */}
      <div
        role="button"
        tabIndex={0}
        onClick={onClick}
        onKeyDown={(event) => {
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            onClick();
          }
        }}
        aria-current={selected ? "true" : undefined}
        className={[
          "flex w-full cursor-pointer select-none items-center gap-1.5 rounded-lg px-2 py-2.5 pr-9 text-left md:py-1.5 md:pr-8",
          "transition-colors duration-150",
          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]",
          selected
            ? "bg-[var(--active)] text-[var(--foreground)]"
            : "text-[var(--muted)] hover:bg-[var(--hover)] hover:text-[var(--foreground)]",
        ].join(" ")}
      >
        {note.icon?.trim() ? (
          <span className="inline-flex h-4 w-4 shrink-0 items-center justify-center text-sm leading-none">
            {note.icon}
          </span>
        ) : isWorkbenchSketchbook(note) ? (
          <LayoutGrid size={13} className="shrink-0 text-[var(--accent)]" />
        ) : isSketchbookNote(note) ? (
          <SketchPageIcon size={13} className="shrink-0 text-[var(--accent)]" />
        ) : (
          <FileText size={13} className="shrink-0 text-[var(--muted)]/75" />
        )}

        <span
          className={`min-w-0 flex-1 truncate text-[13px] leading-5 ${
            selected ? "font-medium" : "font-normal"
          }`}
        >
          {note.title?.trim() ||
            (isWorkbenchSketchbook(note)
              ? "Untitled Workbench"
              : isSketchbookNote(note)
                ? "Untitled Sketch Page"
                : "Untitled Page")}
        </span>

        {showItemCounts && subpageCount > 0 && (
          <span
            title={`${subpageCount} ${subpageCount === 1 ? "subpage" : "subpages"}`}
            className="inline-flex shrink-0 items-center gap-0.5 rounded bg-[var(--surface)] px-1 py-0.5 text-[10px] font-medium tabular-nums text-[var(--muted)] transition-opacity group-hover:opacity-0 [@media(hover:none)]:mr-6"
          >
            <Layers size={10} />
            <span>{subpageCount}</span>
          </span>
        )}
      </div>

      {/* Three dots: click-only note actions menu */}
      <button
        type="button"
        title="More options"
        aria-label={`Options for ${note.title?.trim() || "Untitled Page"}`}
        onClick={(event) => {
          event.stopPropagation();
          event.preventDefault();
          onOpenMenu(event, note);
        }}
        className="absolute right-1 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-md text-[var(--muted)] opacity-0 transition-opacity hover:bg-[var(--active)] hover:text-[var(--foreground)] focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] group-hover:opacity-100 md:h-6 md:w-6 [@media(hover:none)]:opacity-100"
      >
        <MoreHorizontal size={15} />
      </button>
    </div>
  );
}
