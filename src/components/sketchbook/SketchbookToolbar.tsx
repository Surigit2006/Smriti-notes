"use client";

import React, { useState } from "react";
import {
  ArrowRight,
  Circle,
  Diamond,
  Eraser,
  Hand,
  Highlighter,
  ImagePlus,
  Lasso,
  Minus,
  MousePointer2,
  Pen,
  Redo2,
  Shapes,
  Square,
  Type,
  Undo2,
} from "lucide-react";

export type SketchbookTool =
  | "pen"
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
  | "text";

export const QUICK_INK_COLORS = [
  { label: "Ink", light: "#1e293b", dark: "#e2e8f0" },
  { label: "Blue", light: "#2563eb", dark: "#38bdf8" },
  { label: "Green", light: "#16a34a", dark: "#34d399" },
  { label: "Red", light: "#dc2626", dark: "#fb7185" },
  { label: "Amber", light: "#d97706", dark: "#fbbf24" },
  { label: "Purple", light: "#7c3aed", dark: "#a78bfa" },
];

const SHAPE_TOOLS: Array<{
  id: "line" | "arrow" | "rect" | "ellipse" | "diamond";
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: "line", label: "Line", icon: Minus },
  { id: "arrow", label: "Arrow", icon: ArrowRight },
  { id: "rect", label: "Rectangle", icon: Square },
  { id: "ellipse", label: "Ellipse", icon: Circle },
  { id: "diamond", label: "Diamond", icon: Diamond },
];

interface SketchbookToolbarProps {
  tool: SketchbookTool;
  onSelectTool: (tool: SketchbookTool) => void;
  strokeColor: string;
  onSelectColor: (color: string) => void;
  strokeWidth: number;
  onSelectWidth: (width: number) => void;
  crispShapes: boolean;
  onToggleCrispShapes: () => void;
  stylusOnly: boolean;
  onToggleStylusOnly: () => void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onInsertImage: () => void;
  isDark: boolean;
}

