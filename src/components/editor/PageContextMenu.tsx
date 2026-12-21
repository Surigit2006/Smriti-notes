"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { Editor } from "@tiptap/react";
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Bold,
  Clipboard,
  Code,
  Copy,
  FilePlus2,
  Heading1,
  Heading2,
  Heading3,
  Italic,
  Merge,
  Redo2,
  Scissors,
  Split,
  Star,
  Strikethrough,
  Trash2,
  Underline,
  Undo2,
} from "lucide-react";

import type { NoteKind } from "@/database/dexie";
import { SketchPageIcon } from "@/components/icons/SketchPageIcon";
import { BLOCK_INSERT_OPTIONS } from "./blockInsertOptions";
import { canSplitPlainCell, splitPlainCell } from "./TableSplit";

interface PageContextMenuProps {
  editor: Editor;
  x: number;
  y: number;
  isPinned?: boolean;
  onClose: () => void;
  onCopyPageContents: () => void;
  onCreateSubpage?: (kind: NoteKind) => void;
  onTogglePin?: () => void;
  onTrashNote?: () => void;
}

const CELL_COLORS = [
  { name: "None", value: "" },
  { name: "Gray", value: "rgba(148, 163, 184, 0.28)" },
  { name: "Yellow", value: "rgba(250, 204, 21, 0.35)" },
  { name: "Green", value: "rgba(74, 222, 128, 0.32)" },
  { name: "Blue", value: "rgba(96, 165, 250, 0.35)" },
  { name: "Purple", value: "rgba(167, 139, 250, 0.35)" },
  { name: "Pink", value: "rgba(244, 114, 182, 0.35)" },
  { name: "Red", value: "rgba(248, 113, 113, 0.35)" },
];

const SCREEN_PADDING = 10;

