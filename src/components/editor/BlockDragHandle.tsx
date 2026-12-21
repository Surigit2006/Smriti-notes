"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type RefObject,
} from "react";
import { createPortal } from "react-dom";
import type { Editor } from "@tiptap/react";
import type { Node as ProseMirrorNode } from "@tiptap/pm/model";
import { FilePlus2, FileText, GripVertical, Plus } from "lucide-react";
import { SketchPageIcon } from "@/components/icons/SketchPageIcon";

import { useIsMobile } from "@/hooks/useIsMobile";
import { usePageNavigation } from "./PageNavigationContext";
import {
  BLOCK_INSERT_OPTIONS,
  type BlockInsertOption,
} from "./blockInsertOptions";
import { BlockHandlerMenu } from "./BlockHandlerMenu";
import {
  buildDuplicateBlockTransaction,
  buildMoveBlockTransaction,
  getSelectedTopLevelBlockPos,
} from "./blockActions";

interface BlockDragHandleProps {
  editor: Editor;
  scrollContainerRef: RefObject<HTMLDivElement | null>;
  noteId?: string;
  noteUpdatedAt?: string;
}

const emptySubscribe = () => () => {};
const BLOCK_DRAG_MIME = "application/x-smriti-block";

interface HoveredBlock {
  pos: number;
  node: ProseMirrorNode;
  top: number;
  left: number;
  height: number;
}

function resolveTopLevelBlockAtY(
  editor: Editor,
  clientY: number,
): {
  pos: number;
  node: ProseMirrorNode;
  rect: DOMRect;
  alignTop: number;
  alignHeight: number;
} | null {
  if (editor.isDestroyed) return null;
  const dom = editor.view.dom;
  const children = Array.from(dom.children) as HTMLElement[];
  if (children.length === 0) return null;

  let matchedEl: HTMLElement | null = null;
  for (const child of children) {
    const r = child.getBoundingClientRect();
    if (clientY >= r.top - 6 && clientY <= r.bottom + 6) {
      matchedEl = child;
      break;
    }
  }

  if (!matchedEl) return null;

  try {
    const rawPos = editor.view.posAtDOM(matchedEl, 0);
    const $pos = editor.state.doc.resolve(
      Math.max(0, Math.min(rawPos, editor.state.doc.content.size)),
    );
    const topPos = $pos.depth >= 1 ? $pos.before(1) : rawPos;
    const node = editor.state.doc.nodeAt(topPos);
    if (!node) return null;
    const rect = matchedEl.getBoundingClientRect();

    let alignTop = rect.top;
    let alignHeight = Math.min(28, rect.height);

    if (node.type.name === "pageBlock") {
      const innerBtn =
        (matchedEl.querySelector("[data-page-block-id]") as HTMLElement | null) ??
        (matchedEl.firstElementChild as HTMLElement | null);
      if (innerBtn) {
        const innerRect = innerBtn.getBoundingClientRect();
        alignTop = innerRect.top;
        alignHeight = innerRect.height;
      }
    } else if (typeof window !== "undefined") {
      const cs = window.getComputedStyle(matchedEl);
      const paddingTop = parseFloat(cs.paddingTop) || 0;
      const parsedLineHeight = parseFloat(cs.lineHeight);
      if (Number.isFinite(parsedLineHeight) && parsedLineHeight > 0) {
        alignTop = rect.top + paddingTop;
        alignHeight = Math.min(Math.max(20, parsedLineHeight), rect.height);
      }
    }

    return { pos: topPos, node, rect, alignTop, alignHeight };
  } catch {
    return null;
  }
}

