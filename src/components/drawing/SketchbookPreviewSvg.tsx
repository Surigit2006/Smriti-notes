"use client";

import React, { useMemo } from "react";
import type { WorkbenchStroke } from "@/database/dexie";
import { getCombinedBounds } from "./lassoUtils";

export function SketchbookPreviewSvg({
  strokes,
  className = "h-24 w-full rounded-lg border border-[var(--border)]/60 bg-[var(--background)]/70",
}: {
  strokes: WorkbenchStroke[];
  className?: string;
}) {
  const { viewBox, elements } = useMemo(() => {
    if (strokes.length === 0) {
      return { viewBox: "0 0 200 120", elements: [] as React.ReactNode[] };
    }
    const bounds = getCombinedBounds(strokes.slice(0, 80));
    if (!bounds) {
      return { viewBox: "0 0 200 120", elements: [] as React.ReactNode[] };
    }
    const pad = 16;
    const vb = `${bounds.x - pad} ${bounds.y - pad} ${bounds.width + pad * 2} ${bounds.height + pad * 2}`;

    const items = strokes.slice(0, 80).map((s) => {
      if (s.tool === "pen" || s.tool === "highlighter") {
        if (s.points.length === 0) return null;
        const d = s.points
          .map((p, idx) => `${idx === 0 ? "M" : "L"} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
          .join(" ");
        return (
          <path
            key={s.id}
            d={d}
            fill="none"
            stroke={s.color}
            strokeWidth={Math.max(1.5, s.width)}
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeOpacity={s.tool === "highlighter" ? 0.35 : 0.9}
          />
        );
      }
      if (s.tool === "line" || s.tool === "arrow") {
        return (
          <line
            key={s.id}
            x1={s.x ?? 0}
            y1={s.y ?? 0}
            x2={s.endX ?? s.x ?? 0}
            y2={s.endY ?? s.y ?? 0}
            stroke={s.color}
            strokeWidth={Math.max(1.5, s.width)}
            strokeLinecap="round"
          />
        );
      }
      if (s.tool === "ellipse") {
        const x1 = s.x ?? 0;
        const y1 = s.y ?? 0;
        const x2 = s.endX ?? x1;
        const y2 = s.endY ?? y1;
        return (
          <ellipse
            key={s.id}
            cx={(x1 + x2) / 2}
            cy={(y1 + y2) / 2}
            rx={Math.max(2, Math.abs(x2 - x1) / 2)}
            ry={Math.max(2, Math.abs(y2 - y1) / 2)}
            fill="none"
            stroke={s.color}
            strokeWidth={Math.max(1.5, s.width)}
          />
        );
      }
      if (s.tool === "rect" || s.tool === "diamond") {
        const x1 = s.x ?? 0;
        const y1 = s.y ?? 0;
        const x2 = s.endX ?? x1;
        const y2 = s.endY ?? y1;
        return (
          <rect
            key={s.id}
            x={Math.min(x1, x2)}
            y={Math.min(y1, y2)}
            width={Math.max(4, Math.abs(x2 - x1))}
            height={Math.max(4, Math.abs(y2 - y1))}
            fill="none"
            stroke={s.color}
            strokeWidth={Math.max(1.5, s.width)}
          />
        );
      }
      return null;
    });

    return { viewBox: vb, elements: items };
  }, [strokes]);

  return (
    <svg viewBox={viewBox} preserveAspectRatio="xMidYMid meet" className={className}>
      {elements}
    </svg>
  );
}
