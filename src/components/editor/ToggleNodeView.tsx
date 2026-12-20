"use client";

import React from "react";
import {
  NodeViewContent,
  NodeViewWrapper,
  type NodeViewProps,
} from "@tiptap/react";
import { ChevronRight } from "lucide-react";

export default function ToggleNodeView({
  node,
  updateAttributes,
  editor,
  selected,
}: NodeViewProps) {
  const isOpen = node.attrs.open !== false;
  const summary =
    typeof node.attrs.summary === "string"
      ? node.attrs.summary
      : "Toggle section";

  return (
    <NodeViewWrapper
      data-toggle-block=""
      data-open={isOpen ? "true" : "false"}
      className={`my-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-subtle)]/40 px-3 py-2 transition-shadow ${
        selected ? "ring-2 ring-[var(--accent)]" : ""
      }`}
    >
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          contentEditable={false}
          aria-expanded={isOpen}
          aria-label={isOpen ? "Collapse toggle section" : "Expand toggle section"}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => updateAttributes({ open: !isOpen })}
          className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-[var(--muted)] transition-colors hover:bg-[var(--hover)] hover:text-[var(--foreground)]"
        >
          <ChevronRight
            className={`h-4 w-4 transition-transform duration-150 ${
              isOpen ? "rotate-90" : ""
            }`}
          />
        </button>

        <input
          type="text"
          contentEditable={false}
          readOnly={!editor.isEditable}
          value={summary}
          placeholder="Toggle heading..."
          onChange={(e) => updateAttributes({ summary: e.target.value })}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              if (!isOpen) updateAttributes({ open: true });
              editor.commands.focus();
            }
          }}
          className="min-w-0 flex-1 bg-transparent text-sm font-semibold text-[var(--foreground)] placeholder:text-[var(--muted)] focus:outline-none"
        />
      </div>

      <div
        className={`pl-7 pt-1 ${
          isOpen ? "block" : "hidden"
        }`}
      >
        <NodeViewContent className="min-w-0 [&>*:first-child]:mt-0 [&>*:last-child]:mb-0" />
      </div>
    </NodeViewWrapper>
  );
}
