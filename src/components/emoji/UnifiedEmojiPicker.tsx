"use client";

import React, { useMemo, useState } from "react";
import { Shuffle, Trash2 } from "lucide-react";
import {
  EMOJI_CATEGORIES,
  getRecentEmojis,
  pickRandomEmoji,
  recordRecentEmoji,
  searchEmojis,
} from "@/lib/emoji/emojiLibrary";

interface UnifiedEmojiPickerProps {
  onSelect: (emoji: string) => void;
  onRemove?: () => void;
  showRandom?: boolean;
  maxHeightClass?: string;
}

export function UnifiedEmojiPicker({
  onSelect,
  onRemove,
  showRandom = false,
  maxHeightClass = "h-56",
}: UnifiedEmojiPickerProps) {
  const [query, setQuery] = useState("");
  const [categoryId, setCategoryId] = useState<number>(-1);
  const [recentVersion, setRecentVersion] = useState(0);

  const recentEmojis = useMemo(() => {
    void recentVersion;
    return getRecentEmojis();
  }, [recentVersion]);

  const filtered = useMemo(
    () => searchEmojis(query, categoryId, query.trim() ? 120 : 180),
    [query, categoryId],
  );

  const handlePick = (unicode: string) => {
    recordRecentEmoji(unicode);
    setRecentVersion((v) => v + 1);
    onSelect(unicode);
  };

  return (
    <div
      data-testid="unified-emoji-picker"
      onMouseDown={(e) => e.stopPropagation()}
      className="flex flex-col gap-2"
    >
      <div className="flex items-center gap-1.5">
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search 1,400+ emojis..."
          autoFocus
          className="min-w-0 flex-1 rounded-lg border border-[var(--border)] bg-[var(--background)] px-2.5 py-1.5 text-xs text-[var(--foreground)] placeholder:text-[var(--muted)] focus:border-[var(--accent)] focus:outline-none"
        />
        {showRandom && (
          <button
            type="button"
            onClick={() => handlePick(pickRandomEmoji())}
            title="Random emoji"
            aria-label="Pick random emoji"
            className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-[var(--border)] text-[var(--muted)] hover:bg-[var(--hover)] hover:text-[var(--foreground)]"
          >
            <Shuffle className="h-3.5 w-3.5" />
          </button>
        )}
        {onRemove && (
          <button
            type="button"
            onClick={onRemove}
            title="Remove icon"
            aria-label="Remove icon"
            className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-[var(--border)] text-[var(--danger)] hover:bg-[var(--danger-soft)]"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      {/* Category tabs */}
      <div className="flex items-center gap-0.5 overflow-x-auto pb-0.5 hide-scrollbar">
        {EMOJI_CATEGORIES.map((cat) => (
          <button
            key={cat.id}
            type="button"
            title={cat.label}
            onClick={() => setCategoryId(cat.id)}
            className={`inline-flex shrink-0 items-center gap-1 rounded-md px-1.5 py-1 text-[11px] transition-colors ${
              categoryId === cat.id
                ? "bg-[var(--active)] font-medium text-[var(--foreground)]"
                : "text-[var(--muted)] hover:bg-[var(--hover)]"
            }`}
          >
            <span>{cat.icon}</span>
            {cat.id === -1 && <span>All</span>}
          </button>
        ))}
      </div>

      {/* Recent row (only when unfiltered & All) */}
      {!query.trim() && categoryId === -1 && recentEmojis.length > 0 && (
        <div>
          <div className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-[var(--muted)]">
            Recent
          </div>
          <div className="grid grid-cols-8 gap-1">
            {recentEmojis.slice(0, 8).map((emoji) => (
              <button
                key={`recent-${emoji}`}
                type="button"
                onClick={() => handlePick(emoji)}
                className="flex h-7 w-7 items-center justify-center rounded-md text-base hover:bg-[var(--hover)]"
              >
                {emoji}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Emoji grid */}
      <div className={`${maxHeightClass} overflow-y-auto pr-0.5`}>
        {filtered.length === 0 ? (
          <p className="py-6 text-center text-xs text-[var(--muted)]">
            No emojis match &ldquo;{query}&rdquo;
          </p>
        ) : (
          <div className="grid grid-cols-8 gap-1">
            {filtered.map((item) => (
              <button
                key={`${item.unicode}-${item.label}`}
                type="button"
                data-testid="emoji-grid-item"
                title={
                  item.shortcodes[0]
                    ? `:${item.shortcodes[0]}: — ${item.label}`
                    : item.label
                }
                onClick={() => handlePick(item.unicode)}
                className="flex h-8 w-8 items-center justify-center rounded-lg text-lg transition-transform hover:scale-110 hover:bg-[var(--hover)]"
              >
                {item.unicode}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
