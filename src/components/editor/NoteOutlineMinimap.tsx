"use client";

import { useCallback, useEffect, useState, type RefObject } from "react";
import type { Editor } from "@tiptap/react";
import { useOptionalSmritiSettings } from "@/settings/SettingsProvider";

interface NoteOutlineMinimapProps {
  editor: Editor;
  scrollContainerRef: RefObject<HTMLDivElement | null>;
}

interface HeadingItem {
  id: string;
  level: number;
  textContent: string;
  pos: number;
}

function getTickWidthClass(level: number): string {
  switch (level) {
    case 1:
      return "w-5";
    case 2:
      return "w-3.5";
    case 3:
      return "w-2.5";
    default:
      return "w-2";
  }
}

function getHeadingElement(editor: Editor, pos: number): HTMLElement | null {
  try {
    const domNode = editor.view.nodeDOM(pos);
    if (domNode instanceof HTMLElement) return domNode;

    const atPos = editor.view.domAtPos(pos + 1).node;
    if (atPos instanceof HTMLElement) return atPos;
    return atPos.parentElement;
  } catch {
    return null;
  }
}

export default function NoteOutlineMinimap({
  editor,
  scrollContainerRef,
}: NoteOutlineMinimapProps) {
  const settingsCtx = useOptionalSmritiSettings();
  const outlinePosition = settingsCtx?.settings.outlinePosition ?? "right";
  const [items, setItems] = useState<HeadingItem[]>([]);
  const [activeIndex, setActiveIndex] = useState(0);
  const [expanded, setExpanded] = useState(false);

  const computeHeadingsAndActive = useCallback(() => {
    if (editor.isDestroyed) return;

    const nextItems: HeadingItem[] = [];
    editor.state.doc.descendants((node, pos) => {
      if (node.type.name !== "heading") return;
      const text = node.textContent.trim();
      if (!text) return;

      nextItems.push({
        id: (node.attrs["data-toc-id"] as string) || `heading-${pos}`,
        level: (node.attrs.level as number) || 1,
        textContent: text,
        pos,
      });
    });

    setItems(nextItems);

    if (nextItems.length === 0) {
      setActiveIndex(0);
      return;
    }

    const container = scrollContainerRef.current;
    const thresholdTop = container
      ? container.getBoundingClientRect().top + 96
      : 96;

    let currentActive = 0;
    for (let i = 0; i < nextItems.length; i++) {
      const el = getHeadingElement(editor, nextItems[i].pos);
      if (!el) continue;
      if (el.getBoundingClientRect().top <= thresholdTop) {
        currentActive = i;
      } else {
        break;
      }
    }

    setActiveIndex(currentActive);
  }, [editor, scrollContainerRef]);

  useEffect(() => {
    const rafId = requestAnimationFrame(computeHeadingsAndActive);

    editor.on("update", computeHeadingsAndActive);
    editor.on("selectionUpdate", computeHeadingsAndActive);
    editor.on("transaction", computeHeadingsAndActive);

    const container = scrollContainerRef.current;
    container?.addEventListener("scroll", computeHeadingsAndActive, {
      passive: true,
    });

    return () => {
      cancelAnimationFrame(rafId);
      editor.off("update", computeHeadingsAndActive);
      editor.off("selectionUpdate", computeHeadingsAndActive);
      editor.off("transaction", computeHeadingsAndActive);
      container?.removeEventListener("scroll", computeHeadingsAndActive);
    };
  }, [editor, scrollContainerRef, computeHeadingsAndActive]);

  if (items.length === 0 || outlinePosition === "hidden") return null;

  const isLeft = outlinePosition === "left";

  const handleJumpToHeading = (item: HeadingItem, index: number) => {
    setActiveIndex(index);
    const el = getHeadingElement(editor, item.pos);
    const container = scrollContainerRef.current;

    if (el && container) {
      const containerRect = container.getBoundingClientRect();
      const elRect = el.getBoundingClientRect();
      const targetTop =
        container.scrollTop + (elRect.top - containerRect.top) - 24;
      container.scrollTo({
        top: Math.max(0, targetTop),
        behavior: "smooth",
      });
    } else if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "start" });
    }

    const pos = Math.min(item.pos + 1, editor.state.doc.content.size);
    editor.chain().focus().setTextSelection(pos).run();
  };

  return (
    <div
      onMouseEnter={() => setExpanded(true)}
      onMouseLeave={() => setExpanded(false)}
      className={`pointer-events-auto absolute top-1/2 z-30 hidden -translate-y-1/2 items-center md:flex ${
        isLeft ? "left-3.5 flex-row-reverse" : "right-3.5"
      }`}
      aria-label="Document outline"
    >
      {/* Expanded floating Table of Contents on hover */}
      {expanded && (
        <div
          className={`ds-popover ds-popover-enter w-60 max-h-[60vh] overflow-y-auto p-2 ${
            isLeft ? "ml-2.5" : "mr-2.5"
          }`}
        >
          <div className="px-2 pb-1.5 pt-0.5">
            <span className="ds-eyebrow">
              Outline
            </span>
          </div>

          <div className="space-y-0.5">
            {items.map((item, idx) => {
              const isCurrent = idx === activeIndex;
              const indent = Math.max(0, Math.min(item.level - 1, 4)) * 12;

              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleJumpToHeading(item, idx)}
                  style={{ paddingLeft: `${8 + indent}px` }}
                  className={`flex w-full items-center rounded-lg pr-2 py-1.5 text-left text-xs transition-colors ${
                    isCurrent
                      ? "bg-[var(--active)] font-medium text-[var(--foreground)]"
                      : "text-[var(--muted)] hover:bg-[var(--hover)] hover:text-[var(--foreground)]"
                  }`}
                >
                  <span className="truncate">{item.textContent}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Compact Minimap Tick Bars */}
      <div
        className={`flex flex-col gap-2 rounded-lg px-1 py-2 ${
          isLeft ? "items-start" : "items-end"
        }`}
      >
        {items.map((item, idx) => {
          const isCurrent = idx === activeIndex;

          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleJumpToHeading(item, idx)}
              title={item.textContent}
              aria-label={`Jump to ${item.textContent}`}
              className={`h-[2.5px] rounded-full transition-all duration-150 ${getTickWidthClass(
                item.level,
              )} ${
                isCurrent
                  ? "bg-[var(--foreground)] shadow-[0_0_6px_rgba(255,255,255,0.25)]"
                  : "bg-[var(--muted)]/35 hover:bg-[var(--muted)]/75"
              }`}
            />
          );
        })}
      </div>
    </div>
  );
}
