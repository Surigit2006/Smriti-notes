"use client";

import React, { useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  Bold,
  Check,
  Code,
  Copy,
  Highlighter,
  Italic,
  MoreHorizontal,
  RemoveFormatting,
  Scissors,
  Strikethrough,
  Superscript as SuperscriptIcon,
  Terminal,
  Underline,
} from "lucide-react";

import {
  BLOCK_BG_COLORS,
  BLOCK_TEXT_COLORS,
} from "./blockActions";
import {
  type SharedSelectionMenuProps,
  useSelectionMenuActions,
} from "./useSelectionMenuActions";

export function CommandSelectionMenu({
  editor,
  anchor,
  onClose,
  onOpenFullContextMenu,
}: SharedSelectionMenuProps) {
  const ribbonRef = useRef<HTMLDivElement>(null);
  const cmdInputRef = useRef<HTMLInputElement>(null);

  const actions = useSelectionMenuActions({
    editor,
    onClose,
    containerRef: ribbonRef,
  });

  const [cmdQuery, setCmdQuery] = useState("");

  useLayoutEffect(() => {
    const el = ribbonRef.current;
    if (!el || typeof window === "undefined") return;
    const rect = el.getBoundingClientRect();
    const pad = 10;

    let top = anchor.y - rect.height - 28;
    if (top < pad) {
      top = anchor.y + 10;
    }
    top = Math.max(pad, Math.min(top, window.innerHeight - rect.height - pad));

    const left = Math.max(
      pad,
      Math.min(anchor.x, window.innerWidth - rect.width - pad),
    );
    el.style.left = `${left}px`;
    el.style.top = `${top}px`;
  }, [anchor.x, anchor.y, cmdQuery]);

  if (typeof document === "undefined") return null;

  type PaletteAction = {
    id: string;
    label: string;
    run: () => void;
  };

  const paletteActions: PaletteAction[] = [
    {
      id: "upper",
      label: "UPPERCASE",
      run: () => actions.handleCaseTransform("upper"),
    },
    {
      id: "lower",
      label: "lowercase",
      run: () => actions.handleCaseTransform("lower"),
    },
    {
      id: "title",
      label: "Title Case",
      run: () => actions.handleCaseTransform("title"),
    },
    {
      id: "highlight",
      label: "Highlight yellow",
      run: () =>
        editor
          .chain()
          .focus()
          .toggleHighlight({ color: "rgba(250, 204, 21, 0.38)" })
          .run(),
    },
    {
      id: "quote",
      label: "Turn into Quote",
      run: () => editor.chain().focus().toggleBlockquote().run(),
    },
    {
      id: "codeblock",
      label: "Turn into Code block",
      run: () => editor.chain().focus().toggleCodeBlock().run(),
    },
    ...actions.turnIntoOptions.map((opt) => ({
      id: `blk-${opt.id}`,
      label: `Convert: ${opt.label}`,
      run: () => actions.handleTurnInto(opt),
    })),
    ...BLOCK_TEXT_COLORS.map((c) => ({
      id: `ink-${c.name}`,
      label: `Ink: ${c.name}`,
      run: () => actions.applyTextColor(c.value),
    })),
    ...BLOCK_BG_COLORS.map((bg) => ({
      id: `bg-${bg.name}`,
      label: bg.name,
      run: () => actions.applyBgColor(bg.value),
    })),
    {
      id: "delete",
      label: "Delete selection",
      run: () => {
        editor.chain().focus().deleteSelection().run();
        onClose();
      },
    },
  ];

  const q = cmdQuery.trim().toLowerCase();
  const matches = q
    ? paletteActions
        .filter((a) => a.label.toLowerCase().includes(q))
        .slice(0, 5)
    : [];

  const kbdBtn = (active = false) =>
    `inline-flex h-6 items-center justify-center rounded border px-1.5 font-mono text-[11px] font-semibold transition-colors ${
      active
        ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]"
        : "border-[var(--border)] bg-[var(--surface-subtle)] text-[var(--foreground)] hover:bg-[var(--hover)]"
    }`;

  return createPortal(
    <div
      ref={ribbonRef}
      role="toolbar"
      aria-label="Command ribbon selection menu"
      data-testid="selection-context-menu"
      data-menu-style="command"
      style={{
        position: "fixed",
        left: anchor.x,
        top: Math.max(10, anchor.y - 68),
        maxWidth: "calc(100vw - 20px)",
        zIndex: 10050,
      }}
      className="ds-popover ds-popover-enter flex flex-col gap-1.5 rounded-xl border border-[var(--border-strong)] p-2 text-[var(--foreground)]"
      onMouseDown={(e) => {
        const target = e.target as HTMLElement;
        if (!target.closest("input")) {
          e.preventDefault();
        }
        e.stopPropagation();
      }}
      onContextMenu={(e) => e.preventDefault()}
    >
      {/* Row 1: Technical Keycap Strip */}
      <div className="flex flex-wrap items-center gap-1">
        <span className="font-mono text-[9.5px] font-semibold uppercase tracking-wider text-[var(--muted)]">
          FMT
        </span>
        <button
          type="button"
          title="Bold"
          aria-label="Bold"
          onClick={() => editor.chain().focus().toggleBold().run()}
          className={kbdBtn(editor.isActive("bold"))}
        >
          <Bold className="h-3 w-3" strokeWidth={2.5} />
        </button>
        <button
          type="button"
          title="Italic"
          aria-label="Italic"
          onClick={() => editor.chain().focus().toggleItalic().run()}
          className={kbdBtn(editor.isActive("italic"))}
        >
          <Italic className="h-3 w-3" />
        </button>
        <button
          type="button"
          title="Underline"
          aria-label="Underline"
          onClick={() => editor.chain().focus().toggleUnderline().run()}
          className={kbdBtn(editor.isActive("underline"))}
        >
          <Underline className="h-3 w-3" />
        </button>
        <button
          type="button"
          title="Strikethrough"
          aria-label="Strikethrough"
          onClick={() => editor.chain().focus().toggleStrike().run()}
          className={kbdBtn(editor.isActive("strike"))}
        >
          <Strikethrough className="h-3 w-3" />
        </button>
        <button
          type="button"
          title="Inline code"
          aria-label="Inline code"
          onClick={() => editor.chain().focus().toggleCode().run()}
          className={kbdBtn(editor.isActive("code"))}
        >
          <Code className="h-3 w-3" />
        </button>
        <button
          type="button"
          title="Superscript"
          aria-label="Superscript"
          onClick={() => editor.chain().focus().toggleSuperscript().run()}
          className={kbdBtn(editor.isActive("superscript"))}
        >
          <SuperscriptIcon className="h-3 w-3" />
        </button>
        <button
          type="button"
          title="Highlight"
          aria-label="Highlight"
          onClick={() =>
            editor
              .chain()
              .focus()
              .toggleHighlight({ color: "rgba(250, 204, 21, 0.38)" })
              .run()
          }
          className={kbdBtn(editor.isActive("highlight"))}
        >
          <Highlighter className="h-3 w-3" />
        </button>
        <button
          type="button"
          title="Clear formatting"
          aria-label="Clear formatting"
          onClick={() => editor.chain().focus().unsetAllMarks().run()}
          className={kbdBtn(false)}
        >
          <RemoveFormatting className="h-3 w-3" />
        </button>

        <div className="mx-0.5 h-4 w-px bg-[var(--border)]" />

        <span className="font-mono text-[9.5px] font-semibold uppercase tracking-wider text-[var(--muted)]">
          CASE
        </span>
        <button
          type="button"
          title="UPPERCASE"
          onClick={() => actions.handleCaseTransform("upper")}
          className={kbdBtn(false)}
        >
          AA
        </button>
        <button
          type="button"
          title="lowercase"
          onClick={() => actions.handleCaseTransform("lower")}
          className={kbdBtn(false)}
        >
          aa
        </button>
        <button
          type="button"
          title="Title Case"
          onClick={() => actions.handleCaseTransform("title")}
          className={kbdBtn(false)}
        >
          Aa
        </button>

        <div className="mx-0.5 h-4 w-px bg-[var(--border)]" />

        <button
          type="button"
          title="Copy"
          aria-label="Copy"
          onClick={() => void actions.handleCopy()}
          className={kbdBtn(false)}
        >
          {actions.copied ? (
            <Check className="h-3 w-3 text-[var(--success)]" />
          ) : (
            <Copy className="h-3 w-3" />
          )}
        </button>
        <button
          type="button"
          title="Cut"
          aria-label="Cut selection"
          onClick={() => void actions.handleCut()}
          className={kbdBtn(false)}
        >
          <Scissors className="h-3 w-3" />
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
            className={kbdBtn(false)}
          >
            <MoreHorizontal className="h-3 w-3" />
          </button>
        )}
      </div>

      {/* Row 2: Live Command Prompt */}
      <div className="flex items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface-subtle)] px-2 py-1">
        <Terminal className="h-3 w-3 shrink-0 text-[var(--accent)]" />
        <input
          ref={cmdInputRef}
          type="text"
          value={cmdQuery}
          aria-label="Command selection"
          placeholder="Type transform, color, or heading + Enter..."
          onChange={(e) => setCmdQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && matches[0]) {
              e.preventDefault();
              e.stopPropagation();
              const topMatch = matches[0];
              setCmdQuery("");
              window.requestAnimationFrame(() => {
                topMatch.run();
              });
            } else if (e.key === "Escape") {
              e.preventDefault();
              e.stopPropagation();
              onClose();
            }
          }}
          className="min-w-0 flex-1 bg-transparent font-mono text-[11px] text-[var(--foreground)] outline-none placeholder:text-[var(--muted)]"
        />
        <span className="ds-kbd">↵</span>
      </div>

      {/* Live Quick Command Suggestions */}
      {matches.length > 0 && (
        <div className="flex flex-wrap items-center gap-1">
          {matches.map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => {
                m.run();
                setCmdQuery("");
              }}
              className="rounded-md border border-[var(--border)] bg-[var(--surface-subtle)] px-2 py-0.5 font-mono text-[11px] text-[var(--foreground)] hover:border-[var(--accent)] hover:text-[var(--accent)]"
            >
              {m.label}
            </button>
          ))}
        </div>
      )}
    </div>,
    document.body,
  );
}
