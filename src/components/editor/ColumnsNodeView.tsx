"use client";

import React from "react";
import {
  NodeViewContent,
  NodeViewWrapper,
  type NodeViewProps,
} from "@tiptap/react";
import { Columns2, Columns3 } from "lucide-react";

export default function ColumnsNodeView({
  node,
  editor,
  getPos,
  selected,
}: NodeViewProps) {
  const cols = node.childCount >= 3 ? 3 : 2;

  const setColumnCount = (targetCols: 2 | 3) => {
    if (!editor.isEditable || targetCols === cols) return;
    const pos = getPos();
    if (typeof pos !== "number") return;

    editor
      .chain()
      .focus()
      .command(({ tr, state }) => {
        const currentNode = state.doc.nodeAt(pos);
        if (!currentNode || currentNode.type.name !== "columnsBlock") {
          return false;
        }

        const { columnItem, paragraph } = state.schema.nodes;
        if (!columnItem || !paragraph) return false;

        if (targetCols === 3 && currentNode.childCount === 2) {
          const newCol = columnItem.create(null, [paragraph.create()]);
          const updatedChildren = [
            currentNode.child(0),
            currentNode.child(1),
            newCol,
          ];
          const replacement = currentNode.type.create(
            { ...currentNode.attrs, columns: 3 },
            updatedChildren,
          );
          tr.replaceWith(pos, pos + currentNode.nodeSize, replacement);
          return true;
        }

        if (targetCols === 2 && currentNode.childCount === 3) {
          const col1 = currentNode.child(0);
          const col2 = currentNode.child(1);
          const col3 = currentNode.child(2);
          const mergedNodes = [];
          for (let i = 0; i < col2.childCount; i += 1) {
            mergedNodes.push(col2.child(i));
          }
          for (let i = 0; i < col3.childCount; i += 1) {
            const child = col3.child(i);
            if (child.textContent.trim().length > 0 || child.childCount > 0) {
              mergedNodes.push(child);
            }
          }
          if (mergedNodes.length === 0) mergedNodes.push(paragraph.create());

          const nextCol2 = columnItem.create(col2.attrs, mergedNodes);
          const replacement = currentNode.type.create(
            { ...currentNode.attrs, columns: 2 },
            [col1, nextCol2],
          );
          tr.replaceWith(pos, pos + currentNode.nodeSize, replacement);
          return true;
        }

        return false;
      })
      .run();
  };

  return (
    <NodeViewWrapper
      data-columns-block=""
      data-columns={cols}
      className={`group/cols relative my-3 rounded-xl border border-[var(--border-subtle)]/80 bg-[var(--surface-subtle)]/20 p-2 transition-shadow ${
        selected ? "ring-2 ring-[var(--accent)]" : ""
      }`}
    >
      {editor.isEditable && (
        <div
          contentEditable={false}
          className="absolute -top-3 right-3 z-20 flex items-center gap-0.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-1 py-0.5 opacity-0 shadow-sm transition-opacity group-hover/cols:opacity-100"
        >
          <button
            type="button"
            title="2 columns"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => setColumnCount(2)}
            className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-medium ${
              cols === 2
                ? "bg-[var(--active)] text-[var(--foreground)]"
                : "text-[var(--muted)] hover:bg-[var(--hover)]"
            }`}
          >
            <Columns2 className="h-3 w-3" />
            <span>2</span>
          </button>
          <button
            type="button"
            title="3 columns"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => setColumnCount(3)}
            className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-medium ${
              cols === 3
                ? "bg-[var(--active)] text-[var(--foreground)]"
                : "text-[var(--muted)] hover:bg-[var(--hover)]"
            }`}
          >
            <Columns3 className="h-3 w-3" />
            <span>3</span>
          </button>
        </div>
      )}

      <NodeViewContent
        className={`grid gap-3 [&_[data-column-item]]:min-w-0 [&_[data-column-item]]:rounded-lg [&_[data-column-item]]:border [&_[data-column-item]]:border-dashed [&_[data-column-item]]:border-[var(--border-subtle)]/70 [&_[data-column-item]]:p-2.5 [&_[data-column-item]>*:first-child]:mt-0 [&_[data-column-item]>*:last-child]:mb-0 ${
          cols === 3
            ? "grid-cols-1 md:grid-cols-3"
            : "grid-cols-1 sm:grid-cols-2"
        }`}
      />
    </NodeViewWrapper>
  );
}
