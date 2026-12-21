"use client";

import React, { useState, useRef } from "react";
import {
  GripVertical,
  AlignLeft,
  AlignCenter,
  AlignRight,
  Maximize2,
  WrapText,
  MessageSquare,
  Trash2,
  Copy,
  Check,
} from "lucide-react";

export type ImageLayout =
  | "center"
  | "left"
  | "right"
  | "float-left"
  | "float-right"
  | "full";

type ResizeHandle = "nw" | "ne" | "se" | "sw" | "w" | "e";

interface ResizableImageWrapperProps {
  width: number | null;
  layout: ImageLayout;
  caption?: string;
  selected?: boolean;
  onSelect?: () => void;
  onUpdate: (attrs: {
    width?: number;
    layout?: ImageLayout;
    caption?: string;
  }) => void;
  onDelete: () => void;
  onCopy?: () => Promise<void> | void;
  children: React.ReactNode;
}

export default function ResizableImageWrapper({
  width,
  layout = "center",
  caption = "",
  selected = false,
  onSelect,
  onUpdate,
  onDelete,
  onCopy,
  children,
}: ResizableImageWrapperProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [currentWidth, setCurrentWidth] = useState<number | null>(width);
  const [currentDimensions, setCurrentDimensions] = useState<{
    w: number;
    h: number;
  } | null>(null);
  const [isResizing, setIsResizing] = useState(false);
  const [showCaptionInput, setShowCaptionInput] = useState(Boolean(caption));
  const [captionText, setCaptionText] = useState(caption);
  const [isHovered, setIsHovered] = useState(false);
  const [copied, setCopied] = useState(false);

  const handleCopyClick = async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (onCopy) {
      try {
        await onCopy();
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      } catch (err) {
        console.error("Failed to copy image:", err);
      }
    }
  };

  const startDragRef = useRef<{
    startX: number;
    startWidth: number;
    aspectRatio: number;
    handle: ResizeHandle;
  } | null>(null);

  const [prevWidth, setPrevWidth] = useState(width);
  if (width !== prevWidth) {
    setPrevWidth(width);
    if (!isResizing) {
      setCurrentWidth(width);
    }
  }

  const [prevCaption, setPrevCaption] = useState(caption);
  if (caption !== prevCaption) {
    setPrevCaption(caption);
    setCaptionText(caption);
    if (caption) setShowCaptionInput(true);
  }

  // Handle pointer down for all 6 handles
  const handlePointerDown = (
    e: React.PointerEvent<HTMLDivElement>,
    handle: ResizeHandle,
  ) => {
    e.preventDefault();
    e.stopPropagation();

    const target = e.currentTarget;
    target.setPointerCapture(e.pointerId);

    const container = containerRef.current;
    const rect = container ? container.getBoundingClientRect() : null;
    const initialWidth = rect ? rect.width : currentWidth || 400;
    const initialHeight = rect ? rect.height : 300;
    const aspectRatio = initialHeight > 0 ? initialWidth / initialHeight : 1.33;

    startDragRef.current = {
      startX: e.clientX,
      startWidth: initialWidth,
      aspectRatio,
      handle,
    };

    setCurrentDimensions({
      w: Math.round(initialWidth),
      h: Math.round(initialHeight),
    });
    setIsResizing(true);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!startDragRef.current || !isResizing) return;
    e.preventDefault();

    const { startX, startWidth, aspectRatio, handle } = startDragRef.current;
    const deltaX = e.clientX - startX;

    // Direction factor based on handle
    let factor = 1;
    if (handle === "w" || handle === "nw" || handle === "sw") {
      factor = -1;
    }

    let nextWidth = startWidth + deltaX * factor;

    // Boundary constraints: min 48px, max = editor container width (default 960px)
    const editorEl = containerRef.current?.closest(".smriti-editor-content");
    const maxWidth = editorEl ? editorEl.clientWidth : 960;
    nextWidth = Math.max(48, Math.min(nextWidth, maxWidth));

    setCurrentWidth(nextWidth);
    setCurrentDimensions({
      w: Math.round(nextWidth),
      h: Math.round(nextWidth / aspectRatio),
    });
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!startDragRef.current || !isResizing) return;
    e.preventDefault();

    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // Ignored if capture already lost
    }

    if (currentWidth) {
      onUpdate({ width: Math.round(currentWidth) });
    }

    startDragRef.current = null;
    setIsResizing(false);
    setCurrentDimensions(null);
  };

  const handleCaptionBlur = () => {
    onUpdate({ caption: captionText.trim() });
    if (!captionText.trim()) {
      setShowCaptionInput(false);
    }
  };

  // Determine wrapper CSS classes based on layout
  const getLayoutClasses = () => {
    switch (layout) {
      case "float-left":
        return "float-left mr-6 mb-4 clear-left";
      case "float-right":
        return "float-right ml-6 mb-4 clear-right";
      case "left":
        return "mr-auto ml-0 my-4 block clear-both";
      case "right":
        return "ml-auto mr-0 my-4 block clear-both";
      case "full":
        return "w-full my-4 block clear-both";
      case "center":
      default:
        return "mx-auto my-4 block clear-both";
    }
  };

  const handleClasses =
    "absolute w-3 h-3 bg-[var(--accent)] border-2 border-[var(--surface)] rounded-full transition-transform hover:scale-125 z-20 shadow-xs";

  return (
    <div
      ref={containerRef}
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
      onClick={(e) => {
        // Prevent click inside floating buttons, caption input, or drag handle from selecting node
        if (
          (e.target as HTMLElement).closest(
            "button, input, [data-drag-handle]",
          )
        ) {
          return;
        }
        onSelect?.();
      }}
      style={{
        width: layout === "full" ? "100%" : currentWidth ? `${currentWidth}px` : "auto",
        maxWidth: "100%",
      }}
      className={`group relative inline-block transition-shadow select-none ${getLayoutClasses()} ${
        selected ? "ring-2 ring-[var(--accent)] ring-offset-2 ring-offset-[var(--background)] rounded-xl" : ""
      }`}
    >
      {/* Dimension Badge Tooltip during active resize */}
      {isResizing && currentDimensions && (
        <div className="absolute top-2 left-1/2 -translate-x-1/2 z-30 px-2.5 py-1 rounded-md bg-[var(--surface)] border border-[var(--border)] text-[11px] font-mono font-medium text-[var(--foreground)] shadow-lg pointer-events-none">
          {currentDimensions.w} × {currentDimensions.h} px
        </div>
      )}

      {/* Floating Action Toolbar: Drag Handle + Alignment + Text Wrap + Copy + Caption + Delete */}
      <div
        className={`absolute -top-11 left-1/2 -translate-x-1/2 z-30 flex items-center gap-0.5 p-1 rounded-xl bg-[var(--surface)] border border-[var(--border)] shadow-md transition-all duration-150 ${
          isHovered || selected ? "opacity-100 pointer-events-auto scale-100" : "opacity-0 pointer-events-none scale-95"
        }`}
      >
        {/* Dedicated ProseMirror Drag Handle allowing the node to be dragged & dropped anywhere */}
        <div
          data-drag-handle
          title="Drag to move image anywhere in note"
          className="cursor-grab active:cursor-grabbing p-1.5 rounded-lg text-[var(--muted)] hover:text-[var(--foreground)] hover:bg-[var(--hover)] transition-colors"
        >
          <GripVertical className="w-4 h-4" />
        </div>

        <div className="h-4 w-px bg-[var(--border)] mx-0.5" />

        {/* Alignment Modes: Left Corner, Center, Right Corner */}
        <button
          type="button"
          title="Align Left Corner"
          onClick={() => onUpdate({ layout: "left" })}
          className={`p-1.5 rounded-lg text-xs transition-colors ${
            layout === "left"
              ? "bg-[var(--active)] text-[var(--foreground)] font-semibold"
              : "text-[var(--muted)] hover:text-[var(--foreground)] hover:bg-[var(--hover)]"
          }`}
        >
          <AlignLeft className="w-4 h-4" />
        </button>

        <button
          type="button"
          title="Align Center"
          onClick={() => onUpdate({ layout: "center" })}
          className={`p-1.5 rounded-lg text-xs transition-colors ${
            layout === "center"
              ? "bg-[var(--active)] text-[var(--foreground)] font-semibold"
              : "text-[var(--muted)] hover:text-[var(--foreground)] hover:bg-[var(--hover)]"
          }`}
        >
          <AlignCenter className="w-4 h-4" />
        </button>

        <button
          type="button"
          title="Align Right Corner"
          onClick={() => onUpdate({ layout: "right" })}
          className={`p-1.5 rounded-lg text-xs transition-colors ${
            layout === "right"
              ? "bg-[var(--active)] text-[var(--foreground)] font-semibold"
              : "text-[var(--muted)] hover:text-[var(--foreground)] hover:bg-[var(--hover)]"
          }`}
        >
          <AlignRight className="w-4 h-4" />
        </button>

        <div className="h-4 w-px bg-[var(--border)] mx-0.5" />

        {/* Text Wrapping & Sizing: Wrap Left, Wrap Right, Full Width */}
        <button
          type="button"
          title="Wrap Text Left (Float Left)"
          onClick={() => onUpdate({ layout: "float-left" })}
          className={`p-1.5 rounded-lg text-xs transition-colors ${
            layout === "float-left"
              ? "bg-[var(--active)] text-[var(--foreground)] font-semibold"
              : "text-[var(--muted)] hover:text-[var(--foreground)] hover:bg-[var(--hover)]"
          }`}
        >
          <WrapText className="w-4 h-4" />
        </button>

        <button
          type="button"
          title="Wrap Text Right (Float Right)"
          onClick={() => onUpdate({ layout: "float-right" })}
          className={`p-1.5 rounded-lg text-xs transition-colors ${
            layout === "float-right"
              ? "bg-[var(--active)] text-[var(--foreground)] font-semibold"
              : "text-[var(--muted)] hover:text-[var(--foreground)] hover:bg-[var(--hover)]"
          }`}
        >
          <WrapText className="w-4 h-4 -scale-x-100" />
        </button>

        <button
          type="button"
          title="Full Width"
          onClick={() => onUpdate({ layout: "full" })}
          className={`p-1.5 rounded-lg text-xs transition-colors ${
            layout === "full"
              ? "bg-[var(--active)] text-[var(--foreground)] font-semibold"
              : "text-[var(--muted)] hover:text-[var(--foreground)] hover:bg-[var(--hover)]"
          }`}
        >
          <Maximize2 className="w-4 h-4" />
        </button>

        <div className="h-4 w-px bg-[var(--border)] mx-0.5" />

        {/* Copy Image Button */}
        <button
          type="button"
          title={copied ? "Copied to clipboard!" : "Copy image"}
          onClick={handleCopyClick}
          className={`p-1.5 rounded-lg text-xs transition-colors ${
            copied
              ? "bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 font-semibold"
              : "text-[var(--muted)] hover:text-[var(--foreground)] hover:bg-[var(--hover)]"
          }`}
        >
          {copied ? (
            <Check className="w-4 h-4" />
          ) : (
            <Copy className="w-4 h-4" />
          )}
        </button>

        {/* Caption Toggle */}
        <button
          type="button"
          title="Add caption"
          onClick={() => setShowCaptionInput((prev) => !prev)}
          className={`p-1.5 rounded-lg text-xs transition-colors ${
            showCaptionInput || caption
              ? "bg-[var(--active)] text-[var(--foreground)]"
              : "text-[var(--muted)] hover:text-[var(--foreground)] hover:bg-[var(--hover)]"
          }`}
        >
          <MessageSquare className="w-4 h-4" />
        </button>

        {/* Delete Image */}
        <button
          type="button"
          title="Delete image"
          onClick={onDelete}
          className="p-1.5 rounded-lg text-[var(--muted)] hover:text-red-500 hover:bg-[var(--hover)] transition-colors"
        >
          <Trash2 className="w-4 h-4" />
        </button>
      </div>

      {/* Main Image Content */}
      <div className="relative overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface)]">
        {children}
      </div>

      {/* 6 Resize Handles: 4 corners + 2 sides (visible on hover or when selected) */}
      {(isHovered || selected || isResizing) && layout !== "full" && (
        <>
          {/* Top-Left */}
          <div
            onPointerDown={(e) => handlePointerDown(e, "nw")}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            className={`${handleClasses} -top-1.5 -left-1.5 cursor-nwse-resize`}
            title="Resize"
          />
          {/* Top-Right */}
          <div
            onPointerDown={(e) => handlePointerDown(e, "ne")}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            className={`${handleClasses} -top-1.5 -right-1.5 cursor-nesw-resize`}
            title="Resize"
          />
          {/* Bottom-Right */}
          <div
            onPointerDown={(e) => handlePointerDown(e, "se")}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            className={`${handleClasses} -bottom-1.5 -right-1.5 cursor-nwse-resize`}
            title="Resize"
          />
          {/* Bottom-Left */}
          <div
            onPointerDown={(e) => handlePointerDown(e, "sw")}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            className={`${handleClasses} -bottom-1.5 -left-1.5 cursor-nesw-resize`}
            title="Resize"
          />
          {/* Left Edge Handle */}
          <div
            onPointerDown={(e) => handlePointerDown(e, "w")}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            className="absolute -left-1.5 top-1/2 -translate-y-1/2 w-3 h-6 bg-[var(--accent)] border-2 border-[var(--surface)] rounded-sm cursor-ew-resize hover:scale-110 transition-transform z-20 shadow-xs"
            title="Drag to resize width"
          />
          {/* Right Edge Handle */}
          <div
            onPointerDown={(e) => handlePointerDown(e, "e")}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            className="absolute -right-1.5 top-1/2 -translate-y-1/2 w-3 h-6 bg-[var(--accent)] border-2 border-[var(--surface)] rounded-sm cursor-ew-resize hover:scale-110 transition-transform z-20 shadow-xs"
            title="Drag to resize width"
          />
        </>
      )}

      {/* Caption field */}
      {showCaptionInput && (
        <div className="mt-1.5">
          <input
            type="text"
            value={captionText}
            onChange={(e) => setCaptionText(e.target.value)}
            onBlur={handleCaptionBlur}
            onKeyDown={(e) => e.key === "Enter" && handleCaptionBlur()}
            placeholder="Add a caption..."
            className="w-full bg-transparent px-1 py-0.5 text-center text-xs text-[var(--muted)] placeholder:text-[var(--muted)]/60 focus:text-[var(--foreground)] outline-none border-b border-transparent focus:border-[var(--accent)] transition-colors"
          />
        </div>
      )}
    </div>
  );
}

