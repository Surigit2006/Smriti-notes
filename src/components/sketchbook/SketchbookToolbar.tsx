"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  ArrowRight,
  ArrowUpRight,
  Circle,
  Diamond,
  FileText,
  Hand,
  ImagePlus,
  Lasso,
  Link2,
  Minus,
  MousePointer2,
  Paperclip,
  Plus,
  Shapes,
  SlidersHorizontal,
  Sparkles,
  Square,
  StickyNote,
  Triangle,
  Type,
  Upload,
} from "lucide-react";
import type {
  ScrapbookClipVariant,
  SketchPencilTexture,
  WorkbenchFontFamily,
  WorkbenchStroke,
} from "@/database/dexie";
import type { SketchDockStyle } from "@/settings/types";

export type SketchbookTool =
  | "pen"
  | "fountain"
  | "pencil"
  | "brush"
  | "highlighter"
  | "eraser"
  | "lasso"
  | "select"
  | "pan"
  | "line"
  | "arrow"
  | "rect"
  | "ellipse"
  | "diamond"
  | "triangle"
  | "text";

export function isShapeTool(
  tool: string,
): tool is "rect" | "diamond" | "ellipse" | "triangle" | "arrow" | "line" {
  return (
    tool === "rect" ||
    tool === "diamond" ||
    tool === "ellipse" ||
    tool === "triangle" ||
    tool === "arrow" ||
    tool === "line"
  );
}

export function isFreehandInkTool(
  tool: string,
): tool is "pen" | "fountain" | "pencil" | "brush" | "highlighter" {
  return (
    tool === "pen" ||
    tool === "fountain" ||
    tool === "pencil" ||
    tool === "brush" ||
    tool === "highlighter"
  );
}

export function getSketchFontClass(font?: WorkbenchFontFamily): string {
  switch (font) {
    case "sans":
      return "font-excalidraw-sans";
    case "serif":
      return "font-excalidraw-serif";
    case "script":
      return "font-excalidraw-script";
    case "mono":
      return "font-excalidraw-mono";
    case "virgil":
    default:
      return "font-excalidraw-virgil";
  }
}

export const QUICK_INK_COLORS = [
  { label: "Ink", light: "#1e293b", dark: "#e2e8f0" },
  { label: "Cobalt", light: "#2563eb", dark: "#60a5fa" },
  { label: "Emerald", light: "#16a34a", dark: "#34d399" },
  { label: "Crimson", light: "#dc2626", dark: "#fb7185" },
  { label: "Amber", light: "#d97706", dark: "#fbbf24" },
  { label: "Violet", light: "#7c3aed", dark: "#a78bfa" },
];

export const EXPANDED_INK_COLORS = [
  { label: "Obsidian", hex: "#1e293b" },
  { label: "Chalk", hex: "#f8fafc" },
  { label: "Slate", hex: "#64748b" },
  { label: "Cobalt", hex: "#2563eb" },
  { label: "Sky", hex: "#0284c7" },
  { label: "Teal", hex: "#0d9488" },
  { label: "Emerald", hex: "#16a34a" },
  { label: "Lime", hex: "#65a30d" },
  { label: "Gold", hex: "#eab308" },
  { label: "Orange", hex: "#ea580c" },
  { label: "Crimson", hex: "#dc2626" },
  { label: "Rose", hex: "#e11d48" },
  { label: "Magenta", hex: "#c026d3" },
  { label: "Violet", hex: "#7c3aed" },
  { label: "Brown", hex: "#78350f" },
  { label: "Terracotta", hex: "#b45309" },
];

const SHAPE_TOOLS: Array<{
  id: "line" | "arrow" | "rect" | "ellipse" | "diamond" | "triangle";
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: "line", label: "Line (L)", icon: Minus },
  { id: "arrow", label: "Arrow (A)", icon: ArrowRight },
  { id: "rect", label: "Rectangle (R)", icon: Square },
  { id: "ellipse", label: "Ellipse (O)", icon: Circle },
  { id: "diamond", label: "Diamond (D)", icon: Diamond },
  { id: "triangle", label: "Triangle", icon: Triangle },
];

const FONT_OPTIONS: Array<{
  id: WorkbenchFontFamily;
  label: string;
  sampleClass: string;
}> = [
  { id: "virgil", label: "Hand", sampleClass: "font-excalidraw-virgil" },
  { id: "sans", label: "Sans", sampleClass: "font-excalidraw-sans" },
  { id: "serif", label: "Serif", sampleClass: "font-excalidraw-serif" },
  { id: "mono", label: "Mono", sampleClass: "font-excalidraw-mono" },
  { id: "script", label: "Script", sampleClass: "font-excalidraw-script" },
];

const PENCIL_TEXTURES: Array<{
  id: SketchPencilTexture;
  label: string;
  desc: string;
}> = [
  { id: "graphite", label: "Graphite Line", desc: "Outlines, details, hatching" },
  { id: "sketch-core", label: "Sketch Core", desc: "Soft shadows & chalk grain" },
  { id: "velvet", label: "Velvet Lead", desc: "Soft shading & faded edges" },
];

