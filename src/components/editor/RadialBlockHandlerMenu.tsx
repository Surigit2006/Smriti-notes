"use client";

import React, { useLayoutEffect, useState } from "react";
import { createPortal } from "react-dom";
import {
  ArrowDown,
  ArrowUp,
  Check,
  Copy,
  Eraser,
  Link2,
  Paintbrush,
  Plus,
  Repeat2,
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

const ORBIT_SIZE = 264;
const ORBIT_CENTER = ORBIT_SIZE / 2;
const ORBIT_RADIUS = 96;

type RadialDrawer = "turnInto" | "ink" | null;

export function RadialBlockHandlerMenu(props: SharedBlockMenuProps) {
  const { anchor, menuRef } = props;
  const actions = useBlockHandlerActions(props);

  const [drawer, setDrawer] = useState<RadialDrawer>(null);
  const [hoveredCaption, setHoveredCaption] = useState<string | null>(null);

  useLayoutEffect(() => {
    const el = menuRef.current;
    if (!el || typeof window === "undefined") return;
    const rect = el.getBoundingClientRect();
    const pad = 12;

    const left = Math.max(
      pad,
      Math.min(anchor.left - 44, window.innerWidth - rect.width - pad),
    );
    const top = Math.max(
      pad,
      Math.min(anchor.top - 96, window.innerHeight - rect.height - pad),
    );
    el.style.left = `${left}px`;
    el.style.top = `${top}px`;
  }, [anchor.left, anchor.top, drawer, menuRef]);

  if (typeof document === "undefined" || !actions.blockInfo) return null;

  const { blockInfo } = actions;
  const indexTag = `#${String(blockInfo.index + 1).padStart(2, "0")}`;

  const petals: Array<{
    id: string;
    label: string;
    angleDeg: number;
    icon: React.ReactNode;
    disabled?: boolean;
    active?: boolean;
    danger?: boolean;
    onClick: () => void;
  }> = [
    {
      id: "move-up",
      label: "Move up",
      angleDeg: -90,
      disabled: !blockInfo.canMoveUp,
      icon: <ArrowUp className="h-4 w-4" />,
      onClick: () => actions.handleMove("up"),
    },
    {
      id: "ink",
      label: "Ink & wash",
      angleDeg: -45,
      disabled: !actions.canColor,
      active: drawer === "ink",
      icon: <Paintbrush className="h-4 w-4" />,
      onClick: () =>
        setDrawer((prev) => (prev === "ink" ? null : "ink")),
    },
    {
      id: "turn-into",
      label: "Turn into",
      angleDeg: 0,
      disabled: !actions.canConvert,
      active: drawer === "turnInto",
      icon: <Repeat2 className="h-4 w-4" />,
      onClick: () =>
        setDrawer((prev) => (prev === "turnInto" ? null : "turnInto")),
    },
    {
      id: "duplicate",
      label: "Duplicate",
      angleDeg: 45,
      icon: <Copy className="h-4 w-4" />,
      onClick: actions.handleDuplicate,
    },
    {
      id: "move-down",
      label: "Move down",
      angleDeg: 90,
      disabled: !blockInfo.canMoveDown,
      icon: <ArrowDown className="h-4 w-4" />,
      onClick: () => actions.handleMove("down"),
    },
    {
      id: "delete",
      label: "Delete block",
      angleDeg: 135,
      danger: true,
      icon: <Trash2 className="h-4 w-4" />,
      onClick: actions.handleDelete,
    },
    {
      id: "copy",
      label: actions.hasText ? "Copy text" : "Copy link",
      angleDeg: 180,
      icon: actions.hasText ? (
        <Copy className="h-4 w-4" />
      ) : (
        <Link2 className="h-4 w-4" />
      ),
      onClick: () =>
        void (actions.hasText
          ? actions.handleCopyText()
          : actions.handleCopyLink()),
    },
    {
      id: "add-above",
      label: "Add above",
      angleDeg: -135,
      icon: <Plus className="h-4 w-4" />,
      onClick: actions.handleInsertAbove,
    },
  ];

  const centerReadout =
    hoveredCaption ??
    (actions.feedback === "text"
      ? "Copied text"
      : actions.feedback === "link"
        ? "Copied link"
        : `${actions.words}w · ${actions.chars}ch`);

  return createPortal(
    <div
      ref={menuRef}
      role="dialog"
      aria-label="Orbital radial block menu"
      data-testid="block-handler-menu"
      data-menu-style="radial"
      style={{
        position: "fixed",
        top: anchor.top,
        left: anchor.left,
        zIndex: 9999,
      }}
      className="flex flex-col items-center gap-2"
      onMouseDown={(e) => {
        e.preventDefault();
        e.stopPropagation();
      }}
    >
      {/* Orbital Halo Ring */}
      <div
        style={{ width: ORBIT_SIZE, height: ORBIT_SIZE }}
        className="relative select-none"
      >
        {/* Subtle dashed orbit track */}
        <div
          aria-hidden="true"
          className="ds-popover ds-popover-enter pointer-events-none absolute inset-4 rounded-full border border-dashed border-[var(--border-strong)] opacity-90"
        />

        {/* Core Hub */}
        <div
          style={{
            left: ORBIT_CENTER - 46,
            top: ORBIT_CENTER - 46,
            width: 92,
            height: 92,
          }}
          className="ds-popover absolute flex flex-col items-center justify-center rounded-full border-2 border-[var(--border-strong)] p-2 text-center shadow-lg"
        >
          <span className="font-mono text-[10px] font-bold text-[var(--accent)] tabular-nums">
            {indexTag}
          </span>
          <span className="mt-0.5 max-w-[74px] truncate text-[11px] font-semibold leading-tight text-[var(--foreground)]">
            {actions.blockLabel}
          </span>
          <span className="mt-0.5 max-w-[76px] truncate text-[9.5px] font-medium text-[var(--muted)] tabular-nums">
            {centerReadout}
          </span>
        </div>

        {/* 8 Orbit Petals */}
        {petals.map((petal) => {
          const rad = (petal.angleDeg * Math.PI) / 180;
          const cx = ORBIT_CENTER + ORBIT_RADIUS * Math.cos(rad);
          const cy = ORBIT_CENTER + ORBIT_RADIUS * Math.sin(rad);
          return (
            <button
              key={petal.id}
              type="button"
              role="menuitem"
              title={petal.label}
              aria-label={petal.label}
              disabled={petal.disabled}
              onMouseEnter={() => setHoveredCaption(petal.label)}
              onMouseLeave={() => setHoveredCaption(null)}
              onClick={petal.onClick}
              style={{
                left: cx - 20,
                top: cy - 20,
                width: 40,
                height: 40,
              }}
              className={`ds-popover absolute flex items-center justify-center rounded-full transition-transform hover:scale-110 disabled:cursor-not-allowed disabled:opacity-35 ${
                petal.danger
                  ? "text-[var(--danger)] hover:border-[var(--danger)] hover:bg-[var(--danger-soft)]"
                  : petal.active
                    ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]"
                    : "text-[var(--foreground)] hover:border-[var(--accent)] hover:text-[var(--accent)]"
              }`}
            >
              {petal.icon}
            </button>
          );
        })}
      </div>

      {/* Orbital Sub-Tray for Turn Into or Ink & Wash */}
      {drawer === "turnInto" && actions.canConvert && (
        <div
          role="menu"
          aria-label="Orbital block conversion"
          className="ds-popover ds-popover-enter flex max-w-[296px] flex-wrap items-center justify-center gap-1.5 rounded-3xl p-2"
        >
          {actions.turnIntoOptions.map((opt) => {
            const Icon = opt.icon;
            const active = actions.currentOptionId === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                role="menuitem"
                title={opt.label}
                aria-label={opt.label}
                onClick={() => actions.handleTurnInto(opt)}
                className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-medium transition-transform hover:scale-105 ${
                  active
                    ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]"
                    : "border-[var(--border)] bg-[var(--surface-subtle)] text-[var(--foreground)]"
                }`}
              >
                <Icon className="h-3 w-3" />
                <span>{opt.label.replace("Heading ", "H").replace("Bullet list", "Bullets").replace("Numbered list", "Numbers")}</span>
                {active && <Check className="h-2.5 w-2.5" />}
              </button>
            );
          })}
          {actions.hasText && (
            <button
              type="button"
              onClick={actions.handleClearFormatting}
              className="inline-flex items-center gap-1 rounded-full border border-[var(--border)] bg-[var(--surface-subtle)] px-2.5 py-1 text-[11px] font-medium text-[var(--muted-strong)] hover:text-[var(--foreground)]"
            >
              <Eraser className="h-3 w-3" />
              <span>Clear</span>
            </button>
          )}
        </div>
      )}

      {drawer === "ink" && actions.canColor && (
        <div className="ds-popover ds-popover-enter flex max-w-[296px] flex-col gap-1.5 rounded-3xl p-2.5">
          <div className="flex flex-wrap items-center justify-center gap-1">
            {BLOCK_TEXT_COLORS.map((c) => (
              <button
                key={c.name}
                type="button"
                aria-label={`${c.name} text color`}
                title={`${c.name} ink`}
                onClick={() => actions.handleApplyTextColor(c.value)}
                className="flex h-6 w-6 items-center justify-center rounded-full border border-[var(--border)] bg-[var(--surface-subtle)] text-[11px] font-bold transition-transform hover:scale-110"
                style={{ color: c.value || "var(--foreground)" }}
              >
                A
              </button>
            ))}
          </div>
          <div className="flex flex-wrap items-center justify-center gap-1">
            {BLOCK_BG_COLORS.map((bg) => (
              <button
                key={bg.name}
                type="button"
                aria-label={bg.name}
                title={bg.name}
                onClick={() => actions.handleApplyBgColor(bg.value)}
                className="h-6 w-6 rounded-full border border-[var(--border)] transition-transform hover:scale-110"
                style={{
                  backgroundColor: bg.value || "var(--surface-subtle)",
                }}
              />
            ))}
          </div>
        </div>
      )}
    </div>,
    document.body,
  );
}
