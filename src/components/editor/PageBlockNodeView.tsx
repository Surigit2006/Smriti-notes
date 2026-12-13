"use client";

import React from "react";
import { NodeViewWrapper, type NodeViewProps } from "@tiptap/react";
import { FileText, LayoutGrid, PenTool } from "lucide-react";
import { isSketchbookNote, isWorkbenchSketchbook } from "@/lib/sketchbookHelpers";
import { usePageNavigation } from "./PageNavigationContext";

export default function PageBlockNodeView({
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
    <NodeViewWrapper className="my-0.5 block">
      <button
        type="button"
        onClick={handleOpen}
        title={
          isMissing
            ? "Referenced page is in Trash or deleted"
            : `Open "${displayTitle}"`
        }
        className={`group flex w-full items-center gap-2 rounded-md px-1.5 py-1 text-left text-[15px] leading-6 transition-colors select-none ${
          isMissing
            ? "text-[var(--muted)] line-through cursor-not-allowed"
            : "text-[var(--foreground)] hover:bg-[var(--hover)] cursor-pointer"
        } ${selected ? "bg-[var(--active)]" : ""}`}
      >
        {isWorkbenchSketchbook(targetNote) ? (
          <LayoutGrid className="h-4 w-4 shrink-0 text-[var(--accent)]" />
        ) : isSketchbookNote(targetNote) ? (
          <PenTool className="h-4 w-4 shrink-0 text-[var(--accent)]" />
        ) : (
          <FileText className="h-4 w-4 shrink-0 text-[var(--muted)]" />
        )}
        <span
          className={`truncate ${
            isMissing
              ? ""
              : "underline underline-offset-4 decoration-[var(--muted)]/60 group-hover:decoration-[var(--foreground)]/70"
          }`}
        >
          {displayTitle}
        </span>
      </button>
    </NodeViewWrapper>
  );
}