/** Tactile minimalist vertical pen/pencil/brush nib SVG inspired by studio docks */
function ToolNibSvg({
  kind,
  color,
  orientation = "vertical",
}: {
  kind: "pen" | "fountain" | "pencil" | "brush" | "highlighter" | "eraser";
  color: string;
  orientation?: "vertical" | "horizontal";
}) {
  const rotateClass = orientation === "horizontal" ? "rotate-90" : "";
  if (kind === "fountain") {
    return (
      <svg
        viewBox="0 0 28 36"
        className={`h-7 w-5 transition-transform ${rotateClass}`}
        aria-hidden="true"
      >
        <path
          d="M14 2L19 14L17.5 18H10.5L9 14L14 2Z"
          fill="#e2e8f0"
          stroke="#475569"
          strokeWidth="1.3"
        />
        <line x1="14" y1="2.5" x2="14" y2="12.5" stroke="#475569" strokeWidth="1.2" />
        <circle cx="14" cy="13" r="1.4" fill={color} />
        <rect x="8.5" y="18" width="11" height="3" rx="1" fill="#334155" />
        <rect
          x="8"
          y="21"
          width="12"
          height="14"
          rx="2"
          fill="var(--surface)"
          stroke="var(--border)"
          strokeWidth="1.2"
        />
        <rect x="8" y="24" width="12" height="2.4" fill={color} />
      </svg>
    );
  }
  if (kind === "pencil") {
    return (
      <svg
        viewBox="0 0 28 36"
        className={`h-7 w-5 transition-transform ${rotateClass}`}
        aria-hidden="true"
      >
        <polygon points="14,2 19,11 9,11" fill="#f3d2b3" stroke="#94a3b8" strokeWidth="1" />
        <polygon points="14,2 16.2,6.2 11.8,6.2" fill={color} />
        <rect
          x="9"
          y="11"
          width="10"
          height="24"
          rx="1.5"
          fill="#f8fafc"
          stroke="#94a3b8"
          strokeWidth="1.2"
        />
        <line x1="12.3" y1="11" x2="12.3" y2="35" stroke="#cbd5e1" strokeWidth="1" />
        <line x1="15.7" y1="11" x2="15.7" y2="35" stroke="#cbd5e1" strokeWidth="1" />
        <rect x="9" y="14" width="10" height="3" fill={color} opacity="0.85" />
      </svg>
    );
  }
  if (kind === "brush") {
    return (
      <svg
        viewBox="0 0 28 36"
        className={`h-7 w-5 transition-transform ${rotateClass}`}
        aria-hidden="true"
      >
        <path
          d="M14 2C11.5 6.5 9.8 10 10.2 13.5C10.5 15.5 12 16.5 14 16.5C16 16.5 17.5 15.5 17.8 13.5C18.2 10 16.5 6.5 14 2Z"
          fill={color}
        />
        <rect x="10" y="16.5" width="8" height="4.5" rx="1" fill="#cbd5e1" stroke="#64748b" strokeWidth="1" />
        <rect
          x="9.2"
          y="21"
          width="9.6"
          height="14"
          rx="2"
          fill="#f1f5f9"
          stroke="#94a3b8"
          strokeWidth="1.1"
        />
      </svg>
    );
  }
  if (kind === "highlighter") {
    return (
      <svg
        viewBox="0 0 28 36"
        className={`h-7 w-5 transition-transform ${rotateClass}`}
        aria-hidden="true"
      >
        <polygon points="10.5,5 17.5,2.5 17.5,10 10.5,10" fill={color} opacity="0.9" />
        <rect x="9.5" y="10" width="9" height="4" rx="1" fill="#334155" />
        <rect
          x="8"
          y="14"
          width="12"
          height="21"
          rx="2.5"
          fill="#f8fafc"
          stroke="#94a3b8"
          strokeWidth="1.2"
        />
        <rect x="8" y="17.5" width="12" height="3.5" fill={color} opacity="0.8" />
      </svg>
    );
  }
  if (kind === "eraser") {
    return (
      <svg
        viewBox="0 0 28 36"
        className={`h-7 w-5 transition-transform ${rotateClass}`}
        aria-hidden="true"
      >
        <rect
          x="8.5"
          y="3.5"
          width="11"
          height="11.5"
          rx="2.5"
          fill="#fda4af"
          stroke="#e11d48"
          strokeWidth="1"
        />
        <rect x="8.5" y="13.5" width="11" height="3" fill="#94a3b8" />
        <rect
          x="8.5"
          y="16.5"
          width="11"
          height="18.5"
          rx="1.5"
          fill="#f8fafc"
          stroke="#94a3b8"
          strokeWidth="1.2"
        />
      </svg>
    );
  }
  // Fine pen
  return (
    <svg
      viewBox="0 0 28 36"
      className={`h-7 w-5 transition-transform ${rotateClass}`}
      aria-hidden="true"
    >
      <path d="M14 2L17 10H11L14 2Z" fill="#cbd5e1" stroke="#64748b" strokeWidth="1" />
      <circle cx="14" cy="3.2" r="1.4" fill={color} />
      <rect x="9.5" y="10" width="9" height="4" rx="1" fill="#e2e8f0" stroke="#94a3b8" strokeWidth="1" />
      <rect
        x="8.5"
        y="14"
        width="11"
        height="21"
        rx="2"
        fill="#f8fafc"
        stroke="#94a3b8"
        strokeWidth="1.2"
      />
      <rect x="8.5" y="16" width="11" height="2.4" fill={color} />
    </svg>
  );
}

interface SketchbookToolbarProps {
  tool: SketchbookTool;
  onSelectTool: (tool: SketchbookTool) => void;
  strokeColor: string;
  onSelectColor: (color: string) => void;
  strokeWidth: number;
  onSelectWidth: (width: number) => void;
  brushOpacity: number;
  onSelectOpacity: (opacity: number) => void;
  pencilTexture: SketchPencilTexture;
  onSelectPencilTexture: (texture: SketchPencilTexture) => void;
  fillStyle: NonNullable<WorkbenchStroke["fillStyle"]>;
  onSelectFillStyle: (fillStyle: NonNullable<WorkbenchStroke["fillStyle"]>) => void;
  fillColor: string;
  onSelectFillColor: (color: string) => void;
  strokeStyle: NonNullable<WorkbenchStroke["strokeStyle"]>;
  onSelectStrokeStyle: (style: NonNullable<WorkbenchStroke["strokeStyle"]>) => void;
  crispShapes: boolean;
  onToggleCrispShapes: () => void;
  fontFamily: WorkbenchFontFamily;
  onSelectFontFamily: (font: WorkbenchFontFamily) => void;
  fontSize: number;
  onSelectFontSize: (size: number) => void;
  dockStyle: SketchDockStyle;
  onInsertImage?: () => void;
  onInsertClipping?: (variant: ScrapbookClipVariant) => void;
  connectTool?: {
    active: boolean;
    onSelect: () => void;
  };
  workbenchInsertItems?: {
    onAddSticky: () => void;
    onAddPage: () => void;
    onAddLink: () => void;
    onUploadFiles: () => void;
  };
  compactOptionsMenu?: (closeMenu: () => void) => React.ReactNode;
  isDark: boolean;
}

