"use client";

import React, { useEffect, useState } from "react";
import { NodeViewWrapper, type NodeViewProps } from "@tiptap/react";
import { ListTree } from "lucide-react";

interface HeadingEntry {
  pos: number;
  level: number;
  text: string;
}

function readHeadingsFromEditor(editor: NodeViewProps["editor"]): HeadingEntry[] {
  const entries: HeadingEntry[] = [];
  editor.state.doc.descendants((node, pos) => {
    if (node.type.name === "heading") {
      const text = node.textContent.trim();
      if (text) {
        entries.push({
          pos,
          level: Number(node.attrs.level ?? 1),
          text,
        });
      }
    }
  });
  return entries;
}

export default function TocNodeView({ editor, selected }: NodeViewProps) {
  const [headings, setHeadings] = useState<HeadingEntry[]>(() =>
    readHeadingsFromEditor(editor),
  );

  useEffect(() => {
    const sync = () => {
      setHeadings(readHeadingsFromEditor(editor));
    };
    editor.on("update", sync);
    return () => {
      editor.off("update", sync);
    };
  }, [editor]);

  const jumpToHeading = (pos: number) => {
    try {
      const dom = editor.view.nodeDOM(pos);
      if (dom instanceof HTMLElement) {
        dom.scrollIntoView({ behavior: "smooth", block: "start" });
      }
      editor.chain().focus().setTextSelection(pos + 1).run();
    } catch {
      // ignore invalid pos during rapid concurrent edits
    }
  };

  return (
    <NodeViewWrapper
      data-toc-block=""
      contentEditable={false}
      className={`my-3 select-none rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-subtle)]/50 px-4 py-3 transition-shadow ${
        selected ? "ring-2 ring-[var(--accent)]" : ""
      }`}
    >
      <div className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--muted)]">
        <ListTree className="h-3.5 w-3.5" />
        <span>Table of Contents</span>
      </div>

      {headings.length === 0 ? (
        <p className="text-xs italic text-[var(--muted)]">
          Add headings (H1–H3) to populate this table of contents.
        </p>
      ) : (
        <ul className="space-y-1">
          {headings.map((h) => (
            <li
              key={`${h.pos}-${h.text}`}
              style={{ paddingLeft: `${Math.max(0, h.level - 1) * 14}px` }}
            >
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => jumpToHeading(h.pos)}
                className="text-left text-xs font-medium text-[var(--foreground)]/85 underline-offset-2 hover:text-[var(--accent)] hover:underline"
              >
                {h.text}
              </button>
            </li>
          ))}
        </ul>
      )}
    </NodeViewWrapper>
  );
}
