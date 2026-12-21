"use client";

import React, { useState, useRef, useEffect, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { Bookmark, X, Globe, Play } from "lucide-react";
import {
  extractYouTubeVideoId,
  getYouTubeThumbnailUrl,
} from "@/lib/media/urlParser";

interface BookmarkInsertModalProps {
  open: boolean;
  onClose: () => void;
  onInsert: (data: { url: string; title?: string; siteName?: string }) => void;
}

const emptySubscribe = () => () => {};

export default function BookmarkInsertModal({
  open,
  onClose,
  onInsert,
}: BookmarkInsertModalProps) {
  const isMounted = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false,
  );

  const [url, setUrl] = useState("");
  const [title, setTitle] = useState("");
  const [prevOpen, setPrevOpen] = useState(open);
  const inputRef = useRef<HTMLInputElement>(null);

  if (open && !prevOpen) {
    setPrevOpen(true);
    setUrl("");
    setTitle("");
  } else if (!open && prevOpen) {
    setPrevOpen(false);
  }

  useEffect(() => {
    if (open) {
      setTimeout(() => inputRef.current?.focus(), 50);
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open, onClose]);

  if (!isMounted || !open) return null;

  let domain = "";
  try {
    if (url.trim()) {
      domain = new URL(
        url.trim().startsWith("http") ? url.trim() : `https://${url.trim()}`,
      ).hostname.replace(/^www\./, "");
    }
  } catch {}

  const youtubeVideoId = extractYouTubeVideoId(url.trim());
  const youtubeThumbnailUrl = youtubeVideoId
    ? getYouTubeThumbnailUrl(youtubeVideoId)
    : null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanUrl = url.trim();
    if (!cleanUrl) return;

    const finalUrl = cleanUrl.startsWith("http")
      ? cleanUrl
      : `https://${cleanUrl}`;

    onInsert({
      url: finalUrl,
      title: title.trim() || domain || finalUrl,
      siteName: domain,
    });
    onClose();
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[10000] flex items-center justify-center bg-black/50 p-4 backdrop-blur-[2px] animate-in fade-in-50 duration-150"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="bookmark-modal-title"
        className="w-full max-w-md rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 text-[var(--foreground)] shadow-2xl transition-all"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[var(--border)] pb-3">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--accent)]/15 text-[var(--accent)]">
              <Bookmark className="h-4 w-4" />
            </div>
            <h2 id="bookmark-modal-title" className="text-sm font-semibold">
              Insert Bookmark Card
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-[var(--muted)] hover:bg-[var(--hover)] hover:text-[var(--foreground)] transition-colors"
            title="Close (Esc)"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 pt-4">
          <div>
            <label
              htmlFor="bookmark-url-input"
              className="block text-xs font-medium text-[var(--muted)] mb-1.5"
            >
              Web Page Link
            </label>
            <div className="relative">
              <input
                id="bookmark-url-input"
                ref={inputRef}
                type="text"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                placeholder="https://example.com"
                className="w-full rounded-xl border border-[var(--border)] bg-[var(--background)] px-3 py-2 text-sm text-[var(--foreground)] placeholder:text-[var(--muted)]/60 focus:border-[var(--accent)] focus:outline-none transition-colors"
              />
              {domain && (
                <div className="absolute right-3 top-1/2 -translate-y-1/2 flex items-center gap-1 text-[11px] text-[var(--muted)]">
                  <Globe className="h-3.5 w-3.5" />
                  <span>{domain}</span>
                </div>
              )}
            </div>
          </div>

          <div>
            <label
              htmlFor="bookmark-title-input"
              className="block text-xs font-medium text-[var(--muted)] mb-1.5"
            >
              Title (Optional)
            </label>
            <input
              id="bookmark-title-input"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={domain ? `Link to ${domain}` : "Custom bookmark title"}
              className="w-full rounded-xl border border-[var(--border)] bg-[var(--background)] px-3 py-2 text-sm text-[var(--foreground)] placeholder:text-[var(--muted)]/60 focus:border-[var(--accent)] focus:outline-none transition-colors"
            />
          </div>

          {youtubeThumbnailUrl && (
            <div className="flex items-center gap-3 rounded-xl border border-[var(--border)] bg-[var(--background)] p-2">
              <div className="relative aspect-video w-24 shrink-0 overflow-hidden rounded-lg bg-black">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={youtubeThumbnailUrl}
                  alt="YouTube thumbnail preview"
                  className="h-full w-full object-cover"
                />
                <span className="absolute inset-0 flex items-center justify-center bg-black/25">
                  <span className="flex h-6 w-6 items-center justify-center rounded-full bg-black/75 text-white">
                    <Play className="ml-0.5 h-3 w-3 fill-current" />
                  </span>
                </span>
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-[11px] font-medium uppercase tracking-wider text-[var(--muted)]">
                  YouTube Preview
                </p>
                <p className="truncate text-xs text-[var(--foreground)]">
                  Thumbnail &amp; popup player will be enabled
                </p>
              </div>
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-[var(--border)] px-4 py-2 text-xs font-medium hover:bg-[var(--hover)] transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!url.trim()}
              className="rounded-xl bg-[var(--accent)] px-4 py-2 text-xs font-medium text-[var(--accent-foreground)] transition-opacity hover:opacity-90 disabled:opacity-40 disabled:cursor-not-allowed"
            >
              Insert Bookmark Card
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body,
  );
}
