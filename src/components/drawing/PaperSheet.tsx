"use client";

import React from "react";

import type { SketchbookSheet } from "@/database/dexie";
import { useLocalAssetUrl } from "@/database/assets";

interface PaperSheetProps {
  sheet: SketchbookSheet;
  x: number;
  y: number;
  index: number;
  isActive?: boolean;
  onSelectSheet?: () => void;
}

function getTemplateBackground(template: SketchbookSheet["template"]): {
  backgroundImage?: string;
  backgroundSize?: string;
  backgroundPosition?: string;
} {
  switch (template) {
    case "ruled":
      return {
        backgroundImage: [
          "linear-gradient(to right, transparent 68px, color-mix(in srgb, #f43f5e 28%, transparent) 68px, color-mix(in srgb, #f43f5e 28%, transparent) 69.5px, transparent 69.5px)",
          "repeating-linear-gradient(to bottom, transparent 0px, transparent 31px, color-mix(in srgb, var(--border) 68%, transparent) 31px, color-mix(in srgb, var(--border) 68%, transparent) 32px)",
        ].join(", "),
        backgroundSize: "100% 100%, 100% 32px",
        backgroundPosition: "0 0, 0 56px",
      };
    case "grid":
      return {
        backgroundImage:
          "linear-gradient(to right, color-mix(in srgb, var(--border) 55%, transparent) 1px, transparent 1px), linear-gradient(to bottom, color-mix(in srgb, var(--border) 55%, transparent) 1px, transparent 1px)",
        backgroundSize: "28px 28px",
      };
    case "dotted":
      return {
        backgroundImage:
          "radial-gradient(circle, color-mix(in srgb, var(--muted) 45%, transparent) 1.25px, transparent 1.25px)",
        backgroundSize: "24px 24px",
        backgroundPosition: "12px 12px",
      };
    case "blank":
    default:
      return {};
  }
}

export function PaperSheet({
  sheet,
  x,
  y,
  index,
  isActive,
  onSelectSheet,
}: PaperSheetProps) {
  const { url: bgImageUrl } = useLocalAssetUrl(sheet.backgroundAssetId || null);
  const templateStyles = getTemplateBackground(sheet.template);

  return (
    <div
      style={{
        left: x,
        top: y,
        width: sheet.width,
        height: sheet.height,
        backgroundColor: sheet.backgroundColor || "var(--surface)",
        ...templateStyles,
      }}
      onPointerDown={() => onSelectSheet?.()}
      className={`pointer-events-none absolute overflow-hidden rounded-xl border shadow-[0_8px_28px_rgba(0,0,0,0.10)] transition-shadow ${
        isActive
          ? "border-[var(--accent)]/55 ring-1 ring-[var(--accent)]/25"
          : "border-[var(--border)]"
      }`}
    >
      {bgImageUrl && (
        /* eslint-disable-next-line @next/next/no-img-element */
        <img
          src={bgImageUrl}
          alt={`Sheet ${index + 1} background`}
          draggable={false}
          className="pointer-events-none absolute inset-0 h-full w-full object-contain select-none"
        />
      )}

      {/* Subtle page number watermark */}
      <div className="pointer-events-none absolute bottom-2.5 right-3 rounded-md bg-[var(--background)]/75 px-2 py-0.5 text-[10px] font-medium tabular-nums text-[var(--muted)] backdrop-blur-xs">
        {index + 1}
      </div>
    </div>
  );
}
