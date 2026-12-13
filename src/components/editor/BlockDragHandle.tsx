"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import type { Editor } from "@tiptap/react";
import type { Node as ProseMirrorNode } from "@tiptap/pm/model";
import { DragHandle } from "@tiptap/extension-drag-handle-react";
import {
  CheckSquare,
  Code2,
  FilePlus2,
  FileText,
  GripVertical,
  Heading1,
  Heading2,
  Heading3,
  List,
  ListOrdered,
  Minus,
  PenTool,
  Pilcrow,
  Plus,
  Quote,
  Table2,
} from "lucide-react";

import { useIsMobile } from "@/hooks/useIsMobile";
import { usePageNavigation } from "./PageNavigationContext";

interface BlockDragHandleProps {
  editor: Editor;
}

const emptySubscribe = () => () => {};

type InsertOption = {
  id: string;
  label: string;
  icon: typeof Pilcrow;
  run: (editor: Editor) => void;
};

const INSERT_OPTIONS: InsertOption[] = [
  {
    id: "paragraph",
    label: "Text",
    icon: Pilcrow,
    run: (ed) => ed.chain().focus().setParagraph().run(),
  },
  {
    id: "h1",
    label: "Heading 1",
    icon: Heading1,
    run: (ed) => ed.chain().focus().setHeading({ level: 1 }).run(),
  },
  {
    id: "h2",
    label: "Heading 2",
    icon: Heading2,
    run: (ed) => ed.chain().focus().setHeading({ level: 2 }).run(),
  },
  {
    id: "h3",
    label: "Heading 3",
    icon: Heading3,
    run: (ed) => ed.chain().focus().setHeading({ level: 3 }).run(),
  },
  {
    id: "bulletList",
    label: "Bullet list",
    icon: List,
    run: (ed) => ed.chain().focus().toggleBulletList().run(),
  },
  {
    id: "orderedList",
    label: "Numbered list",
    icon: ListOrdered,
    run: (ed) => ed.chain().focus().toggleOrderedList().run(),
  },
  {
    id: "taskList",
    label: "Checklist",
    icon: CheckSquare,
    run: (ed) => ed.chain().focus().toggleTaskList().run(),
  },
  {
    id: "codeBlock",
    label: "Code block",
    icon: Code2,
    run: (ed) => ed.chain().focus().setCodeBlock().run(),
  },
  {
    id: "blockquote",
    label: "Quote",
    icon: Quote,
    run: (ed) => ed.chain().focus().setBlockquote().run(),
  },
  {
    id: "divider",
    label: "Divider",
    icon: Minus,
    run: (ed) => ed.chain().focus().setHorizontalRule().run(),
  },
  {
    id: "table",
    label: "Table",
    icon: Table2,
    run: (ed) =>
      ed
        .chain()
        .focus()
        .insertTable({ rows: 3, cols: 3, withHeaderRow: true })
        .run(),
  },
  {
    id: "excalidraw",
    label: "Drawing (Excalidraw)",
    icon: PenTool,
    run: (ed) => ed.chain().focus().setExcalidrawBlock().run(),
  },
];

