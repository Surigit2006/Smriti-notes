"use client";

import React, { useMemo, useState } from "react";
import katex from "katex";
import { NodeViewWrapper, type NodeViewProps } from "@tiptap/react";
import { Check, Pencil, Trash2 } from "lucide-react";

function escapeHtml(raw: string): string {
  return raw
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

export default function MathNodeView({
  node,
  updateAttributes,
  deleteNode,
  editor,
  selected,
}: NodeViewProps) {
  const isBlock = node.type.name === "mathBlock";
  const latex = typeof node.attrs.latex === "string" ? node.attrs.latex : "";
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(latex);

  const renderedHtml = useMemo(() => {
    try {
      return katex.renderToString(latex || "\\text{Empty formula}", {
        displayMode: isBlock,
        throwOnError: false,
        strict: false,
        trust: false,
      });
    } catch {
      return escapeHtml(latex);
    }
  }, [latex, isBlock]);

  const previewHtml = useMemo(() => {
    try {
      return katex.renderToString(draft || "\\text{Empty formula}", {
        displayMode: isBlock,
        throwOnError: false,
        strict: false,
        trust: false,
      });
    } catch {
      return escapeHtml(draft);
    }
  }, [draft, isBlock]);

  const openEditor = () => {
    if (!editor.isEditable) return;
    setDraft(latex);
    setEditing(true);
  };

  const commit = () => {
    const trimmed = draft.trim();
    if (!trimmed) {
      deleteNode();
      return;
    }
    updateAttributes({ latex: trimmed });
    setEditing(false);
    editor.commands.focus();
  };

  return (
    <NodeViewWrapper
      as={isBlock ? "div" : "span"}
      data-math-inline={isBlock ? undefined : ""}
      data-math-block={isBlock ? "" : undefined}
      contentEditable={false}
      onClick={(e: React.MouseEvent) => {
        e.stopPropagation();
        if (!editing) openEditor();
      }}
      className={`relative select-none ${
        isBlock
          ? `my-3 flex flex-col items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-subtle)]/50 px-4 py-3 transition-shadow ${
              selected ? "ring-2 ring-[var(--accent)]" : "hover:border-[var(--accent)]/40"
            }`
          : `mx-0.5 inline-flex items-center rounded-md px-1.5 py-0.5 align-baseline transition-colors ${
              selected
                ? "bg-[var(--accent)]/15 ring-1 ring-[var(--accent)]"
                : "bg-[var(--surface-subtle)] hover:bg-[var(--hover)]"
            }`
      } ${editor.isEditable ? "cursor-pointer" : ""}`}
    >
      <span
        className="max-w-full overflow-x-auto text-[var(--foreground)]"
        dangerouslySetInnerHTML={{ __html: renderedHtml }}
      />

      {editing && editor.isEditable && (
        <div
          onClick={(e) => e.stopPropagation()}
          onMouseDown={(e) => e.stopPropagation()}
          className="ds-popover ds-popover-enter absolute left-1/2 top-full z-50 mt-2 w-80 -translate-x-1/2 p-3 text-left"
        >
          <div className="mb-1.5 flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-[var(--muted)]">
            <span>LaTeX Equation</span>
            <button
              type="button"
              onClick={deleteNode}
              title="Remove equation"
              className="rounded p-0.5 text-[var(--danger)] hover:bg-[var(--danger-soft)]"
            >
              <Trash2 className="h-3 w-3" />
            </button>
          </div>
          <textarea
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
                e.preventDefault();
                commit();
              } else if (e.key === "Escape") {
                e.preventDefault();
                setEditing(false);
              }
            }}
            rows={2}
            autoFocus
            placeholder="e.g. \\frac{-b \\pm \\sqrt{b^2-4ac}}{2a}"
            className="w-full rounded-lg border border-[var(--border)] bg-[var(--background)] px-2.5 py-1.5 font-mono text-xs text-[var(--foreground)] focus:border-[var(--accent)] focus:outline-none"
          />
          <div className="mt-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-subtle)] p-2 text-center text-xs overflow-x-auto">
            <span dangerouslySetInnerHTML={{ __html: previewHtml }} />
          </div>
          <div className="mt-2 flex items-center justify-between">
            <span className="text-[10px] text-[var(--muted)]">
              Ctrl+Enter to save
            </span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setEditing(false)}
                className="rounded-md px-2 py-1 text-[11px] text-[var(--muted)] hover:bg-[var(--hover)]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={commit}
                className="inline-flex items-center gap-1 rounded-md bg-[var(--accent)] px-2.5 py-1 text-[11px] font-medium text-[var(--accent-foreground)]"
              >
                <Check className="h-3 w-3" />
                <span>Done</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {!editing && editor.isEditable && isBlock && (
        <span className="absolute right-2 top-2 rounded p-1 text-[var(--muted)] opacity-60 hover:opacity-100">
          <Pencil className="h-3 w-3" />
        </span>
      )}
    </NodeViewWrapper>
  );
}
