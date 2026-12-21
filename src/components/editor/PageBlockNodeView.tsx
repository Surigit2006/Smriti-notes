"use client";

import React from "react";
import { NodeViewWrapper, type NodeViewProps } from "@tiptap/react";
import { ArrowUpRight, FileText, LayoutGrid } from "lucide-react";
import { SketchPageIcon } from "@/components/icons/SketchPageIcon";
import { isSketchbookNote, isWorkbenchSketchbook } from "@/lib/sketchbookHelpers";
import { usePageNavigation } from "./PageNavigationContext";

export default function PageBlockNodeView({
  node,
  selected,
}: NodeViewProps) {
  const {
    pageId,
    title: fallbackTitle,
    linkMode,
  } = node.attrs as {
    pageId: string;
    title: string;
    linkMode?: "owned" | "linked";
  };
  const { notes, onOpenNoteById } = usePageNavigation();

  const targetNote = notes.find((n) => n.id === pageId && !n.isTrashed);
  const displayTitle = targetNote
    ? targetNote.title?.trim() || "Untitled Page"
    : fallbackTitle?.trim() || "Untitled Page";
  const isMissing = !targetNote;
  const isLinkedPrimary =
    linkMode === "linked" || (targetNote ? !targetNote.parentId : false);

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
        data-page-block-id={pageId}
        data-link-mode={isLinkedPrimary ? "linked" : "owned"}
        onClick={handleOpen}
        title={
          isMissing
            ? "Referenced page is in Trash or deleted"
            : isLinkedPrimary
              ? `Open primary page "${displayTitle}"`
              : `Open subpage "${displayTitle}"`
        }
        className={`group flex w-full items-center gap-2 rounded-md px-1.5 py-1 text-left text-[15px] leading-6 transition-colors select-none ${
          isMissing
            ? "text-[var(--muted)] line-through cursor-not-allowed"
            : "text-[var(--foreground)] hover:bg-[var(--hover)] cursor-pointer"
        } ${selected ? "bg-[var(--active)]" : ""}`}
      >
        {targetNote?.icon?.trim() ? (
          <span className="inline-flex h-4 w-4 shrink-0 items-center justify-center text-sm leading-none">
            {targetNote.icon}
          </span>
        ) : isWorkbenchSketchbook(targetNote) ? (
          <LayoutGrid className="h-4 w-4 shrink-0 text-[var(--accent)]" />
        ) : isSketchbookNote(targetNote) ? (
          <SketchPageIcon size={16} className="shrink-0 text-[var(--accent)]" />
        ) : (
          <FileText className="h-4 w-4 shrink-0 text-[var(--muted)]" />
        )}
        <span
          className={`min-w-0 flex-1 truncate ${
            isMissing
              ? ""
              : "underline underline-offset-4 decoration-[var(--muted)]/60 group-hover:decoration-[var(--foreground)]/70"
          }`}
        >
          {displayTitle}
        </span>
        {isLinkedPrimary && !isMissing && (
          <span className="inline-flex shrink-0 items-center gap-0.5 rounded px-1.5 py-0.5 text-[10px] font-medium text-[var(--muted)] bg-[var(--surface-subtle)] border border-[var(--border-subtle)]">
            <ArrowUpRight className="h-2.5 w-2.5" />
            Primary
          </span>
        )}
      </button>
    </NodeViewWrapper>
  );
}
