"use client";

import React, { useEffect, useRef, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import {
  Film,
  Music,
  Image as ImageIcon,
  Bookmark,
  Link2,
  FileText,
  X,
} from "lucide-react";
import type { UrlCategory, ParsedVideoInfo } from "@/lib/media/urlParser";

export type PasteMode = "embed" | "bookmark" | "image" | "link" | "text";

interface LinkPastePopoverProps {
  url: string;
  category: UrlCategory;
  videoInfo?: ParsedVideoInfo;
  position: { x: number; y: number } | null;
  onSelect: (mode: PasteMode) => void;
  onClose: () => void;
}

const emptySubscribe = () => () => {};

export default function LinkPastePopover({
  url,
  category,
  videoInfo,
  position,
  onSelect,
  onClose,
}: LinkPastePopoverProps) {
  const isMounted = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false,
  );
  const containerRef = useRef<HTMLDivElement>(null);

  // Close on Escape or click outside
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      }
    };

    const handleMouseDown = (e: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        onClose();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("mousedown", handleMouseDown);

    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("mousedown", handleMouseDown);
    };
  }, [onClose]);

  if (!isMounted) return null;

  // Viewport-safe coordinates calculation
  const popoverWidth = 260;
  const popoverHeight = 180;
  let top = position ? position.y : 100;
  let left = position ? position.x : 100;

  if (typeof window !== "undefined") {
    if (left + popoverWidth > window.innerWidth - 16) {
      left = Math.max(16, window.innerWidth - popoverWidth - 16);
    }
    if (top + popoverHeight > window.innerHeight - 16) {
      // Flip above the cursor if it would overflow bottom
      top = Math.max(16, top - popoverHeight - 24);
    }
  }

  const truncatedUrl =
    url.length > 36 ? `${url.substring(0, 33)}...` : url;

  const isAudio = videoInfo?.provider === "audio";

  const renderButtons = () => {
    switch (category) {
      case "video":
        return (
          <>
            <button
              type="button"
              autoFocus
              onClick={() => onSelect("embed")}
              className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-xs font-medium text-[var(--foreground)] transition-colors hover:bg-[var(--hover)]"
            >
              {isAudio ? (
                <Music className="h-4 w-4 text-[var(--accent)] shrink-0" />
              ) : (
                <Film className="h-4 w-4 text-[var(--accent)] shrink-0" />
              )}
              <div className="flex flex-col">
                <span>{isAudio ? "Embed Audio" : "Embed Video"}</span>
                <span className="text-[10px] text-[var(--muted)] font-normal">
                  Interactive media player
                </span>
              </div>
            </button>

            <button
              type="button"
              onClick={() => onSelect("bookmark")}
              className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left text-xs text-[var(--foreground)] transition-colors hover:bg-[var(--hover)]"
            >
              <Bookmark className="h-4 w-4 text-[var(--muted)] shrink-0" />
              <span>Create bookmark card</span>
            </button>

            <button
              type="button"
              onClick={() => onSelect("link")}
              className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left text-xs text-[var(--foreground)] transition-colors hover:bg-[var(--hover)]"
            >
              <Link2 className="h-4 w-4 text-[var(--muted)] shrink-0" />
              <span>Inline hyperlink</span>
            </button>

            <button
              type="button"
              onClick={() => onSelect("text")}
              className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left text-xs text-[var(--muted)] transition-colors hover:bg-[var(--hover)] hover:text-[var(--foreground)]"
            >
              <FileText className="h-4 w-4 text-[var(--muted)] shrink-0" />
              <span>Plain text URL</span>
            </button>
          </>
        );

      case "image":
        return (
          <>
            <button
              type="button"
              autoFocus
              onClick={() => onSelect("image")}
              className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-xs font-medium text-[var(--foreground)] transition-colors hover:bg-[var(--hover)]"
            >
              <ImageIcon className="h-4 w-4 text-[var(--accent)] shrink-0" />
              <div className="flex flex-col">
                <span>Insert Image</span>
                <span className="text-[10px] text-[var(--muted)] font-normal">
                  Resizable note image
                </span>
              </div>
            </button>

            <button
              type="button"
              onClick={() => onSelect("bookmark")}
              className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left text-xs text-[var(--foreground)] transition-colors hover:bg-[var(--hover)]"
            >
              <Bookmark className="h-4 w-4 text-[var(--muted)] shrink-0" />
              <span>Create bookmark card</span>
            </button>

            <button
              type="button"
              onClick={() => onSelect("link")}
              className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left text-xs text-[var(--foreground)] transition-colors hover:bg-[var(--hover)]"
            >
              <Link2 className="h-4 w-4 text-[var(--muted)] shrink-0" />
              <span>Inline hyperlink</span>
            </button>

            <button
              type="button"
              onClick={() => onSelect("text")}
              className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left text-xs text-[var(--muted)] transition-colors hover:bg-[var(--hover)] hover:text-[var(--foreground)]"
            >
              <FileText className="h-4 w-4 text-[var(--muted)] shrink-0" />
              <span>Plain text URL</span>
            </button>
          </>
        );

      case "link":
      default:
        return (
          <>
            <button
              type="button"
              autoFocus
              onClick={() => onSelect("bookmark")}
              className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-xs font-medium text-[var(--foreground)] transition-colors hover:bg-[var(--hover)]"
            >
              <Bookmark className="h-4 w-4 text-[var(--accent)] shrink-0" />
              <div className="flex flex-col">
                <span>Create Bookmark Card</span>
                <span className="text-[10px] text-[var(--muted)] font-normal">
                  Rich web link preview
                </span>
              </div>
            </button>

            <button
              type="button"
              onClick={() => onSelect("link")}
              className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left text-xs text-[var(--foreground)] transition-colors hover:bg-[var(--hover)]"
            >
              <Link2 className="h-4 w-4 text-[var(--muted)] shrink-0" />
              <span>Inline hyperlink</span>
            </button>

            <button
              type="button"
              onClick={() => onSelect("text")}
              className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left text-xs text-[var(--muted)] transition-colors hover:bg-[var(--hover)] hover:text-[var(--foreground)]"
            >
              <FileText className="h-4 w-4 text-[var(--muted)] shrink-0" />
              <span>Plain text URL</span>
            </button>
          </>
        );
    }
  };

  const content = (
    <div
      ref={containerRef}
      style={{
        position: "fixed",
        top: `${top}px`,
        left: `${left}px`,
        width: `${popoverWidth}px`,
        zIndex: 9999,
      }}
      className="overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface)] p-1.5 shadow-xl backdrop-blur-md transition-all animate-in fade-in-50 zoom-in-95"
    >
      <div className="flex items-center justify-between border-b border-[var(--border)] px-2 py-1 text-[11px] text-[var(--muted)] mb-1">
        <span className="truncate max-w-[200px]" title={url}>
          {truncatedUrl}
        </span>
        <button
          type="button"
          onClick={onClose}
          className="rounded p-0.5 text-[var(--muted)] hover:bg-[var(--hover)] hover:text-[var(--foreground)] transition-colors"
          title="Dismiss (Esc)"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      <div className="flex flex-col gap-0.5">{renderButtons()}</div>
    </div>
  );

  return createPortal(content, document.body);
}
