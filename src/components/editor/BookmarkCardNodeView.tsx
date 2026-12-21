"use client";

import React, { useEffect, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { NodeViewWrapper, type NodeViewProps } from "@tiptap/react";
import {
  Globe,
  ExternalLink,
  GripVertical,
  Play,
  Trash2,
  X,
} from "lucide-react";
import {
  extractYouTubeVideoId,
  getYouTubeEmbedUrl,
  getYouTubeThumbnailUrl,
} from "@/lib/media/urlParser";

const emptySubscribe = () => () => {};

export default function BookmarkCardNodeView({
  node,
  deleteNode,
  selected,
  editor,
  getPos,
}: NodeViewProps) {
  const {
    url,
    title,
    description,
    siteName,
    favicon: customFavicon,
  } = node.attrs;

  const isMounted = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false,
  );

  const [isHovered, setIsHovered] = useState(false);
  const [faviconError, setFaviconError] = useState(false);
  const [thumbnailError, setThumbnailError] = useState(false);
  const [viewerOpen, setViewerOpen] = useState(false);

  const youtubeVideoId = extractYouTubeVideoId(url || "");
  const youtubeThumbnailUrl = youtubeVideoId
    ? getYouTubeThumbnailUrl(youtubeVideoId)
    : null;
  const youtubeEmbedUrl = youtubeVideoId
    ? `${getYouTubeEmbedUrl(youtubeVideoId)}?autoplay=1&rel=0`
    : null;

  useEffect(() => {
    if (!viewerOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        setViewerOpen(false);
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [viewerOpen]);

  let hostname = "";
  try {
    hostname = new URL(url).hostname.replace(/^www\./, "");
  } catch {
    hostname = siteName || "";
  }

  const defaultFavicon = hostname
    ? `https://www.google.com/s2/favicons?domain=${hostname}&sz=32`
    : "";

  const faviconSrc = customFavicon || defaultFavicon;

  const handleSelect = () => {
    const pos = getPos();
    if (typeof pos === "number") {
      editor.commands.setNodeSelection(pos);
    }
  };

  const handleOpenLink = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (url) {
      window.open(url, "_blank", "noopener,noreferrer");
    }
  };

  const handleOpenViewer = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (youtubeEmbedUrl) {
      setViewerOpen(true);
    } else {
      handleOpenLink(e);
    }
  };

  return (
    <NodeViewWrapper className="my-3 block clear-both max-w-2xl">
      <div
        onMouseEnter={() => setIsHovered(true)}
        onMouseLeave={() => setIsHovered(false)}
        onClick={(e) => {
          if (
            (e.target as HTMLElement).closest(
              "button, a, input, [data-drag-handle]",
            )
          ) {
            return;
          }
          handleSelect();
        }}
        className={`group relative overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3.5 transition-all select-none hover:border-[var(--accent)]/50 hover:shadow-xs ${
          selected
            ? "ring-2 ring-[var(--accent)] ring-offset-2 ring-offset-[var(--background)]"
            : ""
        }`}
      >
        {/* Floating Toolbar on Hover / Select */}
        <div
          className={`absolute top-2 right-2 z-20 flex items-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] p-1 shadow-md transition-all duration-150 ${
            isHovered || selected
              ? "opacity-100 pointer-events-auto scale-100"
              : "opacity-0 pointer-events-none scale-95"
          }`}
        >
          <div
            data-drag-handle
            title="Drag bookmark card"
            className="cursor-grab active:cursor-grabbing p-1 rounded text-[var(--muted)] hover:text-[var(--foreground)] hover:bg-[var(--hover)] transition-colors"
          >
            <GripVertical className="h-3.5 w-3.5" />
          </div>

          <div className="h-3 w-px bg-[var(--border)]" />

          {youtubeEmbedUrl && (
            <button
              type="button"
              title="Watch in popup viewer"
              onClick={handleOpenViewer}
              className="p-1 rounded text-[var(--muted)] hover:text-[var(--accent)] hover:bg-[var(--hover)] transition-colors"
            >
              <Play className="h-3.5 w-3.5" />
            </button>
          )}

          <button
            type="button"
            title="Open in new tab"
            onClick={handleOpenLink}
            className="p-1 rounded text-[var(--muted)] hover:text-[var(--foreground)] hover:bg-[var(--hover)] transition-colors"
          >
            <ExternalLink className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            title="Delete bookmark card"
            onClick={deleteNode}
            className="p-1 rounded text-[var(--muted)] hover:text-red-500 hover:bg-[var(--hover)] transition-colors"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>

        {/* Card Content */}
        <div className="flex items-start gap-3">
          {youtubeThumbnailUrl && !thumbnailError ? (
            <button
              type="button"
              onClick={handleOpenViewer}
              title="Play YouTube video in popup"
              className="group/thumb relative aspect-video w-28 shrink-0 overflow-hidden rounded-lg border border-[var(--border)] bg-black focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] sm:w-32"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={youtubeThumbnailUrl}
                alt={title || "YouTube video thumbnail"}
                className="h-full w-full object-cover transition-transform duration-200 group-hover/thumb:scale-105"
                onError={() => setThumbnailError(true)}
              />
              <span className="absolute inset-0 flex items-center justify-center bg-black/25 transition-colors group-hover/thumb:bg-black/40">
                <span className="flex h-7 w-7 items-center justify-center rounded-full bg-black/75 text-white shadow-md transition-transform group-hover/thumb:scale-110">
                  <Play className="ml-0.5 h-3.5 w-3.5 fill-current" />
                </span>
              </span>
            </button>
          ) : (
            <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--background)]">
              {faviconSrc && !faviconError ? (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img
                  src={faviconSrc}
                  alt=""
                  className="h-4 w-4 rounded-xs object-contain"
                  onError={() => setFaviconError(true)}
                />
              ) : (
                <Globe className="h-4 w-4 text-[var(--muted)]" />
              )}
            </div>
          )}

          <div className="min-w-0 flex-1 pr-14">
            <div className="flex items-center gap-2">
              <span className="text-[11px] font-medium uppercase tracking-wider text-[var(--muted)]">
                {youtubeVideoId ? "YouTube" : siteName || hostname || "Web Link"}
              </span>
            </div>

            <h4
              onClick={youtubeEmbedUrl ? handleOpenViewer : handleOpenLink}
              title={
                youtubeEmbedUrl
                  ? "Click to watch in popup"
                  : "Click to open link"
              }
              className="mt-0.5 truncate text-sm font-semibold text-[var(--foreground)] hover:text-[var(--accent)] cursor-pointer transition-colors"
            >
              {title || url}
            </h4>

            {description && (
              <p className="mt-0.5 line-clamp-2 text-xs text-[var(--muted)]">
                {description}
              </p>
            )}

            <div className="mt-1.5 flex items-center gap-1.5 text-[11px] text-[var(--muted)]/70">
              <span className="truncate max-w-[400px]">{url}</span>
            </div>
          </div>
        </div>
      </div>

      {/* Small Popup Viewer for YouTube Bookmarks */}
      {isMounted &&
        viewerOpen &&
        youtubeEmbedUrl &&
        createPortal(
          <div
            className="fixed inset-0 z-[10000] flex items-center justify-center bg-black/60 p-4 backdrop-blur-[2px] animate-in fade-in-50 duration-150"
            onMouseDown={(e) => {
              if (e.target === e.currentTarget) setViewerOpen(false);
            }}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-label={title || "YouTube Video Player"}
              className="w-full max-w-lg overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--surface)] text-[var(--foreground)] shadow-2xl"
              onMouseDown={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between gap-2 border-b border-[var(--border)] px-4 py-2.5">
                <div className="flex min-w-0 items-center gap-2">
                  <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-red-500/15 text-red-500">
                    <Play className="h-3 w-3 fill-current" />
                  </span>
                  <span className="truncate text-xs font-semibold">
                    {title || "YouTube Video"}
                  </span>
                </div>

                <div className="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    onClick={handleOpenLink}
                    title="Open on YouTube"
                    className="rounded-lg p-1.5 text-[var(--muted)] transition-colors hover:bg-[var(--hover)] hover:text-[var(--foreground)]"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewerOpen(false)}
                    title="Close (Esc)"
                    className="rounded-lg p-1.5 text-[var(--muted)] transition-colors hover:bg-[var(--hover)] hover:text-[var(--foreground)]"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              </div>

              <div className="relative aspect-video w-full bg-black">
                <iframe
                  src={youtubeEmbedUrl}
                  title={title || "YouTube video player"}
                  className="absolute inset-0 h-full w-full border-0"
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                  referrerPolicy="strict-origin-when-cross-origin"
                  allowFullScreen
                />
              </div>
            </div>
          </div>,
          document.body,
        )}
    </NodeViewWrapper>
  );
}
