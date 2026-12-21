"use client";

import React from "react";
import { NodeViewWrapper, type NodeViewProps } from "@tiptap/react";
import { FileText, LayoutGrid } from "lucide-react";
import { SketchPageIcon } from "@/components/icons/SketchPageIcon";
import { isSketchbookNote, isWorkbenchSketchbook } from "@/lib/sketchbookHelpers";
import { usePageNavigation } from "./PageNavigationContext";

export default function PageLinkNodeView({
  node,
  selected,
}: NodeViewProps) {
  const { pageId, title: fallbackTitle } = node.attrs as {
    pageId: string;
    title: string;
  };
  const { notes, onOpenNoteById } = usePageNavigation();

  const targetNote = notes.find((n) => n.id === pageId && !n.isTrashed);
  const displayTitle = targetNote
    ? targetNote.title?.trim() || "Untitled Page"
    : fallbackTitle?.trim() || "Untitled Page";
  const isMissing = !targetNote;

  const handleOpen = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (targetNote) {
      onOpenNoteById(targetNote.id);
    }
  };

  return (
    <NodeViewWrapper as="span" className="inline-block align-baseline mx-0.5">
      <button
        type="button"
        onClick={handleOpen}
        title={
          isMissing
            ? "Referenced page is in Trash or deleted"
            : `Open "${displayTitle}"`
        }
        className={`inline-flex items-center gap-1 rounded px-1 py-0.5 text-[0.95em] leading-tight transition-colors select-none ${
          isMissing
            ? "text-[var(--muted)] line-through cursor-not-allowed"
            : "text-[var(--foreground)] hover:bg-[var(--hover)] cursor-pointer"
        } ${selected ? "bg-[var(--active)]" : ""}`}
      >
        {isWorkbenchSketchbook(targetNote) ? (
          <LayoutGrid className="h-3.5 w-3.5 shrink-0 text-[var(--accent)]" />
        ) : isSketchbookNote(targetNote) ? (
          <SketchPageIcon size={14} className="shrink-0 text-[var(--accent)]" />
        ) : (
          <FileText className="h-3.5 w-3.5 shrink-0 text-[var(--muted)]" />
        )}
        <span
          className={`max-w-[260px] truncate ${
            isMissing
              ? ""
              : "underline underline-offset-4 decoration-[var(--muted)]/60"
          }`}
        >
          {displayTitle}
        </span>
      </button>
    </NodeViewWrapper>
  );
}
