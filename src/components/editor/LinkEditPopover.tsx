"use client";

import React, { useState, useRef, useEffect, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import type { Editor } from "@tiptap/react";
import {
  ExternalLink,
  Copy,
  Check,
  Pencil,
  Unlink,
  Bookmark,
  X,
  Link2,
} from "lucide-react";

interface LinkEditPopoverProps {
  editor: Editor;
  open: boolean;
  onClose: () => void;
  anchorPosition?: { top: number; left: number } | null;
}

const emptySubscribe = () => () => {};

export default function LinkEditPopover({
  editor,
  open,
  onClose,
  anchorPosition,
}: LinkEditPopoverProps) {
  const isMounted = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false,
  );

  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const activeHref = editor.getAttributes("link").href || "";
  const { from, to, empty } = editor.state.selection;
  const selectedText = empty ? "" : editor.state.doc.textBetween(from, to);

  const [mode, setMode] = useState<"inspect" | "edit">("edit");
  const [url, setUrl] = useState("");
  const [text, setText] = useState("");
  const [copied, setCopied] = useState(false);
  const [prevOpen, setPrevOpen] = useState(open);

  if (open && !prevOpen) {
    setPrevOpen(true);
    const currentHref = editor.getAttributes("link").href || "";
    if (currentHref) {
      setMode("inspect");
      setUrl(currentHref);
      setText(selectedText);
    } else {
      setMode("edit");
      setUrl("");
      setText(selectedText);
    }
  } else if (!open && prevOpen) {
    setPrevOpen(false);
  }

  useEffect(() => {
    if (open && mode === "edit") {
      setTimeout(() => inputRef.current?.focus(), 50);
    }
  }, [open, mode]);

  useEffect(() => {
    if (!open) return;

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
  }, [open, onClose]);

  if (!isMounted || !open) return null;

  // Viewport-safe position
  const popoverWidth = 320;
  let top = anchorPosition ? anchorPosition.top : 120;
  let left = anchorPosition ? anchorPosition.left : 120;

  if (typeof window !== "undefined") {
    left = Math.max(16, Math.min(left, window.innerWidth - popoverWidth - 16));
    if (top + 140 > window.innerHeight - 16) {
      top = Math.max(16, top - 120);
    }
  }

  const handleCopy = async () => {
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch (err) {
      console.warn("Failed to copy link:", err);
    }
  };

  const handleUnlink = () => {
    editor.chain().focus().extendMarkRange("link").unsetLink().run();
    onClose();
  };

  const handleConvertToBookmark = () => {
    const targetUrl = url || activeHref;
    if (!targetUrl) return;

    let domain = "";
    try {
      domain = new URL(targetUrl).hostname.replace(/^www\./, "");
    } catch {}

    editor
      .chain()
      .focus()
      .extendMarkRange("link")
      .unsetLink()
      .setBookmarkCard({
        url: targetUrl,
        siteName: domain,
        title: domain ? `Link to ${domain}` : targetUrl,
      })
      .run();

    onClose();
  };

  const handleSaveLink = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanUrl = url.trim();
    if (!cleanUrl) {
      handleUnlink();
      return;
    }

    const finalUrl = cleanUrl.startsWith("http://") || cleanUrl.startsWith("https://") || cleanUrl.startsWith("mailto:") || cleanUrl.startsWith("tel:")
      ? cleanUrl
      : `https://${cleanUrl}`;

    if (empty && !activeHref && text.trim()) {
      // If nothing was selected, insert text node with link
      editor
        .chain()
        .focus()
        .insertContent({
          type: "text",
          text: text.trim(),
          marks: [{ type: "link", attrs: { href: finalUrl } }],
        })
        .run();
    } else {
      editor
        .chain()
        .focus()
        .extendMarkRange("link")
        .setLink({ href: finalUrl })
        .run();
    }

    onClose();
  };

  return createPortal(
    <div
      ref={containerRef}
      style={{
        position: "fixed",
        top: `${top}px`,
        left: `${left}px`,
        width: `${popoverWidth}px`,
        zIndex: 9999,
      }}
      className="overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-2 shadow-2xl backdrop-blur-md transition-all animate-in fade-in-50 zoom-in-95"
      onMouseDown={(e) => e.stopPropagation()}
    >
      {mode === "inspect" ? (
        <div className="flex flex-col gap-1.5 p-1">
          <div className="flex items-center justify-between gap-2 border-b border-[var(--border)] pb-2 mb-1">
            <div className="flex items-center gap-1.5 min-w-0">
              <Link2 className="h-4 w-4 shrink-0 text-[var(--accent)]" />
              <a
                href={url}
                target="_blank"
                rel="noopener noreferrer"
                title={url}
                className="truncate text-xs font-medium text-[var(--foreground)] hover:text-[var(--accent)] underline transition-colors"
              >
                {url}
              </a>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="rounded p-0.5 text-[var(--muted)] hover:bg-[var(--hover)] hover:text-[var(--foreground)] transition-colors"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="flex items-center gap-1">
            <a
              href={url}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-xs text-[var(--foreground)] hover:bg-[var(--hover)] transition-colors"
              title="Open in new tab"
            >
              <ExternalLink className="h-3.5 w-3.5 text-[var(--muted)]" />
              <span>Visit</span>
            </a>

            <button
              type="button"
              onClick={handleCopy}
              className="flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-xs text-[var(--foreground)] hover:bg-[var(--hover)] transition-colors"
              title="Copy link"
            >
              {copied ? (
                <Check className="h-3.5 w-3.5 text-emerald-500" />
              ) : (
                <Copy className="h-3.5 w-3.5 text-[var(--muted)]" />
              )}
              <span>{copied ? "Copied" : "Copy"}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setMode("edit");
                setTimeout(() => inputRef.current?.focus(), 50);
              }}
              className="flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-xs text-[var(--foreground)] hover:bg-[var(--hover)] transition-colors"
              title="Edit URL"
            >
              <Pencil className="h-3.5 w-3.5 text-[var(--muted)]" />
              <span>Edit</span>
            </button>

            <button
              type="button"
              onClick={handleUnlink}
              className="flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-xs text-red-500 hover:bg-[var(--hover)] transition-colors ml-auto"
              title="Remove link"
            >
              <Unlink className="h-3.5 w-3.5" />
              <span>Unlink</span>
            </button>
          </div>

          <div className="border-t border-[var(--border)] pt-1 mt-0.5">
            <button
              type="button"
              onClick={handleConvertToBookmark}
              className="flex w-full items-center gap-1.5 rounded-lg px-2 py-1.5 text-xs text-[var(--muted)] hover:text-[var(--foreground)] hover:bg-[var(--hover)] transition-colors"
            >
              <Bookmark className="h-3.5 w-3.5 text-[var(--accent)]" />
              <span>Convert to Bookmark Card</span>
            </button>
          </div>
        </div>
      ) : (
        <form onSubmit={handleSaveLink} className="space-y-2 p-1.5">
          <div className="flex items-center justify-between border-b border-[var(--border)] pb-1.5 mb-2">
            <span className="text-xs font-semibold text-[var(--foreground)]">
              {activeHref ? "Edit Link" : "Insert Link"}
            </span>
            <button
              type="button"
              onClick={onClose}
              className="rounded p-0.5 text-[var(--muted)] hover:bg-[var(--hover)] hover:text-[var(--foreground)] transition-colors"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          <div>
            <label className="block text-[11px] font-medium text-[var(--muted)] mb-1">
              Destination URL
            </label>
            <input
              ref={inputRef}
              type="text"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://example.com"
              className="w-full rounded-xl border border-[var(--border)] bg-[var(--background)] px-2.5 py-1.5 text-xs text-[var(--foreground)] placeholder:text-[var(--muted)]/60 focus:border-[var(--accent)] focus:outline-none transition-colors"
            />
          </div>

          {empty && !activeHref && (
            <div>
              <label className="block text-[11px] font-medium text-[var(--muted)] mb-1">
                Display Text (Optional)
              </label>
              <input
                type="text"
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder="Link text"
                className="w-full rounded-xl border border-[var(--border)] bg-[var(--background)] px-2.5 py-1.5 text-xs text-[var(--foreground)] placeholder:text-[var(--muted)]/60 focus:border-[var(--accent)] focus:outline-none transition-colors"
              />
            </div>
          )}

          <div className="flex items-center justify-end gap-1.5 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg px-2.5 py-1 text-xs text-[var(--muted)] hover:bg-[var(--hover)] transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="rounded-lg bg-[var(--accent)] px-3 py-1 text-xs font-medium text-[var(--accent-foreground)] hover:opacity-90 transition-opacity"
            >
              Apply
            </button>
          </div>
        </form>
      )}
    </div>,
    document.body,
  );
}