export function SketchbookToolbar({
  tool,
  onSelectTool,
  strokeColor,
  onSelectColor,
  strokeWidth,
  onSelectWidth,
  crispShapes,
  onToggleCrispShapes,
  stylusOnly,
  onToggleStylusOnly,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  onInsertImage,
  isDark,
}: SketchbookToolbarProps) {
  const [shapesOpen, setShapesOpen] = useState(false);

  const isShapeActive = SHAPE_TOOLS.some((s) => s.id === tool);
  const ActiveShapeIcon =
    SHAPE_TOOLS.find((s) => s.id === tool)?.icon ?? Shapes;

  const toolBtn = (active: boolean) =>
    `flex h-8 w-8 shrink-0 items-center justify-center rounded-xl transition-colors ${
      active
        ? "bg-[var(--accent)] text-[var(--accent-foreground)] shadow-xs"
        : "text-[var(--muted)] hover:bg-[var(--hover)] hover:text-[var(--foreground)]"
    }`;

  return (
    <div
      data-sketchbook-ui="true"
      onPointerDown={(e) => e.stopPropagation()}
      className="relative z-30 flex items-center justify-center border-b border-[var(--border)] bg-[var(--surface)]/92 px-2 py-1.5 backdrop-blur-md"
    >
      <div className="hide-scrollbar flex max-w-full items-center gap-1 overflow-x-auto px-1">
        {/* Primary Ink & Navigation Tools */}
        <button
          type="button"
          title="Pen (P)"
          aria-label="Pen"
          onClick={() => {
            onSelectTool("pen");
            setShapesOpen(false);
          }}
          className={toolBtn(tool === "pen")}
        >
          <Pen className="h-4 w-4" />
        </button>

        <button
          type="button"
          title="Highlighter (M)"
          aria-label="Highlighter"
          onClick={() => {
            onSelectTool("highlighter");
            setShapesOpen(false);
          }}
          className={toolBtn(tool === "highlighter")}
        >
          <Highlighter className="h-4 w-4" />
        </button>

        <button
          type="button"
          title="Swipe Eraser (E)"
          aria-label="Swipe Eraser"
          onClick={() => {
            onSelectTool("eraser");
            setShapesOpen(false);
          }}
          className={toolBtn(tool === "eraser")}
        >
          <Eraser className="h-4 w-4" />
        </button>

        <button
          type="button"
          title="Lasso Select (S)"
          aria-label="Lasso Select"
          onClick={() => {
            onSelectTool("lasso");
            setShapesOpen(false);
          }}
          className={toolBtn(tool === "lasso")}
        >
          <Lasso className="h-4 w-4" />
        </button>

        <button
          type="button"
          title="Select & Move (V)"
          aria-label="Select & Move"
          onClick={() => {
            onSelectTool("select");
            setShapesOpen(false);
          }}
          className={toolBtn(tool === "select")}
        >
          <MousePointer2 className="h-4 w-4" />
        </button>

        <button
          type="button"
          title="Pan / Read-Only Lock (H)"
          aria-label="Pan Canvas"
          onClick={() => {
            onSelectTool("pan");
            setShapesOpen(false);
          }}
          className={toolBtn(tool === "pan")}
        >
          <Hand className="h-4 w-4" />
        </button>

        {/* Shapes Dropdown Trigger */}
        <button
          type="button"
          title="Shapes & Lines"
          aria-label="Shapes & Lines"
          onClick={() => setShapesOpen((open) => !open)}
          className={toolBtn(isShapeActive || shapesOpen)}
        >
          <ActiveShapeIcon className="h-4 w-4" />
        </button>

        <button
          type="button"
          title="Text Annotation (T)"
          aria-label="Text"
          onClick={() => {
            onSelectTool("text");
            setShapesOpen(false);
          }}
          className={toolBtn(tool === "text")}
        >
          <Type className="h-4 w-4" />
        </button>

        <button
          type="button"
          title="Insert image onto active sheet"
          aria-label="Insert image"
          onClick={onInsertImage}
          className={toolBtn(false)}
        >
          <ImagePlus className="h-4 w-4" />
        </button>

        <div className="mx-1 h-5 w-px shrink-0 bg-[var(--border)]" />

        {/* Quick Color Swatches (tablet-style quick ink dots) */}
        <div className="flex shrink-0 items-center gap-1.5 px-1">
          {QUICK_INK_COLORS.map((swatch) => {
            const hex = isDark ? swatch.dark : swatch.light;
            const selected =
              strokeColor.toLowerCase() === swatch.light.toLowerCase() ||
              strokeColor.toLowerCase() === swatch.dark.toLowerCase();
            return (
              <button
                key={swatch.label}
                type="button"
                title={swatch.label}
                aria-label={`Ink color ${swatch.label}`}
                onClick={() => onSelectColor(hex)}
                style={{ backgroundColor: hex }}
                className={`h-4 w-4 shrink-0 rounded-full transition-transform hover:scale-125 ${
                  selected
                    ? "ring-2 ring-[var(--foreground)] ring-offset-2 ring-offset-[var(--surface)]"
                    : "opacity-80"
                }`}
              />
            );
          })}

          <label
            title="Custom color"
            className="relative flex h-5 w-5 shrink-0 cursor-pointer items-center justify-center rounded-full border border-[var(--border)] bg-[var(--background)] text-[9px] font-bold text-[var(--muted)] hover:border-[var(--accent)]"
          >
            <span
              style={{ backgroundColor: strokeColor }}
              className="h-2.5 w-2.5 rounded-full"
            />
            <input
              type="color"
              value={strokeColor}
              onChange={(e) => onSelectColor(e.target.value)}
              aria-label="Custom ink color"
              className="sr-only"
            />
          </label>
        </div>

        <div className="mx-1 h-5 w-px shrink-0 bg-[var(--border)]" />

        {/* Stroke Width Presets */}
        <div className="flex shrink-0 items-center gap-0.5">
          {[
            { width: 2, label: "Fine" },
            { width: 4, label: "Medium" },
            { width: 7, label: "Bold" },
          ].map((preset) => (
            <button
              key={preset.width}
              type="button"
              title={`${preset.label} stroke (${preset.width}px)`}
              aria-label={`${preset.label} stroke`}
              onClick={() => onSelectWidth(preset.width)}
              className={`flex h-7 w-7 items-center justify-center rounded-lg transition-colors ${
                strokeWidth === preset.width
                  ? "bg-[var(--active)]"
                  : "hover:bg-[var(--hover)]"
              }`}
            >
              <span
                style={{
                  width: preset.width + 4,
                  height: preset.width + 4,
                }}
                className="rounded-full bg-[var(--foreground)]"
              />
            </button>
          ))}
        </div>

        <div className="mx-1 h-5 w-px shrink-0 bg-[var(--border)]" />

        {/* Stylus-Only Palm Rejection Toggle */}
        <button
          type="button"
          onClick={onToggleStylusOnly}
          title={
            stylusOnly
              ? "Stylus-only draw mode ON (touch pans, pen draws)"
              : "Stylus-only draw mode OFF (touch & pen both draw)"
          }
          className={`shrink-0 rounded-lg border px-2 py-1 text-[11px] font-medium transition-colors ${
            stylusOnly
              ? "border-[var(--accent)] bg-[var(--accent)]/15 text-[var(--accent)]"
              : "border-[var(--border)] text-[var(--muted)] hover:bg-[var(--hover)] hover:text-[var(--foreground)]"
          }`}
        >
          Stylus
        </button>

        <div className="mx-1 h-5 w-px shrink-0 bg-[var(--border)]" />

        {/* Undo / Redo */}
        <button
          type="button"
          disabled={!canUndo}
          onClick={onUndo}
          title="Undo (Ctrl+Z)"
          aria-label="Undo"
          className={`${toolBtn(false)} disabled:cursor-not-allowed disabled:opacity-35`}
        >
          <Undo2 className="h-4 w-4" />
        </button>

        <button
          type="button"
          disabled={!canRedo}
          onClick={onRedo}
          title="Redo (Ctrl+Shift+Z)"
          aria-label="Redo"
          className={`${toolBtn(false)} disabled:cursor-not-allowed disabled:opacity-35`}
        >
          <Redo2 className="h-4 w-4" />
        </button>
      </div>

      {/* Shapes Popover */}
      {shapesOpen && (
        <div
          onPointerDown={(e) => e.stopPropagation()}
          className="absolute top-[calc(100%+6px)] z-40 flex flex-wrap items-center gap-1 rounded-2xl border border-[var(--border)] bg-[var(--surface)]/95 p-1.5 shadow-xl backdrop-blur-md"
        >
          {SHAPE_TOOLS.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                title={item.label}
                onClick={() => {
                  onSelectTool(item.id);
                  setShapesOpen(false);
                }}
                className={toolBtn(tool === item.id)}
              >
                <Icon className="h-4 w-4" />
              </button>
            );
          })}
          <div className="mx-1 h-5 w-px bg-[var(--border)]" />
          <button
            type="button"
            onClick={onToggleCrispShapes}
            title="Toggle between hand-drawn sketchy shapes and crisp geometric shapes"
            className={`rounded-lg px-2 py-1 text-[11px] font-medium transition-colors ${
              crispShapes
                ? "bg-[var(--accent)] text-[var(--accent-foreground)]"
                : "text-[var(--muted)] hover:bg-[var(--hover)] hover:text-[var(--foreground)]"
            }`}
          >
            {crispShapes ? "Crisp" : "Sketchy"}
          </button>
        </div>
      )}
    </div>
  );
}
