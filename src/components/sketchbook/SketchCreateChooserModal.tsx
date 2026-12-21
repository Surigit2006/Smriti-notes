"use client";

import { createPortal } from "react-dom";
import { PenTool, Shapes, X } from "lucide-react";

interface SketchCreateChooserModalProps {
  open: boolean;
  onClose: () => void;
  onChoose: (engine: "draw" | "design") => void;
}

/**
 * Prompts when creating a new Sketch Page so the user can choose cleanly
 * between freehand Draw Studio (ink, textures, clippings) and Design Studio
 * (Excalidraw structured diagrams & flowcharts) — with automatic conversion if switched later.
 */
export function SketchCreateChooserModal({
  open,
  onClose,
  onChoose,
}: SketchCreateChooserModalProps) {
  if (!open || typeof document === "undefined") return null;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Choose sketch mode"
      data-testid="sketch-create-chooser-modal"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="ds-scrim-enter fixed inset-0 z-[10060] flex items-end justify-center bg-[var(--scrim)] p-0 backdrop-blur-xs sm:items-center sm:p-4"
    >
      <section className="ds-modal ds-modal-enter w-full max-w-lg rounded-t-3xl border border-[var(--border)] bg-[var(--surface)] p-5 text-[var(--foreground)] shadow-2xl sm:rounded-3xl">
        <header className="mb-4 flex items-center justify-between">
          <div>
            <h2 className="ds-display text-lg font-semibold">New Sketch Page</h2>
            <p className="mt-0.5 text-xs text-[var(--muted)]">
              Choose Draw for freehand ink or Design for structured diagrams. You can switch anytime without losing strokes.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="rounded-lg p-1.5 text-[var(--muted)] hover:bg-[var(--hover)] hover:text-[var(--foreground)]"
          >
            <X className="h-4 w-4" />
          </button>
        </header>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <button
            type="button"
            data-testid="choose-sketch-draw-btn"
            onClick={() => onChoose("draw")}
            className="ds-card group flex flex-col items-start gap-2.5 rounded-2xl border border-[var(--border)] p-4 text-left transition-all hover:border-[var(--accent)]"
          >
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent)]">
              <PenTool className="h-5 w-5" />
            </span>
            <div>
              <div className="text-sm font-semibold">Draw Sketch</div>
              <p className="mt-1 text-xs leading-relaxed text-[var(--muted)]">
                Freehand Pen, Fountain Nib, Watercolor Brush, Graphite Pencil textures, Highlighter, scrapbook clippings, and Grid/Dotted/Ruled paper.
              </p>
            </div>
          </button>

          <button
            type="button"
            data-testid="choose-sketch-design-btn"
            onClick={() => onChoose("design")}
            className="ds-card group flex flex-col items-start gap-2.5 rounded-2xl border border-[var(--border)] p-4 text-left transition-all hover:border-[var(--accent)]"
          >
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--surface-subtle)] text-[var(--foreground)] ring-1 ring-[var(--border)]">
              <Shapes className="h-5 w-5" />
            </span>
            <div>
              <div className="text-sm font-semibold">Design Studio (Excalidraw)</div>
              <p className="mt-1 text-xs leading-relaxed text-[var(--muted)]">
                Structured flowcharts, auto-binding connectors, frames, shape libraries, laser pointer, and precision vector diagramming.
              </p>
            </div>
          </button>
        </div>
      </section>
    </div>,
    document.body,
  );
}
