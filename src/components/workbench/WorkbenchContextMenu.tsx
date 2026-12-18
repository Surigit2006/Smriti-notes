"use client";

import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  ArrowDownToLine,
  ArrowUpFromLine,
  ArrowUpRight,
  Clipboard,
  Copy,
  Download,
  Eraser,
  ExternalLink,
  FileText,
  Grid3x3,
  LayoutGrid,
  Link2,
  Maximize2,
  Minimize2,
  Pencil,
  RotateCcw,
  StickyNote,
  Trash2,
  Type,
  Upload,
} from "lucide-react";

import type {
  StickyColor,
  WorkbenchCard,
  WorkbenchFontFamily,
  WorkbenchStroke,
} from "@/database/dexie";
import { useIsMobile } from "@/hooks/useIsMobile";
import { EXCALIDRAW_STICKY_COLORS } from "./ExcalidrawStickyCard";

export type WorkbenchContextMenuTarget =
  | { kind: "canvas"; worldX: number; worldY: number }
  | { kind: "card"; card: WorkbenchCard }
  | { kind: "stroke"; stroke: WorkbenchStroke };

const SKETCH_COLORS = [
  "#e2e8f0",
  "#f59e0b",
  "#10b981",
  "#38bdf8",
  "#f43f5e",
  "#a78bfa",
];

interface WorkbenchContextMenuProps {
  target: WorkbenchContextMenuTarget;
  x: number;
  y: number;
  hasStrokes: boolean;
  hasCards: boolean;
  hasClipboard: boolean;
  showGrid: boolean;
  onClose: () => void;

  // Canvas actions
  onAddStickyAt: (x: number, y: number) => void;
  onAddTextAt: (x: number, y: number) => void;
  onOpenPageModal: (worldPos: { x: number; y: number }) => void;
  onOpenLinkModal: (worldPos: { x: number; y: number }) => void;
  onTriggerUpload: (worldPos: { x: number; y: number }) => void;
  onPasteAt: (x: number, y: number) => void;
  onTidyUpCards: () => void;
  onFitToScreen: () => void;
  onResetView: () => void;
  onToggleGrid: () => void;
  onClearSketches: () => void;

  // Card actions
  onOpenCard: (card: WorkbenchCard) => void;
  onRenameCard: (card: WorkbenchCard) => void;
  onCopyCard: (card: WorkbenchCard) => void;
  onDuplicateCard: (card: WorkbenchCard) => void;
  onChangeCardColor: (cardId: string, color: StickyColor) => void;
  onChangeCardFont: (cardId: string, font: WorkbenchFontFamily) => void;
  onStartConnectCard: (cardId: string) => void;
  onBringToFront: (cardId: string) => void;
  onSendToBack: (cardId: string) => void;
  onDeleteCard: (cardId: string) => void;

  // Stroke actions
  onCopyStroke: (stroke: WorkbenchStroke) => void;
  onDuplicateStroke: (stroke: WorkbenchStroke) => void;
  onUpdateStroke: (strokeId: string, changes: Partial<WorkbenchStroke>) => void;
  onBringStrokeToFront: (strokeId: string) => void;
  onSendStrokeToBack: (strokeId: string) => void;
  onDeleteStroke: (strokeId: string) => void;
}

const SCREEN_PADDING = 10;

const itemClass =
  "flex w-full items-center justify-between gap-3 rounded-lg px-2.5 py-2 text-xs font-medium text-[var(--foreground)] transition-colors hover:bg-[var(--hover)] active:bg-[var(--active)] md:py-1.5";

const dangerClass =
  "flex w-full items-center justify-between gap-3 rounded-lg px-2.5 py-2 text-xs font-medium text-red-500 transition-colors hover:bg-[color-mix(in_srgb,#ef4444_14%,transparent)] active:bg-[color-mix(in_srgb,#ef4444_22%,transparent)] md:py-1.5";

const iconClass = "h-3.5 w-3.5 shrink-0 text-[var(--muted)]";
const shortcutClass =
  "ml-auto text-[10px] font-normal tracking-tight text-[var(--muted)]/80";

function SectionLabel({ children }: { children: React.ReactNode }) {
  return (
    <p className="px-2.5 pb-1 pt-1.5 text-[10px] font-semibold uppercase tracking-wider text-[var(--muted)]/80">
      {children}
    </p>
  );
}

