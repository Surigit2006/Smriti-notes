"use client";

import React, { useMemo } from "react";
import rough from "roughjs";
import { ArrowUpRight, MessageSquarePlus, X } from "lucide-react";

import type {
  StickyColor,
  WorkbenchCard,
  WorkbenchFontFamily,
} from "@/database/dexie";

export const EXCALIDRAW_STICKY_COLORS: Array<{
  id: StickyColor;
  label: string;
  swatch: string;
  bg: string;
  stroke: string;
}> = [
  {
    id: "amber",
    label: "Yellow",
    swatch: "#facc15",
    bg: "color-mix(in srgb, #fef08a 26%, var(--surface))",
    stroke: "#eab308",
  },
  {
    id: "sage",
    label: "Green",
    swatch: "#4ade80",
    bg: "color-mix(in srgb, #bbf7d0 24%, var(--surface))",
    stroke: "#22c55e",
  },
  {
    id: "sky",
    label: "Blue",
    swatch: "#38bdf8",
    bg: "color-mix(in srgb, #bae6fd 24%, var(--surface))",
    stroke: "#0ea5e9",
  },
  {
    id: "rose",
    label: "Pink",
    swatch: "#fb7185",
    bg: "color-mix(in srgb, #fecdd3 24%, var(--surface))",
    stroke: "#f43f5e",
  },
  {
    id: "lavender",
    label: "Purple",
    swatch: "#c084fc",
    bg: "color-mix(in srgb, #e9d5ff 24%, var(--surface))",
    stroke: "#a855f7",
  },
  {
    id: "sand",
    label: "Warm",
    swatch: "#d6d3d1",
    bg: "color-mix(in srgb, #e7e5e4 26%, var(--surface))",
    stroke: "#a8a29e",
  },
];

export function getStickyFontClass(font?: WorkbenchFontFamily): string {
  switch (font) {
    case "sans":
      return "font-excalidraw-sans";
    case "mono":
      return "font-excalidraw-mono";
    case "virgil":
    default:
      return "font-excalidraw-virgil";
  }
}

function getStickySizeClass(size?: "sm" | "md" | "lg"): string {
  switch (size) {
    case "sm":
      return "text-xs leading-snug";
    case "lg":
      return "text-base leading-relaxed";
    case "md":
    default:
      return "text-sm leading-relaxed";
  }
}

function hashSeed(id: string): number {
  let h = 17;
  for (let i = 0; i < id.length; i++) {
    h = (h * 31 + id.charCodeAt(i)) | 0;
  }
  return Math.abs(h) || 1;
}

interface ExcalidrawStickyCardProps {
  card: WorkbenchCard;
  isSelected: boolean;
  isConnectSource: boolean;
  onPointerDown: (e: React.PointerEvent<HTMLDivElement>) => void;
  onClick: (e: React.MouseEvent<HTMLDivElement>) => void;
  onContextMenu: (e: React.MouseEvent<HTMLDivElement>) => void;
  onUpdateCard: (id: string, changes: Partial<WorkbenchCard>) => void;
  onRemoveCard: (id: string) => void;
  onStartConnect: (cardId: string) => void;
  onCommentCard?: (card: WorkbenchCard) => void;
  onResizePointerDown: (e: React.PointerEvent<HTMLDivElement>) => void;
  onFocusBody?: (id: string) => void;
  onBlurBody?: (id: string) => void;
}

