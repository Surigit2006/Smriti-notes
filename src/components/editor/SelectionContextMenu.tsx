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
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  Bold,
  CaseSensitive,
  Check,
  CheckSquare,
  ChevronRight,
  Code,
  Code2,
  Copy,
  FileText,
  Highlighter,
  Italic,
  Link2,
  List,
  MoreHorizontal,
  Quote,
  RemoveFormatting,
  Scissors,
  SlidersHorizontal,
  Strikethrough,
  Subscript as SubscriptIcon,
  Superscript as SuperscriptIcon,
  Trash2,
  Underline,
  Unlink,
} from "lucide-react";

import { useOptionalSmritiSettings } from "@/settings/SettingsProvider";
import { StudioSelectionMenu } from "./StudioSelectionMenu";
import { RadialSelectionMenu } from "./RadialSelectionMenu";
import { CommandSelectionMenu } from "./CommandSelectionMenu";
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
  getBlockTurnIntoId,
  getBlockTypeLabel,
  getSelectedTopLevelBlockPos,
  getTopLevelBlockInfo,
} from "./blockActions";

const MENU_WIDTH = 236;
const SUBMENU_WIDTH = 210;

interface SelectionContextMenuProps {
  editor: Editor;
  anchor: { x: number; y: number };
  onClose: () => void;
  onOpenFullContextMenu?: (pos: { x: number; y: number }) => void;
  onOpenPagePicker?: () => void;
}

type ExpandedPanel = "color" | "link" | "more" | null;