export function SketchbookToolbar({
  tool,
  onSelectTool,
  strokeColor,
  onSelectColor,
  strokeWidth,
  onSelectWidth,
  brushOpacity,
  onSelectOpacity,
  pencilTexture,
  onSelectPencilTexture,
  fillStyle,
  onSelectFillStyle,
  fillColor,
  onSelectFillColor,
  strokeStyle,
  onSelectStrokeStyle,
  crispShapes,
  onToggleCrispShapes,
  fontFamily,
  onSelectFontFamily,
  fontSize,
  onSelectFontSize,
  dockStyle,
  onInsertImage,
  onInsertClipping,
  connectTool,
  workbenchInsertItems,
  compactOptionsMenu,
  isDark,
}: SketchbookToolbarProps) {
  const [openPopover, setOpenPopover] = useState<
    "width" | "shapes" | "colors" | "studio" | "insert" | "options" | null
  >(null);
  const [studioTab, setStudioTab] = useState<"brushes" | "canvas">("brushes");
  const dockRef = useRef<HTMLDivElement>(null);

  // Automatically close any dock tool/width popover when clicking or drawing on canvas or pressing Escape
  useEffect(() => {
    if (!openPopover) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!dockRef.current?.contains(event.target as Node)) {
        setOpenPopover(null);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpenPopover(null);
      }
    };
    window.addEventListener("pointerdown", onPointerDown, true);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("pointerdown", onPointerDown, true);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [openPopover]);

  if (dockStyle === "excalidraw-board" && !connectTool) {
    if (!compactOptionsMenu) return null;
    return (
      <div
        ref={dockRef}
        data-sketchbook-ui="true"
        className="absolute bottom-3 right-3 z-30 lg:hidden"
      >
        {openPopover === "options" && (
          <div className="ds-popover ds-popover-enter mb-2 max-h-[70dvh] w-72 overflow-y-auto rounded-2xl border border-[var(--border)] bg-[var(--surface)]/98 p-2.5 shadow-2xl backdrop-blur-xl">
            {compactOptionsMenu(() => setOpenPopover(null))}
          </div>
        )}
        <button
          type="button"
          onClick={() =>
            setOpenPopover((p) => (p === "options" ? null : "options"))
          }
          className="flex h-9 items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--surface)]/95 px-3 text-xs font-medium text-[var(--foreground)] shadow-lg backdrop-blur-xl"
        >
          <SlidersHorizontal className="h-3.5 w-3.5" />
          <span>Style &amp; Options</span>
        </button>
      </div>
    );
  }

  const isSideDock = dockStyle === "side-left";
  const isShapeActive = !connectTool?.active && SHAPE_TOOLS.some((s) => s.id === tool);
  const ActiveShapeIcon =
    SHAPE_TOOLS.find((s) => s.id === tool)?.icon ?? Shapes;

  const toolBtn = (active: boolean) =>
    `flex shrink-0 items-center justify-center rounded-xl transition-all duration-150 hover:scale-105 active:scale-95 ${
      isSideDock
        ? "h-8 w-8"
        : "h-7 w-[26px] [&>svg]:h-3.5 [&>svg]:w-3.5 lg:h-8 lg:w-8 lg:[&>svg]:h-4 lg:[&>svg]:w-4"
    } ${
      active
        ? "bg-[var(--accent)] text-[var(--accent-foreground)] shadow-xs"
        : "text-[var(--muted)] hover:-translate-y-0.5 hover:bg-[var(--hover)] hover:text-[var(--foreground)]"
    }`;

  const togglePopover = (
    panel: "width" | "shapes" | "colors" | "studio" | "insert",
  ) => {
    setOpenPopover((prev) => (prev === panel ? null : panel));
  };

  const popoverPositionClass = isSideDock
    ? "ds-popover ds-popover-enter absolute left-[calc(100%+10px)] top-1/2 -translate-y-1/2 max-h-[75vh] overflow-y-auto"
    : "relative mb-2 max-h-[52dvh] w-[min(22rem,calc(100vw-24px))] overflow-y-auto";

  const drawInstruments: Array<{
    id: "pen" | "fountain" | "pencil" | "brush" | "highlighter" | "eraser";
    label: string;
  }> = [
    { id: "pen", label: "Fine Pen (P)" },
    { id: "fountain", label: "Fountain Nib" },
    { id: "pencil", label: "Textured Pencil" },
    { id: "brush", label: "Watercolor Brush" },
    { id: "highlighter", label: "Highlighter (M)" },
    { id: "eraser", label: "Swipe Eraser (E)" },
  ];

  const activeInstrumentMeta = drawInstruments.find((inst) => inst.id === tool);

  return (
    <div
      ref={dockRef}
      data-sketchbook-ui="true"
      data-workbench-ui="true"
      data-testid="sketch-dock"
      onPointerDown={(e) => e.stopPropagation()}
      className={
        isSideDock
          ? "absolute left-3 top-[calc(50%+24px)] z-30 flex -translate-y-1/2 flex-col items-center"
          : "absolute bottom-3 left-1/2 z-30 flex max-w-[calc(100%-16px)] -translate-x-1/2 flex-col items-center"
      }
    >
      {/* Quick Stroke Width & Instrument Context Menu */}
      {openPopover === "width" && activeInstrumentMeta && (
        <div
          data-testid="sketch-tool-width-popover"
          className={`z-40 w-64 rounded-2xl border border-[var(--border)] bg-[var(--surface)]/98 p-2.5 shadow-2xl backdrop-blur-xl ${popoverPositionClass}`}
        >
          {/* Mobile-only compact instrument switcher */}
          {!isSideDock && (
            <div className="mb-2.5 flex items-center justify-between gap-1 border-b border-[var(--border-subtle)] pb-2 sm:hidden">
              {drawInstruments.map((inst) => {
                const selected = !connectTool?.active && tool === inst.id;
                return (
                  <button
                    key={inst.id}
                    type="button"
                    title={inst.label}
                    aria-label={`Select ${inst.label}`}
                    onClick={() => onSelectTool(inst.id)}
                    className={`flex h-9 w-9 items-center justify-center rounded-xl transition-colors ${
                      selected
                        ? "bg-[var(--accent)]/15 ring-1 ring-[var(--accent)]"
                        : "hover:bg-[var(--hover)]"
                    }`}
                  >
                    <ToolNibSvg kind={inst.id} color={strokeColor} orientation="vertical" />
                  </button>
                );
              })}
            </div>
          )}

          <div className="mb-2 flex items-center justify-between gap-2">
            <span className="truncate text-[11px] font-semibold uppercase tracking-wider text-[var(--muted)]">
              {activeInstrumentMeta.label.replace(/\s*\([^)]*\)/, "")} Width
            </span>
            <span className="text-[11px] font-medium tabular-nums text-[var(--foreground)]">
              {strokeWidth}px
            </span>
          </div>

          <div className="flex items-center justify-between gap-1">
            {[1.5, 3, 5, 8, 13].map((w) => (
              <button
                key={w}
                type="button"
                data-testid={`sketch-width-preset-${w}`}
                title={`${w}px`}
                aria-label={`Stroke width ${w}px`}
                onClick={() => {
                  onSelectWidth(w);
                  setOpenPopover(null);
                }}
                className={`flex h-8 flex-1 items-center justify-center rounded-xl transition-all hover:scale-105 ${
                  Math.abs(strokeWidth - w) < 0.8
                    ? "bg-[var(--active)] ring-1 ring-[var(--accent)]"
                    : "bg-[var(--surface-subtle)] hover:bg-[var(--hover)]"
                }`}
              >
                <span
                  className="rounded-full"
                  style={{
                    width: Math.min(18, Math.max(4, w + 2)),
                    height: Math.min(18, Math.max(4, w + 2)),
                    backgroundColor:
                      tool === "eraser" ? "var(--muted)" : strokeColor,
                    opacity: tool === "highlighter" ? 0.55 : 1,
                  }}
                />
              </button>
            ))}
          </div>

          {tool !== "eraser" && (
            <div className="mt-2 border-t border-[var(--border-subtle)] pt-2">
              <div className="mb-1 flex items-center justify-between text-[10px] font-medium text-[var(--muted)]">
                <span>Opacity</span>
                <span className="tabular-nums">
                  {Math.round(brushOpacity * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={20}
                max={100}
                step={5}
                value={Math.round(brushOpacity * 100)}
                onChange={(e) => onSelectOpacity(Number(e.target.value) / 100)}
                className="h-1.5 w-full cursor-pointer accent-[var(--accent)]"
                aria-label="Quick ink opacity"
              />
            </div>
          )}
        </div>
      )}

      {/* Contextual Panels (Floating Side Popover for Side Dock, Inline Attached Shelf for Bottom Dock) */}
      {openPopover === "shapes" && (
        <div
          className={`z-40 w-72 rounded-2xl border border-[var(--border)] bg-[var(--surface)]/98 p-3 shadow-2xl backdrop-blur-xl ${popoverPositionClass}`}
        >
          <div className="mb-2 flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--muted)]">
              Excalidraw Shapes
            </span>
            <button
              type="button"
              onClick={onToggleCrispShapes}
              className={`rounded-lg px-2 py-0.5 text-[11px] font-medium transition-colors ${
                crispShapes
                  ? "bg-[var(--accent)] text-[var(--accent-foreground)]"
                  : "bg-[var(--surface-subtle)] text-[var(--muted)] hover:text-[var(--foreground)]"
              }`}
            >
              {crispShapes ? "Clean" : "Hand-Drawn"}
            </button>
          </div>
          <div className="grid grid-cols-6 gap-1">
            {SHAPE_TOOLS.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  title={item.label}
                  onClick={() => {
                    onSelectTool(item.id);
                    setOpenPopover(null);
                  }}
                  className={toolBtn(tool === item.id)}
                >
                  <Icon className="h-4 w-4" />
                </button>
              );
            })}
          </div>

          <div className="mt-3 grid grid-cols-2 gap-2 border-t border-[var(--border-subtle)] pt-2.5">
            <div>
              <div className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-[var(--muted)]">
                Fill
              </div>
              <div className="grid grid-cols-2 gap-1">
                {(["none", "hachure", "cross-hatch", "solid"] as const).map(
                  (fs) => (
                    <button
                      key={fs}
                      type="button"
                      onClick={() => onSelectFillStyle(fs)}
                      className={`rounded-md px-1.5 py-1 text-[10px] font-medium capitalize transition-colors ${
                        fillStyle === fs
                          ? "bg-[var(--active)] text-[var(--foreground)]"
                          : "text-[var(--muted)] hover:bg-[var(--hover)]"
                      }`}
                    >
                      {fs === "cross-hatch" ? "Cross" : fs}
                    </button>
                  ),
                )}
              </div>
            </div>

            <div>
              <div className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-[var(--muted)]">
                Edge
              </div>
              <div className="grid grid-cols-3 gap-1">
                {(["solid", "dashed", "dotted"] as const).map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => onSelectStrokeStyle(st)}
                    className={`rounded-md px-1 py-1 text-[10px] font-medium capitalize transition-colors ${
                      strokeStyle === st
                        ? "bg-[var(--active)] text-[var(--foreground)]"
                        : "text-[var(--muted)] hover:bg-[var(--hover)]"
                    }`}
                  >
                    {st === "solid" ? "—" : st === "dashed" ? "--" : "···"}
                  </button>
                ))}
              </div>
              {fillStyle !== "none" && (
                <label className="mt-1.5 flex items-center gap-1.5 text-[10px] text-[var(--muted)]">
                  <span>Fill tint</span>
                  <input
                    type="color"
                    value={fillColor || strokeColor}
                    onChange={(e) => onSelectFillColor(e.target.value)}
                    className="h-4 w-6 cursor-pointer rounded border border-[var(--border)] bg-transparent p-0"
                  />
                </label>
              )}
            </div>
          </div>
        </div>
      )}

      {openPopover === "studio" && (
        <div
          className={`z-40 max-h-[65dvh] w-72 overflow-y-auto rounded-2xl border border-[var(--border)] bg-[var(--surface)]/98 p-3 shadow-2xl backdrop-blur-xl ${popoverPositionClass}`}
        >
          {compactOptionsMenu && (
            <div className="mb-2.5 grid grid-cols-2 gap-1 rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] p-1 lg:hidden">
              <button
                type="button"
                onClick={() => setStudioTab("brushes")}
                className={`rounded-lg py-1 text-[11px] font-semibold transition-colors ${
                  studioTab === "brushes"
                    ? "bg-[var(--surface)] text-[var(--foreground)] shadow-xs"
                    : "text-[var(--muted)] hover:text-[var(--foreground)]"
                }`}
              >
                Brushes &amp; Fonts
              </button>
              <button
                type="button"
                onClick={() => setStudioTab("canvas")}
                className={`rounded-lg py-1 text-[11px] font-semibold transition-colors ${
                  studioTab === "canvas"
                    ? "bg-[var(--surface)] text-[var(--foreground)] shadow-xs"
                    : "text-[var(--muted)] hover:text-[var(--foreground)]"
                }`}
              >
                Canvas Options
              </button>
            </div>
          )}

          {compactOptionsMenu && studioTab === "canvas" ? (
            <div className="lg:hidden">
              {compactOptionsMenu(() => setOpenPopover(null))}
            </div>
          ) : (
            <>
          {/* Pencil Textures */}
          <div className="mb-3">
            <div className="mb-1.5 flex items-center justify-between">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--muted)]">
                Pencil & Lead Texture
              </span>
              <span className="text-[10px] text-[var(--muted)]">
                {tool === "pencil" ? "Active" : "Switch to Pencil"}
              </span>
            </div>
            <div className="space-y-1">
              {PENCIL_TEXTURES.map((tex) => (
                <button
                  key={tex.id}
                  type="button"
                  onClick={() => {
                    onSelectPencilTexture(tex.id);
                    onSelectTool("pencil");
                  }}
                  className={`flex w-full items-center justify-between rounded-xl border px-2.5 py-1.5 text-left transition-colors ${
                    pencilTexture === tex.id && tool === "pencil"
                      ? "border-[var(--accent)] bg-[var(--accent)]/10 text-[var(--foreground)]"
                      : "border-transparent bg-[var(--surface-subtle)] text-[var(--muted)] hover:border-[var(--border)] hover:text-[var(--foreground)]"
                  }`}
                >
                  <div>
                    <div className="text-xs font-medium">{tex.label}</div>
                    <div className="text-[10px] opacity-75">{tex.desc}</div>
                  </div>
                  <span
                    className="h-1.5 w-12 rounded-full"
                    style={{
                      backgroundColor: strokeColor,
                      opacity:
                        tex.id === "graphite"
                          ? 0.9
                          : tex.id === "sketch-core"
                            ? 0.65
                            : 0.4,
                      filter: tex.id === "velvet" ? "blur(0.8px)" : undefined,
                    }}
                  />
                </button>
              ))}
            </div>
          </div>

          {/* Width Presets (5 Studio Steps like Image 4) */}
          <div className="mb-3 border-t border-[var(--border-subtle)] pt-2.5">
            <div className="mb-1.5 flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-[var(--muted)]">
              <span>Stroke Width</span>
              <span className="tabular-nums">{strokeWidth}px</span>
            </div>
            <div className="flex items-center justify-between gap-1">
              {[1.5, 3, 5, 8, 13].map((w) => (
                <button
                  key={w}
                  type="button"
                  onClick={() => onSelectWidth(w)}
                  className={`flex h-8 flex-1 items-center justify-center rounded-xl transition-colors ${
                    Math.abs(strokeWidth - w) < 0.8
                      ? "bg-[var(--active)] ring-1 ring-[var(--accent)]"
                      : "bg-[var(--surface-subtle)] hover:bg-[var(--hover)]"
                  }`}
                >
                  <span
                    className="rounded-full bg-[var(--foreground)]"
                    style={{
                      width: Math.min(18, Math.max(4, w + 2)),
                      height: Math.min(18, Math.max(4, w + 2)),
                    }}
                  />
                </button>
              ))}
            </div>
          </div>

          {/* Opacity Slider (like Image 4) */}
          <div className="mb-3 border-t border-[var(--border-subtle)] pt-2.5">
            <div className="mb-1 flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-[var(--muted)]">
              <span>Ink Opacity</span>
              <span className="tabular-nums">{Math.round(brushOpacity * 100)}%</span>
            </div>
            <input
              type="range"
              min={15}
              max={100}
              step={5}
              value={Math.round(brushOpacity * 100)}
              onChange={(e) => onSelectOpacity(Number(e.target.value) / 100)}
              className="h-1.5 w-full cursor-pointer accent-[var(--accent)]"
              aria-label="Ink opacity"
            />
          </div>

          {/* Font Family & Size */}
          <div className="border-t border-[var(--border-subtle)] pt-2.5">
            <div className="mb-1.5 flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-[var(--muted)]">
              <span>Typography</span>
              <span>{fontSize}px</span>
            </div>
            <div className="grid grid-cols-5 gap-1">
              {FONT_OPTIONS.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => onSelectFontFamily(f.id)}
                  className={`rounded-lg px-1 py-1 text-[11px] transition-colors ${f.sampleClass} ${
                    fontFamily === f.id
                      ? "bg-[var(--accent)] text-[var(--accent-foreground)] font-medium"
                      : "bg-[var(--surface-subtle)] text-[var(--muted)] hover:text-[var(--foreground)]"
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
            <div className="mt-1.5 flex items-center gap-1">
              {[14, 18, 24, 32].map((sz) => (
                <button
                  key={sz}
                  type="button"
                  onClick={() => onSelectFontSize(sz)}
                  className={`flex-1 rounded-md py-0.5 text-[10px] font-medium ${
                    fontSize === sz
                      ? "bg-[var(--active)] text-[var(--foreground)]"
                      : "text-[var(--muted)] hover:bg-[var(--hover)]"
                  }`}
                >
                  {sz}
                </button>
              ))}
            </div>
          </div>
            </>
          )}
        </div>
      )}

      {openPopover === "colors" && (
        <div
          className={`z-40 w-60 rounded-2xl border border-[var(--border)] bg-[var(--surface)]/98 p-3 shadow-2xl backdrop-blur-xl ${popoverPositionClass}`}
        >
          <div className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-[var(--muted)]">
            Studio Palette
          </div>
          <div className="grid grid-cols-4 gap-2">
            {EXPANDED_INK_COLORS.map((swatch) => {
              const active =
                strokeColor.toLowerCase() === swatch.hex.toLowerCase();
              return (
                <button
                  key={swatch.hex}
                  type="button"
                  title={swatch.label}
                  onClick={() => {
                    onSelectColor(swatch.hex);
                    setOpenPopover(null);
                  }}
                  style={{ backgroundColor: swatch.hex }}
                  className={`h-7 w-full rounded-xl border border-black/15 transition-transform hover:scale-105 ${
                    active
                      ? "ring-2 ring-[var(--accent)] ring-offset-2 ring-offset-[var(--surface)]"
                      : ""
                  }`}
                />
              );
            })}
          </div>
          <label className="mt-2.5 flex cursor-pointer items-center justify-between rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] px-2.5 py-1.5 text-xs text-[var(--foreground)] hover:border-[var(--accent)]">
            <span>Custom Spectrum</span>
            <input
              type="color"
              value={strokeColor}
              onChange={(e) => onSelectColor(e.target.value)}
              className="h-5 w-8 cursor-pointer rounded border-0 bg-transparent p-0"
            />
          </label>
        </div>
      )}

      {openPopover === "insert" && (
        <div
          className={`z-40 w-60 rounded-2xl border border-[var(--border)] bg-[var(--surface)]/98 p-2 shadow-2xl backdrop-blur-xl ${popoverPositionClass}`}
        >
          <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-[var(--muted)]">
            {workbenchInsertItems ? "Insert on Workbench" : "Insert on Sketch Page"}
          </div>

          {workbenchInsertItems && (
            <>
              <button
                type="button"
                data-testid="workbench-dock-add-sticky"
                onClick={() => {
                  workbenchInsertItems.onAddSticky();
                  setOpenPopover(null);
                }}
                className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-xs text-[var(--foreground)] hover:bg-[var(--hover)]"
              >
                <StickyNote className="h-4 w-4 text-amber-500" />
                <div>
                  <div className="font-medium">Quick Note</div>
                  <div className="text-[10px] text-[var(--muted)]">
                    Color-coded canvas note card
                  </div>
                </div>
              </button>
              <button
                type="button"
                data-testid="workbench-dock-add-page"
                onClick={() => {
                  workbenchInsertItems.onAddPage();
                  setOpenPopover(null);
                }}
                className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-xs text-[var(--foreground)] hover:bg-[var(--hover)]"
              >
                <FileText className="h-4 w-4 text-[var(--accent)]" />
                <div>
                  <div className="font-medium">Link Page Card</div>
                  <div className="text-[10px] text-[var(--muted)]">
                    Pin any existing page or sketch
                  </div>
                </div>
              </button>
              <button
                type="button"
                data-testid="workbench-dock-add-link"
                onClick={() => {
                  workbenchInsertItems.onAddLink();
                  setOpenPopover(null);
                }}
                className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-xs text-[var(--foreground)] hover:bg-[var(--hover)]"
              >
                <Link2 className="h-4 w-4 text-sky-500" />
                <div>
                  <div className="font-medium">Web / Video / Audio</div>
                  <div className="text-[10px] text-[var(--muted)]">
                    Embed link or media card
                  </div>
                </div>
              </button>
              <button
                type="button"
                data-testid="workbench-dock-upload-files"
                onClick={() => {
                  workbenchInsertItems.onUploadFiles();
                  setOpenPopover(null);
                }}
                className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-xs text-[var(--foreground)] hover:bg-[var(--hover)]"
              >
                <Upload className="h-4 w-4 text-emerald-500" />
                <div>
                  <div className="font-medium">Files / PDF / Media</div>
                  <div className="text-[10px] text-[var(--muted)]">
                    Upload local files onto board
                  </div>
                </div>
              </button>
              <div className="my-1 border-t border-[var(--border-subtle)]" />
            </>
          )}

          {onInsertClipping && (
            <>
              <button
                type="button"
                data-testid="sketch-insert-clipped-note"
                onClick={() => {
                  onInsertClipping("clipped-note");
                  setOpenPopover(null);
                }}
                className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-xs text-[var(--foreground)] hover:bg-[var(--hover)]"
              >
                <Paperclip className="h-4 w-4 text-emerald-500" />
                <div>
                  <div className="font-medium">Clipped Quick Note</div>
                  <div className="text-[10px] text-[var(--muted)]">
                    Pastel note with binder clip
                  </div>
                </div>
              </button>
              <button
                type="button"
                data-testid="sketch-insert-torn-paper"
                onClick={() => {
                  onInsertClipping("torn-paper");
                  setOpenPopover(null);
                }}
                className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-xs text-[var(--foreground)] hover:bg-[var(--hover)]"
              >
                <StickyNote className="h-4 w-4 text-amber-500" />
                <div>
                  <div className="font-medium">Torn Paper Clipping</div>
                  <div className="text-[10px] text-[var(--muted)]">
                    Kraft paper cutout + handwriting font
                  </div>
                </div>
              </button>
              <button
                type="button"
                data-testid="sketch-insert-taped-note"
                onClick={() => {
                  onInsertClipping("taped-note");
                  setOpenPopover(null);
                }}
                className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-xs text-[var(--foreground)] hover:bg-[var(--hover)]"
              >
                <Sparkles className="h-4 w-4 text-sky-500" />
                <div>
                  <div className="font-medium">Taped Scrapbook Card</div>
                  <div className="text-[10px] text-[var(--muted)]">
                    Card pinned with translucent tape
                  </div>
                </div>
              </button>
            </>
          )}
          <button
            type="button"
            onClick={() => {
              onSelectTool("text");
              setOpenPopover(null);
            }}
            className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-xs text-[var(--foreground)] hover:bg-[var(--hover)]"
          >
            <Type className="h-4 w-4 text-[var(--muted)]" />
            <div>
              <div className="font-medium">Direct Text Annotation</div>
              <div className="text-[10px] text-[var(--muted)]">
                Click anywhere on canvas to type
              </div>
            </div>
          </button>
          {onInsertImage && (
            <button
              type="button"
              data-testid="sketch-insert-image-btn"
              onClick={() => {
                onInsertImage();
                setOpenPopover(null);
              }}
              className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-xs text-[var(--foreground)] hover:bg-[var(--hover)]"
            >
              <ImagePlus className="h-4 w-4 text-[var(--accent)]" />
              <div>
                <div className="font-medium">Resizable Image</div>
                <div className="text-[10px] text-[var(--muted)]">
                  Drag corners to resize freely
                </div>
              </div>
            </button>
          )}
          {!isSideDock && (
            <div className="mt-1 flex items-center gap-1 border-t border-[var(--border-subtle)] pt-1.5 sm:hidden">
              <button
                type="button"
                onClick={() => {
                  onSelectTool("lasso");
                  setOpenPopover(null);
                }}
                className="flex flex-1 items-center justify-center gap-1 rounded-lg bg-[var(--surface-subtle)] px-2 py-1.5 text-[11px] font-medium text-[var(--foreground)] hover:bg-[var(--hover)]"
              >
                <Lasso className="h-3.5 w-3.5" />
                <span>Lasso</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setStudioTab("brushes");
                  setOpenPopover("studio");
                }}
                className="flex flex-1 items-center justify-center gap-1 rounded-lg bg-[var(--surface-subtle)] px-2 py-1.5 text-[11px] font-medium text-[var(--foreground)] hover:bg-[var(--hover)]"
              >
                <SlidersHorizontal className="h-3.5 w-3.5" />
                <span>Studio</span>
              </button>
              {compactOptionsMenu && (
                <button
                  type="button"
                  onClick={() => {
                    setStudioTab("canvas");
                    setOpenPopover("studio");
                  }}
                  className="flex flex-1 items-center justify-center gap-1 rounded-lg bg-[var(--surface-subtle)] px-2 py-1.5 text-[11px] font-medium text-[var(--foreground)] hover:bg-[var(--hover)]"
                >
                  <FileText className="h-3.5 w-3.5" />
                  <span>Canvas</span>
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {/* Main Adaptive Floating Dock */}
      <div
        className={
          isSideDock
            ? "flex max-h-[calc(100vh-120px)] flex-col items-center gap-1.5 overflow-y-auto rounded-[28px] border border-[var(--border)] bg-[var(--surface)]/92 px-2 py-3 shadow-2xl backdrop-blur-xl no-scrollbar"
            : "flex max-w-full flex-nowrap items-center gap-px rounded-[28px] border border-[var(--border)] bg-[var(--surface)]/92 px-1.5 py-1.5 shadow-2xl backdrop-blur-xl lg:gap-1 lg:px-3"
        }
      >
        {/* Selection, Lasso, Pan & Optional Workbench Connect */}
        <button
          type="button"
          title="Select, Move & Resize (V)"
          aria-label="Select"
          data-testid="sketch-tool-select"
          onClick={() => {
            onSelectTool("select");
            setOpenPopover(null);
          }}
          className={toolBtn(!connectTool?.active && tool === "select")}
        >
          <MousePointer2 className="h-4 w-4" />
        </button>

        <button
          type="button"
          title="Lasso Select (S)"
          aria-label="Lasso"
          onClick={() => {
            onSelectTool("lasso");
            setOpenPopover(null);
          }}
          className={`${toolBtn(!connectTool?.active && tool === "lasso")} ${!isSideDock ? "hidden sm:flex" : ""}`}
        >
          <Lasso className="h-4 w-4" />
        </button>

        <button
          type="button"
          title="Pan Canvas (H)"
          aria-label="Pan"
          onClick={() => {
            onSelectTool("pan");
            setOpenPopover(null);
          }}
          className={toolBtn(!connectTool?.active && tool === "pan")}
        >
          <Hand className="h-4 w-4" />
        </button>

        {connectTool && (
          <button
            type="button"
            title="Connect Cards (C)"
            aria-label="Connect Cards"
            data-testid="workbench-tool-connect"
            onClick={() => {
              connectTool.onSelect();
              setOpenPopover(null);
            }}
            className={toolBtn(connectTool.active)}
          >
            <ArrowUpRight className="h-4 w-4" />
          </button>
        )}

        <div
          className={
            isSideDock
              ? "my-0.5 h-px w-6 shrink-0 bg-[var(--border)]"
              : "mx-px h-5 w-px shrink-0 bg-[var(--border)] lg:mx-0.5 lg:h-6"
          }
        />

        {/* Illustrated Tactile Instruments */}
        <div
          className={
            isSideDock
              ? "flex flex-col items-center gap-1"
              : "flex shrink-0 items-end gap-px lg:gap-0.5"
          }
        >
          {drawInstruments.map((inst) => {
            const active = !connectTool?.active && tool === inst.id;
            const mobileInkTarget = (
              ["pen", "fountain", "pencil", "brush", "highlighter"].includes(tool)
                ? tool
                : "pen"
            ) as string;
            const showOnMobile =
              isSideDock || inst.id === mobileInkTarget || inst.id === "eraser";
            return (
              <button
                key={inst.id}
                type="button"
                title={inst.label}
                aria-label={inst.label}
                data-testid={`sketch-tool-${inst.id}`}
                onClick={() => {
                  const alreadyActive = active;
                  onSelectTool(inst.id);
                  if (isSideDock) {
                    setOpenPopover((prev) =>
                      alreadyActive && prev === "width" ? null : "width",
                    );
                  } else {
                    // Bottom dock uses direct tool selection without context menu popups
                    setOpenPopover(null);
                  }
                }}
                className={`group relative shrink-0 items-center justify-center rounded-xl transition-all duration-150 ease-out active:scale-95 ${
                  showOnMobile ? "flex" : "hidden sm:flex"
                } ${
                  isSideDock ? "h-8 w-10" : "h-8 w-[26px] lg:h-9 lg:w-8"
                } ${
                  active
                    ? isSideDock
                      ? "translate-x-1.5 scale-105 bg-[var(--accent)]/15 ring-1 ring-[var(--accent)]"
                      : "-translate-y-1.5 scale-105 bg-[var(--accent)]/14 ring-1 ring-[var(--accent)] shadow-sm"
                    : isSideDock
                      ? "opacity-85 hover:translate-x-1 hover:scale-105 hover:bg-[var(--hover)] hover:opacity-100"
                      : "opacity-85 hover:-translate-y-1 hover:scale-105 hover:bg-[var(--hover)] hover:opacity-100"
                }`}
              >
                <ToolNibSvg
                  kind={inst.id}
                  color={strokeColor}
                  orientation={isSideDock ? "horizontal" : "vertical"}
                />
              </button>
            );
          })}
        </div>

        <div
          className={
            isSideDock
              ? "my-0.5 h-px w-6 shrink-0 bg-[var(--border)]"
              : "mx-px h-5 w-px shrink-0 bg-[var(--border)] lg:mx-0.5 lg:h-6"
          }
        />

        {/* Excalidraw Shapes + Text + Studio Brush Popover */}
        <button
          type="button"
          title="Excalidraw Shapes & Fill"
          aria-label="Shapes"
          data-testid="sketch-tool-shapes"
          onClick={() => togglePopover("shapes")}
          className={toolBtn(isShapeActive || openPopover === "shapes")}
        >
          <ActiveShapeIcon className="h-4 w-4" />
        </button>

        <button
          type="button"
          title="Text Annotation (T)"
          aria-label="Text"
          data-testid="sketch-tool-text"
          onClick={() => {
            onSelectTool("text");
            setOpenPopover(null);
          }}
          className={`${toolBtn(!connectTool?.active && tool === "text")} ${!isSideDock ? "hidden sm:flex" : ""}`}
        >
          <Type className="h-4 w-4" />
        </button>

        <button
          type="button"
          title="Brush Texture, Width, Opacity & Fonts"
          aria-label="Studio Options"
          data-testid="sketch-dock-studio-btn"
          onClick={() => togglePopover("studio")}
          className={`${toolBtn(openPopover === "studio")} ${!isSideDock ? "hidden sm:flex" : ""}`}
        >
          <SlidersHorizontal className="h-4 w-4" />
        </button>

        <div
          className={
            isSideDock
              ? "my-0.5 h-px w-6 shrink-0 bg-[var(--border)]"
              : "mx-0.5 h-6 w-px shrink-0 bg-[var(--border)]"
          }
        />

        {/* Tactile Swatch Cluster + Rainbow Spectrum */}
        <div
          className={
            isSideDock
              ? "grid grid-cols-2 gap-1.5 py-0.5"
              : "flex shrink-0 items-center gap-1 px-0.5 sm:gap-1.5"
          }
        >
          {QUICK_INK_COLORS.slice(0, 5).map((swatch) => {
            const hex = isDark ? swatch.dark : swatch.light;
            const selected =
              strokeColor.toLowerCase() === swatch.light.toLowerCase() ||
              strokeColor.toLowerCase() === swatch.dark.toLowerCase();
            return (
              <button
                key={swatch.label}
                type="button"
                title={swatch.label}
                aria-label={`Color ${swatch.label}`}
                onClick={() => onSelectColor(hex)}
                style={{ backgroundColor: hex }}
                className={`${!isSideDock ? "hidden lg:block" : ""} h-4 w-4 shrink-0 rounded-full transition-transform hover:scale-125 ${
                  selected
                    ? "ring-2 ring-[var(--foreground)] ring-offset-2 ring-offset-[var(--surface)]"
                    : "opacity-85"
                }`}
              />
            );
          })}

          <button
            type="button"
            title="Full Palette & Custom Color"
            aria-label="More colors"
            data-testid="sketch-dock-colors-btn"
            onClick={() => togglePopover("colors")}
            className={`relative flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-white/60 shadow-xs transition-transform hover:scale-110 lg:h-5 lg:w-5 ${
              openPopover === "colors"
                ? "ring-2 ring-[var(--accent)] ring-offset-1"
                : ""
            }`}
            style={{
              background:
                "conic-gradient(from 0deg, #ef4444, #f59e0b, #22c55e, #3b82f6, #a855f7, #ec4899, #ef4444)",
            }}
          >
            <span
              aria-hidden="true"
              className="h-2.5 w-2.5 rounded-full border border-white lg:hidden"
              style={{ backgroundColor: strokeColor }}
            />
          </button>
        </div>

        <div
          className={
            isSideDock
              ? "my-0.5 h-px w-6 shrink-0 bg-[var(--border)]"
              : "mx-0.5 h-6 w-px shrink-0 bg-[var(--border)]"
          }
        />

        {/* + Insert Clipping Note / Resizable Image */}
        <button
          type="button"
          title="Insert Clipping Note or Image"
          aria-label="Insert on canvas"
          data-testid="sketch-dock-insert-btn"
          onClick={() => togglePopover("insert")}
          className={toolBtn(openPopover === "insert")}
        >
          <Plus className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