export function ExcalidrawStickyCard({
  card,
  isSelected,
  isConnectSource,
  onPointerDown,
  onClick,
  onContextMenu,
  onUpdateCard,
  onRemoveCard,
  onStartConnect,
  onCommentCard,
  onResizePointerDown,
  onFocusBody,
  onBlurBody,
}: ExcalidrawStickyCardProps) {
  const palette =
    EXCALIDRAW_STICKY_COLORS.find((c) => c.id === (card.color ?? "amber")) ??
    EXCALIDRAW_STICKY_COLORS[0];

  const font = card.fontFamily ?? "virgil";
  const fontSize = card.fontSize ?? "md";

  // Deterministic sketchy Excalidraw border via roughjs
  const sketchPaths = useMemo(() => {
    const gen = rough.generator();
    const drawable = gen.rectangle(2, 2, Math.max(40, card.width - 4), Math.max(40, card.height - 4), {
      seed: hashSeed(card.id),
      roughness: 1.35,
      bowing: 1.2,
      stroke: isConnectSource ? "var(--accent)" : palette.stroke,
      strokeWidth: isConnectSource || isSelected ? 2 : 1.4,
      fill: palette.bg,
      fillStyle: "solid",
    });
    return gen.toPaths(drawable);
  }, [card.id, card.width, card.height, palette.bg, palette.stroke, isConnectSource, isSelected]);

  return (
    <div
      style={{
        left: card.x,
        top: card.y,
        width: card.width,
        height: card.height,
        zIndex: card.zIndex ?? 1,
      }}
      onPointerDown={onPointerDown}
      onClick={onClick}
      onContextMenu={onContextMenu}
      className={`group absolute flex cursor-grab flex-col p-3.5 shadow-[4px_6px_14px_rgba(0,0,0,0.12)] transition-shadow hover:shadow-[6px_10px_20px_rgba(0,0,0,0.16)] active:cursor-grabbing ${
        isSelected ? "ring-1 ring-[var(--accent)]/60" : ""
      }`}
    >
      {/* Rough.js Sketchy Background & Border */}
      <svg
        className="pointer-events-none absolute inset-0 h-full w-full overflow-visible"
        width={card.width}
        height={card.height}
      >
        {sketchPaths.map((p, idx) => (
          <path
            key={idx}
            d={p.d}
            fill={p.fill || "none"}
            stroke={p.stroke || "none"}
            strokeWidth={p.strokeWidth}
          />
        ))}
      </svg>

      {/* Subtle top tape accent */}
      <div
        style={{ backgroundColor: palette.stroke }}
        className="pointer-events-none absolute left-1/2 top-0 h-2.5 w-12 -translate-x-1/2 -translate-y-1/2 rounded-xs opacity-45"
      />

      {/* Quick Note Controls Header (shown on hover) */}
      <div className="pointer-events-none relative z-10 mb-1.5 flex items-center justify-between gap-1 opacity-0 transition-opacity group-hover:pointer-events-auto group-hover:opacity-100 group-focus-within:pointer-events-auto group-focus-within:opacity-100">
        {/* Color Dots */}
        <div
          className="flex items-center gap-1"
          onPointerDown={(e) => e.stopPropagation()}
        >
          {EXCALIDRAW_STICKY_COLORS.map((c) => (
            <button
              key={c.id}
              type="button"
              title={c.label}
              onClick={(e) => {
                e.stopPropagation();
                onUpdateCard(card.id, { color: c.id });
              }}
              style={{ backgroundColor: c.swatch }}
              className={`h-3 w-3 rounded-full transition-transform hover:scale-125 ${
                (card.color ?? "amber") === c.id
                  ? "ring-2 ring-[var(--foreground)] ring-offset-1 ring-offset-[var(--surface)]"
                  : "opacity-70"
              }`}
            />
          ))}
        </div>

        {/* Font & Size Switcher + Actions */}
        <div
          className="flex items-center gap-0.5"
          onPointerDown={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            title="Switch font (Virgil / Sans / Mono)"
            onClick={(e) => {
              e.stopPropagation();
              const order: WorkbenchFontFamily[] = ["virgil", "sans", "mono"];
              const next = order[(order.indexOf(font) + 1) % order.length];
              onUpdateCard(card.id, { fontFamily: next });
            }}
            className="rounded px-1.5 py-0.5 text-[10px] font-semibold text-[var(--foreground)]/80 hover:bg-black/10 dark:hover:bg-white/10"
          >
            {font === "virgil" ? "Hand" : font === "sans" ? "Sans" : "Mono"}
          </button>

          <button
            type="button"
            title="Cycle text size"
            onClick={(e) => {
              e.stopPropagation();
              const sizes: Array<"sm" | "md" | "lg"> = ["sm", "md", "lg"];
              const next = sizes[(sizes.indexOf(fontSize) + 1) % sizes.length];
              onUpdateCard(card.id, { fontSize: next });
            }}
            className="rounded px-1 py-0.5 text-[10px] font-semibold uppercase text-[var(--foreground)]/80 hover:bg-black/10 dark:hover:bg-white/10"
          >
            {fontSize}
          </button>

          {onCommentCard && (
            <button
              type="button"
              title="Comment on card"
              onClick={(e) => {
                e.stopPropagation();
                onCommentCard(card);
              }}
              className="rounded p-1 text-[var(--muted)] hover:bg-black/10 hover:text-[var(--accent)] dark:hover:bg-white/10"
            >
              <MessageSquarePlus className="h-3 w-3" />
            </button>
          )}

          <button
            type="button"
            title="Connect to another card"
            onClick={(e) => {
              e.stopPropagation();
              onStartConnect(card.id);
            }}
            className="rounded p-1 text-[var(--muted)] hover:bg-black/10 hover:text-[var(--accent)] dark:hover:bg-white/10"
          >
            <ArrowUpRight className="h-3 w-3" />
          </button>

          <button
            type="button"
            title="Remove quick note"
            onClick={(e) => {
              e.stopPropagation();
              onRemoveCard(card.id);
            }}
            className="rounded p-1 text-[var(--muted)] hover:bg-black/10 hover:text-red-500 dark:hover:bg-white/10"
          >
            <X className="h-3 w-3" />
          </button>
        </div>
      </div>

      {/* Sticky Body Textarea */}
      <textarea
        value={card.content ?? ""}
        onChange={(e) => onUpdateCard(card.id, { content: e.target.value })}
        onFocus={() => onFocusBody?.(card.id)}
        onBlur={() => onBlurBody?.(card.id)}
        placeholder="Write a note..."
        onMouseDown={(e) => e.stopPropagation()}
        onPointerDown={(e) => e.stopPropagation()}
        className={`relative z-10 w-full flex-1 resize-none bg-transparent text-[var(--foreground)] placeholder:text-[var(--muted)]/60 focus:outline-none ${getStickyFontClass(font)} ${getStickySizeClass(fontSize)}`}
      />

      {/* Resize Handle */}
      <div
        onPointerDown={onResizePointerDown}
        title="Drag to resize"
        className="absolute bottom-2 right-2 z-10 h-3 w-3 cursor-nwse-resize rounded-sm border-b-2 border-r-2 border-[var(--muted)]/50 opacity-0 transition-opacity group-hover:opacity-100"
      />
    </div>
  );
}
