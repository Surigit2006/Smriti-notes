"use client";

import React, { useEffect, useRef, useState } from "react";
import { ArrowLeft, MoreHorizontal, Redo2, Undo2 } from "lucide-react";
import { CollabPresenceBar } from "@/components/collab/CollabPresenceBar";

interface SketchPageTopbarProps {
  title: string;
  onChangeTitle: (next: string) => void;
  onFocusTitle?: () => void;
  onBlurTitle?: () => void;
  titlePlaceholder: string;
  titleAriaLabel: string;
  disabled?: boolean;
  icon: React.ReactNode;
  onGoHome?: () => void;
  topMetaSlot?: React.ReactNode;
  leftSlot?: React.ReactNode;
  showCollabBar?: boolean;
  showUndoRedo?: boolean;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  undoTestId?: string;
  redoTestId?: string;
  moreTestId?: string;
  moreAriaLabel?: string;
  renderMoreMenu: (closeMenu: () => void) => React.ReactNode;
}

export function SketchPageTopbar({
  title,
  onChangeTitle,
  onFocusTitle,
  onBlurTitle,
  titlePlaceholder,
  titleAriaLabel,
  disabled = false,
  icon,
  onGoHome,
  topMetaSlot,
  leftSlot,
  showCollabBar = false,
  showUndoRedo = true,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  undoTestId = "sketch-topbar-undo-btn",
  redoTestId = "sketch-topbar-redo-btn",
  moreTestId = "sketch-topbar-more-btn",
  moreAriaLabel = "Canvas options",
  renderMoreMenu,
}: SketchPageTopbarProps) {
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const moreMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!moreMenuOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      if (
        moreMenuRef.current &&
        !moreMenuRef.current.contains(e.target as Node)
      ) {
        setMoreMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMoreMenuOpen(false);
    };
    window.addEventListener("pointerdown", onPointerDown, true);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("pointerdown", onPointerDown, true);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [moreMenuOpen]);

  return (
    <header
      data-sketchbook-ui="true"
      data-workbench-ui="true"
      className="smriti-app-topbar smriti-collapsed-topbar-pad z-40 flex items-center justify-between gap-2 border-b border-[var(--border)] bg-[var(--surface)]/95 px-3 py-2 backdrop-blur-md sm:px-5"
    >
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        {topMetaSlot}

        <div className="flex min-w-0 items-center gap-1.5 sm:gap-2">
          {onGoHome && (
            <button
              type="button"
              onClick={onGoHome}
              title="Back to Home"
              aria-label="Back to Home"
              data-testid="sketch-topbar-back-home-btn"
              className="inline-flex lg:hidden h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[var(--muted)] transition-colors hover:bg-[var(--hover)] hover:text-[var(--foreground)] active:bg-[var(--active)]"
            >
              <ArrowLeft className="h-4 w-4" />
            </button>
          )}
          {leftSlot}
          {icon}
          <input
            type="text"
            value={title}
            disabled={disabled}
            onFocus={onFocusTitle}
            onBlur={onBlurTitle}
            onChange={(e) => onChangeTitle(e.target.value)}
            aria-label={titleAriaLabel}
            placeholder={titlePlaceholder}
            className="min-w-0 flex-1 rounded-md border border-transparent bg-transparent px-1.5 py-0.5 text-sm font-semibold text-[var(--foreground)] placeholder:text-[var(--muted)] hover:border-[var(--border-subtle)] focus:border-[var(--accent)] focus:outline-none sm:text-base"
          />
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-1">
        {showCollabBar && <CollabPresenceBar compact />}

        {showUndoRedo && (
          <>
            <button
              type="button"
              disabled={disabled || !canUndo}
              onClick={onUndo}
              title="Undo (Ctrl+Z)"
              aria-label="Undo"
              data-testid={undoTestId}
              className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--muted)] transition-colors hover:bg-[var(--hover)] hover:text-[var(--foreground)] disabled:cursor-not-allowed disabled:opacity-35"
            >
              <Undo2 className="h-4 w-4" />
            </button>
            <button
              type="button"
              disabled={disabled || !canRedo}
              onClick={onRedo}
              title="Redo (Ctrl+Shift+Z)"
              aria-label="Redo"
              data-testid={redoTestId}
              className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--muted)] transition-colors hover:bg-[var(--hover)] hover:text-[var(--foreground)] disabled:cursor-not-allowed disabled:opacity-35"
            >
              <Redo2 className="h-4 w-4" />
            </button>
          </>
        )}

        <div ref={moreMenuRef} className="relative hidden lg:block">
          <button
            type="button"
            onClick={() => setMoreMenuOpen((o) => !o)}
            title={moreAriaLabel}
            aria-label={moreAriaLabel}
            data-testid={moreTestId}
            className={`flex h-8 w-8 items-center justify-center rounded-lg transition-colors ${
              moreMenuOpen
                ? "bg-[var(--active)] text-[var(--foreground)]"
                : "text-[var(--muted)] hover:bg-[var(--hover)] hover:text-[var(--foreground)]"
            }`}
          >
            <MoreHorizontal className="h-4 w-4" />
          </button>

          {moreMenuOpen && (
            <div
              data-sketchbook-ui="true"
              data-workbench-ui="true"
              onPointerDown={(e) => e.stopPropagation()}
              className="ds-popover ds-popover-enter fixed sm:absolute right-3 sm:right-0 top-12 sm:top-[calc(100%+6px)] z-50 w-72 max-h-[80vh] overflow-y-auto rounded-2xl border border-[var(--border)] bg-[var(--surface)]/98 p-2.5 shadow-2xl backdrop-blur-xl"
            >
              {renderMoreMenu(() => setMoreMenuOpen(false))}
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
