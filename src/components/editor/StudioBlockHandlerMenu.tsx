"use client";

import React, { useEffect, useLayoutEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import type { Editor } from "@tiptap/react";
import { TextSelection } from "@tiptap/pm/state";
import {
  ArrowDown,
  ArrowUp,
  Check,
  Copy,
  Eraser,
  Layers,
  Link2,
  Paintbrush,
  Plus,
  Sparkles,
  Trash2,
} from "lucide-react";

import { useSession } from "@/lib/auth-client";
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
  buildDeleteBlockTransaction,
  buildDuplicateBlockTransaction,
  buildMoveBlockTransaction,
  countWordsAndChars,
  getBlockInlineSelection,
  getBlockTurnIntoId,
  getBlockTypeLabel,
  getTopLevelBlockInfo,
} from "./blockActions";

const SLAB_WIDTH = 348;

const BLUEPRINT_GLYPHS: Record<string, { glyph: string; label: string }> = {
  paragraph: { glyph: "Aa", label: "Body" },
  h1: { glyph: "H1", label: "Title" },
  h2: { glyph: "H2", label: "Section" },
  h3: { glyph: "H3", label: "Subhead" },
  bulletList: { glyph: "• —", label: "Bullets" },
  orderedList: { glyph: "1.", label: "Numbered" },
  taskList: { glyph: "☑", label: "Checklist" },
  codeBlock: { glyph: "{ }", label: "Code" },
  blockquote: { glyph: "“ ”", label: "Quote" },
};

interface StudioBlockHandlerMenuProps {
  editor: Editor;
  blockPos: number;
  anchor: { top: number; left: number };
  menuRef: React.RefObject<HTMLDivElement | null>;
  noteId?: string;
  noteUpdatedAt?: string;
  onClose: () => void;
}

type StudioLens = "blocks" | "ink" | "actions";

function formatShortTime(iso?: string): string {
  if (!iso) return "Local draft";
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) return "Local draft";
  return new Date(ts).toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

