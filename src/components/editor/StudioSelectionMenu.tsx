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
  ChevronDown,
  Code,
  Code2,
  Copy,
  FileText,
  Highlighter,
  Italic,
  Link2,
  List,
  MessageSquarePlus,
  MoreHorizontal,
  Quote,
  RemoveFormatting,
  Scissors,
  Strikethrough,
  Subscript as SubscriptIcon,
  Superscript as SuperscriptIcon,
  Trash2,
  Underline,
  Unlink,
} from "lucide-react";

import { useOptionalCollab } from "@/components/collab/CollabContext";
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

interface StudioSelectionMenuProps {
  editor: Editor;
  anchor: { x: number; y: number };
  onClose: () => void;
  onOpenFullContextMenu?: (pos: { x: number; y: number }) => void;
  onOpenPagePicker?: () => void;
}

type DockTray = "blocks" | "ink" | "morph" | "link" | null;

export function StudioSelectionMenu({
  editor,
  anchor,
  onClose,
  onOpenFullContextMenu,
  onOpenPagePicker,
}: StudioSelectionMenuProps) {
  const dockRef = useRef<HTMLDivElement>(null);
  const linkInputRef = useRef<HTMLInputElement>(null);
  const savedRangeRef = useRef<{ from: number; to: number } | null>(null);

  const [tray, setTray] = useState<DockTray>(null);
  const [linkUrl, setLinkUrl] = useState("");
  const [copied, setCopied] = useState(false);
  const [, setRenderTick] = useState(0);
  const collab = useOptionalCollab();

  useEffect(() => {
    const sync = () => setRenderTick((t) => t + 1);
    editor.on("selectionUpdate", sync);
    editor.on("transaction", sync);
    return () => {
      editor.off("selectionUpdate", sync);
      editor.off("transaction", sync);
    };
  }, [editor]);

  // Float ABOVE the selection by default (like Craft/Linear/Figma) so text below stays legible
  useLayoutEffect(() => {
    const el = dockRef.current;
    if (!el || typeof window === "undefined") return;
    const rect = el.getBoundingClientRect();
    const pad = 10;

    let top = anchor.y - rect.height - 32;
    if (top < pad) {
      top = anchor.y + 10;
    }
    top = Math.max(pad, Math.min(top, window.innerHeight - rect.height - pad));

    const preferredLeft = anchor.x - rect.width * 0.25;
    const left = Math.max(
      pad,
      Math.min(preferredLeft, window.innerWidth - rect.width - pad),
    );

    el.style.left = `${left}px`;
    el.style.top = `${top}px`;
  }, [anchor.x, anchor.y, tray]);

  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), 1200);
    return () => window.clearTimeout(timer);
  }, [copied]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    const handlePointerDown = (e: PointerEvent) => {
      if (
        e.button === 2 ||
        (e.buttons & 2) !== 0 ||
        (e.ctrlKey && e.button === 0)
      ) {
        return;
      }
      if (dockRef.current && !dockRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    const handleScroll = (e: Event) => {
      if (dockRef.current?.contains(e.target as Node)) return;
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
  const currentOption =
    turnIntoOptions.find((opt) => opt.id === currentOptionId) ??
    turnIntoOptions[0];
  const BlockIcon = currentOption?.icon;
  const canConvert = blockInfo
    ? CONVERTIBLE_BLOCK_TYPES.has(blockInfo.node.type.name)
    : true;

  const activeTextColor =
    (editor.getAttributes("textStyle").color as string | undefined) ?? "";
  const activeHighlight =
    (editor.getAttributes("highlight").color as string | undefined) ?? "";
  const activeHref =
    (editor.getAttributes("link").href as string | undefined) ?? "";

  const toggleTray = (next: DockTray) => {
    setTray((prev) => (prev === next ? null : next));
  };

  const handleOpenLinkTray = () => {
    if (tray === "link") {
      setTray(null);
      return;
    }
    savedRangeRef.current = { from, to };
    setLinkUrl(activeHref);
    setTray("link");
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
    setTray(null);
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
    setTray(null);
    onClose();
  };

  const keyBtn = (active = false) =>
    `relative inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-xs transition-colors ${
      active
        ? "bg-[var(--accent-soft)] text-[var(--accent)]"
        : "text-[var(--foreground)] hover:bg-[var(--hover)]"
    }`;

  const chipBtn = (active = false) =>
    `inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11.5px] font-medium transition-colors ${
      active
        ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]"
        : "border-[var(--border)] bg-[var(--surface-subtle)] text-[var(--foreground)] hover:bg-[var(--hover)]"
    }`;

  return createPortal(
    <div
      ref={dockRef}
      role="toolbar"
      aria-label="Selection magnetic dock"
      data-testid="selection-context-menu"
      data-menu-style="studio"
      style={{
        position: "fixed",
        left: anchor.x,
        top: Math.max(10, anchor.y - 52),
        maxWidth: "calc(100vw - 20px)",
        zIndex: 10050,
      }}
      className="flex flex-col items-start gap-1.5"
      onMouseDown={(e) => {
        const target = e.target as HTMLElement;
        if (!target.closest("input")) {
          e.preventDefault();
        }
        e.stopPropagation();
      }}
      onContextMenu={(e) => e.preventDefault()}
    >
      {/* Primary Horizontal Magnetic Capsule */}
      <div className="ds-popover ds-popover-enter flex max-w-full flex-wrap items-center gap-1 rounded-2xl px-1.5 py-1 text-[var(--foreground)]">
        {/* Cluster 1: Block Lens Pill */}
        {canConvert && (
          <>
            <button
              type="button"
              aria-expanded={tray === "blocks"}
              onClick={() => toggleTray("blocks")}
              className={`inline-flex h-7 items-center gap-1.5 rounded-xl px-2 text-xs font-medium transition-colors ${
                tray === "blocks"
                  ? "bg-[var(--accent-soft)] text-[var(--accent)]"
                  : "bg-[var(--surface-subtle)] text-[var(--foreground)] hover:bg-[var(--hover)]"
              }`}
            >
              {BlockIcon && <BlockIcon className="h-3.5 w-3.5" />}
              <span className="max-w-[88px] truncate">{blockLabel}</span>
              <ChevronDown className="h-3 w-3 opacity-70" />
            </button>
            <div className="mx-0.5 h-4 w-px bg-[var(--border-subtle)]" />
          </>
        )}

        {/* Cluster 2: Tactile Ink & Typography Keys */}
        <div className="flex items-center gap-0.5">
          <button
            type="button"
            title="Bold"
            aria-label="Bold"
            onClick={() => editor.chain().focus().toggleBold().run()}
            className={keyBtn(editor.isActive("bold"))}
          >
            <Bold className="h-3.5 w-3.5" strokeWidth={2.4} />
            {editor.isActive("bold") && (
              <span className="absolute bottom-0.5 h-0.5 w-2.5 rounded-full bg-[var(--accent)]" />
            )}
          </button>

          <button
            type="button"
            title="Italic"
            aria-label="Italic"
            onClick={() => editor.chain().focus().toggleItalic().run()}
            className={keyBtn(editor.isActive("italic"))}
          >
            <Italic className="h-3.5 w-3.5" />
            {editor.isActive("italic") && (
              <span className="absolute bottom-0.5 h-0.5 w-2.5 rounded-full bg-[var(--accent)]" />
            )}
          </button>

          <button
            type="button"
            title="Underline"
            aria-label="Underline"
            onClick={() => editor.chain().focus().toggleUnderline().run()}
            className={keyBtn(editor.isActive("underline"))}
          >
            <Underline className="h-3.5 w-3.5" />
            {editor.isActive("underline") && (
              <span className="absolute bottom-0.5 h-0.5 w-2.5 rounded-full bg-[var(--accent)]" />
            )}
          </button>

          <button
            type="button"
            title="Strikethrough"
            aria-label="Strikethrough"
            onClick={() => editor.chain().focus().toggleStrike().run()}
            className={keyBtn(editor.isActive("strike"))}
          >
            <Strikethrough className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            title="Inline code"
            aria-label="Inline code"
            onClick={() => editor.chain().focus().toggleCode().run()}
            className={keyBtn(editor.isActive("code"))}
          >
            <Code className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            title="Superscript"
            aria-label="Superscript"
            onClick={() => editor.chain().focus().toggleSuperscript().run()}
            className={keyBtn(editor.isActive("superscript"))}
          >
            <SuperscriptIcon className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            title="Text & highlight color"
            aria-label="Text & highlight color"
            aria-expanded={tray === "ink"}
            onClick={() => toggleTray("ink")}
            className={keyBtn(
              tray === "ink" || Boolean(activeTextColor || activeHighlight),
            )}
          >
            <span
              className="flex h-4 w-4 items-center justify-center rounded-full p-[2px]"
              style={{
                background:
                  "conic-gradient(from 0deg, #ef4444, #eab308, #22c55e, #3b82f6, #a855f7, #ec4899, #ef4444)",
              }}
            >
              <span
                className="h-2.5 w-2.5 rounded-full border border-black/15"
                style={{
                  backgroundColor:
                    activeTextColor || activeHighlight || "var(--surface)",
                }}
              />
            </span>
          </button>

          <button
            type="button"
            title="Link"
            aria-label="Link"
            aria-expanded={tray === "link"}
            onClick={handleOpenLinkTray}
            className={keyBtn(tray === "link" || editor.isActive("link"))}
          >
            <Link2 className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            title="Clear formatting"
            aria-label="Clear formatting"
            onClick={() => editor.chain().focus().unsetAllMarks().run()}
            className={keyBtn(false)}
          >
            <RemoveFormatting className="h-3.5 w-3.5" />
          </button>

          {collab?.canCommentDoc && (
            <button
              type="button"
              data-testid="selection-comment-btn"
              title="Comment on selection"
              aria-label="Comment on selection"
              onClick={() => {
                const { from, to } = editor.state.selection;
                const quoteText = editor.state.doc
                  .textBetween(from, to, " ")
                  .trim()
                  .slice(0, 120);
                const threadId = crypto.randomUUID();
                editor.chain().focus().setCommentAnchor(threadId).run();
                collab.openThreadComposer("TEXT_RANGE", {
                  quoteText,
                  threadId,
                  surface: "page",
                });
                onClose();
              }}
              className={keyBtn(false)}
            >
              <MessageSquarePlus className="h-3.5 w-3.5 text-[var(--accent)]" />
            </button>
          )}
        </div>

        <div className="mx-0.5 h-4 w-px bg-[var(--border-subtle)]" />

        {/* Cluster 3: Transform Morph Tray + Clipboard */}
        <div className="flex items-center gap-0.5">
          <button
            type="button"
            title="Text transforms & actions"
            aria-label="Transform selection"
            aria-expanded={tray === "morph"}
            onClick={() => toggleTray("morph")}
            className={`inline-flex h-7 items-center gap-1 rounded-xl px-2 text-xs font-medium transition-colors ${
              tray === "morph"
                ? "bg-[var(--accent-soft)] text-[var(--accent)]"
                : "text-[var(--foreground)] hover:bg-[var(--hover)]"
            }`}
          >
            <CaseSensitive className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Morph</span>
          </button>

          <button
            type="button"
            title="Copy selection"
            aria-label="Copy"
            onClick={() => void handleCopy()}
            className="inline-flex h-7 items-center gap-1 rounded-xl px-2 text-xs font-medium text-[var(--foreground)] transition-colors hover:bg-[var(--hover)]"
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
            className={keyBtn(false)}
          >
            <Scissors className="h-3.5 w-3.5" />
          </button>

          {onOpenFullContextMenu && (
            <button
              type="button"
              title="Page & table actions"
              aria-label="Page & table actions"
              onClick={() => {
                onClose();
                onOpenFullContextMenu(anchor);
              }}
              className={keyBtn(false)}
            >
              <MoreHorizontal className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Tier 2 Horizontal Blueprint Strip (Blocks) */}
      {tray === "blocks" && canConvert && (
        <div
          role="menu"
          aria-label="Convert block strip"
          data-testid="selection-turn-into-submenu"
          className="ds-popover ds-popover-enter flex max-w-full flex-wrap items-center gap-1 rounded-2xl p-1.5"
        >
          {turnIntoOptions.map((opt) => {
            const Icon = opt.icon;
            return (
              <button
                key={opt.id}
                type="button"
                role="menuitem"
                onClick={() => handleTurnInto(opt)}
                className={chipBtn(currentOptionId === opt.id)}
              >
                <Icon className="h-3 w-3" />
                <span>{opt.label}</span>
              </button>
            );
          })}
        </div>
      )}

      {/* Tier 2 Horizontal Ink & Paper Wash Ribbon */}
      {tray === "ink" && (
        <div
          data-testid="selection-color-drawer"
          className="ds-popover ds-popover-enter flex max-w-full flex-col gap-1.5 rounded-2xl p-2"
        >
          <div className="flex flex-wrap items-center gap-1">
            <span className="ds-eyebrow mr-1">Ink</span>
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
                className="flex h-6 w-6 items-center justify-center rounded-full border border-[var(--border)] bg-[var(--surface-subtle)] text-[11px] font-bold transition-transform hover:scale-110"
                style={{ color: c.value || "var(--foreground)" }}
              >
                A
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-1">
            <span className="ds-eyebrow mr-1">Wash</span>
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
                className="h-6 w-6 rounded-full border border-[var(--border)] transition-transform hover:scale-110"
                style={{
                  backgroundColor: bg.value || "var(--surface-subtle)",
                }}
              />
            ))}
          </div>
        </div>
      )}

      {/* Tier 2 Compact Link Pill */}
      {tray === "link" && (
        <form
          onSubmit={handleApplyLink}
          className="ds-popover ds-popover-enter flex items-center gap-1.5 rounded-2xl p-1.5"
        >
          <input
            ref={linkInputRef}
            type="url"
            value={linkUrl}
            onChange={(e) => setLinkUrl(e.target.value)}
            placeholder="Paste URL..."
            className="w-56 rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] px-2.5 py-1 text-xs text-[var(--foreground)] outline-none focus:border-[var(--accent)]"
          />
          <button
            type="submit"
            className="rounded-xl bg-[var(--accent)] px-2.5 py-1 text-xs font-medium text-white hover:opacity-90"
          >
            Link
          </button>
          {activeHref && (
            <button
              type="button"
              title="Remove link"
              aria-label="Remove link"
              onClick={() => {
                const targetRange = savedRangeRef.current ?? { from, to };
                editor
                  .chain()
                  .focus()
                  .setTextSelection(targetRange)
                  .unsetLink()
                  .run();
                setTray(null);
              }}
              className="rounded-xl p-1.5 text-[var(--danger)] hover:bg-[var(--danger-soft)]"
            >
              <Unlink className="h-3.5 w-3.5" />
            </button>
          )}
        </form>
      )}

      {/* Tier 2 Horizontal Text & Block Morph Chip Tray */}
      {tray === "morph" && (
        <div className="ds-popover ds-popover-enter flex max-w-[440px] flex-wrap items-center gap-1 rounded-2xl p-2">
          <button
            type="button"
            onClick={() =>
              editor
                .chain()
                .focus()
                .toggleHighlight({ color: "rgba(250, 204, 21, 0.38)" })
                .run()
            }
            className={chipBtn(editor.isActive("highlight"))}
          >
            <Highlighter className="h-3 w-3" />
            <span>Highlight</span>
          </button>

          <button
            type="button"
            onClick={() => handleCaseTransform("upper")}
            className={chipBtn()}
          >
            <span>UPPERCASE</span>
          </button>

          <button
            type="button"
            onClick={() => handleCaseTransform("lower")}
            className={chipBtn()}
          >
            <span>lowercase</span>
          </button>

          <button
            type="button"
            onClick={() => handleCaseTransform("title")}
            className={chipBtn()}
          >
            <span>Title Case</span>
          </button>

          <button
            type="button"
            onClick={() => editor.chain().focus().toggleSubscript().run()}
            className={chipBtn(editor.isActive("subscript"))}
          >
            <SubscriptIcon className="h-3 w-3" />
            <span>Sub</span>
          </button>

          <button
            type="button"
            onClick={() => editor.chain().focus().toggleBulletList().run()}
            className={chipBtn(editor.isActive("bulletList"))}
          >
            <List className="h-3 w-3" />
            <span>Bullets</span>
          </button>

          <button
            type="button"
            onClick={() => editor.chain().focus().toggleTaskList().run()}
            className={chipBtn(editor.isActive("taskList"))}
          >
            <CheckSquare className="h-3 w-3" />
            <span>Tasks</span>
          </button>

          <button
            type="button"
            onClick={() => editor.chain().focus().toggleBlockquote().run()}
            className={chipBtn(editor.isActive("blockquote"))}
          >
            <Quote className="h-3 w-3" />
            <span>Quote</span>
          </button>

          <button
            type="button"
            onClick={() => editor.chain().focus().toggleCodeBlock().run()}
            className={chipBtn(editor.isActive("codeBlock"))}
          >
            <Code2 className="h-3 w-3" />
            <span>Code</span>
          </button>

          <button
            type="button"
            onClick={() => editor.chain().focus().setTextAlign("left").run()}
            className={chipBtn(editor.isActive({ textAlign: "left" }))}
            title="Align left"
          >
            <AlignLeft className="h-3 w-3" />
          </button>

          <button
            type="button"
            onClick={() => editor.chain().focus().setTextAlign("center").run()}
            className={chipBtn(editor.isActive({ textAlign: "center" }))}
            title="Align center"
          >
            <AlignCenter className="h-3 w-3" />
          </button>

          <button
            type="button"
            onClick={() => editor.chain().focus().setTextAlign("right").run()}
            className={chipBtn(editor.isActive({ textAlign: "right" }))}
            title="Align right"
          >
            <AlignRight className="h-3 w-3" />
          </button>

          {onOpenPagePicker && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenPagePicker();
              }}
              className={chipBtn()}
            >
              <FileText className="h-3 w-3" />
              <span>Page link</span>
            </button>
          )}

          {topBlockPos !== null && (
            <button
              type="button"
              onClick={() => {
                const dup = buildDuplicateBlockTransaction(
                  editor.state,
                  topBlockPos,
                );
                if (!dup) return;
                editor.view.dispatch(dup.tr.scrollIntoView());
                editor.view.focus();
                onClose();
              }}
              className={chipBtn()}
            >
              <Copy className="h-3 w-3" />
              <span>Clone block</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              editor.chain().focus().deleteSelection().run();
              onClose();
            }}
            className="inline-flex shrink-0 items-center gap-1 rounded-full border border-[var(--border)] bg-[var(--danger-soft)] px-2.5 py-1 text-[11.5px] font-medium text-[var(--danger)] transition-opacity hover:opacity-90"
          >
            <Trash2 className="h-3 w-3" />
            <span>Delete</span>
          </button>
        </div>
      )}
    </div>,
    document.body,
  );
}
