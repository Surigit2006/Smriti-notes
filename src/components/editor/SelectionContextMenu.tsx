"use client";

import React, {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import type { Editor } from "@tiptap/react";
import { DOMSerializer } from "@tiptap/pm/model";
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  CaseSensitive,
  Check,
  ChevronRight,
  Code,
  Copy,
  FileInput,
  FilePlus2,
  FileText,
  Folder,
  Hash,
  Highlighter,
  Keyboard,
  Link2,
  MessageSquarePlus,
  MoreHorizontal,
  RemoveFormatting,
  Scissors,
  Search,
  Sigma,
  SlidersHorizontal,
  SmilePlus,
  Strikethrough,
  Subscript as SubscriptIcon,
  Superscript as SuperscriptIcon,
  Trash2,
  Underline,
  Unlink,
} from "lucide-react";

import { useOptionalSmritiSettings } from "@/settings/SettingsProvider";
import { useOptionalCollab } from "@/components/collab/CollabContext";
import { UnifiedEmojiPicker } from "@/components/emoji/UnifiedEmojiPicker";
import { htmlToMarkdown } from "@/lib/editor/markdownConversion";
import {
  deriveTitleFromNoteContent,
  truncateCleanTitle,
} from "@/lib/noteNaming";
import { StudioSelectionMenu } from "./StudioSelectionMenu";
import { RadialSelectionMenu } from "./RadialSelectionMenu";
import { CommandSelectionMenu } from "./CommandSelectionMenu";
import { usePageNavigation } from "./PageNavigationContext";
import {
  BLOCK_INSERT_OPTIONS,
  type BlockInsertOption,
} from "./blockInsertOptions";
import {
  BLOCK_BG_COLORS,
  BLOCK_TEXT_COLORS,
  CONVERTIBLE_BLOCK_TYPES,
  TURN_INTO_OPTION_IDS,
  applyTurnIntoOption,
  buildDuplicateBlockTransaction,
  buildTransformTextTransaction,
  dispatchIsolatedUndoableTransform,
  getBlockTurnIntoId,
  getBlockTypeLabel,
  getSelectedTopLevelBlockPos,
  getTopLevelBlockInfo,
} from "./blockActions";

const MENU_WIDTH = 248;
const TURN_INTO_WIDTH = 224;
const PAGE_IN_WIDTH = 264;

interface SelectionContextMenuProps {
  editor: Editor;
  anchor: { x: number; y: number };
  onClose: () => void;
  onOpenFullContextMenu?: (pos: { x: number; y: number }) => void;
  onOpenPagePicker?: () => void;
}

type ExpandedPanel = "color" | "link" | "more" | "emoji" | null;

export function SelectionContextMenu(props: SelectionContextMenuProps) {
  const style =
    useOptionalSmritiSettings()?.settings.selectionMenuStyle ?? "notion";
  if (style === "studio") {
    return <StudioSelectionMenu {...props} />;
  }
  if (style === "radial") {
    return <RadialSelectionMenu {...props} />;
  }
  if (style === "command") {
    return <CommandSelectionMenu {...props} />;
  }
  return <NotionSelectionContextMenu {...props} />;
}

