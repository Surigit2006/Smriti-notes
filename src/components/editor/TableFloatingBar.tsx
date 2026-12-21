"use client";

import { useEffect, useState } from "react";
import type { Editor } from "@tiptap/react";
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Merge,
  Split,
  Trash2,
} from "lucide-react";
import { canSplitPlainCell, splitPlainCell } from "./TableSplit";

interface TableFloatingBarProps {
  editor: Editor;
}

export default function TableFloatingBar({ editor }: TableFloatingBarProps) {
  const [inTable, setInTable] = useState(() => editor.isActive("table"));
  const [canMerge, setCanMerge] = useState(false);
  const [canSplit, setCanSplit] = useState(false);
  const [canSplitPlain, setCanSplitPlain] = useState(false);

  useEffect(() => {
    const sync = () => {
      if (editor.isDestroyed) return;
      const active = editor.isActive("table");
      setInTable(active);
      if (active) {
        try {
          setCanMerge(editor.can().mergeCells());
        } catch {
          setCanMerge(false);
        }
        try {
          setCanSplit(editor.can().splitCell());
        } catch {
          setCanSplit(false);
        }
        try {
          setCanSplitPlain(canSplitPlainCell(editor));
        } catch {
          setCanSplitPlain(false);
        }
      }
    };

    sync();
    editor.on("selectionUpdate", sync);
    editor.on("transaction", sync);
    return () => {
      editor.off("selectionUpdate", sync);
      editor.off("transaction", sync);
    };
  }, [editor]);

  if (!inTable) return null;

  const btn =
    "inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-[var(--foreground)] transition-colors hover:bg-[var(--hover)]";

  return (
    <div
      onMouseDown={(e) => e.preventDefault()}
      className="sticky top-2 z-20 mx-auto mb-2 hidden w-fit max-w-full flex-wrap items-center gap-0.5 rounded-xl border border-[var(--border)] bg-[var(--surface)]/95 px-2 py-1 shadow-md backdrop-blur-md lg:flex"
    >
      <button
        type="button"
        onClick={() => editor.chain().focus().addRowBefore().run()}
        title="Insert row above"
        className={btn}
      >
        <ArrowUp className="h-3 w-3 text-[var(--muted)]" />
        <span>Row</span>
      </button>
      <button
        type="button"
        onClick={() => editor.chain().focus().addRowAfter().run()}
        title="Insert row below"
        className={btn}
      >
        <ArrowDown className="h-3 w-3 text-[var(--muted)]" />
        <span>Row</span>
      </button>
      <button
        type="button"
        onClick={() => editor.chain().focus().addColumnBefore().run()}
        title="Insert column left"
        className={btn}
      >
        <ArrowLeft className="h-3 w-3 text-[var(--muted)]" />
        <span>Col</span>
      </button>
      <button
        type="button"
        onClick={() => editor.chain().focus().addColumnAfter().run()}
        title="Insert column right"
        className={btn}
      >
        <ArrowRight className="h-3 w-3 text-[var(--muted)]" />
        <span>Col</span>
      </button>

      {canMerge && (
        <button
          type="button"
          onClick={() => editor.chain().focus().mergeCells().run()}
          title="Merge cells"
          className={btn}
        >
          <Merge className="h-3 w-3 text-[var(--muted)]" />
          <span>Merge</span>
        </button>
      )}
      {canSplit && (
        <button
          type="button"
          onClick={() => editor.chain().focus().splitCell().run()}
          title="Unmerge cell"
          className={btn}
        >
          <Split className="h-3 w-3 text-[var(--muted)]" />
          <span>Unmerge</span>
        </button>
      )}
      {canSplitPlain && (
        <>
          <button
            type="button"
            onClick={() => splitPlainCell(editor, "columns")}
            title="Split cell into columns"
            className={btn}
          >
            <Split className="h-3 w-3 text-[var(--muted)]" />
            <span>Split Col</span>
          </button>
          <button
            type="button"
            onClick={() => splitPlainCell(editor, "rows")}
            title="Split cell into rows"
            className={btn}
          >
            <Split className="h-3 w-3 rotate-90 text-[var(--muted)]" />
            <span>Split Row</span>
          </button>
        </>
      )}

      <div className="mx-1 h-4 w-px bg-[var(--border)]" />

      <button
        type="button"
        onClick={() => editor.chain().focus().deleteRow().run()}
        title="Delete row"
        className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-red-500 transition-colors hover:bg-red-500/10"
      >
        <Trash2 className="h-3 w-3" />
        <span>Row</span>
      </button>
      <button
        type="button"
        onClick={() => editor.chain().focus().deleteColumn().run()}
        title="Delete column"
        className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-red-500 transition-colors hover:bg-red-500/10"
      >
        <Trash2 className="h-3 w-3" />
        <span>Col</span>
      </button>
      <button
        type="button"
        onClick={() => editor.chain().focus().deleteTable().run()}
        title="Delete table"
        className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-red-500 transition-colors hover:bg-red-500/10"
      >
        <Trash2 className="h-3 w-3" />
        <span>Table</span>
      </button>
    </div>
  );
}