export function SelectionContextMenu(props: SelectionContextMenuProps) {
  const style =
    useOptionalSmritiSettings()?.settings.selectionMenuStyle ?? "studio";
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
  const menuRef = useRef<HTMLDivElement>(null);
  const linkInputRef = useRef<HTMLInputElement>(null);
  const savedRangeRef = useRef<{ from: number; to: number } | null>(null);

  const [turnIntoOpen, setTurnIntoOpen] = useState(false);
  const [expandedPanel, setExpandedPanel] = useState<ExpandedPanel>(null);
  const [linkUrl, setLinkUrl] = useState("");
  const [copied, setCopied] = useState(false);
  const [, setRenderTick] = useState(0);

  // Re-sync active mark indicators on selection/transaction updates
  useEffect(() => {
    const sync = () => setRenderTick((t) => t + 1);
    editor.on("selectionUpdate", sync);
    editor.on("transaction", sync);
    return () => {
      editor.off("selectionUpdate", sync);
      editor.off("transaction", sync);
    };
  }, [editor]);

  // Clamp floating position within viewport boundaries without synchronous setState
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
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), 1200);
    return () => window.clearTimeout(timer);
  }, [copied]);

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

  if (typeof document === "undefined") return null;

  const { from, to, empty } = editor.state.selection;
  const selectedText = empty ? "" : editor.state.doc.textBetween(from, to, "\n");
  const topBlockPos = getSelectedTopLevelBlockPos(editor.state);
  const blockInfo =
    topBlockPos !== null
      ? getTopLevelBlockInfo(editor.state.doc, topBlockPos)
      : null;

  const blockLabel = blockInfo ? getBlockTypeLabel(blockInfo.node) : "Text";
  const currentOptionId = blockInfo ? getBlockTurnIntoId(blockInfo.node) : null;
  const currentTurnOption =
    turnIntoOptions.find((opt) => opt.id === currentOptionId) ??
    turnIntoOptions[0];
  const BlockIcon = currentTurnOption?.icon;
  const canConvert = blockInfo
    ? CONVERTIBLE_BLOCK_TYPES.has(blockInfo.node.type.name)
    : true;

  const activeTextColor =
    (editor.getAttributes("textStyle").color as string | undefined) ?? "";
  const activeHighlight =
    (editor.getAttributes("highlight").color as string | undefined) ?? "";
  const activeHref =
    (editor.getAttributes("link").href as string | undefined) ?? "";

  const flipSubmenuLeft =
    typeof window !== "undefined" &&
    anchor.x + MENU_WIDTH + 6 + SUBMENU_WIDTH > window.innerWidth - 10;

  const gridBtn = (active = false) =>
    `flex h-8 w-full items-center justify-center rounded-[var(--radius-sm)] text-[13px] transition-colors ${
      active
        ? "bg-[var(--accent-soft)] text-[var(--accent)] ring-1 ring-[var(--accent)]/40"
        : "text-[var(--foreground)] hover:bg-[var(--hover)]"
    }`;

  const handleToggleLinkPanel = () => {
    if (expandedPanel === "link") {
      setExpandedPanel(null);
      return;
    }
    savedRangeRef.current = { from, to };
    setLinkUrl(activeHref);
    setTurnIntoOpen(false);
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
      setCopied(true);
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
    onClose();
  };

  const transformRowCls =
    "flex w-full items-center gap-2.5 rounded-[var(--radius-sm)] px-2.5 py-1.5 text-left text-[12.5px] text-[var(--foreground)] transition-colors hover:bg-[var(--hover)]";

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
      <div
        role="menu"
        aria-label="Selection context menu"
        data-testid="selection-context-menu"
        data-menu-style="notion"
        className="ds-popover ds-popover-enter relative overflow-hidden p-1.5 text-[var(--foreground)]"
      >
        {/* Block type trigger row (Bulleted list / Text / Heading >) */}
        {canConvert && (
          <>
            <button
              type="button"
              role="menuitem"
              aria-haspopup="menu"
              aria-expanded={turnIntoOpen}
              onMouseEnter={() => setTurnIntoOpen(true)}
              onClick={() => {
                setExpandedPanel(null);
                setTurnIntoOpen((prev) => !prev);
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

        {/* 5x2 Formatting Grid (A, B, I, U, Tx / Link, S, </>, x², ...) */}
        <div
          className="grid grid-cols-5 gap-0.5 px-0.5 py-0.5"
          onMouseEnter={() => setTurnIntoOpen(false)}
        >
          <button
            type="button"
            title="Text & highlight color"
            aria-label="Text & highlight color"
            aria-expanded={expandedPanel === "color"}
            onClick={() =>
              setExpandedPanel((prev) => (prev === "color" ? null : "color"))
            }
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
            title="Bold"
            aria-label="Bold"
            onClick={() => editor.chain().focus().toggleBold().run()}
            className={gridBtn(editor.isActive("bold"))}
          >
            <Bold className="h-3.5 w-3.5" strokeWidth={2.3} />
          </button>

          <button
            type="button"
            title="Italic"
            aria-label="Italic"
            onClick={() => editor.chain().focus().toggleItalic().run()}
            className={gridBtn(editor.isActive("italic"))}
          >
            <Italic className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            title="Underline"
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
            title="Link"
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
            title="Superscript"
            aria-label="Superscript"
            onClick={() => editor.chain().focus().toggleSuperscript().run()}
            className={gridBtn(editor.isActive("superscript"))}
          >
            <SuperscriptIcon className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            title="More options"
            aria-label="More formatting options"
            aria-expanded={expandedPanel === "more"}
            onClick={() =>
              setExpandedPanel((prev) => (prev === "more" ? null : "more"))
            }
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
          <div className="my-1 grid grid-cols-5 gap-0.5 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--surface-subtle)] p-1">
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
            {onOpenPagePicker && (
              <button
                type="button"
                title="Link to page"
                onClick={() => {
                  onClose();
                  onOpenPagePicker();
                }}
                className={gridBtn(false)}
              >
                <FileText className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        )}

        <div className="my-1 h-px bg-[var(--border-subtle)]" />

        {/* Clipboard & Selection Quick Row */}
        <div
          className="flex items-center justify-between gap-1 px-0.5 py-0.5"
          onMouseEnter={() => setTurnIntoOpen(false)}
        >
          <button
            type="button"
            role="menuitem"
            onClick={() => void handleCopy()}
            className="flex flex-1 items-center gap-2 rounded-[var(--radius-sm)] px-2 py-1.5 text-left text-[13px] font-medium transition-colors hover:bg-[var(--hover)]"
          >
            {copied ? (
              <Check className="h-3.5 w-3.5 text-[var(--success)]" />
            ) : (
              <Copy className="h-3.5 w-3.5 text-[var(--muted)]" />
            )}
            <span>{copied ? "Copied" : "Copy"}</span>
          </button>

          <button
            type="button"
            title="Cut selection"
            aria-label="Cut selection"
            onClick={() => void handleCut()}
            className="inline-flex h-7 w-7 items-center justify-center rounded-[var(--radius-sm)] text-[var(--muted)] transition-colors hover:bg-[var(--hover)] hover:text-[var(--foreground)]"
          >
            <Scissors className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            title="Duplicate block"
            aria-label="Duplicate block"
            onClick={handleDuplicateBlock}
            className="inline-flex h-7 w-7 items-center justify-center rounded-[var(--radius-sm)] text-[var(--muted)] transition-colors hover:bg-[var(--hover)] hover:text-[var(--foreground)]"
          >
            <Copy className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            title="Delete selection"
            aria-label="Delete selection"
            onClick={() => {
              editor.chain().focus().deleteSelection().run();
              onClose();
            }}
            className="inline-flex h-7 w-7 items-center justify-center rounded-[var(--radius-sm)] text-[var(--muted)] transition-colors hover:bg-[var(--danger-soft)] hover:text-[var(--danger)]"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="my-1 h-px bg-[var(--border-subtle)]" />

        {/* Scrollable Transform / Actions section */}
        <div
          className="px-2.5 pb-1 pt-0.5"
          onMouseEnter={() => setTurnIntoOpen(false)}
        >
          <div className="flex items-center justify-between">
            <span className="ds-eyebrow">Transform</span>
            <SlidersHorizontal className="h-3 w-3 text-[var(--muted)]" />
          </div>
        </div>

        <div className="max-h-[144px] space-y-0.5 overflow-y-auto pr-0.5">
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
            className={transformRowCls}
          >
            <Highlighter className="h-3.5 w-3.5 text-[var(--muted)]" />
            <span>Highlight</span>
          </button>

          <button
            type="button"
            role="menuitem"
            onClick={() => handleCaseTransform("upper")}
            className={transformRowCls}
          >
            <CaseSensitive className="h-3.5 w-3.5 text-[var(--muted)]" />
            <span>UPPERCASE</span>
          </button>

          <button
            type="button"
            role="menuitem"
            onClick={() => handleCaseTransform("lower")}
            className={transformRowCls}
          >
            <CaseSensitive className="h-3.5 w-3.5 text-[var(--muted)]" />
            <span>lowercase</span>
          </button>

          <button
            type="button"
            role="menuitem"
            onClick={() => handleCaseTransform("title")}
            className={transformRowCls}
          >
            <CaseSensitive className="h-3.5 w-3.5 text-[var(--muted)]" />
            <span>Title Case</span>
          </button>

          <button
            type="button"
            role="menuitem"
            onClick={() => {
              editor.chain().focus().toggleBulletList().run();
              onClose();
            }}
            className={transformRowCls}
          >
            <List className="h-3.5 w-3.5 text-[var(--muted)]" />
            <span>Bulleted list</span>
          </button>

          <button
            type="button"
            role="menuitem"
            onClick={() => {
              editor.chain().focus().toggleTaskList().run();
              onClose();
            }}
            className={transformRowCls}
          >
            <CheckSquare className="h-3.5 w-3.5 text-[var(--muted)]" />
            <span>To-do list</span>
          </button>

          <button
            type="button"
            role="menuitem"
            onClick={() => {
              editor.chain().focus().toggleBlockquote().run();
              onClose();
            }}
            className={transformRowCls}
          >
            <Quote className="h-3.5 w-3.5 text-[var(--muted)]" />
            <span>Quote</span>
          </button>

          <button
            type="button"
            role="menuitem"
            onClick={() => {
              editor.chain().focus().toggleCodeBlock().run();
              onClose();
            }}
            className={transformRowCls}
          >
            <Code2 className="h-3.5 w-3.5 text-[var(--muted)]" />
            <span>Code block</span>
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

      {/* Cascading Color flyout drawer */}
      {expandedPanel === "color" && (
        <div
          role="menu"
          aria-label="Color options"
          data-testid="selection-color-drawer"
          style={{ width: SUBMENU_WIDTH }}
          className={`ds-popover ds-popover-enter absolute top-8 p-2 text-[var(--foreground)] ${
            flipSubmenuLeft ? "right-[calc(100%+6px)]" : "left-[calc(100%+6px)]"
          }`}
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
                  const chain = editor.chain().focus();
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
            Background
          </div>
          <div className="grid grid-cols-5 gap-1">
            {BLOCK_BG_COLORS.map((bg) => (
              <button
                key={bg.name}
                type="button"
                title={bg.name}
                aria-label={bg.name}
                onClick={() => {
                  const chain = editor.chain().focus();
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

      {/* Cascading Turn into submenu */}
      {turnIntoOpen && canConvert && (
        <div
          role="menu"
          aria-label="Turn into submenu"
          data-testid="selection-turn-into-submenu"
          style={{ width: SUBMENU_WIDTH }}
          className={`ds-popover ds-popover-enter absolute top-0 max-h-[340px] overflow-y-auto p-1.5 text-[var(--foreground)] ${
            flipSubmenuLeft ? "right-[calc(100%+6px)]" : "left-[calc(100%+6px)]"
          }`}
        >
          <div className="px-2.5 pb-1 pt-0.5">
            <span className="ds-eyebrow">Turn into</span>
          </div>
          <div className="space-y-0.5">
            {turnIntoOptions.map((option) => {
              const Icon = option.icon;
              const isActive = currentOptionId === option.id;
              return (
                <button
                  key={option.id}
                  type="button"
                  role="menuitem"
                  onClick={() => handleTurnInto(option)}
                  className="flex w-full items-center justify-between gap-2 rounded-[var(--radius-sm)] px-2.5 py-1.5 text-left text-[12.5px] transition-colors hover:bg-[var(--hover)]"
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
    </div>,
    document.body,
  );
}