function NotionSelectionContextMenu({
  editor,
  anchor,
  onClose,
  onOpenFullContextMenu,
  onOpenPagePicker,
}: SelectionContextMenuProps) {
  const collab = useOptionalCollab();
  const pageNav = usePageNavigation();

  const menuRef = useRef<HTMLDivElement>(null);
  const linkInputRef = useRef<HTMLInputElement>(null);
  const pageInInputRef = useRef<HTMLInputElement>(null);
  const savedRangeRef = useRef<{ from: number; to: number } | null>(null);

  const [turnIntoOpen, setTurnIntoOpen] = useState(false);
  const [pageInOpen, setPageInOpen] = useState(false);
  const [pageInStandalone, setPageInStandalone] = useState(false);
  const [pageInQuery, setPageInQuery] = useState("");
  const [activeFolderFilter, setActiveFolderFilter] = useState<string | null>(
    null,
  );
  const [sentToName, setSentToName] = useState<string | null>(null);
  const [expandedPanel, setExpandedPanel] = useState<ExpandedPanel>(null);
  const [linkUrl, setLinkUrl] = useState("");
  const [copiedState, setCopiedState] = useState<"none" | "text" | "md">("none");
  const [, setRenderTick] = useState(0);

  // Keep active formatting states synced with ProseMirror
  useEffect(() => {
    const sync = () => setRenderTick((t) => t + 1);
    editor.on("selectionUpdate", sync);
    editor.on("transaction", sync);
    return () => {
      editor.off("selectionUpdate", sync);
      editor.off("transaction", sync);
    };
  }, [editor]);

  // Clamp primary menu inside viewport cleanly
  useLayoutEffect(() => {
    const el = menuRef.current;
    if (!el || typeof window === "undefined") return;
    const rect = el.getBoundingClientRect();
    const pad = 10;

    let top = anchor.y + 8;
    if (top + rect.height > window.innerHeight - pad) {
      top = anchor.y - rect.height - 12;
    }
    top = Math.max(pad, Math.min(top, window.innerHeight - rect.height - pad));

    const left = Math.max(
      pad,
      Math.min(anchor.x, window.innerWidth - MENU_WIDTH - pad),
    );

    el.style.left = `${left}px`;
    el.style.top = `${top}px`;
  }, [anchor.x, anchor.y, expandedPanel]);

  useEffect(() => {
    if (copiedState === "none") return;
    const timer = window.setTimeout(() => setCopiedState("none"), 1300);
    return () => window.clearTimeout(timer);
  }, [copiedState]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onClose();
      }
    };

    const handlePointerDown = (e: PointerEvent) => {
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

    const handleScroll = (e: Event) => {
      if (menuRef.current?.contains(e.target as Node)) return;
      onClose();
    };

    const rafId = window.requestAnimationFrame(() => {
      window.addEventListener("keydown", handleKeyDown);
      window.addEventListener("pointerdown", handlePointerDown, true);
      window.addEventListener("scroll", handleScroll, true);
    });

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("pointerdown", handlePointerDown, true);
      window.removeEventListener("scroll", handleScroll, true);
    };
  }, [onClose]);

  const turnIntoOptions = useMemo(
    () => BLOCK_INSERT_OPTIONS.filter((opt) => TURN_INTO_OPTION_IDS.has(opt.id)),
    [],
  );

  const pageInTargets = useMemo(() => {
    const q = pageInQuery.trim().toLowerCase();
    return (pageNav.notes ?? [])
      .filter((n) => !n.isTrashed && n.id !== pageNav.currentNoteId)
      .filter((n) =>
        activeFolderFilter ? n.folderId === activeFolderFilter : true,
      )
      .filter((n) => {
        if (!q) return true;
        return (n.title || "Untitled").toLowerCase().includes(q);
      })
      .slice(0, 18);
  }, [activeFolderFilter, pageInQuery, pageNav.currentNoteId, pageNav.notes]);

  const availableCollections = useMemo(
    () => (pageNav.folders ?? []).filter((f) => !f.isTrashed),
    [pageNav.folders],
  );

  if (typeof document === "undefined") return null;

  const isEditable = editor.isEditable;
  const { from, to, empty } = editor.state.selection;
  const selectedText = empty ? "" : editor.state.doc.textBetween(from, to, "\n");
  const topBlockPos = getSelectedTopLevelBlockPos(editor.state);
  const blockInfo =
    topBlockPos !== null
      ? getTopLevelBlockInfo(editor.state.doc, topBlockPos)
      : null;

  const blockLabel = blockInfo
    ? getBlockTypeLabel(blockInfo.node) === "Text"
      ? "Normal text"
      : getBlockTypeLabel(blockInfo.node)
    : "Normal text";
  const currentOptionId = blockInfo ? getBlockTurnIntoId(blockInfo.node) : null;
  const currentTurnOption =
    turnIntoOptions.find((opt) => opt.id === currentOptionId) ??
    turnIntoOptions[0];
  const BlockIcon = currentTurnOption?.icon;
  const canConvert =
    isEditable &&
    (blockInfo ? CONVERTIBLE_BLOCK_TYPES.has(blockInfo.node.type.name) : true);

  const activeTextColor =
    (editor.getAttributes("textStyle").color as string | undefined) ?? "";
  const activeHighlight =
    (editor.getAttributes("highlight").color as string | undefined) ?? "";
  const activeHref =
    (editor.getAttributes("link").href as string | undefined) ?? "";

  const winWidth = typeof window !== "undefined" ? window.innerWidth : 1280;
  const requiredRightWidth =
    MENU_WIDTH +
    (turnIntoOpen ? TURN_INTO_WIDTH + 6 : 0) +
    (pageInOpen ? PAGE_IN_WIDTH + 6 : 0);
  const flipSubmenuLeft = anchor.x + requiredRightWidth > winWidth - 10;

  const gridBtn = (active = false) =>
    `flex h-8 w-full items-center justify-center rounded-[var(--radius-sm)] text-[13px] transition-colors ${
      active
        ? "bg-[var(--accent-soft)] text-[var(--accent)] ring-1 ring-[var(--accent)]/40"
        : "text-[var(--foreground)] hover:bg-[var(--hover)]"
    }`;

  const menuRowCls =
    "flex w-full items-center justify-between gap-2 rounded-[var(--radius-sm)] px-2.5 py-1.5 text-left text-[12.5px] text-[var(--foreground)] transition-colors hover:bg-[var(--hover)]";

  const handleToggleLinkPanel = () => {
    if (expandedPanel === "link") {
      setExpandedPanel(null);
      return;
    }
    savedRangeRef.current = { from, to };
    setLinkUrl(activeHref);
    setTurnIntoOpen(false);
    setPageInOpen(false);
    setExpandedPanel("link");
    window.setTimeout(() => linkInputRef.current?.focus(), 0);
  };

  const handleApplyLink = (e?: React.FormEvent) => {
    e?.preventDefault();
    const targetRange = savedRangeRef.current ?? { from, to };
    const trimmed = linkUrl.trim();
    const chain = editor.chain().focus().setTextSelection(targetRange);
    if (!trimmed) {
      chain.unsetLink().run();
    } else {
      const normalized = /^https?:\/\//i.test(trimmed)
        ? trimmed
        : `https://${trimmed}`;
      chain.setLink({ href: normalized }).run();
    }
    setExpandedPanel(null);
  };

  const handleCopy = async () => {
    if (!selectedText) return;
    try {
      await navigator.clipboard?.writeText(selectedText);
      setCopiedState("text");
    } catch {
      // Ignore clipboard permission errors
    }
  };

  const handleCopyMarkdown = async () => {
    const snippet = selectedText.trim() || blockInfo?.node.textContent || "";
    if (!snippet) return;
    const md = htmlToMarkdown(`<p>${snippet}</p>`).trim() || snippet;
    try {
      await navigator.clipboard?.writeText(md);
      setCopiedState("md");
    } catch {
      // Ignore clipboard permission errors
    }
  };

  const handleCut = async () => {
    if (!selectedText) return;
    try {
      await navigator.clipboard?.writeText(selectedText);
    } catch {
      // Ignore clipboard errors
    }
    editor.chain().focus().deleteSelection().run();
    onClose();
  };

  const handleDuplicateBlock = () => {
    if (topBlockPos === null) return;
    const result = buildDuplicateBlockTransaction(editor.state, topBlockPos);
    if (!result) return;
    editor.view.dispatch(result.tr.scrollIntoView());
    editor.view.focus();
    onClose();
  };

  const handleCaseTransform = (mode: "upper" | "lower" | "title") => {
    const tr = buildTransformTextTransaction(editor.state, mode);
    if (!tr) return;
    editor.view.dispatch(tr);
    editor.view.focus();
  };

  const handleTurnInto = (option: BlockInsertOption) => {
    if (topBlockPos !== null) {
      applyTurnIntoOption(editor, topBlockPos, option);
    } else {
      option.apply(editor);
    }
    setTurnIntoOpen(false);
    setPageInOpen(false);
    onClose();
  };

  const serializeRangeToHtml = (rangeFrom: number, rangeTo: number): string => {
    const serializer = DOMSerializer.fromSchema(editor.state.schema);
    const slice = editor.state.doc.slice(rangeFrom, rangeTo);
    const wrapper = document.createElement("div");
    wrapper.appendChild(serializer.serializeFragment(slice.content));
    const html = wrapper.innerHTML.trim();
    if (html) return html;
    const raw = editor.state.doc.textBetween(rangeFrom, rangeTo, "\n").trim();
    if (!raw) return "";
    return raw
      .split(/\n+/)
      .filter(Boolean)
      .map(
        (line) =>
          `<p>${line
            .replaceAll("&", "&amp;")
            .replaceAll("<", "&lt;")
            .replaceAll(">", "&gt;")}</p>`,
      )
      .join("");
  };

  const handleConvertSelectionToPage = async (
    mode: "subpage" | "primary",
  ) => {
    if (!isEditable || !pageNav.currentNoteId) return;
    const pageBlockType = editor.state.schema.nodes.pageBlock;
    if (!pageBlockType) return;

    const useWholeBlock =
      empty && blockInfo
        ? true
        : blockInfo !== null &&
          from <= blockInfo.pos + 1 &&
          to >= blockInfo.endPos - 1;

    const sourceFrom = useWholeBlock && blockInfo ? blockInfo.pos : from;
    const sourceTo = useWholeBlock && blockInfo ? blockInfo.endPos : to;
    if (sourceFrom >= sourceTo) return;

    const initialContent = serializeRangeToHtml(sourceFrom, sourceTo);
    const rawSource =
      editor.state.doc.textBetween(sourceFrom, sourceTo, "\n").trim() ||
      selectedText.trim() ||
      blockInfo?.node.textContent?.trim() ||
      "";
    const subTitle =
      deriveTitleFromNoteContent(initialContent) ||
      truncateCleanTitle(rawSource, 48, 5) ||
      (mode === "primary" ? "Primary Page" : "Subpage");

    const newPageId = crypto.randomUUID();

    // Replace selection/block with the pageBlock in ONE atomic transaction so Ctrl+Z / Ctrl+Shift+Z works cleanly.
    const tr = editor.state.tr.replaceRangeWith(
      sourceFrom,
      sourceTo,
      pageBlockType.create({
        pageId: newPageId,
        title: subTitle,
        linkMode: mode === "primary" ? "linked" : "owned",
      }),
    );
    dispatchIsolatedUndoableTransform(editor, tr);
    editor.view.focus();
    onClose();

    if (mode === "primary" && pageNav.onCreatePrimaryPage) {
      await pageNav.onCreatePrimaryPage(subTitle, {
        id: newPageId,
        openAfterCreate: false,
        kind: "note",
        initialContent,
      });
    } else if (pageNav.onCreateSubpage) {
      await pageNav.onCreateSubpage(pageNav.currentNoteId, subTitle, {
        id: newPageId,
        openAfterCreate: false,
        kind: "note",
        initialContent,
        skipInsertBlock: true,
      } as Parameters<typeof pageNav.onCreateSubpage>[2]);
    }
  };

  const handleComment = () => {
    if (!collab?.canCommentDoc) return;
    const quoteText = selectedText.trim().slice(0, 120);
    const threadId = crypto.randomUUID();
    editor.chain().focus().setCommentAnchor(threadId).run();
    collab.openThreadComposer("TEXT_RANGE", {
      quoteText,
      threadId,
      surface: "page",
    });
    onClose();
  };

  const handleOpenPageIn = (standalone: boolean) => {
    savedRangeRef.current = { from, to };
    setExpandedPanel(null);
    setPageInStandalone(standalone);
    setTurnIntoOpen(!standalone);
    setPageInOpen(true);
    window.setTimeout(() => pageInInputRef.current?.focus(), 0);
  };

  const handleSendToTargetPage = async (targetNoteId: string, targetTitle: string) => {
    const snippet = selectedText.trim() || blockInfo?.node.textContent?.trim() || "";
    if (snippet && pageNav.onSendSelectionToPage) {
      await pageNav.onSendSelectionToPage(targetNoteId, snippet);
      setSentToName(targetTitle || "Untitled");
      window.setTimeout(() => {
        setSentToName(null);
        onClose();
      }, 650);
      return;
    }
    pageNav.onOpenNoteById(targetNoteId);
    onClose();
  };

  const turnIntoSideCls = flipSubmenuLeft
    ? "right-[calc(100%+6px)]"
    : "left-[calc(100%+6px)]";

  const pageInOffsetLeft = turnIntoOpen && !pageInStandalone
    ? MENU_WIDTH + TURN_INTO_WIDTH + 12
    : MENU_WIDTH + 6;

  return createPortal(
    <div
      ref={menuRef}
      data-testid="selection-context-menu-root"
      style={{
        position: "fixed",
        left: anchor.x,
        top: anchor.y + 8,
        width: MENU_WIDTH,
        zIndex: 10050,
      }}
      onMouseDown={(e) => {
        const target = e.target as HTMLElement;
        if (!target.closest("input")) {
          e.preventDefault();
        }
        e.stopPropagation();
      }}
      onContextMenu={(e) => e.preventDefault()}
    >
      {/* Card 1: Primary Selection Menu */}
      <div
        role="menu"
        aria-label="Selection context menu"
        data-testid="selection-context-menu"
        data-menu-style="notion"
        className="ds-popover ds-popover-enter relative overflow-hidden p-1.5 text-[var(--foreground)]"
      >
        {/* Block Lens Header Row ("T Normal text >") */}
        {canConvert && (
          <>
            <button
              type="button"
              role="menuitem"
              data-testid="selection-turn-into-trigger"
              aria-haspopup="menu"
              aria-expanded={turnIntoOpen}
              onMouseEnter={() => {
                setExpandedPanel(null);
                setPageInOpen(false);
                setTurnIntoOpen(true);
              }}
              onClick={() => {
                setExpandedPanel(null);
                setPageInOpen(false);
                setTurnIntoOpen(true);
              }}
              className="flex w-full items-center justify-between gap-2 rounded-[var(--radius-sm)] px-2.5 py-1.5 text-left text-[13px] font-medium transition-colors hover:bg-[var(--hover)]"
            >
              <span className="flex min-w-0 items-center gap-2">
                {BlockIcon && (
                  <BlockIcon className="h-3.5 w-3.5 shrink-0 text-[var(--muted)]" />
                )}
                <span className="truncate">{blockLabel}</span>
              </span>
              <ChevronRight className="h-3.5 w-3.5 shrink-0 text-[var(--muted)]" />
            </button>
            <div className="my-1 h-px bg-[var(--border-subtle)]" />
          </>
        )}

        {/* Row 1 & Row 2: 5x2 Formatting Grid (A, B, I, U, Tx / Link, S, </>, √x, •••) */}
        <div
          className="grid grid-cols-5 gap-0.5 px-0.5 py-0.5"
          onMouseEnter={() => {
            if (!pageInOpen) setTurnIntoOpen(false);
          }}
        >
          <button
            type="button"
            title="Text & highlight color"
            aria-label="Text & highlight color"
            aria-expanded={expandedPanel === "color"}
            onClick={() => {
              savedRangeRef.current = { from, to };
              setTurnIntoOpen(false);
              setPageInOpen(false);
              setExpandedPanel((prev) => (prev === "color" ? null : "color"));
            }}
            className={gridBtn(
              expandedPanel === "color" ||
                Boolean(activeTextColor || activeHighlight),
            )}
          >
            <span
              className="inline-flex h-5 w-5 items-center justify-center rounded border border-[var(--border)] text-[11px] font-semibold"
              style={{
                color: activeTextColor || "var(--foreground)",
                backgroundColor: activeHighlight || "transparent",
              }}
            >
              A
            </span>
          </button>

          <button
            type="button"
            title="Bold (Ctrl+B)"
            aria-label="Bold"
            onClick={() => editor.chain().focus().toggleBold().run()}
            className={gridBtn(editor.isActive("bold"))}
          >
            <span className="font-bold">B</span>
          </button>

          <button
            type="button"
            title="Italic (Ctrl+I)"
            aria-label="Italic"
            onClick={() => editor.chain().focus().toggleItalic().run()}
            className={gridBtn(editor.isActive("italic"))}
          >
            <span className="font-serif italic">I</span>
          </button>

          <button
            type="button"
            title="Underline (Ctrl+U)"
            aria-label="Underline"
            onClick={() => editor.chain().focus().toggleUnderline().run()}
            className={gridBtn(editor.isActive("underline"))}
          >
            <Underline className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            title="Clear formatting"
            aria-label="Clear formatting"
            onClick={() => editor.chain().focus().unsetAllMarks().run()}
            className={gridBtn(false)}
          >
            <RemoveFormatting className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            title="Link (Ctrl+K)"
            aria-label="Link"
            aria-expanded={expandedPanel === "link"}
            onClick={handleToggleLinkPanel}
            className={gridBtn(
              expandedPanel === "link" || editor.isActive("link"),
            )}
          >
            <Link2 className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            title="Strikethrough"
            aria-label="Strikethrough"
            onClick={() => editor.chain().focus().toggleStrike().run()}
            className={gridBtn(editor.isActive("strike"))}
          >
            <Strikethrough className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            title="Inline code"
            aria-label="Inline code"
            onClick={() => editor.chain().focus().toggleCode().run()}
            className={gridBtn(editor.isActive("code"))}
          >
            <Code className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            title="Convert to inline equation ($...$)"
            aria-label="Inline equation"
            onClick={() => {
              const latex = selectedText.trim() || "E = mc^2";
              editor.chain().focus().deleteSelection().insertInlineMath(latex).run();
              onClose();
            }}
            className={gridBtn(false)}
          >
            <Sigma className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            title="More formatting & clipboard"
            aria-label="More formatting options"
            aria-expanded={expandedPanel === "more"}
            onClick={() => {
              setTurnIntoOpen(false);
              setPageInOpen(false);
              setExpandedPanel((prev) => (prev === "more" ? null : "more"));
            }}
            className={gridBtn(expandedPanel === "more")}
          >
            <MoreHorizontal className="h-3.5 w-3.5" />
          </button>
        </div>

        {/* Inline Link Drawer */}
        {expandedPanel === "link" && (
          <form
            onSubmit={handleApplyLink}
            className="my-1 flex items-center gap-1 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--surface-subtle)] p-1.5"
          >
            <input
              ref={linkInputRef}
              type="url"
              value={linkUrl}
              onChange={(e) => setLinkUrl(e.target.value)}
              placeholder="Paste link URL..."
              className="min-w-0 flex-1 rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--surface)] px-2 py-1 text-xs text-[var(--foreground)] outline-none focus:border-[var(--accent)]"
            />
            <button
              type="submit"
              title="Apply link"
              className="rounded-[var(--radius-sm)] bg-[var(--accent)] px-2 py-1 text-[11px] font-medium text-white hover:opacity-90"
            >
              Set
            </button>
            {activeHref && (
              <button
                type="button"
                title="Remove link"
                onClick={() => {
                  const targetRange = savedRangeRef.current ?? { from, to };
                  editor
                    .chain()
                    .focus()
                    .setTextSelection(targetRange)
                    .unsetLink()
                    .run();
                  setExpandedPanel(null);
                }}
                className="rounded-[var(--radius-sm)] p-1 text-[var(--muted)] hover:bg-[var(--hover)] hover:text-[var(--danger)]"
              >
                <Unlink className="h-3.5 w-3.5" />
              </button>
            )}
          </form>
        )}

        {/* Inline Extra Controls Drawer */}
        {expandedPanel === "more" && (
          <div className="my-1 space-y-1 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--surface-subtle)] p-1">
            <div className="grid grid-cols-5 gap-0.5">
              <button
                type="button"
                title="Superscript"
                onClick={() => editor.chain().focus().toggleSuperscript().run()}
                className={gridBtn(editor.isActive("superscript"))}
              >
                <SuperscriptIcon className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                title="Subscript"
                onClick={() => editor.chain().focus().toggleSubscript().run()}
                className={gridBtn(editor.isActive("subscript"))}
              >
                <SubscriptIcon className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                title="Keyboard shortcut (<kbd>)"
                onClick={() => editor.chain().focus().toggleKbd().run()}
                className={gridBtn(editor.isActive("kbd"))}
              >
                <Keyboard className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                title="Turn into #tag"
                onClick={() => {
                  const clean =
                    selectedText
                      .trim()
                      .replace(/^#/, "")
                      .replace(/\s+/g, "-")
                      .slice(0, 32) || "tag";
                  editor.chain().focus().deleteSelection().insertTagPill(clean).run();
                  onClose();
                }}
                className={gridBtn(false)}
              >
                <Hash className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                title="Delete selection"
                onClick={() => {
                  editor.chain().focus().deleteSelection().run();
                  onClose();
                }}
                className="flex h-8 w-full items-center justify-center rounded-[var(--radius-sm)] text-[var(--muted)] transition-colors hover:bg-[var(--danger-soft)] hover:text-[var(--danger)]"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
            <div className="grid grid-cols-5 gap-0.5 border-t border-[var(--border-subtle)] pt-1">
              <button
                type="button"
                title="Align left"
                onClick={() => editor.chain().focus().setTextAlign("left").run()}
                className={gridBtn(editor.isActive({ textAlign: "left" }))}
              >
                <AlignLeft className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                title="Align center"
                onClick={() =>
                  editor.chain().focus().setTextAlign("center").run()
                }
                className={gridBtn(editor.isActive({ textAlign: "center" }))}
              >
                <AlignCenter className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                title="Align right"
                onClick={() => editor.chain().focus().setTextAlign("right").run()}
                className={gridBtn(editor.isActive({ textAlign: "right" }))}
              >
                <AlignRight className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                title="Copy text"
                onClick={() => void handleCopy()}
                className={gridBtn(copiedState === "text")}
              >
                {copiedState === "text" ? (
                  <Check className="h-3.5 w-3.5 text-[var(--success)]" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
              </button>
              <button
                type="button"
                title="Cut selection"
                onClick={() => void handleCut()}
                className={gridBtn(false)}
              >
                <Scissors className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        )}

        {/* Inline Emoji Picker Drawer */}
        {expandedPanel === "emoji" && (
          <div className="my-1 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--surface-subtle)] p-1.5">
            <UnifiedEmojiPicker
              maxHeightClass="h-40"
              onSelect={(emoji) => {
                const targetRange = savedRangeRef.current ?? { from, to };
                editor
                  .chain()
                  .focus()
                  .setTextSelection(targetRange.to)
                  .insertContent(` ${emoji}`)
                  .run();
                setExpandedPanel(null);
              }}
            />
          </div>
        )}

        <div className="my-1 h-px bg-[var(--border-subtle)]" />

        {/* Row 3: Comment | Emoji | Link to page (matches sample Comment bar) */}
        <div
          className="flex items-center justify-between gap-1 px-0.5 py-0.5"
          onMouseEnter={() => {
            if (!pageInOpen) setTurnIntoOpen(false);
          }}
        >
          <button
            type="button"
            role="menuitem"
            data-testid={collab?.canCommentDoc ? "selection-comment-btn" : undefined}
            disabled={!collab?.canCommentDoc}
            title={
              collab?.canCommentDoc
                ? "Comment on selected text"
                : "Share page to enable inline comments"
            }
            onClick={handleComment}
            className="flex flex-1 items-center gap-2 rounded-[var(--radius-sm)] px-2 py-1.5 text-left text-[13px] font-medium transition-colors hover:bg-[var(--hover)] disabled:cursor-not-allowed disabled:opacity-45"
          >
            <MessageSquarePlus className="h-3.5 w-3.5 shrink-0 text-[var(--muted)]" />
            <span>Comment</span>
          </button>

          <button
            type="button"
            data-testid="selection-emoji-btn"
            title="Insert emoji"
            aria-label="Insert emoji"
            onClick={() => {
              savedRangeRef.current = { from, to };
              setTurnIntoOpen(false);
              setPageInOpen(false);
              setExpandedPanel((prev) => (prev === "emoji" ? null : "emoji"));
            }}
            className={`inline-flex h-7 w-7 items-center justify-center rounded-[var(--radius-sm)] transition-colors hover:bg-[var(--hover)] ${
              expandedPanel === "emoji"
                ? "bg-[var(--accent-soft)] text-[var(--accent)]"
                : "text-[var(--muted)] hover:text-[var(--foreground)]"
            }`}
          >
            <SmilePlus className="h-3.5 w-3.5" />
          </button>

          {onOpenPagePicker && (
            <button
              type="button"
              title="Link to page ([[)"
              aria-label="Link to page"
              onClick={() => {
                onClose();
                onOpenPagePicker();
              }}
              className="inline-flex h-7 w-7 items-center justify-center rounded-[var(--radius-sm)] text-[var(--muted)] transition-colors hover:bg-[var(--hover)] hover:text-[var(--foreground)]"
            >
              <FilePlus2 className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        <div className="my-1 h-px bg-[var(--border-subtle)]" />

        {/* Lower Actions & Transforms Section (real Smriti capabilities) */}
        <div
          className="px-2.5 pb-1 pt-0.5"
          onMouseEnter={() => {
            if (!pageInOpen) setTurnIntoOpen(false);
          }}
        >
          <div className="flex items-center justify-between">
            <span className="ds-eyebrow">Actions</span>
            <SlidersHorizontal className="h-3 w-3 text-[var(--muted)]" />
          </div>
        </div>

        <div className="max-h-[168px] space-y-0.5 overflow-y-auto pr-0.5">
          <button
            type="button"
            role="menuitem"
            data-testid="selection-page-in-trigger"
            onMouseEnter={() => handleOpenPageIn(true)}
            onClick={() => handleOpenPageIn(true)}
            className={menuRowCls}
          >
            <span className="flex items-center gap-2">
              <FileInput className="h-3.5 w-3.5 text-[var(--muted)]" />
              <span>Page in</span>
            </span>
            <ChevronRight className="h-3.5 w-3.5 text-[var(--muted)]" />
          </button>

          {isEditable && pageNav.currentNoteId && (
            <>
              <button
                type="button"
                role="menuitem"
                data-testid="selection-make-subpage-btn"
                onClick={() => void handleConvertSelectionToPage("subpage")}
                className={menuRowCls}
              >
                <span className="flex items-center gap-2">
                  <FilePlus2 className="h-3.5 w-3.5 text-[var(--muted)]" />
                  <span>Turn into subpage</span>
                </span>
              </button>

              {pageNav.onCreatePrimaryPage && (
                <button
                  type="button"
                  role="menuitem"
                  data-testid="selection-make-primary-btn"
                  onClick={() => void handleConvertSelectionToPage("primary")}
                  className={menuRowCls}
                >
                  <span className="flex items-center gap-2">
                    <FileText className="h-3.5 w-3.5 text-[var(--muted)]" />
                    <span>Turn into primary page</span>
                  </span>
                </button>
              )}
            </>
          )}

          <button
            type="button"
            role="menuitem"
            onClick={() =>
              editor
                .chain()
                .focus()
                .toggleHighlight({ color: "rgba(250, 204, 21, 0.38)" })
                .run()
            }
            className={menuRowCls}
          >
            <span className="flex items-center gap-2">
              <Highlighter className="h-3.5 w-3.5 text-[var(--muted)]" />
              <span>Highlight</span>
            </span>
          </button>

          <button
            type="button"
            role="menuitem"
            onClick={() => handleCaseTransform("upper")}
            className={menuRowCls}
          >
            <span className="flex items-center gap-2">
              <CaseSensitive className="h-3.5 w-3.5 text-[var(--muted)]" />
              <span>UPPERCASE</span>
            </span>
          </button>

          <button
            type="button"
            role="menuitem"
            onClick={() => handleCaseTransform("lower")}
            className={menuRowCls}
          >
            <span className="flex items-center gap-2">
              <CaseSensitive className="h-3.5 w-3.5 text-[var(--muted)]" />
              <span>lowercase</span>
            </span>
          </button>

          <button
            type="button"
            role="menuitem"
            onClick={() => handleCaseTransform("title")}
            className={menuRowCls}
          >
            <span className="flex items-center gap-2">
              <CaseSensitive className="h-3.5 w-3.5 text-[var(--muted)]" />
              <span>Title Case</span>
            </span>
          </button>

          <button
            type="button"
            role="menuitem"
            onClick={() => void handleCopyMarkdown()}
            className={menuRowCls}
          >
            <span className="flex items-center gap-2">
              {copiedState === "md" ? (
                <Check className="h-3.5 w-3.5 text-[var(--success)]" />
              ) : (
                <Copy className="h-3.5 w-3.5 text-[var(--muted)]" />
              )}
              <span>
                {copiedState === "md" ? "Copied Markdown" : "Copy as Markdown"}
              </span>
            </span>
          </button>

          <button
            type="button"
            role="menuitem"
            onClick={handleDuplicateBlock}
            className={menuRowCls}
          >
            <span className="flex items-center gap-2">
              <Copy className="h-3.5 w-3.5 text-[var(--muted)]" />
              <span>Duplicate block</span>
            </span>
          </button>
        </div>

        {onOpenFullContextMenu && (
          <>
            <div className="my-1 h-px bg-[var(--border-subtle)]" />
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                onClose();
                onOpenFullContextMenu(anchor);
              }}
              className="flex w-full items-center gap-2 rounded-[var(--radius-sm)] px-2.5 py-1.5 text-left text-[12.5px] font-medium text-[var(--muted-strong)] transition-colors hover:bg-[var(--hover)] hover:text-[var(--foreground)]"
            >
              <MoreHorizontal className="h-3.5 w-3.5 text-[var(--muted)]" />
              <span>Page &amp; table actions</span>
            </button>
          </>
        )}
      </div>

      {/* Color Drawer */}
      {expandedPanel === "color" && (
        <div
          role="menu"
          aria-label="Color options"
          data-testid="selection-color-drawer"
          style={{ width: TURN_INTO_WIDTH }}
          className={`ds-popover ds-popover-enter absolute top-8 p-2 text-[var(--foreground)] ${turnIntoSideCls}`}
        >
          <div className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-[var(--muted)]">
            Text color
          </div>
          <div className="mb-2 grid grid-cols-5 gap-1">
            {BLOCK_TEXT_COLORS.map((c) => (
              <button
                key={c.name}
                type="button"
                title={`${c.name} text`}
                aria-label={`${c.name} text color`}
                onClick={() => {
                  const targetRange = savedRangeRef.current ?? { from, to };
                  const chain = editor.chain().focus().setTextSelection(targetRange);
                  if (!c.value) chain.unsetColor().run();
                  else chain.setColor(c.value).run();
                }}
                className="flex h-7 items-center justify-center rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--surface-subtle)] text-xs font-semibold transition-transform hover:scale-105"
                style={{ color: c.value || "var(--foreground)" }}
              >
                A
              </button>
            ))}
          </div>
          <div className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-[var(--muted)]">
            Highlight / Background
          </div>
          <div className="grid grid-cols-5 gap-1">
            {BLOCK_BG_COLORS.map((bg) => (
              <button
                key={bg.name}
                type="button"
                title={bg.name}
                aria-label={bg.name}
                onClick={() => {
                  const targetRange = savedRangeRef.current ?? { from, to };
                  const chain = editor.chain().focus().setTextSelection(targetRange);
                  if (!bg.value) chain.unsetHighlight().run();
                  else chain.setHighlight({ color: bg.value }).run();
                }}
                className="h-7 rounded-[var(--radius-sm)] border border-[var(--border)] transition-transform hover:scale-105"
                style={{
                  backgroundColor: bg.value || "var(--surface-subtle)",
                }}
              />
            ))}
          </div>
        </div>
      )}

      {/* Card 2: Cascading Turn Into Menu (Text, H1-H4, Page, Page in >, Lists, Toggle, Code, Quote, Callout, Block Equation, Columns) */}
      {turnIntoOpen && canConvert && (
        <div
          role="menu"
          aria-label="Turn into submenu"
          data-testid="selection-turn-into-submenu"
          style={{ width: TURN_INTO_WIDTH }}
          className={`ds-popover ds-popover-enter absolute top-0 max-h-[380px] overflow-y-auto p-1.5 text-[var(--foreground)] ${turnIntoSideCls}`}
        >
          <div className="space-y-0.5">
            {turnIntoOptions.slice(0, 5).map((option) => {
              const Icon = option.icon;
              const isActive = currentOptionId === option.id;
              return (
                <button
                  key={option.id}
                  type="button"
                  role="menuitem"
                  onMouseEnter={() => setPageInOpen(false)}
                  onClick={() => handleTurnInto(option)}
                  className={menuRowCls}
                >
                  <span className="flex items-center gap-2">
                    <Icon className="h-3.5 w-3.5 text-[var(--muted)]" />
                    <span>{option.label}</span>
                  </span>
                  {isActive && (
                    <Check className="h-3.5 w-3.5 text-[var(--accent)]" />
                  )}
                </button>
              );
            })}

            {isEditable && pageNav.currentNoteId && (
              <>
                <button
                  type="button"
                  role="menuitem"
                  onMouseEnter={() => setPageInOpen(false)}
                  onClick={() => void handleConvertSelectionToPage("subpage")}
                  className={menuRowCls}
                >
                  <span className="flex items-center gap-2">
                    <FilePlus2 className="h-3.5 w-3.5 text-[var(--muted)]" />
                    <span>Subpage</span>
                  </span>
                </button>
                {pageNav.onCreatePrimaryPage && (
                  <button
                    type="button"
                    role="menuitem"
                    onMouseEnter={() => setPageInOpen(false)}
                    onClick={() => void handleConvertSelectionToPage("primary")}
                    className={menuRowCls}
                  >
                    <span className="flex items-center gap-2">
                      <FileText className="h-3.5 w-3.5 text-[var(--muted)]" />
                      <span>Primary page</span>
                    </span>
                  </button>
                )}
              </>
            )}

            <button
              type="button"
              role="menuitem"
              onMouseEnter={() => handleOpenPageIn(false)}
              onClick={() => handleOpenPageIn(false)}
              className={`${menuRowCls} ${pageInOpen ? "bg-[var(--hover)]" : ""}`}
            >
              <span className="flex items-center gap-2">
                <FileInput className="h-3.5 w-3.5 text-[var(--muted)]" />
                <span>Page in</span>
              </span>
              <ChevronRight className="h-3.5 w-3.5 text-[var(--muted)]" />
            </button>

            {turnIntoOptions.slice(5).map((option) => {
              const Icon = option.icon;
              const isActive = currentOptionId === option.id;
              return (
                <button
                  key={option.id}
                  type="button"
                  role="menuitem"
                  onMouseEnter={() => setPageInOpen(false)}
                  onClick={() => handleTurnInto(option)}
                  className={menuRowCls}
                >
                  <span className="flex items-center gap-2">
                    <Icon className="h-3.5 w-3.5 text-[var(--muted)]" />
                    <span>{option.label}</span>
                  </span>
                  {isActive && (
                    <Check className="h-3.5 w-3.5 text-[var(--accent)]" />
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Card 3: Cascading "Page in" Searchable Destination Picker */}
      {pageInOpen && (
        <div
          role="menu"
          aria-label="Send selection to page"
          data-testid="selection-page-in-submenu"
          style={{
            width: PAGE_IN_WIDTH,
            left: flipSubmenuLeft
              ? -(pageInOffsetLeft - MENU_WIDTH + PAGE_IN_WIDTH)
              : pageInOffsetLeft,
          }}
          className="ds-popover ds-popover-enter absolute top-0 flex max-h-[360px] flex-col gap-1.5 p-2 text-[var(--foreground)]"
        >
          <div className="flex items-center gap-1.5 rounded-[var(--radius-sm)] border border-[var(--accent)]/60 bg-[var(--background)] px-2 py-1">
            <Search className="h-3.5 w-3.5 shrink-0 text-[var(--muted)]" />
            <input
              ref={pageInInputRef}
              type="text"
              data-testid="selection-page-in-search"
              value={pageInQuery}
              onChange={(e) => setPageInQuery(e.target.value)}
              placeholder="Search page to add in..."
              className="min-w-0 flex-1 bg-transparent text-xs text-[var(--foreground)] placeholder:text-[var(--muted)] outline-none"
            />
          </div>

          {sentToName ? (
            <div className="flex items-center justify-center gap-1.5 py-6 text-xs font-medium text-[var(--success)]">
              <Check className="h-4 w-4" />
              <span>Added to {sentToName}</span>
            </div>
          ) : (
            <div className="flex-1 space-y-2 overflow-y-auto pr-0.5">
              <div>
                <div className="px-2 pb-1 text-[10px] font-semibold uppercase tracking-wider text-[var(--muted)]">
                  Suggested
                </div>
                {pageInTargets.length === 0 ? (
                  <div className="px-2 py-2 text-xs text-[var(--muted)]">
                    No matching pages
                  </div>
                ) : (
                  <div className="space-y-0.5">
                    {pageInTargets.map((target) => (
                      <button
                        key={target.id}
                        type="button"
                        data-testid="selection-page-in-item"
                        onClick={() =>
                          void handleSendToTargetPage(target.id, target.title)
                        }
                        className="flex w-full items-center gap-2 rounded-[var(--radius-sm)] px-2 py-1.5 text-left text-xs transition-colors hover:bg-[var(--hover)]"
                      >
                        <ChevronRight className="h-3 w-3 shrink-0 text-[var(--muted)]" />
                        <span className="shrink-0 text-sm leading-none">
                          {target.icon?.trim() || (
                            <FileText className="h-3.5 w-3.5 text-[var(--muted)]" />
                          )}
                        </span>
                        <span className="truncate font-medium">
                          {target.title?.trim() || "Untitled"}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {availableCollections.length > 0 && (
                <div>
                  <div className="px-2 pb-1 text-[10px] font-semibold uppercase tracking-wider text-[var(--muted)]">
                    Collections
                  </div>
                  <div className="space-y-0.5">
                    {availableCollections.map((col) => {
                      const active = activeFolderFilter === col.id;
                      return (
                        <button
                          key={col.id}
                          type="button"
                          onClick={() =>
                            setActiveFolderFilter((prev) =>
                              prev === col.id ? null : col.id,
                            )
                          }
                          className={`flex w-full items-center gap-2 rounded-[var(--radius-sm)] px-2 py-1.5 text-left text-xs transition-colors ${
                            active
                              ? "bg-[var(--accent-soft)] text-[var(--accent)]"
                              : "hover:bg-[var(--hover)]"
                          }`}
                        >
                          <ChevronRight className="h-3 w-3 shrink-0 text-[var(--muted)]" />
                          <Folder className="h-3.5 w-3.5 shrink-0 text-[var(--muted)]" />
                          <span className="truncate font-medium">
                            {col.name}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>,
    document.body,
  );
}