export default function PageContextMenu({
  editor,
  x,
  y,
  isPinned = false,
  onClose,
  onCopyPageContents,
  onCreateSubpage,
  onTogglePin,
  onTrashNote,
}: PageContextMenuProps) {
  const menuRef = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState({ left: x, top: y });

  useLayoutEffect(() => {
    const el = menuRef.current;
    if (!el || typeof window === "undefined") return;
    const rect = el.getBoundingClientRect();

    let top = y;
    if (y + rect.height > window.innerHeight - SCREEN_PADDING) {
      top = y - rect.height;
    }
    top = Math.max(
      SCREEN_PADDING,
      Math.min(top, window.innerHeight - rect.height - SCREEN_PADDING),
    );

    const left = Math.max(
      SCREEN_PADDING,
      Math.min(x, window.innerWidth - rect.width - SCREEN_PADDING),
    );

    setPosition({ left, top });
  }, [x, y]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    const onPointerDown = (e: PointerEvent) => {
      if (
        e.button === 2 ||
        (e.buttons & 2) !== 0 ||
        (e.ctrlKey && e.button === 0)
      ) {
        return;
      }
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        onClose();
      }
    };

    const rafId = window.requestAnimationFrame(() => {
      window.addEventListener("keydown", onKeyDown);
      window.addEventListener("pointerdown", onPointerDown, true);
    });
    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("pointerdown", onPointerDown, true);
    };
  }, [onClose]);

  if (typeof document === "undefined") return null;

  const { from, to, empty } = editor.state.selection;
  const selectedText = empty
    ? ""
    : editor.state.doc.textBetween(from, to, "\n");

  const inTable = editor.isActive("table");
  const canMerge = (() => {
    try {
      return inTable && editor.can().mergeCells();
    } catch {
      return false;
    }
  })();
  const canSplit = (() => {
    try {
      return inTable && editor.can().splitCell();
    } catch {
      return false;
    }
  })();
  const canSplitPlain = (() => {
    try {
      return inTable && canSplitPlainCell(editor);
    } catch {
      return false;
    }
  })();

  const handleCopy = async () => {
    const text = selectedText || editor.state.selection.$from.parent.textContent;
    if (text) {
      try {
        await navigator.clipboard.writeText(text);
      } catch {
        // Ignore clipboard errors
      }
    }
    onClose();
  };

  const handleCut = async () => {
    if (!empty && selectedText) {
      try {
        await navigator.clipboard.writeText(selectedText);
      } catch {
        // Ignore clipboard errors
      }
      editor.chain().focus().deleteSelection().run();
    }
    onClose();
  };

  const handlePaste = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (text) {
        editor.chain().focus().insertContent(text).run();
      }
    } catch {
      // Clipboard read permission declined or unavailable
    }
    onClose();
  };

  const iconBtn = (active = false) =>
    `inline-flex h-7 w-7 items-center justify-center rounded-lg text-xs transition-colors ${
      active
        ? "bg-[var(--active)] text-[var(--foreground)]"
        : "text-[var(--muted)] hover:bg-[var(--hover)] hover:text-[var(--foreground)]"
    }`;

  const rowBtn =
    "flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left text-xs text-[var(--foreground)] transition-colors hover:bg-[var(--hover)]";

  const quickBlockIds = new Set([
    "paragraph",
    "bulletList",
    "orderedList",
    "taskList",
    "codeBlock",
    "blockquote",
    "divider",
    "table",
    "excalidraw",
  ]);

  const blockOptions = BLOCK_INSERT_OPTIONS.filter((opt) =>
    quickBlockIds.has(opt.id),
  );

  return createPortal(
    <div
      ref={menuRef}
      role="menu"
      aria-label="Page context menu"
      onMouseDown={(e) => e.preventDefault()}
      onContextMenu={(e) => e.preventDefault()}
      style={{
        position: "fixed",
        left: position.left,
        top: position.top,
        zIndex: 10060,
      }}
      className="ds-popover ds-popover-enter max-h-[80dvh] w-72 overflow-y-auto p-2"
    >
      {/* Inline quick format & history bar */}
      <div className="mb-1.5 flex flex-wrap items-center gap-0.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-subtle)] p-1">
        <button
          type="button"
          title="Undo"
          onClick={() => {
            editor.chain().focus().undo().run();
            onClose();
          }}
          className={iconBtn()}
        >
          <Undo2 className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          title="Redo"
          onClick={() => {
            editor.chain().focus().redo().run();
            onClose();
          }}
          className={iconBtn()}
        >
          <Redo2 className="h-3.5 w-3.5" />
        </button>
        <div className="mx-0.5 h-4 w-px bg-[var(--border)]" />
        <button
          type="button"
          title="Bold"
          onClick={() => {
            editor.chain().focus().toggleBold().run();
            onClose();
          }}
          className={iconBtn(editor.isActive("bold"))}
        >
          <Bold className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          title="Italic"
          onClick={() => {
            editor.chain().focus().toggleItalic().run();
            onClose();
          }}
          className={iconBtn(editor.isActive("italic"))}
        >
          <Italic className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          title="Underline"
          onClick={() => {
            editor.chain().focus().toggleUnderline().run();
            onClose();
          }}
          className={iconBtn(editor.isActive("underline"))}
        >
          <Underline className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          title="Strikethrough"
          onClick={() => {
            editor.chain().focus().toggleStrike().run();
            onClose();
          }}
          className={iconBtn(editor.isActive("strike"))}
        >
          <Strikethrough className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          title="Inline code"
          onClick={() => {
            editor.chain().focus().toggleCode().run();
            onClose();
          }}
          className={iconBtn(editor.isActive("code"))}
        >
          <Code className="h-3.5 w-3.5" />
        </button>
        <div className="mx-0.5 h-4 w-px bg-[var(--border)]" />
        <button
          type="button"
          title="Heading 1"
          onClick={() => {
            editor.chain().focus().toggleHeading({ level: 1 }).run();
            onClose();
          }}
          className={iconBtn(editor.isActive("heading", { level: 1 }))}
        >
          <Heading1 className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          title="Heading 2"
          onClick={() => {
            editor.chain().focus().toggleHeading({ level: 2 }).run();
            onClose();
          }}
          className={iconBtn(editor.isActive("heading", { level: 2 }))}
        >
          <Heading2 className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          title="Heading 3"
          onClick={() => {
            editor.chain().focus().toggleHeading({ level: 3 }).run();
            onClose();
          }}
          className={iconBtn(editor.isActive("heading", { level: 3 }))}
        >
          <Heading3 className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Table controls when inside a table cell */}
      {inTable && (
        <div className="mb-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-subtle)] p-2">
          <div className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-[var(--muted)]">
            Table
          </div>
          <div className="grid grid-cols-2 gap-1 text-[11px]">
            <button
              type="button"
              onClick={() => {
                editor.chain().focus().addRowBefore().run();
                onClose();
              }}
              className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 hover:bg-[var(--hover)]"
            >
              <ArrowUp className="h-3 w-3 text-[var(--muted)]" />
              <span>Row above</span>
            </button>
            <button
              type="button"
              onClick={() => {
                editor.chain().focus().addRowAfter().run();
                onClose();
              }}
              className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 hover:bg-[var(--hover)]"
            >
              <ArrowDown className="h-3 w-3 text-[var(--muted)]" />
              <span>Row below</span>
            </button>
            <button
              type="button"
              onClick={() => {
                editor.chain().focus().addColumnBefore().run();
                onClose();
              }}
              className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 hover:bg-[var(--hover)]"
            >
              <ArrowLeft className="h-3 w-3 text-[var(--muted)]" />
              <span>Col left</span>
            </button>
            <button
              type="button"
              onClick={() => {
                editor.chain().focus().addColumnAfter().run();
                onClose();
              }}
              className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 hover:bg-[var(--hover)]"
            >
              <ArrowRight className="h-3 w-3 text-[var(--muted)]" />
              <span>Col right</span>
            </button>

            {canMerge && (
              <button
                type="button"
                onClick={() => {
                  editor.chain().focus().mergeCells().run();
                  onClose();
                }}
                className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 hover:bg-[var(--hover)]"
              >
                <Merge className="h-3 w-3 text-[var(--muted)]" />
                <span>Merge cells</span>
              </button>
            )}
            {canSplit && (
              <button
                type="button"
                onClick={() => {
                  editor.chain().focus().splitCell().run();
                  onClose();
                }}
                className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 hover:bg-[var(--hover)]"
              >
                <Split className="h-3 w-3 text-[var(--muted)]" />
                <span>Unmerge</span>
              </button>
            )}
            {canSplitPlain && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    splitPlainCell(editor, "columns");
                    onClose();
                  }}
                  className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 hover:bg-[var(--hover)]"
                >
                  <Split className="h-3 w-3 text-[var(--muted)]" />
                  <span>Split col</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    splitPlainCell(editor, "rows");
                    onClose();
                  }}
                  className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 hover:bg-[var(--hover)]"
                >
                  <Split className="h-3 w-3 rotate-90 text-[var(--muted)]" />
                  <span>Split row</span>
                </button>
              </>
            )}
          </div>

          {/* Cell fill swatches */}
          <div className="mt-2 flex items-center gap-1.5 px-1">
            <span className="text-[10px] text-[var(--muted)]">Cell:</span>
            {CELL_COLORS.map((swatch) => (
              <button
                key={swatch.name}
                type="button"
                title={`Cell background: ${swatch.name}`}
                onClick={() => {
                  editor
                    .chain()
                    .focus()
                    .setCellAttribute("backgroundColor", swatch.value || null)
                    .run();
                  onClose();
                }}
                style={
                  swatch.value ? { backgroundColor: swatch.value } : undefined
                }
                className={`h-4 w-4 rounded-full border border-[var(--border)] transition-transform hover:scale-110 ${
                  !swatch.value ? "bg-[var(--surface)]" : ""
                }`}
              />
            ))}
          </div>

          <div className="mt-2 flex items-center gap-1 border-t border-[var(--border-subtle)] pt-1.5 text-[11px] text-[var(--danger)]">
            <button
              type="button"
              onClick={() => {
                editor.chain().focus().deleteRow().run();
                onClose();
              }}
              className="flex-1 rounded-md px-1.5 py-1 hover:bg-[var(--danger-soft)]"
            >
              Del row
            </button>
            <button
              type="button"
              onClick={() => {
                editor.chain().focus().deleteColumn().run();
                onClose();
              }}
              className="flex-1 rounded-md px-1.5 py-1 hover:bg-[var(--danger-soft)]"
            >
              Del col
            </button>
            <button
              type="button"
              onClick={() => {
                editor.chain().focus().deleteTable().run();
                onClose();
              }}
              className="flex-1 rounded-md px-1.5 py-1 hover:bg-[var(--danger-soft)]"
            >
              Del table
            </button>
          </div>
        </div>
      )}

      {/* Clipboard row */}
      <div className="mb-1.5 grid grid-cols-3 gap-1 text-xs">
        <button
          type="button"
          onClick={() => void handleCut()}
          disabled={empty}
          className="inline-flex items-center justify-center gap-1 rounded-lg border border-[var(--border)] px-2 py-1 hover:bg-[var(--hover)] disabled:opacity-40"
        >
          <Scissors className="h-3 w-3 text-[var(--muted)]" />
          <span>Cut</span>
        </button>
        <button
          type="button"
          onClick={() => void handleCopy()}
          className="inline-flex items-center justify-center gap-1 rounded-lg border border-[var(--border)] px-2 py-1 hover:bg-[var(--hover)]"
        >
          <Copy className="h-3 w-3 text-[var(--muted)]" />
          <span>Copy</span>
        </button>
        <button
          type="button"
          onClick={() => void handlePaste()}
          className="inline-flex items-center justify-center gap-1 rounded-lg border border-[var(--border)] px-2 py-1 hover:bg-[var(--hover)]"
        >
          <Clipboard className="h-3 w-3 text-[var(--muted)]" />
          <span>Paste</span>
        </button>
      </div>

      {/* Turn into / Insert blocks */}
      <div className="mb-1.5 border-t border-[var(--border)] pt-1.5">
        <div className="mb-1 px-1 text-[10px] font-semibold uppercase tracking-wider text-[var(--muted)]">
          Blocks
        </div>
        <div className="grid grid-cols-2 gap-0.5 text-[11px]">
          {blockOptions.map((opt) => {
            const Icon = opt.icon;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => {
                  opt.apply(editor);
                  onClose();
                }}
                className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-left hover:bg-[var(--hover)]"
              >
                <Icon className="h-3.5 w-3.5 shrink-0 text-[var(--muted)]" />
                <span className="truncate">{opt.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Page Actions */}
      <div className="border-t border-[var(--border)] pt-1.5 text-xs">
        {onCreateSubpage && (
          <>
            <button
              type="button"
              onClick={() => {
                onClose();
                onCreateSubpage("note");
              }}
              className={rowBtn}
            >
              <FilePlus2 className="h-3.5 w-3.5 text-[var(--muted)]" />
              <span>Add subpage</span>
            </button>
            <button
              type="button"
              onClick={() => {
                onClose();
                onCreateSubpage("sketchbook");
              }}
              className={rowBtn}
            >
              <SketchPageIcon size={14} className="text-[var(--accent)]" />
              <span>Add sketch page</span>
            </button>
          </>
        )}

        <button
          type="button"
          onClick={() => {
            onCopyPageContents();
            onClose();
          }}
          className={rowBtn}
        >
          <Copy className="h-3.5 w-3.5 text-[var(--muted)]" />
          <span>Copy page contents</span>
        </button>

        {onTogglePin && (
          <button
            type="button"
            onClick={() => {
              onTogglePin();
              onClose();
            }}
            className={rowBtn}
          >
            <Star
              className={`h-3.5 w-3.5 ${
                isPinned ? "text-[var(--warning)]" : "text-[var(--muted)]"
              }`}
              fill={isPinned ? "currentColor" : "none"}
            />
            <span>{isPinned ? "Unpin page" : "Pin page"}</span>
          </button>
        )}

        {onTrashNote && (
          <button
            type="button"
            onClick={() => {
              onClose();
              onTrashNote();
            }}
            className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left text-xs text-[var(--danger)] transition-colors hover:bg-[var(--danger-soft)]"
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span>Move to Trash</span>
          </button>
        )}
      </div>
    </div>,
    document.body,
  );
}
