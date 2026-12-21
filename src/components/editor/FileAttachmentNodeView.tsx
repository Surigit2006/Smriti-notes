"use client";

import React from "react";
import { NodeViewWrapper, type NodeViewProps } from "@tiptap/react";
import { Download, FileArchive, FileText, Loader2, Trash2 } from "lucide-react";
import { useLocalAssetUrl } from "@/database/assets";

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB"];
  let val = bytes;
  let idx = 0;
  while (val >= 1024 && idx < units.length - 1) {
    val /= 1024;
    idx += 1;
  }
  return `${val < 10 && idx > 0 ? val.toFixed(1) : Math.round(val)} ${units[idx]}`;
}

export default function FileAttachmentNodeView({
  node,
  deleteNode,
  editor,
  selected,
}: NodeViewProps) {
  const assetId = String(node.attrs.assetId ?? "");
  const name = String(node.attrs.name ?? "Attachment");
  const mime = String(node.attrs.mime ?? "application/octet-stream");
  const size = Number(node.attrs.size ?? 0);

  const { url, loading } = useLocalAssetUrl(assetId || null);
  const isArchive = /zip|tar|gzip|rar|7z/i.test(mime);

  return (
    <NodeViewWrapper
      data-file-attachment=""
      contentEditable={false}
      className={`my-2.5 flex select-none items-center justify-between gap-3 rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)]/70 px-3.5 py-2.5 transition-shadow ${
        selected ? "ring-2 ring-[var(--accent)]" : "hover:border-[var(--accent)]/40"
      }`}
    >
      <div className="flex min-w-0 items-center gap-3">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--surface)] text-[var(--accent)]">
          {isArchive ? (
            <FileArchive className="h-4 w-4" />
          ) : (
            <FileText className="h-4 w-4" />
          )}
        </span>
        <div className="min-w-0">
          <div className="truncate text-xs font-semibold text-[var(--foreground)]">
            {name}
          </div>
          <div className="truncate text-[11px] text-[var(--muted)]">
            {mime.split("/").pop()?.toUpperCase() || "FILE"} · {formatBytes(size)}
          </div>
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-1">
        {loading ? (
          <Loader2 className="h-4 w-4 animate-spin text-[var(--muted)]" />
        ) : url ? (
          <a
            href={url}
            download={name}
            target="_blank"
            rel="noopener noreferrer"
            title={`Download ${name}`}
            className="inline-flex items-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 text-xs font-medium text-[var(--foreground)] transition-colors hover:bg-[var(--hover)]"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Download</span>
          </a>
        ) : null}

        {editor.isEditable && (
          <button
            type="button"
            onClick={deleteNode}
            title="Remove attachment"
            aria-label="Remove attachment"
            className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-[var(--muted)] hover:bg-[var(--danger-soft)] hover:text-[var(--danger)]"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        )}
      </div>
    </NodeViewWrapper>
  );
}