export default function BlockDragHandle({ editor }: BlockDragHandleProps) {
  const isMobile = useIsMobile();
  const { currentNoteId, onOpenPagePicker, onCreateSubpage } =
    usePageNavigation();
  const isMounted = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false,
  );

  const [menuOpen, setMenuOpen] = useState(false);
  const [menuPosition, setMenuPosition] = useState({ top: 0, left: 0 });

  const plusBtnRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const hoveredNodeRef = useRef<{ node: ProseMirrorNode | null; pos: number }>({
    node: null,
    pos: -1,
  });

  useEffect(() => {
    if (!menuOpen) return;

    const handleMouseDown = (event: MouseEvent) => {
      const target = event.target as Node;
      if (
        menuRef.current?.contains(target) ||
        plusBtnRef.current?.contains(target)
      ) {
        return;
      }
      setMenuOpen(false);
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setMenuOpen(false);
      }
    };

    document.addEventListener("mousedown", handleMouseDown);
    document.addEventListener("keydown", handleKeyDown);
    window.addEventListener("scroll", () => setMenuOpen(false), true);

    return () => {
      document.removeEventListener("mousedown", handleMouseDown);
      document.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("scroll", () => setMenuOpen(false), true);
    };
  }, [menuOpen]);

  if (isMobile) return null;

  const handleOpenInsertMenu = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();

    const rect = plusBtnRef.current?.getBoundingClientRect();
    if (rect) {
      const menuWidth = 200;
      const menuHeight = 340;
      const left = Math.max(
        8,
        Math.min(rect.left, window.innerWidth - menuWidth - 8),
      );
      const top =
        rect.bottom + menuHeight > window.innerHeight - 8
          ? Math.max(8, rect.top - menuHeight - 6)
          : rect.bottom + 6;
      setMenuPosition({ top, left });
    }

    setMenuOpen((prev) => !prev);
  };

  const handleInsertBlock = (option: InsertOption) => {
    const { node, pos } = hoveredNodeRef.current;

    if (node && pos >= 0) {
      const isEmptyParagraph =
        node.type.name === "paragraph" && node.textContent.trim().length === 0;

      if (isEmptyParagraph) {
        editor
          .chain()
          .focus()
          .setTextSelection(pos + 1)
          .run();
      } else {
        const insertPos = Math.min(
          pos + node.nodeSize,
          editor.state.doc.content.size,
        );
        editor
          .chain()
          .focus()
          .insertContentAt(insertPos, { type: "paragraph" })
          .setTextSelection(insertPos + 1)
          .run();
      }
    }

    option.run(editor);
    setMenuOpen(false);
  };

  return (
    <>
      <DragHandle
        editor={editor}
        onNodeChange={({ node, pos }) => {
          hoveredNodeRef.current = { node, pos };
        }}
        computePositionConfig={{
          placement: "left-start",
        }}
      >
        <div className="mr-1.5 flex items-center gap-0.5 rounded-lg py-0.5 pr-0.5 text-[var(--muted)] transition-opacity">
          <button
            ref={plusBtnRef}
            type="button"
            title="Insert block below"
            aria-label="Insert block below"
            onMouseDown={(e) => e.preventDefault()}
            onClick={handleOpenInsertMenu}
            className="flex h-6 w-6 items-center justify-center rounded-md text-[var(--muted)] transition-colors hover:bg-[var(--hover)] hover:text-[var(--foreground)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
          >
            <Plus className="h-4 w-4" />
          </button>

          <div
            role="button"
            tabIndex={-1}
            title="Drag to reorder block"
            aria-label="Drag to reorder block"
            className="flex h-6 w-5 cursor-grab items-center justify-center rounded-md text-[var(--muted)] transition-colors hover:bg-[var(--hover)] hover:text-[var(--foreground)] active:cursor-grabbing"
          >
            <GripVertical className="h-4 w-4" />
          </div>
        </div>
      </DragHandle>

      {isMounted &&
        menuOpen &&
        createPortal(
          <div
            ref={menuRef}
            role="menu"
            aria-label="Insert block"
            style={{
              position: "fixed",
              top: menuPosition.top,
              left: menuPosition.left,
              width: 200,
              zIndex: 9999,
            }}
            className="max-h-[340px] overflow-y-auto rounded-xl border border-[var(--border)] bg-[var(--surface)] p-1.5 text-[var(--foreground)] shadow-2xl animate-in fade-in-50 zoom-in-95 duration-100"
            onMouseDown={(e) => e.stopPropagation()}
          >
            <div className="px-2.5 pb-1 pt-0.5">
              <span className="text-[10px] font-semibold uppercase tracking-[0.12em] text-[var(--muted)]">
                Insert block
              </span>
            </div>

            {INSERT_OPTIONS.map((option) => {
              const Icon = option.icon;
              return (
                <button
                  key={option.id}
                  type="button"
                  role="menuitem"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => handleInsertBlock(option)}
                  className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left text-xs text-[var(--foreground)] transition-colors hover:bg-[var(--hover)] focus-visible:bg-[var(--hover)] focus-visible:outline-none"
                >
                  <Icon className="h-3.5 w-3.5 shrink-0 text-[var(--muted)]" />
                  <span>{option.label}</span>
                </button>
              );
            })}

            {(onOpenPagePicker || currentNoteId) && (
              <>
                <div className="my-1 border-t border-[var(--border)]" />

                {onOpenPagePicker && (
                  <button
                    type="button"
                    role="menuitem"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => {
                      setMenuOpen(false);
                      onOpenPagePicker();
                    }}
                    className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left text-xs text-[var(--foreground)] transition-colors hover:bg-[var(--hover)] focus-visible:bg-[var(--hover)] focus-visible:outline-none"
                  >
                    <FileText className="h-3.5 w-3.5 shrink-0 text-[var(--muted)]" />
                    <span>Link to page</span>
                  </button>
                )}

                {currentNoteId && (
                  <>
                    <button
                      type="button"
                      role="menuitem"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => {
                        setMenuOpen(false);
                        void onCreateSubpage(currentNoteId, "Untitled Subpage", {
                          openAfterCreate: true,
                          kind: "note",
                        });
                      }}
                      className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left text-xs text-[var(--foreground)] transition-colors hover:bg-[var(--hover)] focus-visible:bg-[var(--hover)] focus-visible:outline-none"
                    >
                      <FilePlus2 className="h-3.5 w-3.5 shrink-0 text-[var(--muted)]" />
                      <span>New subpage</span>
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => {
                        setMenuOpen(false);
                        void onCreateSubpage(
                          currentNoteId,
                          "Untitled Sketchbook",
                          {
                            openAfterCreate: true,
                            kind: "sketchbook",
                          },
                        );
                      }}
                      className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left text-xs text-[var(--foreground)] transition-colors hover:bg-[var(--hover)] focus-visible:bg-[var(--hover)] focus-visible:outline-none"
                    >
                      <PenTool className="h-3.5 w-3.5 shrink-0 text-[var(--accent)]" />
                      <span>New sketchbook subpage</span>
                    </button>
                  </>
                )}
              </>
            )}
          </div>,
          document.body,
        )}
    </>
  );
}
