"use client";

import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  ArrowDown,
  ArrowUp,
  Copy,
  Eraser,
  Link2,
  Plus,
  Terminal,
  Trash2,
} from "lucide-react";

import {
  BLOCK_BG_COLORS,
  BLOCK_TEXT_COLORS,
} from "./blockActions";
import {
  type SharedBlockMenuProps,
  useBlockHandlerActions,
} from "./useBlockHandlerActions";

const DECK_WIDTH = 436;

export function CommandBlockHandlerMenu(props: SharedBlockMenuProps) {
  const { anchor, menuRef, onClose } = props;
  const actions = useBlockHandlerActions(props);

  const [query, setQuery] = useState("");
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => inputRef.current?.focus(), 0);
    return () => window.clearTimeout(timer);
  }, []);

  useLayoutEffect(() => {
    const el = menuRef.current;
    if (!el || typeof window === "undefined") return;
    const rect = el.getBoundingClientRect();
    const pad = 12;
    const width = Math.min(DECK_WIDTH, window.innerWidth - pad * 2);
    const left = Math.max(
      pad,
      Math.min(anchor.left, window.innerWidth - width - pad),
    );
    const top = Math.max(
      pad,
      Math.min(anchor.top, window.innerHeight - rect.height - pad),
    );
    el.style.left = `${left}px`;
    el.style.top = `${top}px`;
  }, [anchor.left, anchor.top, menuRef, query]);

  if (typeof document === "undefined" || !actions.blockInfo) return null;

  const { blockInfo } = actions;
  const q = query.trim().toLowerCase();

  type CommandEntry = {
    id: string;
    label: string;
    kbd?: string;
    danger?: boolean;
    disabled?: boolean;
    icon: React.ReactNode;
    run: () => void;
  };

  const allCommands: CommandEntry[] = [
    {
      id: "dup",
      label: "Duplicate block",
      kbd: "⌘D",
      icon: <Copy className="h-3.5 w-3.5 text-[var(--muted)]" />,
      run: actions.handleDuplicate,
    },
    {
      id: "up",
      label: "Move block up",
      kbd: "⌥↑",
      disabled: !blockInfo.canMoveUp,
      icon: <ArrowUp className="h-3.5 w-3.5 text-[var(--muted)]" />,
      run: () => actions.handleMove("up"),
    },
    {
      id: "down",
      label: "Move block down",
      kbd: "⌥↓",
      disabled: !blockInfo.canMoveDown,
      icon: <ArrowDown className="h-3.5 w-3.5 text-[var(--muted)]" />,
      run: () => actions.handleMove("down"),
    },
    {
      id: "above",
      label: "Insert blank above",
      icon: <Plus className="h-3.5 w-3.5 text-[var(--muted)]" />,
      run: actions.handleInsertAbove,
    },
    {
      id: "copy-text",
      label: "Copy block text",
      disabled: !actions.hasText,
      icon: <Copy className="h-3.5 w-3.5 text-[var(--muted)]" />,
      run: () => void actions.handleCopyText(),
    },
    {
      id: "copy-link",
      label: "Copy anchor link",
      kbd: "⌥⇧L",
      icon: <Link2 className="h-3.5 w-3.5 text-[var(--muted)]" />,
      run: () => void actions.handleCopyLink(),
    },
    ...(actions.canConvert
      ? [
          {
            id: "clear",
            label: "Clear inline marks",
            disabled: !actions.hasText,
            icon: <Eraser className="h-3.5 w-3.5 text-[var(--muted)]" />,
            run: actions.handleClearFormatting,
          },
        ]
      : []),
    {
      id: "delete",
      label: "Delete block",
      kbd: "DEL",
      danger: true,
      icon: <Trash2 className="h-3.5 w-3.5" />,
      run: actions.handleDelete,
    },
  ];

  const visibleCommands = allCommands.filter(
    (cmd) => !cmd.disabled && (!q || cmd.label.toLowerCase().includes(q)),
  );
  const clampedIdx =
    visibleCommands.length > 0
      ? Math.min(selectedIndex, visibleCommands.length - 1)
      : 0;

  return createPortal(
    <div
      ref={menuRef}
      role="dialog"
      aria-label="Command deck block menu"
      data-testid="block-handler-menu"
      data-menu-style="command"
      style={{
        position: "fixed",
        top: anchor.top,
        left: anchor.left,
        width: DECK_WIDTH,
        maxWidth: "calc(100vw - 24px)",
        zIndex: 9999,
      }}
      className="ds-popover ds-popover-enter overflow-hidden rounded-xl border border-[var(--border-strong)] text-[var(--foreground)]"
      onMouseDown={(e) => {
        const target = e.target as HTMLElement;
        if (!target.closest("input")) {
          e.preventDefault();
        }
        e.stopPropagation();
      }}
    >
      {/* Top Spotlight Command Prompt */}
      <div className="flex items-center gap-2 border-b border-[var(--border)] bg-[var(--surface-subtle)] px-3 py-2">
        <Terminal className="h-3.5 w-3.5 shrink-0 text-[var(--accent)]" />
        <input
          ref={inputRef}
          type="text"
          value={query}
          aria-label="Filter block commands"
          placeholder="Filter commands (dup, up, delete)..."
          onChange={(e) => {
            setQuery(e.target.value);
            setSelectedIndex(0);
          }}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") {
              e.preventDefault();
              setSelectedIndex((prev) =>
                visibleCommands.length === 0
                  ? 0
                  : (prev + 1) % visibleCommands.length,
              );
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              setSelectedIndex((prev) =>
                visibleCommands.length === 0
                  ? 0
                  : (prev - 1 + visibleCommands.length) %
                    visibleCommands.length,
              );
            } else if (e.key === "Enter" && visibleCommands[clampedIdx]) {
              e.preventDefault();
              e.stopPropagation();
              const cmd = visibleCommands[clampedIdx];
              window.requestAnimationFrame(() => cmd.run());
            } else if (e.key === "Escape") {
              e.preventDefault();
              e.stopPropagation();
              onClose();
            }
          }}
          className="min-w-0 flex-1 bg-transparent font-mono text-xs text-[var(--foreground)] outline-none placeholder:text-[var(--muted)]"
        />
        <span className="ds-kbd">ESC</span>
      </div>

      {/* Dual-Pane Body */}
      <div className="grid grid-cols-1 sm:grid-cols-12">
        {/* Left Pane: Command List */}
        <div className="max-h-[260px] space-y-0.5 overflow-y-auto p-1.5 sm:col-span-7">
          {visibleCommands.length === 0 ? (
            <div className="px-2.5 py-6 text-center font-mono text-[11px] text-[var(--muted)]">
              NO_MATCH
            </div>
          ) : (
            visibleCommands.map((cmd, idx) => {
              const selected = idx === clampedIdx;
              return (
                <button
                  key={cmd.id}
                  type="button"
                  role="menuitem"
                  onMouseEnter={() => setSelectedIndex(idx)}
                  onClick={cmd.run}
                  className={`flex w-full items-center justify-between gap-2 rounded-lg border-l-2 px-2.5 py-1.5 text-left text-xs transition-colors ${
                    cmd.danger
                      ? selected
                        ? "border-[var(--danger)] bg-[var(--danger-soft)] text-[var(--danger)]"
                        : "border-transparent text-[var(--danger)] hover:bg-[var(--danger-soft)]"
                      : selected
                        ? "border-[var(--accent)] bg-[var(--hover)] text-[var(--foreground)]"
                        : "border-transparent text-[var(--foreground)] hover:bg-[var(--hover)]"
                  }`}
                >
                  <span className="flex min-w-0 items-center gap-2">
                    {cmd.icon}
                    <span className="truncate">{cmd.label}</span>
                  </span>
                  {cmd.kbd && <span className="ds-kbd shrink-0">{cmd.kbd}</span>}
                </button>
              );
            })
          )}
        </div>

        {/* Right Pane: Live Block Spec + Morph Matrix + Ink Strip */}
        <div className="flex flex-col justify-between gap-2.5 border-t border-[var(--border-subtle)] bg-[var(--surface-subtle)] p-2.5 sm:col-span-5 sm:border-l sm:border-t-0">
          {/* Telemetry Spec */}
          <div className="space-y-1 font-mono text-[10.5px]">
            <div className="flex items-center justify-between text-[var(--muted)]">
              <span>BLOCK</span>
              <span className="font-semibold text-[var(--accent)] tabular-nums">
                #{String(blockInfo.index + 1).padStart(2, "0")}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-[var(--muted)]">TYPE</span>
              <span className="truncate font-semibold text-[var(--foreground)]">
                {actions.blockLabel}
              </span>
            </div>
            <div className="flex items-center justify-between text-[var(--muted)] tabular-nums">
              <span>SIZE</span>
              <span>
                {actions.words}w · {actions.chars}ch
              </span>
            </div>
          </div>

          {/* 3x3 Quick Morph Matrix */}
          {actions.canConvert && (
            <div>
              <div className="ds-eyebrow mb-1">Morph</div>
              <div className="grid grid-cols-3 gap-1">
                {actions.turnIntoOptions.map((opt) => {
                  const Icon = opt.icon;
                  const active = actions.currentOptionId === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      title={opt.label}
                      aria-label={opt.label}
                      onClick={() => actions.handleTurnInto(opt)}
                      className={`flex h-7 items-center justify-center rounded-md border text-[11px] transition-colors ${
                        active
                          ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]"
                          : "border-[var(--border)] bg-[var(--surface)] text-[var(--muted-strong)] hover:text-[var(--foreground)]"
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5" />
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Compact Ink & Highlight Dots */}
          {actions.canColor && (
            <div>
              <div className="ds-eyebrow mb-1">Text &amp; Highlight Color</div>
              <div className="grid grid-cols-5 gap-1">
                {BLOCK_TEXT_COLORS.map((c) => (
                  <button
                    key={c.name}
                    type="button"
                    title={`${c.name} text`}
                    aria-label={`${c.name} text color`}
                    onClick={() => actions.handleApplyTextColor(c.value)}
                    className="flex h-5 items-center justify-center rounded border border-[var(--border)] bg-[var(--surface)] font-mono text-[10px] font-bold"
                    style={{ color: c.value || "var(--foreground)" }}
                  >
                    A
                  </button>
                ))}
                {BLOCK_BG_COLORS.map((bg) => (
                  <button
                    key={bg.name}
                    type="button"
                    title={bg.name}
                    aria-label={bg.name}
                    onClick={() => actions.handleApplyBgColor(bg.value)}
                    className="h-5 rounded border border-[var(--border)]"
                    style={{ backgroundColor: bg.value || "var(--surface-subtle)" }}
                  />
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}
