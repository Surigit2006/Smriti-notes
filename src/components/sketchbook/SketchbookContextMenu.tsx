"use client";

import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  ArrowDownToLine,
  ArrowUpToLine,
  Check,
  ClipboardPaste,
  Copy,
  CopyPlus,
  Download,
  ImagePlus,
  Paperclip,
  Pencil,
  RotateCcw,
  Sparkles,
  StickyNote,
  Trash2,
  Type,
} from "lucide-react";

import type {
  ScrapbookClipVariant,
  SketchbookPaperTemplate,
  WorkbenchCard,
  WorkbenchStroke,
} from "@/database/dexie";
import { useIsMobile } from "@/hooks/useIsMobile";
import { QUICK_INK_COLORS } from "./SketchbookToolbar";

export type SketchbookContextMenuTarget =
  | { kind: "canvas"; worldX: number; worldY: number }
  | { kind: "stroke"; stroke: WorkbenchStroke }
  | { kind: "image"; card: WorkbenchCard };

interface SketchbookContextMenuProps {
  target: SketchbookContextMenuTarget;
  x: number;
  y: number;
  template: SketchbookPaperTemplate;
  hasClipboard: boolean;
  hasStrokes: boolean;
  isDark: boolean;
  onClose: () => void;
  onAddTextAt: (x: number, y: number) => void;
  onAddClippingAt?: (x: number, y: number, variant: ScrapbookClipVariant) => void;
  onInsertImage: () => void;
  onChangeTemplate: (template: SketchbookPaperTemplate) => void;
  onPasteAt: (x: number, y: number) => void;
  onExportSvg: () => void;
  onResetView: () => void;
  onClearCanvas: () => void;
  onEditTextStroke: (stroke: WorkbenchStroke) => void;
  onAlignStrokeToShape?: (stroke: WorkbenchStroke) => void;
  onCopyStroke: (stroke: WorkbenchStroke) => void;
  onDuplicateStroke: (stroke: WorkbenchStroke) => void;
  onRecolorStroke: (strokeId: string, color: string) => void;
  onBringStrokeToFront: (strokeId: string) => void;
  onSendStrokeToBack: (strokeId: string) => void;
  onDeleteStroke: (strokeId: string) => void;
  onDeleteImage: (cardId: string) => void;
}

const SCREEN_PADDING = 8;

const itemClass =
  "flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs text-[var(--foreground)] transition-colors hover:bg-[var(--hover)] active:bg-[var(--active)]";

const dangerClass =
  "flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs text-red-500 transition-colors hover:bg-[color-mix(in_srgb,#ef4444_12%,transparent)]";

const FORMAT_OPTIONS: Array<{ id: SketchbookPaperTemplate; label: string }> = [
  { id: "grid", label: "Grid" },
  { id: "dotted", label: "Dotted" },
  { id: "ruled", label: "Ruled" },
  { id: "blank", label: "Blank" },
];

