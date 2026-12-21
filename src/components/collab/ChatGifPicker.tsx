"use client";

import React, { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import {
  CURATED_REACTION_GIFS,
  filterCuratedGifs,
  type ChatGifItem,
} from "@/lib/chat/gifLibrary";

interface ChatGifPickerProps {
  onSelect: (gif: { url: string; title: string }) => void;
  onClose: () => void;
}

export function ChatGifPicker({ onSelect, onClose }: ChatGifPickerProps) {
  const [query, setQuery] = useState("");
  const [customUrl, setCustomUrl] = useState("");
  const [items, setItems] = useState<ChatGifItem[]>(CURATED_REACTION_GIFS);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const trimmed = query.trim();

    if (!trimmed) {
      queueMicrotask(() => {
        if (!cancelled) setItems(CURATED_REACTION_GIFS);
      });
      return () => {
        cancelled = true;
      };
    }

    const timer = setTimeout(async () => {
      setLoading(true);
      try {
        const res = await fetch(
          `/api/gifs/search?q=${encodeURIComponent(trimmed)}`,
        );
        if (!res.ok) throw new Error("Search failed");
        const data = (await res.json()) as { items?: ChatGifItem[] };
        if (!cancelled && Array.isArray(data.items)) {
          setItems(data.items);
        }
      } catch {
        if (!cancelled) {
          setItems(filterCuratedGifs(trimmed));
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }, 220);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query]);

  const handleInsertCustomUrl = () => {
    const trimmed = customUrl.trim();
    if (!/^https?:\/\//i.test(trimmed)) return;
    onSelect({ url: trimmed, title: "GIF" });
    onClose();
  };

  return (
    <div
      data-testid="chat-gif-picker"
      onMouseDown={(e) => e.stopPropagation()}
      className="flex flex-col gap-2"
    >
      <div className="flex items-center gap-1.5">
        <input
          type="text"
          data-testid="chat-gif-search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search GIFs & reactions..."
          autoFocus
          className="min-w-0 flex-1 rounded-lg border border-[var(--border)] bg-[var(--background)] px-2.5 py-1.5 text-xs text-[var(--foreground)] placeholder:text-[var(--muted)] focus:border-[var(--accent)] focus:outline-none"
        />
        {loading && <Loader2 className="h-3.5 w-3.5 animate-spin text-[var(--muted)]" />}
      </div>

      <div className="grid max-h-48 grid-cols-2 gap-1.5 overflow-y-auto pr-0.5">
        {items.length === 0 ? (
          <p className="col-span-2 py-4 text-center text-xs text-[var(--muted)]">
            No GIFs matched &ldquo;{query}&rdquo;
          </p>
        ) : (
          items.map((gif) => (
            <button
              key={gif.id}
              type="button"
              data-testid={`chat-gif-item-${gif.id}`}
              title={gif.title}
              onClick={() => {
                onSelect({ url: gif.url, title: gif.title });
                onClose();
              }}
              className="group relative overflow-hidden rounded-lg border border-[var(--border-subtle)] bg-[var(--background)] transition-transform hover:scale-[1.02] hover:border-[var(--accent)]"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={gif.previewUrl}
                alt={gif.title}
                className="h-20 w-full object-cover"
              />
            </button>
          ))
        )}
      </div>

      <div className="flex items-center gap-1 border-t border-[var(--border-subtle)] pt-1.5">
        <input
          type="url"
          value={customUrl}
          onChange={(e) => setCustomUrl(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              handleInsertCustomUrl();
            }
          }}
          placeholder="Or paste GIF URL (https://...)"
          className="min-w-0 flex-1 rounded-md border border-[var(--border)] bg-[var(--background)] px-2 py-1 text-[11px] text-[var(--foreground)] placeholder:text-[var(--muted)] focus:border-[var(--accent)] focus:outline-none"
        />
        <button
          type="button"
          disabled={!/^https?:\/\//i.test(customUrl.trim())}
          onClick={handleInsertCustomUrl}
          className="rounded-md bg-[var(--accent)] px-2 py-1 text-[11px] font-medium text-[var(--accent-foreground)] disabled:opacity-40"
        >
          Send
        </button>
      </div>
    </div>
  );
}
