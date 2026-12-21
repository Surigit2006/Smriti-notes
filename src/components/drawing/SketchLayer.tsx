"use client";

import React, { useMemo } from "react";
import rough from "roughjs";
import { getStroke } from "perfect-freehand";

import type { WorkbenchFontFamily, WorkbenchStroke } from "@/database/dexie";
import { getStrokeBounds, type Point } from "./lassoUtils";

export type ResizeHandle = "nw" | "ne" | "se" | "sw";

function getSvgPathFromStroke(stroke: number[][]): string {
  if (!stroke.length) return "";
  const d = stroke.reduce(
    (acc, [x0, y0], i, arr) => {
      const [x1, y1] = arr[(i + 1) % arr.length];
      acc.push(x0, y0, (x0 + x1) / 2, (y0 + y1) / 2);
      return acc;
    },
    ["M", ...stroke[0], "Q"] as Array<string | number>,
  );
  d.push("Z");
  return d.join(" ");
}

function pointsToSvgPath(points: Array<{ x: number; y: number }>): string {
  if (points.length === 0) return "";
  if (points.length === 1) {
    return `M ${points[0].x} ${points[0].y} L ${points[0].x + 0.1} ${points[0].y + 0.1}`;
  }
  return points
    .map((p, i) => `${i === 0 ? "M" : "L"} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
    .join(" ");
}

function hashSeed(id: string): number {
  let h = 31;
  for (let i = 0; i < id.length; i++) {
    h = (h * 37 + id.charCodeAt(i)) | 0;
  }
  return Math.abs(h) || 1;
}

function getStrokeDashArray(
  strokeStyle?: "solid" | "dashed" | "dotted",
  width = 2,
): number[] | undefined {
  if (strokeStyle === "dashed") return [width * 4, width * 3];
  if (strokeStyle === "dotted") return [width, width * 2.5];
  return undefined;
}

function getFontCss(font?: WorkbenchFontFamily): string {
  switch (font) {
    case "sans":
      return "var(--font-geist-sans), system-ui, sans-serif";
    case "serif":
      return "Georgia, 'Times New Roman', serif";
    case "script":
      return "'Snell Roundhand', 'Brush Script MT', 'Segoe Script', cursive";
    case "mono":
      return "var(--code-font)";
    case "virgil":
    default:
      return '"Virgil", "Comic Sans MS", cursive, sans-serif';
  }
}

function SketchElement({
  stroke,
  isSelected,
  isInMultiSelection,
  isEraser,
  isSelectMode,
  isTextEditable,
  isHiddenText,
  onSelect,
  onErase,
  onDoubleClick,
  onContextMenu,
  onStartDrag,
  onStartResize,
}: {
  stroke: WorkbenchStroke;
  isSelected: boolean;
  isInMultiSelection: boolean;
  isEraser: boolean;
  isSelectMode: boolean;
  isTextEditable?: boolean;
  isHiddenText?: boolean;
  onSelect: () => void;
  onErase: () => void;
  onDoubleClick?: () => void;
  onContextMenu: (e: React.MouseEvent<SVGGElement>) => void;
  onStartDrag: (e: React.PointerEvent<SVGGElement>) => void;
  onStartResize: (
    e: React.PointerEvent<SVGRectElement>,
    handle: ResizeHandle,
  ) => void;
}) {
  const roughPaths = useMemo(() => {
    const gen = rough.generator();
    const seed = stroke.seed ?? hashSeed(stroke.id);
    const options = {
      seed,
      roughness: stroke.roughness ?? 1.4,
      bowing: 1.1,
      stroke: stroke.color,
      strokeWidth: Math.max(1.5, stroke.width),
      fill:
        stroke.fillStyle && stroke.fillStyle !== "none"
          ? stroke.fillColor || stroke.color
          : undefined,
      fillStyle:
        stroke.fillStyle === "solid"
          ? ("solid" as const)
          : stroke.fillStyle === "hachure"
            ? ("hachure" as const)
            : stroke.fillStyle === "cross-hatch"
              ? ("cross-hatch" as const)
              : undefined,
      strokeLineDash: getStrokeDashArray(stroke.strokeStyle, stroke.width),
    };

    if (stroke.tool === "rect") {
      const x1 = stroke.x ?? 0;
      const y1 = stroke.y ?? 0;
      const x2 = stroke.endX ?? x1;
      const y2 = stroke.endY ?? y1;
      const drawable = gen.rectangle(
        Math.min(x1, x2),
        Math.min(y1, y2),
        Math.max(2, Math.abs(x2 - x1)),
        Math.max(2, Math.abs(y2 - y1)),
        options,
      );
      return gen.toPaths(drawable);
    }

    if (stroke.tool === "ellipse") {
      const x1 = stroke.x ?? 0;
      const y1 = stroke.y ?? 0;
      const x2 = stroke.endX ?? x1;
      const y2 = stroke.endY ?? y1;
      const cx = (x1 + x2) / 2;
      const cy = (y1 + y2) / 2;
      const w = Math.max(2, Math.abs(x2 - x1));
      const h = Math.max(2, Math.abs(y2 - y1));
      const drawable = gen.ellipse(cx, cy, w, h, options);
      return gen.toPaths(drawable);
    }

    if (stroke.tool === "diamond") {
      const x1 = stroke.x ?? 0;
      const y1 = stroke.y ?? 0;
      const x2 = stroke.endX ?? x1;
      const y2 = stroke.endY ?? y1;
      const minX = Math.min(x1, x2);
      const minY = Math.min(y1, y2);
      const maxX = Math.max(x1, x2);
      const maxY = Math.max(y1, y2);
      const cx = (minX + maxX) / 2;
      const cy = (minY + maxY) / 2;
      const drawable = gen.polygon(
        [
          [cx, minY],
          [maxX, cy],
          [cx, maxY],
          [minX, cy],
        ],
        options,
      );
      return gen.toPaths(drawable);
    }

    if (stroke.tool === "triangle") {
      const x1 = stroke.x ?? 0;
      const y1 = stroke.y ?? 0;
      const x2 = stroke.endX ?? x1;
      const y2 = stroke.endY ?? y1;
      const minX = Math.min(x1, x2);
      const minY = Math.min(y1, y2);
      const maxX = Math.max(x1, x2);
      const maxY = Math.max(y1, y2);
      const cx = (minX + maxX) / 2;
      const drawable = gen.polygon(
        [
          [cx, minY],
          [maxX, maxY],
          [minX, maxY],
        ],
        options,
      );
      return gen.toPaths(drawable);
    }

    if (stroke.tool === "line" || stroke.tool === "arrow") {
      const x1 = stroke.x ?? 0;
      const y1 = stroke.y ?? 0;
      const x2 = stroke.endX ?? x1;
      const y2 = stroke.endY ?? y1;
      const lineDrawable = gen.line(x1, y1, x2, y2, options);
      const paths = gen.toPaths(lineDrawable);

      if (stroke.tool === "arrow") {
        const angle = Math.atan2(y2 - y1, x2 - x1);
        const headLen = Math.max(12, stroke.width * 3.5);
        const a1 = angle - Math.PI / 6;
        const a2 = angle + Math.PI / 6;
        const wing1 = gen.line(
          x2,
          y2,
          x2 - headLen * Math.cos(a1),
          y2 - headLen * Math.sin(a1),
          { ...options, fill: undefined },
        );
        const wing2 = gen.line(
          x2,
          y2,
          x2 - headLen * Math.cos(a2),
          y2 - headLen * Math.sin(a2),
          { ...options, fill: undefined },
        );
        paths.push(...gen.toPaths(wing1), ...gen.toPaths(wing2));
      }

      return paths;
    }

    return null;
  }, [stroke]);

  const isInkFreehand =
    stroke.tool === "pen" ||
    stroke.tool === "fountain" ||
    stroke.tool === "pencil" ||
    stroke.tool === "brush";

  const freehandPath = useMemo(() => {
    if (!isInkFreehand) return null;
    const hasPressures =
      Array.isArray(stroke.pressures) &&
      stroke.pressures.length === stroke.points.length &&
      stroke.pressures.some((p) => p > 0 && p !== 0.5);
    const pts = stroke.points.map((p, idx) =>
      hasPressures ? [p.x, p.y, stroke.pressures![idx]] : [p.x, p.y],
    );
    const size =
      stroke.tool === "brush"
        ? Math.max(5, stroke.width * 2.8)
        : stroke.tool === "pencil"
          ? Math.max(1.8, stroke.width * 1.45)
          : stroke.tool === "fountain"
            ? Math.max(2.4, stroke.width * 2.0)
            : Math.max(2, stroke.width * 1.8);
    const thinning =
      stroke.tool === "fountain"
        ? 0.72
        : stroke.tool === "brush"
          ? 0.55
          : stroke.tool === "pencil"
            ? 0.28
            : 0.45;
    const smoothing =
      stroke.tool === "pencil"
        ? 0.35
        : stroke.tool === "fountain"
          ? 0.65
          : 0.55;
    const streamline =
      stroke.tool === "fountain" ? 0.62 : stroke.tool === "pencil" ? 0.38 : 0.5;
    const outline = getStroke(pts, {
      size,
      thinning,
      smoothing,
      streamline,
      simulatePressure: !hasPressures,
    });
    return getSvgPathFromStroke(outline);
  }, [isInkFreehand, stroke]);

  const strokeOpacity =
    typeof stroke.opacity === "number"
      ? Math.max(0.08, Math.min(1, stroke.opacity))
      : stroke.tool === "highlighter"
        ? 0.36
        : stroke.tool === "brush"
          ? 0.72
          : stroke.tool === "pencil"
            ? stroke.pencilTexture === "velvet"
              ? 0.76
              : stroke.pencilTexture === "sketch-core"
                ? 0.84
                : 0.9
            : 1;

  const interactiveClass = isEraser
    ? "pointer-events-auto cursor-pointer hover:opacity-30"
    : isTextEditable
      ? "pointer-events-auto cursor-text"
      : isSelectMode
        ? "pointer-events-auto cursor-move"
        : "pointer-events-none";

  const bounds = getStrokeBounds(stroke);
  const canResize =
    !isInMultiSelection &&
    (stroke.tool === "rect" ||
      stroke.tool === "diamond" ||
      stroke.tool === "ellipse" ||
      stroke.tool === "triangle" ||
      stroke.tool === "line" ||
      stroke.tool === "arrow");

  const handles: Array<{ id: ResizeHandle; x: number; y: number; cursor: string }> = [
    { id: "nw", x: bounds.x - 10, y: bounds.y - 10, cursor: "nwse-resize" },
    { id: "ne", x: bounds.x + bounds.width + 2, y: bounds.y - 10, cursor: "nesw-resize" },
    { id: "se", x: bounds.x + bounds.width + 2, y: bounds.y + bounds.height + 2, cursor: "nwse-resize" },
    { id: "sw", x: bounds.x - 10, y: bounds.y + bounds.height + 2, cursor: "nesw-resize" },
  ];

  return (
    <g
      className={interactiveClass}
      onPointerDown={(e) => {
        if (e.button === 2) return;
        if (isTextEditable) {
          e.stopPropagation();
          onDoubleClick?.();
          return;
        }
        if (isSelectMode) {
          e.stopPropagation();
          onSelect();
          onStartDrag(e);
        }
      }}
      onClick={(e) => {
        if (isEraser) {
          e.stopPropagation();
          onErase();
        } else if (isSelectMode) {
          e.stopPropagation();
          onSelect();
        }
      }}
      onDoubleClick={(e) => {
        if (stroke.tool === "text" && onDoubleClick) {
          e.stopPropagation();
          onDoubleClick();
        }
      }}
      onContextMenu={(e) => {
        if (isSelectMode || isTextEditable) {
          e.preventDefault();
          e.stopPropagation();
          onSelect();
          onContextMenu(e);
        }
      }}
    >
      {/* Transparent hit-target so unfilled shapes, thin lines, and text are easy to click/right-click */}
      {(stroke.tool === "rect" ||
        stroke.tool === "diamond" ||
        stroke.tool === "ellipse" ||
        stroke.tool === "triangle" ||
        stroke.tool === "text") && (
        <rect
          x={bounds.x - 4}
          y={bounds.y - 4}
          width={bounds.width + 8}
          height={bounds.height + 8}
          fill="transparent"
          stroke="transparent"
          strokeWidth={10}
        />
      )}

      {(stroke.tool === "line" || stroke.tool === "arrow") && (
        <line
          x1={stroke.x ?? 0}
          y1={stroke.y ?? 0}
          x2={stroke.endX ?? stroke.x ?? 0}
          y2={stroke.endY ?? stroke.y ?? 0}
          stroke="transparent"
          strokeWidth={16}
        />
      )}

      {(isInkFreehand || stroke.tool === "highlighter") && (
        <path
          d={pointsToSvgPath(stroke.points)}
          fill="none"
          stroke="transparent"
          strokeWidth={Math.max(16, stroke.width + 10)}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )}

      {stroke.tool === "highlighter" && (
        <path
          d={pointsToSvgPath(stroke.points)}
          fill="none"
          stroke={stroke.color}
          strokeWidth={stroke.width}
          strokeLinecap="butt"
          strokeLinejoin="round"
          strokeOpacity={strokeOpacity}
          style={{ mixBlendMode: "multiply" }}
        />
      )}

      {isInkFreehand && freehandPath && (
        <>
          <path
            d={freehandPath}
            fill={stroke.color}
            stroke="none"
            fillOpacity={strokeOpacity}
          />
          {stroke.tool === "pencil" &&
            (stroke.pencilTexture === "sketch-core" ||
              stroke.pencilTexture === "velvet") && (
              <path
                d={pointsToSvgPath(stroke.points)}
                fill="none"
                stroke={stroke.color}
                strokeWidth={Math.max(
                  1,
                  stroke.width * (stroke.pencilTexture === "velvet" ? 1.55 : 1.05),
                )}
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeDasharray={
                  stroke.pencilTexture === "velvet" ? "1.5 3.5" : "2.5 2.5"
                }
                strokeOpacity={strokeOpacity * 0.48}
              />
            )}
          {stroke.tool === "brush" && (
            <path
              d={pointsToSvgPath(stroke.points)}
              fill="none"
              stroke={stroke.color}
              strokeWidth={Math.max(6, stroke.width * 2.1)}
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeOpacity={strokeOpacity * 0.25}
            />
          )}
        </>
      )}

      {roughPaths &&
        roughPaths.map((p, idx) => (
          <path
            key={idx}
            d={p.d}
            fill={p.fill || "none"}
            stroke={p.stroke || "none"}
            strokeWidth={p.strokeWidth}
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeOpacity={strokeOpacity}
            fillOpacity={
              stroke.fillStyle === "solid"
                ? 0.22 * strokeOpacity
                : strokeOpacity
            }
          />
        ))}

      {stroke.tool === "text" && stroke.text && !isHiddenText && (
        <text
          x={stroke.x ?? 0}
          y={(stroke.y ?? 0) + (stroke.fontSize ?? 18)}
          fill={stroke.color}
          fontSize={stroke.fontSize ?? 18}
          style={{ fontFamily: getFontCss(stroke.fontFamily) }}
        >
          {stroke.text.split("\n").map((line, idx) => (
            <tspan
              key={idx}
              x={stroke.x ?? 0}
              dy={idx === 0 ? 0 : (stroke.fontSize ?? 18) * 1.3}
            >
              {line}
            </tspan>
          ))}
        </text>
      )}

      {(isSelected || isInMultiSelection) && (
        <g>
          <rect
            x={bounds.x - 6}
            y={bounds.y - 6}
            width={bounds.width + 12}
            height={bounds.height + 12}
            fill="none"
            stroke="var(--accent)"
            strokeWidth={isInMultiSelection ? 1 : 1.5}
            strokeDasharray="4 4"
            rx={4}
            className="pointer-events-none"
          />
          {isSelected &&
            canResize &&
            handles.map((h) => (
              <rect
                key={h.id}
                x={h.x}
                y={h.y}
                width={8}
                height={8}
                rx={2}
                fill="var(--surface)"
                stroke="var(--accent)"
                strokeWidth={1.5}
                style={{ cursor: h.cursor }}
                onPointerDown={(e) => {
                  if (e.button === 2) return;
                  e.stopPropagation();
                  onStartResize(e, h.id);
                }}
              />
            ))}
        </g>
      )}
    </g>
  );
}

export interface SketchLayerProps {
  strokes: WorkbenchStroke[];
  activeStroke: WorkbenchStroke | null;
  selectedStrokeId: string | null;
  selectedStrokeIds?: Set<string>;
  lassoPath?: Point[] | null;
  tool: string;
  editingStrokeId?: string | null;
  onSelectStroke: (id: string | null) => void;
  onEraseStroke: (id: string) => void;
  onDoubleClickStroke?: (stroke: WorkbenchStroke) => void;
  onStartDragStroke: (
    e: React.PointerEvent<SVGGElement>,
    stroke: WorkbenchStroke,
  ) => void;
  onStartResizeStroke: (
    e: React.PointerEvent<SVGRectElement>,
    stroke: WorkbenchStroke,
    handle: ResizeHandle,
  ) => void;
  onStrokeContextMenu: (
    e: React.MouseEvent<SVGGElement>,
    stroke: WorkbenchStroke,
  ) => void;
}

export function SketchLayer({
  strokes,
  activeStroke,
  selectedStrokeId,
  selectedStrokeIds,
  lassoPath,
  tool,
  editingStrokeId,
  onSelectStroke,
  onEraseStroke,
  onDoubleClickStroke,
  onStartDragStroke,
  onStartResizeStroke,
  onStrokeContextMenu,
}: SketchLayerProps) {
  const isEraser = tool === "eraser";
  const isSelectMode = tool === "select" || tool === "lasso";
  const isTextMode = tool === "text";

  // Draw highlighters beneath ink/shapes for authentic paper marker layering
  const orderedStrokes = useMemo(() => {
    const highlighters: WorkbenchStroke[] = [];
    const rest: WorkbenchStroke[] = [];
    for (const s of strokes) {
      if (s.tool === "highlighter") highlighters.push(s);
      else rest.push(s);
    }
    return [...highlighters, ...rest];
  }, [strokes]);

  const multiCount = selectedStrokeIds?.size ?? 0;

  return (
    <>
      {orderedStrokes.map((stroke) => {
        const inMulti = Boolean(selectedStrokeIds?.has(stroke.id));
        const isSingleSelected =
          selectedStrokeId === stroke.id && multiCount <= 1;
        return (
          <SketchElement
            key={stroke.id}
            stroke={stroke}
            isSelected={isSingleSelected}
            isInMultiSelection={inMulti && multiCount > 0}
            isEraser={isEraser}
            isSelectMode={isSelectMode}
            isTextEditable={isTextMode && stroke.tool === "text"}
            isHiddenText={editingStrokeId === stroke.id}
            onSelect={() => onSelectStroke(stroke.id)}
            onErase={() => onEraseStroke(stroke.id)}
            onDoubleClick={
              stroke.tool === "text" && onDoubleClickStroke
                ? () => onDoubleClickStroke(stroke)
                : undefined
            }
            onStartDrag={(e) => onStartDragStroke(e, stroke)}
            onStartResize={(e, handle) =>
              onStartResizeStroke(e, stroke, handle)
            }
            onContextMenu={(e) => onStrokeContextMenu(e, stroke)}
          />
        );
      })}

      {activeStroke && (
        <SketchElement
          stroke={activeStroke}
          isSelected={false}
          isInMultiSelection={false}
          isEraser={false}
          isSelectMode={false}
          onSelect={() => {}}
          onErase={() => {}}
          onStartDrag={() => {}}
          onStartResize={() => {}}
          onContextMenu={() => {}}
        />
      )}

      {lassoPath && lassoPath.length > 1 && (
        <path
          d={`${pointsToSvgPath(lassoPath)} Z`}
          fill="color-mix(in srgb, var(--accent) 12%, transparent)"
          stroke="var(--accent)"
          strokeWidth={1.75}
          strokeDasharray="6 4"
          className="pointer-events-none"
        />
      )}
    </>
  );
}
