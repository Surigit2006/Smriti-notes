"use client";

import React, { useState } from "react";
import { NodeViewWrapper, type NodeViewProps } from "@tiptap/react";
import { ImageOff, Loader2 } from "lucide-react";
import { useLocalAssetUrl, getLocalAsset } from "@/database/assets";
import ResizableImageWrapper, { type ImageLayout } from "./ResizableImageWrapper";

export default function ImageNodeView({
  node,
  updateAttributes,
  deleteNode,
  selected,
  editor,
  getPos,
}: NodeViewProps) {
  const { assetId, src, alt, caption, width, layout } = node.attrs;
  const { url: assetUrl, loading: assetLoading } = useLocalAssetUrl(
    assetId || null,
  );
  const [hasError, setHasError] = useState(false);

  // Priority: local object URL from Dexie Blob -> remote/pasted src
  const displaySrc = assetUrl || src || "";
  const isLoading = assetLoading && !displaySrc;

  const handleSelect = () => {
    const pos = getPos();
    if (typeof pos === "number") {
      editor.commands.setNodeSelection(pos);
    }
  };

  const handleCopy = async () => {
    if (!displaySrc) return;

    let rawBlob: Blob | null = null;
    if (assetId) {
      try {
        const localAsset = await getLocalAsset(assetId);
        if (localAsset?.blob) {
          rawBlob = localAsset.blob;
        }
      } catch (err) {
        console.warn("Could not retrieve local asset blob for copy:", err);
      }
    }

    // Prepare HTML markup with all node attributes so it can be pasted back seamlessly
    const htmlData = `<div data-resizable-image="" ${
      assetId ? `data-asset-id="${assetId}"` : ""
    } ${width ? `data-width="${width}"` : ""} ${
      layout ? `data-layout="${layout}"` : ""
    } ${
      caption ? `data-caption="${encodeURIComponent(caption)}"` : ""
    }><img src="${displaySrc}" alt="${alt || ""}" ${
      assetId ? `data-asset-id="${assetId}"` : ""
    } /></div>`;

    const textData = displaySrc;

    // Convert to PNG for OS clipboard compatibility (Discord, Slack, Paint, etc.)
    let pngBlob: Blob | null = null;
    try {
      if (rawBlob && rawBlob.type === "image/png") {
        pngBlob = rawBlob;
      } else {
        const img = new Image();
        img.crossOrigin = "anonymous";
        await new Promise<void>((resolve, reject) => {
          img.onload = () => resolve();
          img.onerror = () =>
            reject(new Error("Image failed to load for canvas conversion"));
          img.src = displaySrc;
        });

        const canvas = document.createElement("canvas");
        canvas.width = img.naturalWidth || img.width;
        canvas.height = img.naturalHeight || img.height;
        const ctx = canvas.getContext("2d");
        if (ctx) {
          ctx.drawImage(img, 0, 0);
          pngBlob = await new Promise<Blob | null>((resolve) =>
            canvas.toBlob((b) => resolve(b), "image/png"),
          );
        }
      }
    } catch (err) {
      console.warn("Could not generate PNG blob for clipboard:", err);
    }

    // Write to clipboard
    try {
      if (typeof ClipboardItem !== "undefined" && navigator.clipboard?.write) {
        const items: Record<string, Blob> = {
          "text/html": new Blob([htmlData], { type: "text/html" }),
          "text/plain": new Blob([textData], { type: "text/plain" }),
        };
        if (pngBlob) {
          items["image/png"] = pngBlob;
        }
        await navigator.clipboard.write([new ClipboardItem(items)]);
        return;
      }
    } catch (err) {
      console.warn(
        "navigator.clipboard.write failed, falling back to writeText:",
        err,
      );
    }

    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(displaySrc);
    }
  };

  const nodeWrapperClasses =
    layout === "float-left"
      ? "float-left mr-6 mb-4"
      : layout === "float-right"
      ? "float-right ml-6 mb-4"
      : "relative clear-both block w-full";

  return (
    <NodeViewWrapper className={nodeWrapperClasses}>
      <ResizableImageWrapper
        width={width ?? null}
        layout={(layout as ImageLayout) || "center"}
        caption={caption || ""}
        selected={selected}
        onSelect={handleSelect}
        onUpdate={(attrs) => updateAttributes(attrs)}
        onDelete={deleteNode}
        onCopy={handleCopy}
      >
        {isLoading ? (
          <div className="flex flex-col items-center justify-center p-8 bg-[var(--surface)] text-[var(--muted)] min-h-[160px]">
            <Loader2 className="w-6 h-6 animate-spin mb-2 text-[var(--accent)]" />
            <span className="text-xs">Loading image...</span>
          </div>
        ) : hasError || !displaySrc ? (
          <div className="flex flex-col items-center justify-center p-8 bg-[var(--surface)] text-[var(--muted)] min-h-[160px]">
            <ImageOff className="w-8 h-8 mb-2 opacity-60 text-[var(--muted)]" />
            <p className="text-xs">Image unavailable offline or removed</p>
          </div>
        ) : (
          /* eslint-disable-next-line @next/next/no-img-element */
          <img
            src={displaySrc}
            alt={alt || caption || "Note Image"}
            referrerPolicy="no-referrer"
            className="w-full h-auto object-contain block pointer-events-none select-none"
            loading="lazy"
            onError={() => setHasError(true)}
          />
        )}
      </ResizableImageWrapper>
    </NodeViewWrapper>
  );
}