export function WorkbenchContextMenu({
  target,
  x,
  y,
  hasStrokes,
  hasCards,
  hasClipboard,
  showGrid,
  onClose,
  onAddStickyAt,
  onAddTextAt,
  onOpenPageModal,
  onOpenLinkModal,
  onTriggerUpload,
  onPasteAt,
  onTidyUpCards,
  onFitToScreen,
  onResetView,
  onToggleGrid,
  onClearSketches,
  onOpenCard,
  onRenameCard,
  onCopyCard,
  onDuplicateCard,
  onChangeCardColor,
  onChangeCardFont,
  onStartConnectCard,
  onBringToFront,
  onSendToBack,
  onDeleteCard,
  onCopyStroke,
  onDuplicateStroke,
  onUpdateStroke,
  onBringStrokeToFront,
  onSendStrokeToBack,
  onDeleteStroke,
}: WorkbenchContextMenuProps) {
  const isMobile = useIsMobile();
  const menuRef = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState({ left: x, top: y });

  // Close on Escape or pointerdown outside the menu (allows immediate re-right-click anywhere)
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
    const pos = { x: target.worldX, y: target.worldY };
    body = (
      <>
        <SectionLabel>Create</SectionLabel>
        <button
          type="button"
          onClick={() => run(() => onAddStickyAt(pos.x, pos.y))}
          className={itemClass}
        >
          <span className="flex items-center gap-2.5">
            <StickyNote className="h-3.5 w-3.5 shrink-0 text-amber-500" />
            <span>Add Sticky Note</span>
          </span>
        </button>

        <button
          type="button"
          onClick={() => run(() => onAddTextAt(pos.x, pos.y))}
          className={itemClass}
        >
          <span className="flex items-center gap-2.5">
            <Type className={iconClass} />
            <span>Add Sketch Text</span>
          </span>
          <span className={shortcutClass}>T</span>
        </button>

        <button
          type="button"
          onClick={() => run(() => onOpenPageModal(pos))}
          className={itemClass}
        >
          <span className="flex items-center gap-2.5">
            <FileText className={iconClass} />
            <span>Pin Smriti Page</span>
          </span>
        </button>

        <button
          type="button"
          onClick={() => run(() => onOpenLinkModal(pos))}
          className={itemClass}
        >
          <span className="flex items-center gap-2.5">
            <Link2 className={iconClass} />
            <span>Add Web / Video / Audio</span>
          </span>
        </button>

        <button
          type="button"
          onClick={() => run(() => onTriggerUpload(pos))}
          className={itemClass}
        >
          <span className="flex items-center gap-2.5">
            <Upload className={iconClass} />
            <span>Upload Files / PDF</span>
          </span>
        </button>

        <div className="my-1 border-t border-[var(--border)]" />
        <SectionLabel>Canvas</SectionLabel>

        {hasClipboard && (
          <button
            type="button"
            onClick={() => run(() => onPasteAt(pos.x, pos.y))}
            className={itemClass}
          >
            <span className="flex items-center gap-2.5">
              <Clipboard className={iconClass} />
              <span>Paste Here</span>
            </span>
            <span className={shortcutClass}>Ctrl+V</span>
          </button>
        )}

        {hasCards && (
          <button
            type="button"
            onClick={() => run(onTidyUpCards)}
            className={itemClass}
          >
            <span className="flex items-center gap-2.5">
              <LayoutGrid className={iconClass} />
              <span>Tidy Up Cards</span>
            </span>
          </button>
        )}

        {(hasCards || hasStrokes) && (
          <button
            type="button"
            onClick={() => run(onFitToScreen)}
            className={itemClass}
          >
            <span className="flex items-center gap-2.5">
              <Minimize2 className={iconClass} />
              <span>Fit to Screen</span>
            </span>
            <span className={shortcutClass}>Shift+1</span>
          </button>
        )}

        <button
          type="button"
          onClick={() => run(onResetView)}
          className={itemClass}
        >
          <span className="flex items-center gap-2.5">
            <RotateCcw className={iconClass} />
            <span>Reset Zoom</span>
          </span>
          <span className={shortcutClass}>100%</span>
        </button>

        <button
          type="button"
          onClick={() => run(onToggleGrid)}
          className={itemClass}
        >
          <span className="flex items-center gap-2.5">
            <Grid3x3 className={iconClass} />
            <span>{showGrid ? "Hide Grid" : "Show Grid"}</span>
          </span>
        </button>

        {hasStrokes && (
          <>
            <div className="my-1 border-t border-[var(--border)]" />
            <button
              type="button"
              onClick={() => run(onClearSketches)}
              className={dangerClass}
            >
              <span className="flex items-center gap-2.5">
                <Eraser className="h-3.5 w-3.5 shrink-0" />
                <span>Clear All Sketches</span>
              </span>
            </button>
          </>
        )}
      </>
    );
  } else if (target.kind === "card") {
    const { card } = target;
    const isFileTile = card.type === "file" || card.type === "pdf";
    const isPdf =
      card.type === "pdf" ||
      card.mime === "application/pdf" ||
      card.fileName?.toLowerCase().endsWith(".pdf");
    const canOpen =
      isFileTile ||
      Boolean(card.noteId) ||
      Boolean(card.url) ||
      Boolean(card.assetId);

    body = (
      <>
        {canOpen && (
          <button
            type="button"
            onClick={() => run(() => onOpenCard(card))}
            className={itemClass}
          >
            <span className="flex items-center gap-2.5">
              {isPdf ? (
                <Maximize2 className={iconClass} />
              ) : isFileTile ? (
                <Download className={iconClass} />
              ) : (
                <ExternalLink className={iconClass} />
              )}
              <span>
                {isPdf
                  ? "Preview PDF"
                  : isFileTile
                    ? "Download File"
                    : card.noteId
                      ? "Open Page"
                      : "Open Media / Link"}
              </span>
            </span>
          </button>
        )}

        <button
          type="button"
          onClick={() => run(() => onRenameCard(card))}
          className={itemClass}
        >
          <span className="flex items-center gap-2.5">
            <Pencil className={iconClass} />
            <span>Rename</span>
          </span>
        </button>

        <button
          type="button"
          onClick={() => run(() => onCopyCard(card))}
          className={itemClass}
        >
          <span className="flex items-center gap-2.5">
            <Copy className={iconClass} />
            <span>Copy</span>
          </span>
          <span className={shortcutClass}>Ctrl+C</span>
        </button>

        <button
          type="button"
          onClick={() => run(() => onDuplicateCard(card))}
          className={itemClass}
        >
          <span className="flex items-center gap-2.5">
            <Copy className={iconClass} />
            <span>Duplicate</span>
          </span>
          <span className={shortcutClass}>Ctrl+D</span>
        </button>

        <button
          type="button"
          onClick={() => run(() => onStartConnectCard(card.id))}
          className={itemClass}
        >
          <span className="flex items-center gap-2.5">
            <ArrowUpRight className={iconClass} />
            <span>Connect to Card</span>
          </span>
          <span className={shortcutClass}>C</span>
        </button>

        {(card.type === "sticky" || card.type === "note") && (
          <>
            <div className="my-1 border-t border-[var(--border)]" />
            <div className="px-2.5 py-1.5">
              <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-[var(--muted)]">
                Color
              </p>
              <div className="flex items-center gap-2">
                {EXCALIDRAW_STICKY_COLORS.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    title={c.label}
                    onClick={() => run(() => onChangeCardColor(card.id, c.id))}
                    style={{ backgroundColor: c.swatch }}
                    className={`h-4 w-4 rounded-full transition-transform hover:scale-125 ${
                      (card.color ?? "amber") === c.id
                        ? "ring-2 ring-[var(--foreground)] ring-offset-1 ring-offset-[var(--surface)]"
                        : "opacity-80"
                    }`}
                  />
                ))}
              </div>
            </div>
          </>
        )}

        {card.type === "sticky" && (
          <div className="px-2.5 py-1.5">
            <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-[var(--muted)]">
              Font
            </p>
            <div className="flex items-center gap-1">
              {(
                [
                  { id: "virgil", label: "Hand" },
                  { id: "sans", label: "Sans" },
                  { id: "mono", label: "Mono" },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => run(() => onChangeCardFont(card.id, f.id))}
                  className={`rounded-md px-2 py-1 text-[11px] font-medium transition-colors ${
                    (card.fontFamily ?? "virgil") === f.id
                      ? "bg-[var(--accent)] text-[var(--accent-foreground)]"
                      : "bg-[var(--background)] text-[var(--foreground)] hover:bg-[var(--hover)]"
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="my-1 border-t border-[var(--border)]" />
        <SectionLabel>Layer</SectionLabel>

        <button
          type="button"
          onClick={() => run(() => onBringToFront(card.id))}
          className={itemClass}
        >
          <span className="flex items-center gap-2.5">
            <ArrowUpFromLine className={iconClass} />
            <span>Bring to Front</span>
          </span>
        </button>

        <button
          type="button"
          onClick={() => run(() => onSendToBack(card.id))}
          className={itemClass}
        >
          <span className="flex items-center gap-2.5">
            <ArrowDownToLine className={iconClass} />
            <span>Send to Back</span>
          </span>
        </button>

        <div className="my-1 border-t border-[var(--border)]" />

        <button
          type="button"
          onClick={() => run(() => onDeleteCard(card.id))}
          className={dangerClass}
        >
          <span className="flex items-center gap-2.5">
            <Trash2 className="h-3.5 w-3.5 shrink-0" />
            <span>Delete</span>
          </span>
          <span className={shortcutClass}>Del</span>
        </button>
      </>
    );
  } else {
    const { stroke } = target;
    const isShape =
      stroke.tool === "rect" ||
      stroke.tool === "diamond" ||
      stroke.tool === "ellipse";

    body = (
      <>
        <button
          type="button"
          onClick={() => run(() => onCopyStroke(stroke))}
          className={itemClass}
        >
          <span className="flex items-center gap-2.5">
            <Copy className={iconClass} />
            <span>Copy Sketch</span>
          </span>
          <span className={shortcutClass}>Ctrl+C</span>
        </button>

        <button
          type="button"
          onClick={() => run(() => onDuplicateStroke(stroke))}
          className={itemClass}
        >
          <span className="flex items-center gap-2.5">
            <Copy className={iconClass} />
            <span>Duplicate</span>
          </span>
          <span className={shortcutClass}>Ctrl+D</span>
        </button>

        <div className="my-1 border-t border-[var(--border)]" />
        <div className="px-2.5 py-1.5">
          <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-[var(--muted)]">
            Stroke Color
          </p>
          <div className="flex items-center gap-2">
            {SKETCH_COLORS.map((color) => (
              <button
                key={color}
                type="button"
                onClick={() =>
                  run(() =>
                    onUpdateStroke(stroke.id, { color, fillColor: color }),
                  )
                }
                style={{ backgroundColor: color }}
                className={`h-4 w-4 rounded-full transition-transform hover:scale-125 ${
                  stroke.color === color
                    ? "ring-2 ring-[var(--foreground)] ring-offset-1 ring-offset-[var(--surface)]"
                    : "opacity-80"
                }`}
              />
            ))}
          </div>
        </div>

        {isShape && (
          <>
            <div className="px-2.5 py-1">
              <p className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-[var(--muted)]">
                Fill
              </p>
              <div className="flex gap-1">
                {(["none", "hachure", "solid"] as const).map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() =>
                      run(() => onUpdateStroke(stroke.id, { fillStyle: f }))
                    }
                    className={`rounded-md px-2 py-0.5 text-[11px] capitalize ${
                      (stroke.fillStyle ?? "none") === f
                        ? "bg-[var(--accent)] text-[var(--accent-foreground)]"
                        : "bg-[var(--background)] text-[var(--muted)] hover:text-[var(--foreground)]"
                    }`}
                  >
                    {f}
                  </button>
                ))}
              </div>
            </div>

            <div className="px-2.5 py-1">
              <p className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-[var(--muted)]">
                Stroke Style
              </p>
              <div className="flex gap-1">
                {(["solid", "dashed", "dotted"] as const).map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() =>
                      run(() => onUpdateStroke(stroke.id, { strokeStyle: s }))
                    }
                    className={`rounded-md px-2 py-0.5 text-[11px] capitalize ${
                      (stroke.strokeStyle ?? "solid") === s
                        ? "bg-[var(--accent)] text-[var(--accent-foreground)]"
                        : "bg-[var(--background)] text-[var(--muted)] hover:text-[var(--foreground)]"
                    }`}
                  >
                    {s}
                  </button>
                ))}
              </div>
            </div>
          </>
        )}

        <div className="my-1 border-t border-[var(--border)]" />
        <SectionLabel>Layer</SectionLabel>

        <button
          type="button"
          onClick={() => run(() => onBringStrokeToFront(stroke.id))}
          className={itemClass}
        >
          <span className="flex items-center gap-2.5">
            <ArrowUpFromLine className={iconClass} />
            <span>Bring to Front</span>
          </span>
        </button>

        <button
          type="button"
          onClick={() => run(() => onSendStrokeToBack(stroke.id))}
          className={itemClass}
        >
          <span className="flex items-center gap-2.5">
            <ArrowDownToLine className={iconClass} />
            <span>Send to Back</span>
          </span>
        </button>

        <div className="my-1 border-t border-[var(--border)]" />

        <button
          type="button"
          onClick={() => run(() => onDeleteStroke(stroke.id))}
          className={dangerClass}
        >
          <span className="flex items-center gap-2.5">
            <Trash2 className="h-3.5 w-3.5 shrink-0" />
            <span>Delete Sketch</span>
          </span>
          <span className={shortcutClass}>Del</span>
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
          : "ds-popover ds-popover-enter fixed z-[10050] w-64 p-1.5"
      }
    >
      {body}
    </div>,
    document.body,
  );
}