export default function BlockDragHandle({
  editor,
  scrollContainerRef,
  noteId,
  noteUpdatedAt,
}: BlockDragHandleProps) {
  const isMobile = useIsMobile(1024);
  const { currentNoteId, onOpenPagePicker, onCreateSubpage } =
    usePageNavigation();
  const isMounted = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false,
  );

  const [hovered, setHovered] = useState<HoveredBlock | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [menuPosition, setMenuPosition] = useState({ top: 0, left: 0 });
  const [handlerOpen, setHandlerOpen] = useState(false);
  const [handlerPos, setHandlerPos] = useState({ top: 0, left: 0 });
  const [dropIndicator, setDropIndicator] = useState<{
    top: number;
    left: number;
    width: number;
  } | null>(null);

  const gutterRef = useRef<HTMLDivElement>(null);
  const plusBtnRef = useRef<HTMLButtonElement>(null);
  const handleBtnRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const handlerMenuRef = useRef<HTMLDivElement>(null);
  const draggedBlockPosRef = useRef<number | null>(null);
  const dropTargetRef = useRef<{ insertPos: number } | null>(null);

  const updateHoveredAtY = useCallback(
    (clientY: number) => {
      const container = scrollContainerRef.current;
      if (!container || editor.isDestroyed) return;
      const found = resolveTopLevelBlockAtY(editor, clientY);
      if (!found) {
        if (!menuOpen && !handlerOpen) setHovered(null);
        return;
      }

      const containerRect = container.getBoundingClientRect();
      setHovered({
        pos: found.pos,
        node: found.node,
        top: found.alignTop - containerRect.top + container.scrollTop,
        left: Math.max(8, found.rect.left - containerRect.left - 50),
        height: found.alignHeight,
      });
    },
    [editor, handlerOpen, menuOpen, scrollContainerRef],
  );

  // Track mouse movement over the scroll container to show the block gutter cleanly
  useEffect(() => {
    if (isMobile) return;
    const container = scrollContainerRef.current;
    if (!container) return;

    let rafId: number | null = null;
    let lastClientY = 0;

    const handleMouseMove = (e: MouseEvent) => {
      if (menuOpen || handlerOpen) return;
      if (
        gutterRef.current?.contains(e.target as Node) ||
        menuRef.current?.contains(e.target as Node) ||
        handlerMenuRef.current?.contains(e.target as Node)
      ) {
        return;
      }
      lastClientY = e.clientY;
      if (rafId !== null) return;
      rafId = window.requestAnimationFrame(() => {
        rafId = null;
        updateHoveredAtY(lastClientY);
      });
    };

    const handleMouseLeave = () => {
      if (!menuOpen && !handlerOpen) setHovered(null);
    };

    container.addEventListener("mousemove", handleMouseMove);
    container.addEventListener("mouseleave", handleMouseLeave);
    return () => {
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      container.removeEventListener("mousemove", handleMouseMove);
      container.removeEventListener("mouseleave", handleMouseLeave);
    };
  }, [handlerOpen, isMobile, menuOpen, scrollContainerRef, updateHoveredAtY]);

  // Handle top-level block drag-over and drop reordering inside the editor
  useEffect(() => {
    if (isMobile) return;
    const container = scrollContainerRef.current;
    const editorDom = editor.view.dom;
    if (!container || !editorDom) return;

    const handleDragOver = (e: DragEvent) => {
      const hasBlock =
        draggedBlockPosRef.current !== null ||
        Array.from(e.dataTransfer?.types ?? []).includes(BLOCK_DRAG_MIME);
      if (!hasBlock) return;

      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = "move";

      const found = resolveTopLevelBlockAtY(editor, e.clientY);
      if (!found) {
        setDropIndicator(null);
        dropTargetRef.current = null;
        return;
      }

      const containerRect = container.getBoundingClientRect();
      const midY = found.rect.top + found.rect.height / 2;
      const before = e.clientY < midY;
      const insertPos = before
        ? found.pos
        : found.pos + found.node.nodeSize;

      dropTargetRef.current = { insertPos };
      setDropIndicator({
        top:
          (before ? found.rect.top : found.rect.bottom) -
          containerRect.top +
          container.scrollTop,
        left: found.rect.left - containerRect.left,
        width: found.rect.width,
      });
    };

    const handleDrop = (e: DragEvent) => {
      const rawSource =
        draggedBlockPosRef.current ??
        (e.dataTransfer?.getData(BLOCK_DRAG_MIME)
          ? Number(e.dataTransfer.getData(BLOCK_DRAG_MIME))
          : null);
      const target = dropTargetRef.current;

      setDropIndicator(null);
      draggedBlockPosRef.current = null;
      dropTargetRef.current = null;

      if (
        rawSource === null ||
        Number.isNaN(rawSource) ||
        !target ||
        editor.isDestroyed
      ) {
        return;
      }

      e.preventDefault();
      e.stopPropagation();

      const { state, dispatch } = editor.view;
      const sourceNode = state.doc.nodeAt(rawSource);
      if (!sourceNode) return;

      const sourceEnd = rawSource + sourceNode.nodeSize;
      const targetPos = target.insertPos;

      // Dropping onto the same position is a no-op
      if (targetPos >= rawSource && targetPos <= sourceEnd) {
        return;
      }

      const tr = state.tr;
      const slice = state.doc.slice(rawSource, sourceEnd);
      if (targetPos > sourceEnd) {
        tr.insert(targetPos, slice.content);
        tr.delete(rawSource, sourceEnd);
      } else {
        tr.delete(rawSource, sourceEnd);
        tr.insert(targetPos, slice.content);
      }
      dispatch(tr.scrollIntoView());
      editor.view.focus();
    };

    const handleDragEnd = () => {
      draggedBlockPosRef.current = null;
      dropTargetRef.current = null;
      setDropIndicator(null);
    };

    container.addEventListener("dragover", handleDragOver);
    container.addEventListener("drop", handleDrop, true);
    window.addEventListener("dragend", handleDragEnd);

    return () => {
      container.removeEventListener("dragover", handleDragOver);
      container.removeEventListener("drop", handleDrop, true);
      window.removeEventListener("dragend", handleDragEnd);
    };
  }, [editor, isMobile, scrollContainerRef]);

  // Outside click / Escape / scroll closes the + and block handler menus cleanly
  useEffect(() => {
    if (!menuOpen && !handlerOpen) return;

    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (
        menuRef.current?.contains(target) ||
        plusBtnRef.current?.contains(target) ||
        handlerMenuRef.current?.contains(target) ||
        handleBtnRef.current?.contains(target)
      ) {
        return;
      }
      setMenuOpen(false);
      setHandlerOpen(false);
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setMenuOpen(false);
        setHandlerOpen(false);
      }
    };

    const handleScroll = (event: Event) => {
      const target = event.target as Node;
      if (
        menuRef.current?.contains(target) ||
        handlerMenuRef.current?.contains(target)
      ) {
        return;
      }
      setMenuOpen(false);
      setHandlerOpen(false);
    };

    window.addEventListener("pointerdown", handlePointerDown, true);
    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("scroll", handleScroll, true);

    return () => {
      window.removeEventListener("pointerdown", handlePointerDown, true);
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("scroll", handleScroll, true);
    };
  }, [handlerOpen, menuOpen]);

  // Editor keyboard shortcuts for active block (Ctrl/Cmd+D duplicate, Alt+Up/Down move)
  useEffect(() => {
    if (isMobile || editor.isDestroyed) return;
    const dom = editor.view.dom;

    const handleEditorKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && !event.altKey && event.key.toLowerCase() === "d") {
        const blockPos = getSelectedTopLevelBlockPos(editor.state);
        if (blockPos === null) return;
        const dup = buildDuplicateBlockTransaction(editor.state, blockPos);
        if (!dup) return;
        event.preventDefault();
        editor.view.dispatch(dup.tr.scrollIntoView());
        return;
      }

      if (event.altKey && !event.metaKey && !event.ctrlKey && (event.key === "ArrowUp" || event.key === "ArrowDown")) {
        const blockPos = getSelectedTopLevelBlockPos(editor.state);
        if (blockPos === null) return;
        const moved = buildMoveBlockTransaction(
          editor.state,
          blockPos,
          event.key === "ArrowUp" ? "up" : "down",
        );
        if (!moved) return;
        event.preventDefault();
        editor.view.dispatch(moved.tr.scrollIntoView());
      }
    };

    dom.addEventListener("keydown", handleEditorKeyDown);
    return () => dom.removeEventListener("keydown", handleEditorKeyDown);
  }, [editor, isMobile]);

  if (isMobile) return null;

  const handleOpenInsertMenu = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();

    const rect = plusBtnRef.current?.getBoundingClientRect();
    if (rect) {
      const menuWidth = 216;
      const menuHeight = 360;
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

    setHandlerOpen(false);
    setMenuOpen((prev) => !prev);
  };

  const handleToggleHandlerMenu = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();

    const rect = handleBtnRef.current?.getBoundingClientRect();
    if (rect) {
      const menuWidth = 248;
      const menuHeight = 420;
      const left = Math.max(
        8,
        Math.min(rect.left, window.innerWidth - menuWidth - 8),
      );
      const top =
        rect.bottom + menuHeight > window.innerHeight - 8
          ? Math.max(8, rect.top - menuHeight - 6)
          : rect.bottom + 6;
      setHandlerPos({ top, left });
    }

    setMenuOpen(false);
    setHandlerOpen((prev) => !prev);
  };

  const prepareTargetParagraph = () => {
    if (!hovered || editor.isDestroyed) return;
    const currentNode = editor.state.doc.nodeAt(hovered.pos);
    if (!currentNode) return;

    const isEmptyParagraph =
      currentNode.type.name === "paragraph" &&
      currentNode.textContent.trim().length === 0;

    if (isEmptyParagraph) {
      editor
        .chain()
        .focus()
        .setTextSelection(hovered.pos + 1)
        .run();
      return;
    }

    const insertPos = Math.min(
      hovered.pos + currentNode.nodeSize,
      editor.state.doc.content.size,
    );
    editor
      .chain()
      .focus()
      .insertContentAt(insertPos, { type: "paragraph" })
      .setTextSelection(insertPos + 1)
      .run();
  };

  const handleInsertBlock = (option: BlockInsertOption) => {
    prepareTargetParagraph();
    option.apply(editor);
    setMenuOpen(false);
  };

  return (
    <>
      {hovered && (
        <div
          ref={gutterRef}
          style={{
            top: hovered.top + (hovered.height - 24) / 2,
            left: hovered.left,
          }}
          className="absolute z-20 flex items-center gap-0.5 rounded-lg pr-0.5 text-[var(--muted)]"
        >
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
            ref={handleBtnRef}
            role="button"
            tabIndex={0}
            draggable
            title="Drag to reorder or click for block menu"
            aria-label="Block handle: drag to reorder or click to open menu"
            aria-haspopup="menu"
            aria-expanded={handlerOpen}
            data-testid="block-drag-handle"
            onClick={handleToggleHandlerMenu}
            onContextMenu={handleToggleHandlerMenu}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                handleToggleHandlerMenu(
                  e as unknown as React.MouseEvent,
                );
              }
            }}
            onDragStart={(e) => {
              setHandlerOpen(false);
              setMenuOpen(false);
              draggedBlockPosRef.current = hovered.pos;
              e.dataTransfer.effectAllowed = "move";
              e.dataTransfer.setData(BLOCK_DRAG_MIME, String(hovered.pos));
            }}
            className={`flex h-6 w-5 cursor-grab items-center justify-center rounded-md transition-colors active:cursor-grabbing ${
              handlerOpen
                ? "bg-[var(--hover)] text-[var(--foreground)]"
                : "text-[var(--muted)] hover:bg-[var(--hover)] hover:text-[var(--foreground)]"
            }`}
          >
            <GripVertical className="h-4 w-4" />
          </div>
        </div>
      )}

      {dropIndicator && (
        <div
          style={{
            top: dropIndicator.top,
            left: dropIndicator.left,
            width: dropIndicator.width,
          }}
          className="pointer-events-none absolute z-30 h-0.5 rounded-full bg-[var(--accent)]"
        />
      )}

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
              width: 216,
              zIndex: 9999,
            }}
            className="ds-popover ds-popover-enter max-h-[360px] overflow-y-auto p-1.5 text-[var(--foreground)]"
            onMouseDown={(e) => e.stopPropagation()}
          >
            <div className="px-2.5 pb-1 pt-0.5">
              <span className="ds-eyebrow">Insert block</span>
            </div>

            {BLOCK_INSERT_OPTIONS.map((option) => {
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
                      prepareTargetParagraph();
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
                        void onCreateSubpage(currentNoteId, "", {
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
                          "",
                          {
                            openAfterCreate: true,
                            kind: "sketchbook",
                          },
                        );
                      }}
                      className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left text-xs text-[var(--accent)] transition-colors hover:bg-[var(--hover)] focus-visible:bg-[var(--hover)] focus-visible:outline-none"
                    >
                      <SketchPageIcon size={14} className="shrink-0" />
                      <span>New sketch page</span>
                    </button>
                  </>
                )}
              </>
            )}
          </div>,
          document.body,
        )}

      {isMounted && handlerOpen && hovered && (
        <BlockHandlerMenu
          editor={editor}
          blockPos={hovered.pos}
          anchor={handlerPos}
          menuRef={handlerMenuRef}
          noteId={noteId}
          noteUpdatedAt={noteUpdatedAt}
          onClose={() => {
            setHandlerOpen(false);
            setHovered(null);
          }}
        />
      )}
    </>
  );
}
