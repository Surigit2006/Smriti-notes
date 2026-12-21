"use client";

import React, { useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  Bold,
  CaseSensitive,
  Check,
  Code,
  Copy,
  Highlighter,
  Italic,
  Link2,
  MoreHorizontal,
  Quote,
  RemoveFormatting,
  Scissors,
  Strikethrough,
  Trash2,
  Underline,
  Unlink,
} from "lucide-react";

import {
  BLOCK_BG_COLORS,
  BLOCK_TEXT_COLORS,
} from "./blockActions";
import {
  type SharedSelectionMenuProps,
  useSelectionMenuActions,
} from "./useSelectionMenuActions";

const ARC_WIDTH = 304;
const ARC_HEIGHT = 138;
const ARC_CENTER_X = ARC_WIDTH / 2;
const ARC_ORIGIN_Y = 114;
const ARC_RADIUS = 98;

type OrbitalDrawer = "blocks" | "ink" | "morph" | "link" | null;

export function RadialSelectionMenu({
  editor,
  anchor,
  onClose,
  onOpenFullContextMenu,
}: SharedSelectionMenuProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const linkInputRef = useRef<HTMLInputElement>(null);
  const savedRangeRef = useRef<{ from: number; to: number } | null>(null);

  const actions = useSelectionMenuActions({
    editor,
    onClose,
    containerRef: rootRef,
  });

  const [drawer, setDrawer] = useState<OrbitalDrawer>(null);
  const [linkUrl, setLinkUrl] = useState("");

  useLayoutEffect(() => {
    const el = rootRef.current;
    if (!el || typeof window === "undefined") return;
    const rect = el.getBoundingClientRect();
    const pad = 10;

    let top = anchor.y - rect.height - 26;
    if (top < pad) {
      top = anchor.y + 12;
    }
    top = Math.max(pad, Math.min(top, window.innerHeight - rect.height - pad));

    const left = Math.max(
      pad,
      Math.min(anchor.x - ARC_WIDTH / 2 + 24, window.innerWidth - rect.width - pad),
    );
    el.style.left = `${left}px`;
    el.style.top = `${top}px`;
  }, [anchor.x, anchor.y, drawer]);

  if (typeof document === "undefined") return null;

  const arcNodes: Array<{
    id: string;
    label: string;
    angleDeg: number;
    active?: boolean;
    icon: React.ReactNode;
    onClick: () => void;
  }> = [
    {
      id: "bold",
      label: "Bold",
      angleDeg: -165,
      active: editor.isActive("bold"),
      icon: <Bold className="h-3.5 w-3.5" strokeWidth={2.4} />,
      onClick: () => editor.chain().focus().toggleBold().run(),
    },
    {
      id: "italic",
      label: "Italic",
      angleDeg: -140,
      active: editor.isActive("italic"),
      icon: <Italic className="h-3.5 w-3.5" />,
      onClick: () => editor.chain().focus().toggleItalic().run(),
    },
    {
      id: "underline",
      label: "Underline",
      angleDeg: -115,
      active: editor.isActive("underline"),
      icon: <Underline className="h-3.5 w-3.5" />,
      onClick: () => editor.chain().focus().toggleUnderline().run(),
    },
    {
      id: "color",
      label: "Text & highlight color",
      angleDeg: -90,
      active:
        drawer === "ink" ||
        Boolean(actions.activeTextColor || actions.activeHighlight),
      icon: (
        <span
          className="flex h-4 w-4 items-center justify-center rounded-full p-[2px]"
          style={{
            background:
              "conic-gradient(from 0deg, #ef4444, #eab308, #22c55e, #3b82f6, #a855f7, #ec4899, #ef4444)",
          }}
        >
          <span
            className="h-2.5 w-2.5 rounded-full"
            style={{
              backgroundColor:
                actions.activeTextColor ||
                actions.activeHighlight ||
                "var(--surface)",
            }}
          />
        </span>
      ),
      onClick: () => setDrawer((p) => (p === "ink" ? null : "ink")),
    },
    {
      id: "strike",
      label: "Strikethrough",
      angleDeg: -65,
      active: editor.isActive("strike"),
      icon: <Strikethrough className="h-3.5 w-3.5" />,
      onClick: () => editor.chain().focus().toggleStrike().run(),
    },
    {
      id: "code",
      label: "Inline code",
      angleDeg: -40,
      active: editor.isActive("code"),
      icon: <Code className="h-3.5 w-3.5" />,
      onClick: () => editor.chain().focus().toggleCode().run(),
    },
    {
      id: "morph",
      label: "Transform selection",
      angleDeg: -15,
      active: drawer === "morph",
      icon: <CaseSensitive className="h-3.5 w-3.5" />,
      onClick: () => setDrawer((p) => (p === "morph" ? null : "morph")),
    },
  ];

  const pillBtn = (active = false) =>
    `inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors ${
      active
        ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]"
        : "border-[var(--border)] bg-[var(--surface-subtle)] text-[var(--foreground)] hover:bg-[var(--hover)]"
    }`;

  return createPortal(
    <div
      ref={rootRef}
      role="toolbar"
      aria-label="Orbital radial selection menu"
      data-testid="selection-context-menu"
      data-menu-style="radial"
      style={{
        position: "fixed",
        left: anchor.x,
        top: Math.max(10, anchor.y - ARC_HEIGHT - 24),
        zIndex: 10050,
      }}
      className="flex flex-col items-center gap-1.5"
      onMouseDown={(e) => {
        const target = e.target as HTMLElement;
        if (!target.closest("input")) {
          e.preventDefault();
        }
        e.stopPropagation();
      }}
      onContextMenu={(e) => e.preventDefault()}
    >
      {/* Semi-Orbital Halo Arch */}
      <div
        style={{ width: ARC_WIDTH, height: ARC_HEIGHT }}
        className="relative select-none"
      >
        {arcNodes.map((node) => {
          const rad = (node.angleDeg * Math.PI) / 180;
          const x = ARC_CENTER_X + ARC_RADIUS * Math.cos(rad);
          const y = ARC_ORIGIN_Y + ARC_RADIUS * Math.sin(rad);
          return (
            <button
              key={node.id}
              type="button"
              title={node.label}
              aria-label={node.label}
              onClick={node.onClick}
              style={{
                left: x - 17,
                top: y - 17,
                width: 34,
                height: 34,
              }}
              className={`ds-popover ds-popover-enter absolute flex items-center justify-center rounded-full transition-transform hover:scale-110 ${
                node.active
                  ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]"
                  : "text-[var(--foreground)]"
              }`}
            >
              {node.icon}
            </button>
          );
        })}

        {/* Bottom Core Capsule */}
        <div
          style={{ left: "50%", bottom: 0, transform: "translateX(-50%)" }}
          className="ds-popover ds-popover-enter absolute flex items-center gap-1 rounded-full px-2 py-1"
        >
          {actions.canConvert && (
            <button
              type="button"
              onClick={() => setDrawer((p) => (p === "blocks" ? null : "blocks"))}
              className="rounded-full bg-[var(--surface-subtle)] px-2 py-0.5 text-[11px] font-semibold text-[var(--foreground)] hover:bg-[var(--hover)]"
            >
              {actions.blockLabel}
            </button>
          )}
          <button
            type="button"
            title="Copy"
            aria-label="Copy"
            onClick={() => void actions.handleCopy()}
            className="inline-flex h-6 w-6 items-center justify-center rounded-full text-[var(--muted-strong)] hover:bg-[var(--hover)]"
          >
            {actions.copied ? (
              <Check className="h-3.5 w-3.5 text-[var(--success)]" />
            ) : (
              <Copy className="h-3.5 w-3.5" />
            )}
          </button>
          <button
            type="button"
            title="Link"
            aria-label="Link"
            onClick={() => {
              if (drawer === "link") {
                setDrawer(null);
                return;
              }
              savedRangeRef.current = { from: actions.from, to: actions.to };
              setLinkUrl(actions.activeHref);
              setDrawer("link");
              window.setTimeout(() => linkInputRef.current?.focus(), 0);
            }}
            className="inline-flex h-6 w-6 items-center justify-center rounded-full text-[var(--muted-strong)] hover:bg-[var(--hover)]"
          >
            <Link2 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            title="Clear formatting"
            aria-label="Clear formatting"
            onClick={() => editor.chain().focus().unsetAllMarks().run()}
            className="inline-flex h-6 w-6 items-center justify-center rounded-full text-[var(--muted-strong)] hover:bg-[var(--hover)]"
          >
            <RemoveFormatting className="h-3.5 w-3.5" />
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
              className="inline-flex h-6 w-6 items-center justify-center rounded-full text-[var(--muted-strong)] hover:bg-[var(--hover)]"
            >
              <MoreHorizontal className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Expandable Orbital Drawers */}
      {drawer === "ink" && (
        <div
          data-testid="selection-color-drawer"
          className="ds-popover ds-popover-enter flex max-w-[300px] flex-col gap-1.5 rounded-3xl p-2"
        >
          <div className="flex flex-wrap justify-center gap-1">
            {BLOCK_TEXT_COLORS.map((c) => (
              <button
                key={c.name}
                type="button"
                aria-label={`${c.name} text color`}
                onClick={() => actions.applyTextColor(c.value)}
                className="flex h-6 w-6 items-center justify-center rounded-full border border-[var(--border)] bg-[var(--surface-subtle)] text-[11px] font-bold transition-transform hover:scale-110"
                style={{ color: c.value || "var(--foreground)" }}
              >
                A
              </button>
            ))}
          </div>
          <div className="flex flex-wrap justify-center gap-1">
            {BLOCK_BG_COLORS.map((bg) => (
              <button
                key={bg.name}
                type="button"
                aria-label={bg.name}
                onClick={() => actions.applyBgColor(bg.value)}
                className="h-6 w-6 rounded-full border border-[var(--border)] transition-transform hover:scale-110"
                style={{ backgroundColor: bg.value || "var(--surface-subtle)" }}
              />
            ))}
          </div>
        </div>
      )}

      {drawer === "morph" && (
        <div className="ds-popover ds-popover-enter flex max-w-[320px] flex-wrap justify-center gap-1 rounded-3xl p-2">
          <button
            type="button"
            onClick={() =>
              editor
                .chain()
                .focus()
                .toggleHighlight({ color: "rgba(250, 204, 21, 0.38)" })
                .run()
            }
            className={pillBtn(editor.isActive("highlight"))}
          >
            <Highlighter className="h-3 w-3" />
            <span>Highlight</span>
          </button>
          <button
            type="button"
            onClick={() => actions.handleCaseTransform("upper")}
            className={pillBtn()}
          >
            UPPERCASE
          </button>
          <button
            type="button"
            onClick={() => actions.handleCaseTransform("lower")}
            className={pillBtn()}
          >
            lowercase
          </button>
          <button
            type="button"
            onClick={() => actions.handleCaseTransform("title")}
            className={pillBtn()}
          >
            Title Case
          </button>
          <button
            type="button"
            onClick={() => editor.chain().focus().toggleBlockquote().run()}
            className={pillBtn(editor.isActive("blockquote"))}
          >
            <Quote className="h-3 w-3" />
            <span>Quote</span>
          </button>
          <button
            type="button"
            onClick={() => void actions.handleCut()}
            className={pillBtn()}
          >
            <Scissors className="h-3 w-3" />
            <span>Cut</span>
          </button>
          <button
            type="button"
            onClick={() => {
              editor.chain().focus().deleteSelection().run();
              onClose();
            }}
            className="inline-flex items-center gap-1 rounded-full border border-[var(--border)] bg-[var(--danger-soft)] px-2.5 py-1 text-[11px] font-medium text-[var(--danger)]"
          >
            <Trash2 className="h-3 w-3" />
            <span>Delete</span>
          </button>
        </div>
      )}

      {drawer === "blocks" && actions.canConvert && (
        <div className="ds-popover ds-popover-enter flex max-w-[320px] flex-wrap justify-center gap-1 rounded-3xl p-2">
          {actions.turnIntoOptions.map((opt) => {
            const Icon = opt.icon;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => actions.handleTurnInto(opt)}
                className={pillBtn(actions.currentOptionId === opt.id)}
              >
                <Icon className="h-3 w-3" />
                <span>{opt.label}</span>
              </button>
            );
          })}
        </div>
      )}

      {drawer === "link" && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            actions.applyLink(
              linkUrl,
              savedRangeRef.current ?? { from: actions.from, to: actions.to },
            );
            setDrawer(null);
          }}
          className="ds-popover ds-popover-enter flex items-center gap-1.5 rounded-full p-1.5"
        >
          <input
            ref={linkInputRef}
            type="url"
            value={linkUrl}
            onChange={(e) => setLinkUrl(e.target.value)}
            placeholder="Paste URL..."
            className="w-48 rounded-full border border-[var(--border)] bg-[var(--surface-subtle)] px-2.5 py-1 text-xs outline-none focus:border-[var(--accent)]"
          />
          <button
            type="submit"
            className="rounded-full bg-[var(--accent)] px-2.5 py-1 text-xs font-medium text-white"
          >
            Link
          </button>
          {actions.activeHref && (
            <button
              type="button"
              aria-label="Remove link"
              onClick={() => {
                actions.unsetLink(
                  savedRangeRef.current ?? {
                    from: actions.from,
                    to: actions.to,
                  },
                );
                setDrawer(null);
              }}
              className="rounded-full p-1 text-[var(--danger)] hover:bg-[var(--danger-soft)]"
            >
              <Unlink className="h-3.5 w-3.5" />
            </button>
          )}
        </form>
      )}
    </div>,
    document.body,
  );
}