export function SketchbookContextMenu({
  target,
  x,
  y,
  template,
  hasClipboard,
  hasStrokes,
  isDark,
  onClose,
  onAddTextAt,
  onAddClippingAt,
  onInsertImage,
  onChangeTemplate,
  onPasteAt,
  onExportSvg,
  onResetView,
  onClearCanvas,
  onEditTextStroke,
  onAlignStrokeToShape,
  onCopyStroke,
  onDuplicateStroke,
  onRecolorStroke,
  onBringStrokeToFront,
  onSendStrokeToBack,
  onDeleteStroke,
  onDeleteImage,
}: SketchbookContextMenuProps) {
  const isMobile = useIsMobile();
  const menuRef = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState({ left: x, top: y });

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    const onPointerDown = (e: PointerEvent) => {
      if (
        e.button === 2 ||
        (e.buttons & 2) !== 0 ||
        (e.ctrlKey && e.button === 0)
      ) {
        return;
      }
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        onClose();
      }
    };

    const rafId = window.requestAnimationFrame(() => {
      window.addEventListener("keydown", onKeyDown);
      window.addEventListener("pointerdown", onPointerDown, true);
    });
    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("pointerdown", onPointerDown, true);
    };
  }, [onClose]);

  useLayoutEffect(() => {
    if (isMobile) return;
    const menu = menuRef.current;
    if (!menu) return;
    const { width, height } = menu.getBoundingClientRect();

    let top = y;
    if (y + height > window.innerHeight - SCREEN_PADDING) {
      top = y - height;
    }
    top = Math.max(
      SCREEN_PADDING,
      Math.min(top, window.innerHeight - height - SCREEN_PADDING),
    );
    const left = Math.max(
      SCREEN_PADDING,
      Math.min(x, window.innerWidth - width - SCREEN_PADDING),
    );
    setPosition({ left, top });
  }, [x, y, isMobile, target]);

  const run = (fn: () => void) => {
    fn();
    onClose();
  };

  let body: React.ReactNode = null;

  if (target.kind === "canvas") {
    body = (
      <>
        <button
          type="button"
          onClick={() => run(() => onAddTextAt(target.worldX, target.worldY))}
          className={itemClass}
        >
          <span className="flex items-center gap-2.5">
            <Type className="h-3.5 w-3.5 text-[var(--muted)]" />
            <span>Add text here</span>
          </span>
        </button>

        {onAddClippingAt && (
          <>
            <button
              type="button"
              onClick={() =>
                run(() => onAddClippingAt(target.worldX, target.worldY, "clipped-note"))
              }
              className={itemClass}
            >
              <span className="flex items-center gap-2.5">
                <Paperclip className="h-3.5 w-3.5 text-emerald-500" />
                <span>Add clipped quick note</span>
              </span>
            </button>
            <button
              type="button"
              onClick={() =>
                run(() => onAddClippingAt(target.worldX, target.worldY, "torn-paper"))
              }
              className={itemClass}
            >
              <span className="flex items-center gap-2.5">
                <StickyNote className="h-3.5 w-3.5 text-amber-500" />
                <span>Add torn paper clipping</span>
              </span>
            </button>
          </>
        )}

        <button
          type="button"
          onClick={() => run(onInsertImage)}
          className={itemClass}
        >
          <span className="flex items-center gap-2.5">
            <ImagePlus className="h-3.5 w-3.5 text-[var(--muted)]" />
            <span>Insert image</span>
          </span>
        </button>

        {hasClipboard && (
          <button
            type="button"
            onClick={() => run(() => onPasteAt(target.worldX, target.worldY))}
            className={itemClass}
          >
            <span className="flex items-center gap-2.5">
              <ClipboardPaste className="h-3.5 w-3.5 text-[var(--muted)]" />
              <span>Paste</span>
            </span>
          </button>
        )}

        <div className="my-1 border-t border-[var(--border)]" />

        <div className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-[var(--muted)]">
          Canvas Format
        </div>
        <div className="grid grid-cols-2 gap-1 px-1 pb-1">
          {FORMAT_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => run(() => onChangeTemplate(opt.id))}
              className={`flex items-center justify-between rounded-lg px-2 py-1.5 text-xs transition-colors ${
                template === opt.id
                  ? "bg-[var(--active)] font-medium text-[var(--foreground)]"
                  : "text-[var(--muted)] hover:bg-[var(--hover)] hover:text-[var(--foreground)]"
              }`}
            >
              <span>{opt.label}</span>
              {template === opt.id && <Check className="h-3 w-3" />}
            </button>
          ))}
        </div>

        <div className="my-1 border-t border-[var(--border)]" />

        <button
          type="button"
          onClick={() => run(onExportSvg)}
          className={itemClass}
        >
          <span className="flex items-center gap-2.5">
            <Download className="h-3.5 w-3.5 text-[var(--muted)]" />
            <span>Export SVG</span>
          </span>
        </button>

        <button
          type="button"
          onClick={() => run(onResetView)}
          className={itemClass}
        >
          <span className="flex items-center gap-2.5">
            <RotateCcw className="h-3.5 w-3.5 text-[var(--muted)]" />
            <span>Reset view</span>
          </span>
        </button>

        {hasStrokes && (
          <>
            <div className="my-1 border-t border-[var(--border)]" />
            <button
              type="button"
              onClick={() => run(onClearCanvas)}
              className={dangerClass}
            >
              <span className="flex items-center gap-2.5">
                <Trash2 className="h-3.5 w-3.5" />
                <span>Clear sketch page</span>
              </span>
            </button>
          </>
        )}
      </>
    );
  } else if (target.kind === "image") {
    body = (
      <button
        type="button"
        onClick={() => run(() => onDeleteImage(target.card.id))}
        className={dangerClass}
      >
        <span className="flex items-center gap-2.5">
          <Trash2 className="h-3.5 w-3.5" />
          <span>
            {target.card.type === "note" ? "Remove clipping" : "Remove image"}
          </span>
        </span>
      </button>
    );
  } else {
    const stroke = target.stroke;
    const isFreehand =
      stroke.tool === "pen" ||
      stroke.tool === "fountain" ||
      stroke.tool === "pencil" ||
      stroke.tool === "brush";
    body = (
      <>
        {stroke.tool === "text" && (
          <>
            <button
              type="button"
              onClick={() => run(() => onEditTextStroke(stroke))}
              className={itemClass}
            >
              <span className="flex items-center gap-2.5">
                <Pencil className="h-3.5 w-3.5 text-[var(--muted)]" />
                <span>Edit text</span>
              </span>
            </button>
            <div className="my-1 border-t border-[var(--border)]" />
          </>
        )}

        {isFreehand && onAlignStrokeToShape && (
          <>
            <button
              type="button"
              onClick={() => run(() => onAlignStrokeToShape(stroke))}
              className={itemClass}
            >
              <span className="flex items-center gap-2.5">
                <Sparkles className="h-3.5 w-3.5 text-[var(--accent)]" />
                <span>Auto-align to shape</span>
              </span>
            </button>
            <div className="my-1 border-t border-[var(--border)]" />
          </>
        )}

        <div className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-[var(--muted)]">
          Color
        </div>
        <div className="flex items-center gap-1.5 px-2.5 py-1.5">
          {QUICK_INK_COLORS.map((swatch) => {
            const hex = isDark ? swatch.dark : swatch.light;
            const active =
              stroke.color.toLowerCase() === swatch.light.toLowerCase() ||
              stroke.color.toLowerCase() === swatch.dark.toLowerCase();
            return (
              <button
                key={swatch.label}
                type="button"
                title={swatch.label}
                onClick={() => run(() => onRecolorStroke(stroke.id, hex))}
                style={{ backgroundColor: hex }}
                className={`h-4 w-4 rounded-full transition-transform hover:scale-125 ${
                  active
                    ? "ring-2 ring-[var(--foreground)] ring-offset-2 ring-offset-[var(--surface)]"
                    : ""
                }`}
              />
            );
          })}
        </div>

        <div className="my-1 border-t border-[var(--border)]" />

        <button
          type="button"
          onClick={() => run(() => onCopyStroke(stroke))}
          className={itemClass}
        >
          <span className="flex items-center gap-2.5">
            <Copy className="h-3.5 w-3.5 text-[var(--muted)]" />
            <span>Copy</span>
          </span>
        </button>

        <button
          type="button"
          onClick={() => run(() => onDuplicateStroke(stroke))}
          className={itemClass}
        >
          <span className="flex items-center gap-2.5">
            <CopyPlus className="h-3.5 w-3.5 text-[var(--muted)]" />
            <span>Duplicate</span>
          </span>
        </button>

        <button
          type="button"
          onClick={() => run(() => onBringStrokeToFront(stroke.id))}
          className={itemClass}
        >
          <span className="flex items-center gap-2.5">
            <ArrowUpToLine className="h-3.5 w-3.5 text-[var(--muted)]" />
            <span>Bring to front</span>
          </span>
        </button>

        <button
          type="button"
          onClick={() => run(() => onSendStrokeToBack(stroke.id))}
          className={itemClass}
        >
          <span className="flex items-center gap-2.5">
            <ArrowDownToLine className="h-3.5 w-3.5 text-[var(--muted)]" />
            <span>Send to back</span>
          </span>
        </button>

        <div className="my-1 border-t border-[var(--border)]" />

        <button
          type="button"
          onClick={() => run(() => onDeleteStroke(stroke.id))}
          className={dangerClass}
        >
          <span className="flex items-center gap-2.5">
            <Trash2 className="h-3.5 w-3.5" />
            <span>Delete</span>
          </span>
        </button>
      </>
    );
  }

  return createPortal(
    <div
      ref={menuRef}
      role="menu"
      style={isMobile ? undefined : { left: position.left, top: position.top }}
      onContextMenu={(e) => e.preventDefault()}
      className={
        isMobile
          ? "ds-popover ds-popover-enter fixed inset-x-3 bottom-3 z-[10050] p-2"
          : "ds-popover ds-popover-enter fixed z-[10050] w-56 p-1.5"
      }
    >
      {body}
    </div>,
    document.body,
  );
}
