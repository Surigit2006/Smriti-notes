"use client";

import React, { useState } from "react";
import { NodeViewWrapper, type NodeViewProps } from "@tiptap/react";
import {
  GripVertical,
  AlignLeft,
  AlignCenter,
  AlignRight,
  Maximize2,
  ExternalLink,
  Trash2,
  Loader2,
  VideoOff,
} from "lucide-react";
import { useLocalAssetUrl } from "@/database/assets";

export type MediaEmbedAlign = "left" | "center" | "right" | "full";

export default function MediaEmbedNodeView({
  node,
  updateAttributes,
  deleteNode,
  selected,
  editor,
  getPos,
}: NodeViewProps) {
  const {
    assetId,
    url,
    embedUrl,
    provider = "youtube",
    align = "center",
    caption,
  } = node.attrs;

  const { url: assetUrl, loading: assetLoading } = useLocalAssetUrl(
    assetId || null,
  );
  const [isHovered, setIsHovered] = useState(false);
  const [hasError, setHasError] = useState(false);

  const handleSelect = () => {
    const pos = getPos();
    if (typeof pos === "number") {
      editor.commands.setNodeSelection(pos);
    }
  };

  const getContainerClasses = () => {
    switch (align) {
      case "full":
        return "w-full my-4 block clear-both";
      case "left":
        return "mr-auto ml-0 my-4 max-w-2xl block clear-both";
      case "right":
        return "ml-auto mr-0 my-4 max-w-2xl block clear-both";
      case "center":
      default:
        return "mx-auto my-4 max-w-2xl block clear-both";
    }
  };

  const targetEmbedUrl = assetUrl || embedUrl || url || "";
  const isLoading = Boolean(assetId && assetLoading && !targetEmbedUrl);

  return (
    <NodeViewWrapper className={getContainerClasses()}>
      <div
        onMouseEnter={() => setIsHovered(true)}
        onMouseLeave={() => setIsHovered(false)}
        onClick={(e) => {
          if ((e.target as HTMLElement).closest("button, a, [data-drag-handle]")) {
            return;
          }
          handleSelect();
        }}
        className={`group relative transition-all duration-150 ${
          selected
            ? "ring-2 ring-[var(--accent)] ring-offset-2 ring-offset-[var(--background)] rounded-xl"
            : ""
        }`}
      >
        {/* Floating Action Toolbar */}
        <div
          className={`absolute -top-11 left-1/2 -translate-x-1/2 z-30 flex items-center gap-0.5 p-1 rounded-xl bg-[var(--surface)] border border-[var(--border)] shadow-md transition-all duration-150 ${
            isHovered || selected
              ? "opacity-100 pointer-events-auto scale-100"
              : "opacity-0 pointer-events-none scale-95"
          }`}
        >
          {/* Dedicated Drag Handle */}
          <div
            data-drag-handle
            title="Drag to move embed"
            className="cursor-grab active:cursor-grabbing p-1.5 rounded-lg text-[var(--muted)] hover:text-[var(--foreground)] hover:bg-[var(--hover)] transition-colors"
          >
            <GripVertical className="w-4 h-4" />
          </div>

          <div className="h-4 w-px bg-[var(--border)] mx-0.5" />

          {/* Alignment buttons */}
          <button
            type="button"
            title="Align Left"
            onClick={() => updateAttributes({ align: "left" })}
            className={`p-1.5 rounded-lg text-xs transition-colors ${
              align === "left"
                ? "bg-[var(--active)] text-[var(--foreground)] font-semibold"
                : "text-[var(--muted)] hover:text-[var(--foreground)] hover:bg-[var(--hover)]"
            }`}
          >
            <AlignLeft className="w-4 h-4" />
          </button>

          <button
            type="button"
            title="Align Center"
            onClick={() => updateAttributes({ align: "center" })}
            className={`p-1.5 rounded-lg text-xs transition-colors ${
              align === "center"
                ? "bg-[var(--active)] text-[var(--foreground)] font-semibold"
                : "text-[var(--muted)] hover:text-[var(--foreground)] hover:bg-[var(--hover)]"
            }`}
          >
            <AlignCenter className="w-4 h-4" />
          </button>

          <button
            type="button"
            title="Align Right"
            onClick={() => updateAttributes({ align: "right" })}
            className={`p-1.5 rounded-lg text-xs transition-colors ${
              align === "right"
                ? "bg-[var(--active)] text-[var(--foreground)] font-semibold"
                : "text-[var(--muted)] hover:text-[var(--foreground)] hover:bg-[var(--hover)]"
            }`}
          >
            <AlignRight className="w-4 h-4" />
          </button>

          <button
            type="button"
            title="Full Width"
            onClick={() => updateAttributes({ align: "full" })}
            className={`p-1.5 rounded-lg text-xs transition-colors ${
              align === "full"
                ? "bg-[var(--active)] text-[var(--foreground)] font-semibold"
                : "text-[var(--muted)] hover:text-[var(--foreground)] hover:bg-[var(--hover)]"
            }`}
          >
            <Maximize2 className="w-4 h-4" />
          </button>

          <div className="h-4 w-px bg-[var(--border)] mx-0.5" />

          {/* Open original link */}
          {url && !assetId && (
            <a
              href={url}
              target="_blank"
              rel="noopener noreferrer"
              title="Open source link in new tab"
              className="p-1.5 rounded-lg text-[var(--muted)] hover:text-[var(--foreground)] hover:bg-[var(--hover)] transition-colors inline-flex items-center"
            >
              <ExternalLink className="w-4 h-4" />
            </a>
          )}

          {/* Delete */}
          <button
            type="button"
            title="Delete embed"
            onClick={deleteNode}
            className="p-1.5 rounded-lg text-[var(--muted)] hover:text-red-500 hover:bg-[var(--hover)] transition-colors"
          >
            <Trash2 className="w-4 h-4" />
          </button>
        </div>

        {/* Media Frame */}
        <div className="relative overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface)] shadow-xs">
          {isLoading ? (
            <div className="flex flex-col items-center justify-center p-8 bg-[var(--surface)] text-[var(--muted)] min-h-[200px]">
              <Loader2 className="w-6 h-6 animate-spin mb-2 text-[var(--accent)]" />
              <span className="text-xs">Loading local media...</span>
            </div>
          ) : hasError || !targetEmbedUrl ? (
            <div className="flex flex-col items-center justify-center p-8 bg-[var(--surface)] text-[var(--muted)] min-h-[200px]">
              <VideoOff className="w-8 h-8 mb-2 opacity-60 text-[var(--muted)]" />
              <p className="text-xs">Media unavailable or format not supported</p>
            </div>
          ) : provider === "audio" ? (
            <div className="p-3">
              <audio
                controls
                src={targetEmbedUrl}
                preload="metadata"
                className="w-full"
                onError={() => setHasError(true)}
              />
            </div>
          ) : provider === "video" || assetId ? (
            <video
              controls
              src={targetEmbedUrl}
              preload="metadata"
              className="w-full h-auto max-h-[500px] bg-black"
              onError={() => setHasError(true)}
            />
          ) : (
            <div className="relative aspect-video w-full bg-black/90">
              <iframe
                src={targetEmbedUrl}
                title="Embedded Media"
                className="absolute inset-0 h-full w-full border-0"
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                referrerPolicy="strict-origin-when-cross-origin"
                allowFullScreen
                onError={() => setHasError(true)}
              />
            </div>
          )}
        </div>

        {caption && (
          <p className="mt-1.5 text-center text-xs text-[var(--muted)]">
            {caption}
          </p>
        )}
      </div>
    </NodeViewWrapper>
  );
}