export function StudioBlockHandlerMenu({
  editor,
  blockPos,
  anchor,
  menuRef,
  noteId,
  noteUpdatedAt,
  onClose,
}: StudioBlockHandlerMenuProps) {
  const { data: session } = useSession();
  const blockInfo = getTopLevelBlockInfo(editor.state.doc, blockPos);
  const canConvert = blockInfo
    ? CONVERTIBLE_BLOCK_TYPES.has(blockInfo.node.type.name)
    : false;

  const [lens, setLens] = useState<StudioLens>(
    canConvert ? "blocks" : "actions",
  );
  const [feedback, setFeedback] = useState<string | null>(null);

  useLayoutEffect(() => {
    const el = menuRef.current;
    if (!el || typeof window === "undefined") return;
    const rect = el.getBoundingClientRect();
    const pad = 12;
    const width = Math.min(SLAB_WIDTH, window.innerWidth - pad * 2);
    const left = Math.max(pad, Math.min(anchor.left, window.innerWidth - width - pad));
    const top = Math.max(
      pad,
      Math.min(anchor.top, window.innerHeight - rect.height - pad),
    );
    el.style.left = `${left}px`;
    el.style.top = `${top}px`;
  }, [anchor.left, anchor.top, lens, menuRef]);

  useEffect(() => {
    if (!feedback) return;
    const timer = window.setTimeout(() => setFeedback(null), 1200);
    return () => window.clearTimeout(timer);
  }, [feedback]);

  const turnIntoOptions = useMemo(
    () => BLOCK_INSERT_OPTIONS.filter((opt) => TURN_INTO_OPTION_IDS.has(opt.id)),
    [],
  );

  if (typeof document === "undefined" || !blockInfo) return null;

  const blockLabel = getBlockTypeLabel(blockInfo.node);
  const canColor = blockInfo.node.type.name !== "horizontalRule";
  const currentOptionId = getBlockTurnIntoId(blockInfo.node);
  const blockText = blockInfo.node.textContent;
  const hasText = blockText.trim().length > 0;
  const { words, chars } = countWordsAndChars(blockText);
  const indexBadge = `#${String(blockInfo.index + 1).padStart(2, "0")}`;
  const authorName = session?.user?.name?.trim() || "Local workspace";
  const authorInitial = authorName.charAt(0).toUpperCase() || "S";

  const handleMove = (direction: "up" | "down") => {
    const result = buildMoveBlockTransaction(editor.state, blockPos, direction);
    if (!result) return;
    editor.view.dispatch(result.tr.scrollIntoView());
    editor.view.focus();
    onClose();
  };

  const handleDuplicate = () => {
    const result = buildDuplicateBlockTransaction(editor.state, blockPos);
    if (!result) return;
    editor.view.dispatch(result.tr.scrollIntoView());
    editor.view.focus();
    onClose();
  };

  const handleDelete = () => {
    const tr = buildDeleteBlockTransaction(editor.state, blockPos);
    if (!tr) return;
    editor.view.dispatch(tr.scrollIntoView());
    editor.view.focus();
    onClose();
  };

  const handleInsertAbove = () => {
    const paragraphType = editor.state.schema.nodes.paragraph;
    if (!paragraphType) return;
    const tr = editor.state.tr.insert(blockInfo.pos, paragraphType.create());
    const selPos = Math.min(blockInfo.pos + 1, tr.doc.content.size);
    tr.setSelection(TextSelection.near(tr.doc.resolve(selPos)));
    editor.view.dispatch(tr.scrollIntoView());
    editor.view.focus();
    onClose();
  };

  const handleCopyText = async () => {
    if (!hasText) return;
    try {
      await navigator.clipboard?.writeText(blockText);
      setFeedback("Text copied");
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleCopyLink = async () => {
    const url = new URL(window.location.href);
    const headingId =
      typeof blockInfo.node.attrs?.id === "string"
        ? blockInfo.node.attrs.id
        : null;
    url.hash = headingId
      ? `block=${headingId}`
      : `note=${noteId ?? "local"}&block=${blockInfo.index}`;
    try {
      await navigator.clipboard?.writeText(url.toString());
      setFeedback("Link copied");
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleClearFormatting = () => {
    const range = getBlockInlineSelection(
      editor.state.doc,
      blockInfo.pos,
      blockInfo.endPos,
    );
    if (!range) return;
    editor.chain().focus().setTextSelection(range).unsetAllMarks().run();
    onClose();
  };

  const handleTurnInto = (option: BlockInsertOption) => {
    applyTurnIntoOption(editor, blockPos, option);
    onClose();
  };

  const handleApplyTextColor = (value: string) => {
    const range = getBlockInlineSelection(
      editor.state.doc,
      blockInfo.pos,
      blockInfo.endPos,
    );
    if (!range) return;
    const chain = editor.chain().focus().setTextSelection(range);
    if (!value) chain.unsetColor().run();
    else chain.setColor(value).run();
    onClose();
  };

  const handleApplyBgColor = (value: string) => {
    const range = getBlockInlineSelection(
      editor.state.doc,
      blockInfo.pos,
      blockInfo.endPos,
    );
    if (!range) return;
    const chain = editor.chain().focus().setTextSelection(range);
    if (!value) chain.unsetHighlight().run();
    else chain.setHighlight({ color: value }).run();
    onClose();
  };

  const railBtn =
    "inline-flex h-7 w-7 items-center justify-center rounded-lg border border-transparent text-[var(--muted-strong)] transition-colors hover:border-[var(--border)] hover:bg-[var(--surface)] hover:text-[var(--foreground)] disabled:cursor-not-allowed disabled:opacity-35";

  return createPortal(
    <div
      ref={menuRef}
      role="dialog"
      aria-label="Studio block inspector"
      data-testid="block-handler-menu"
      data-menu-style="studio"
      style={{
        position: "fixed",
        top: anchor.top,
        left: anchor.left,
        width: SLAB_WIDTH,
        maxWidth: "calc(100vw - 24px)",
        zIndex: 9999,
      }}
      className="ds-popover ds-popover-enter overflow-hidden text-[var(--foreground)]"
      onMouseDown={(e) => {
        e.preventDefault();
        e.stopPropagation();
      }}
    >
      {/* Top Architectural Status Header + Kinetic Quick-Action Rail */}
      <div className="flex items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--surface-subtle)] px-3 py-2">
        <div className="flex min-w-0 items-center gap-2">
          <span className="inline-flex shrink-0 items-center rounded-md bg-[var(--accent-soft)] px-1.5 py-0.5 font-mono text-[10.5px] font-semibold text-[var(--accent)] tabular-nums">
            {indexBadge}
          </span>
          <div className="min-w-0">
            <div className="truncate text-xs font-semibold leading-tight">
              {blockLabel}
            </div>
            <div className="font-mono text-[10px] text-[var(--muted)] tabular-nums">
              {feedback ?? `${words}w · ${chars}ch`}
            </div>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-0.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-0.5">
          <button
            type="button"
            title="Move up (Alt+Up)"
            aria-label="Move up"
            disabled={!blockInfo.canMoveUp}
            onClick={() => handleMove("up")}
            className={railBtn}
          >
            <ArrowUp className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            title="Move down (Alt+Down)"
            aria-label="Move down"
            disabled={!blockInfo.canMoveDown}
            onClick={() => handleMove("down")}
            className={railBtn}
          >
            <ArrowDown className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            title="Duplicate block (Ctrl+D)"
            aria-label="Duplicate block"
            onClick={handleDuplicate}
            className={railBtn}
          >
            <Copy className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            title="Add block above"
            aria-label="Add block above"
            onClick={handleInsertAbove}
            className={railBtn}
          >
            <Plus className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            title="Copy block link"
            aria-label="Copy link to block"
            onClick={() => void handleCopyLink()}
            className={railBtn}
          >
            {feedback === "Link copied" ? (
              <Check className="h-3.5 w-3.5 text-[var(--success)]" />
            ) : (
              <Link2 className="h-3.5 w-3.5" />
            )}
          </button>
          <button
            type="button"
            title="Delete block (Del)"
            aria-label="Delete block"
            onClick={handleDelete}
            className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-[var(--danger)] transition-colors hover:bg-[var(--danger-soft)]"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Lens Switcher Pills */}
      <div className="px-3 pt-2.5">
        <div
          role="tablist"
          aria-label="Block inspector lenses"
          className="grid grid-cols-3 gap-1 rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] p-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={lens === "blocks"}
            disabled={!canConvert}
            onClick={() => setLens("blocks")}
            className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-2 py-1.5 text-[11.5px] font-medium transition-colors disabled:opacity-40 ${
              lens === "blocks"
                ? "bg-[var(--surface)] text-[var(--foreground)] shadow-sm"
                : "text-[var(--muted)] hover:text-[var(--foreground)]"
            }`}
          >
            <Layers className="h-3.5 w-3.5" />
            <span>Structure</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={lens === "ink"}
            disabled={!canColor}
            onClick={() => setLens("ink")}
            className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-2 py-1.5 text-[11.5px] font-medium transition-colors disabled:opacity-40 ${
              lens === "ink"
                ? "bg-[var(--surface)] text-[var(--foreground)] shadow-sm"
                : "text-[var(--muted)] hover:text-[var(--foreground)]"
            }`}
          >
            <Paintbrush className="h-3.5 w-3.5" />
            <span>Ink &amp; Wash</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={lens === "actions"}
            onClick={() => setLens("actions")}
            className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-2 py-1.5 text-[11.5px] font-medium transition-colors ${
              lens === "actions"
                ? "bg-[var(--surface)] text-[var(--foreground)] shadow-sm"
                : "text-[var(--muted)] hover:text-[var(--foreground)]"
            }`}
          >
            <Sparkles className="h-3.5 w-3.5" />
            <span>Actions</span>
          </button>
        </div>
      </div>

      {/* Lens Content */}
      <div className="p-3">
        {lens === "blocks" && canConvert && (
          <div className="grid grid-cols-3 gap-1.5">
            {turnIntoOptions.map((option) => {
              const meta = BLUEPRINT_GLYPHS[option.id] ?? {
                glyph: "T",
                label: option.label,
              };
              const isActive = currentOptionId === option.id;
              return (
                <button
                  key={option.id}
                  type="button"
                  role="menuitem"
                  onClick={() => handleTurnInto(option)}
                  className={`group relative flex flex-col items-start justify-between rounded-xl border px-2.5 py-2 text-left transition-all ${
                    isActive
                      ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]"
                      : "border-[var(--border-subtle)] bg-[var(--surface-subtle)] text-[var(--foreground)] hover:border-[var(--border-strong)] hover:bg-[var(--hover)]"
                  }`}
                >
                  <span
                    className={`font-mono text-[13px] font-bold leading-none ${
                      isActive ? "text-[var(--accent)]" : "text-[var(--muted-strong)]"
                    }`}
                  >
                    {meta.glyph}
                  </span>
                  <span className="mt-1.5 text-[11px] font-medium leading-none">
                    {meta.label}
                  </span>
                  {isActive && (
                    <span
                      aria-hidden="true"
                      className="absolute right-2 top-2 h-1.5 w-1.5 rounded-full bg-[var(--accent)]"
                    />
                  )}
                </button>
              );
            })}
          </div>
        )}

        {lens === "ink" && canColor && (
          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-subtle)] p-2">
              <div className="ds-eyebrow mb-2">Letter ink</div>
              <div className="grid grid-cols-5 gap-1">
                {BLOCK_TEXT_COLORS.map((c) => (
                  <button
                    key={c.name}
                    type="button"
                    title={`${c.name} ink`}
                    aria-label={`${c.name} text color`}
                    onClick={() => handleApplyTextColor(c.value)}
                    className="flex h-7 items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--surface)] text-xs font-bold transition-transform hover:scale-105"
                    style={{ color: c.value || "var(--foreground)" }}
                  >
                    A
                  </button>
                ))}
              </div>
            </div>

            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-subtle)] p-2">
              <div className="ds-eyebrow mb-2">Paper wash</div>
              <div className="grid grid-cols-5 gap-1">
                {BLOCK_BG_COLORS.map((bg) => (
                  <button
                    key={bg.name}
                    type="button"
                    title={bg.name}
                    aria-label={bg.name}
                    onClick={() => handleApplyBgColor(bg.value)}
                    className="h-7 rounded-lg border border-[var(--border)] transition-transform hover:scale-105"
                    style={{
                      backgroundColor: bg.value || "var(--surface)",
                    }}
                  />
                ))}
              </div>
            </div>
          </div>
        )}

        {lens === "actions" && (
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              disabled={!hasText}
              onClick={() => void handleCopyText()}
              className="flex items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-subtle)] px-2.5 py-2 text-left text-xs font-medium hover:bg-[var(--hover)] disabled:opacity-40"
            >
              <Copy className="h-3.5 w-3.5 text-[var(--muted)]" />
              <span>Copy block text</span>
            </button>

            <button
              type="button"
              onClick={() => void handleCopyLink()}
              className="flex items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-subtle)] px-2.5 py-2 text-left text-xs font-medium hover:bg-[var(--hover)]"
            >
              <Link2 className="h-3.5 w-3.5 text-[var(--muted)]" />
              <span>Copy anchor link</span>
            </button>

            {canConvert && (
              <button
                type="button"
                disabled={!hasText}
                onClick={handleClearFormatting}
                className="flex items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-subtle)] px-2.5 py-2 text-left text-xs font-medium hover:bg-[var(--hover)] disabled:opacity-40"
              >
                <Eraser className="h-3.5 w-3.5 text-[var(--muted)]" />
                <span>Strip formatting</span>
              </button>
            )}

            <button
              type="button"
              onClick={handleDuplicate}
              className="flex items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-subtle)] px-2.5 py-2 text-left text-xs font-medium hover:bg-[var(--hover)]"
            >
              <Copy className="h-3.5 w-3.5 text-[var(--muted)]" />
              <span>Clone below</span>
            </button>

            <button
              type="button"
              onClick={handleInsertAbove}
              className="flex items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-subtle)] px-2.5 py-2 text-left text-xs font-medium hover:bg-[var(--hover)]"
            >
              <Plus className="h-3.5 w-3.5 text-[var(--muted)]" />
              <span>Insert blank above</span>
            </button>

            <button
              type="button"
              onClick={handleDelete}
              className="flex items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--danger-soft)] px-2.5 py-2 text-left text-xs font-medium text-[var(--danger)] hover:opacity-90"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>Remove block</span>
            </button>
          </div>
        )}
      </div>

      {/* Bottom Swiss Telemetry Bar */}
      <div className="flex items-center justify-between border-t border-[var(--border-subtle)] bg-[var(--surface-subtle)] px-3 py-1.5 text-[10.5px] text-[var(--muted)]">
        <span className="flex min-w-0 items-center gap-1.5">
          <span className="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-[var(--surface)] text-[9px] font-semibold text-[var(--foreground)] ring-1 ring-[var(--border)]">
            {authorInitial}
          </span>
          <span className="truncate">
            {authorName} · {formatShortTime(noteUpdatedAt)}
          </span>
        </span>
        <span className="hidden shrink-0 font-mono text-[10px] sm:inline">
          ⌘D · ⌥↑↓
        </span>
      </div>
    </div>,
    document.body,
  );
}
