"use client";

import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ImagePlus, Shuffle, Smile, Trash2, Upload, X } from "lucide-react";

const EMOJI_BANK: Array<{ emoji: string; keywords: string }> = [
  { emoji: "📝", keywords: "note write memo page" },
  { emoji: "📌", keywords: "pin important note" },
  { emoji: "📚", keywords: "books study library read" },
  { emoji: "💡", keywords: "idea light bulb insight" },
  { emoji: "🚀", keywords: "launch rocket startup project" },
  { emoji: "🎯", keywords: "goal target focus aim" },
  { emoji: "✅", keywords: "check done task checklist" },
  { emoji: "🔥", keywords: "fire hot urgent trend" },
  { emoji: "⚡", keywords: "fast zap spark energy" },
  { emoji: "🧠", keywords: "brain think learn mind" },
  { emoji: "🛠️", keywords: "tools build engineering dev" },
  { emoji: "💻", keywords: "code laptop dev tech" },
  { emoji: "🎨", keywords: "art design palette sketch" },
  { emoji: "📐", keywords: "architecture math geometry" },
  { emoji: "🗂️", keywords: "folder index collection archive" },
  { emoji: "📅", keywords: "calendar schedule plan date" },
  { emoji: "✨", keywords: "sparkle magic clean new" },
  { emoji: "🌟", keywords: "star favorite top" },
  { emoji: "🧭", keywords: "compass roadmap explore" },
  { emoji: "🔒", keywords: "lock security auth" },
  { emoji: "🔑", keywords: "key access secret" },
  { emoji: "🧪", keywords: "lab test experiment science" },
  { emoji: "📊", keywords: "chart analytics data table" },
  { emoji: "🌿", keywords: "leaf nature calm habit" },
  { emoji: "🌊", keywords: "wave ocean flow" },
  { emoji: "☀️", keywords: "sun morning day" },
  { emoji: "🌙", keywords: "moon night sleep" },
  { emoji: "🎵", keywords: "music audio focus" },
  { emoji: "💬", keywords: "chat meeting discussion" },
  { emoji: "🏆", keywords: "trophy win milestone" },
  { emoji: "❤️", keywords: "heart love health" },
  { emoji: "🏃", keywords: "run workout routine" },
  { emoji: "☕", keywords: "coffee break morning" },
  { emoji: "📷", keywords: "camera photo media" },
  { emoji: "🎬", keywords: "video film movie" },
  { emoji: "🔗", keywords: "link connect url" },
];

export const COVER_PRESETS: Array<{
  id: string;
  label: string;
  value: string;
  category: "gradient" | "solid";
}> = [
  {
    id: "cobalt-dusk",
    label: "Cobalt Dusk",
    category: "gradient",
    value: "linear-gradient(135deg, #0f172a 0%, #1d4ed8 55%, #38bdf8 100%)",
  },
  {
    id: "warm-terracotta",
    label: "Terracotta",
    category: "gradient",
    value: "linear-gradient(135deg, #451a03 0%, #b45309 52%, #fb923c 100%)",
  },
  {
    id: "forest-mist",
    label: "Forest Mist",
    category: "gradient",
    value: "linear-gradient(135deg, #064e3b 0%, #059669 55%, #6ee7b7 100%)",
  },
  {
    id: "plum-aurora",
    label: "Plum Aurora",
    category: "gradient",
    value: "linear-gradient(135deg, #2e1065 0%, #7c3aed 52%, #f472b6 100%)",
  },
  {
    id: "amber-linen",
    label: "Amber Linen",
    category: "gradient",
    value: "linear-gradient(135deg, #fef3c7 0%, #fde68a 50%, #fca5a5 100%)",
  },
  {
    id: "nordic-fog",
    label: "Nordic Fog",
    category: "gradient",
    value: "linear-gradient(135deg, #e2e8f0 0%, #cbd5e1 50%, #94a3b8 100%)",
  },
  {
    id: "slate-solid",
    label: "Slate",
    category: "solid",
    value: "#334155",
  },
  {
    id: "crimson-solid",
    label: "Crimson",
    category: "solid",
    value: "#991b1b",
  },
  {
    id: "emerald-solid",
    label: "Emerald",
    category: "solid",
    value: "#065f46",
  },
  {
    id: "sand-solid",
    label: "Sand",
    category: "solid",
    value: "#d6d3d1",
  },
];

function isImageCover(cover: string): boolean {
  return (
    cover.startsWith("data:image/") ||
    cover.startsWith("https://") ||
    cover.startsWith("http://") ||
    cover.startsWith("/")
  );
}

interface EmojiPickerPopoverProps {
  anchorEl: HTMLElement;
  currentEmoji: string | null;
  onSelect: (emoji: string | null) => void;
  onClose: () => void;
}

function EmojiPickerPopover({
  anchorEl,
  currentEmoji,
  onSelect,
  onClose,
}: EmojiPickerPopoverProps) {
  const [query, setQuery] = useState("");
  const popoverRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const el = popoverRef.current;
    if (!el || typeof window === "undefined") return;
    const rect = anchorEl.getBoundingClientRect();
    const popRect = el.getBoundingClientRect();
    const left = Math.max(
      12,
      Math.min(rect.left, window.innerWidth - 296 - 12),
    );
    const top = Math.max(
      12,
      Math.min(rect.bottom + 8, window.innerHeight - popRect.height - 12),
    );
    el.style.left = `${left}px`;
    el.style.top = `${top}px`;
  }, [anchorEl]);

  useEffect(() => {
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (
        popoverRef.current?.contains(target) ||
        anchorEl.contains(target)
      ) {
        return;
      }
      onClose();
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("pointerdown", onPointerDown, true);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("pointerdown", onPointerDown, true);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [anchorEl, onClose]);

  const q = query.trim().toLowerCase();
  const visible = q
    ? EMOJI_BANK.filter(
        (e) => e.keywords.includes(q) || e.emoji.includes(q),
      )
    : EMOJI_BANK;

  if (typeof document === "undefined") return null;

  return createPortal(
    <div
      ref={popoverRef}
      role="dialog"
      aria-label="Choose page emoji"
      data-testid="page-emoji-picker"
      style={{
        position: "fixed",
        left: 48,
        top: 140,
        width: 296,
        zIndex: 10040,
      }}
      className="ds-popover ds-popover-enter p-2.5 text-[var(--foreground)]"
    >
      <div className="mb-2 flex items-center gap-1.5">
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Filter emoji..."
          aria-label="Filter emoji"
          autoFocus
          className="min-w-0 flex-1 rounded-lg border border-[var(--border)] bg-[var(--surface-subtle)] px-2.5 py-1 text-xs outline-none placeholder:text-[var(--muted)] focus:border-[var(--accent)]"
        />
        <button
          type="button"
          title="Random emoji"
          aria-label="Random emoji"
          onClick={() => {
            const pick =
              EMOJI_BANK[Math.floor(Math.random() * EMOJI_BANK.length)];
            onSelect(pick.emoji);
            onClose();
          }}
          className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-[var(--border)] text-[var(--muted)] hover:bg-[var(--hover)] hover:text-[var(--foreground)]"
        >
          <Shuffle className="h-3.5 w-3.5" />
        </button>
        {currentEmoji && (
          <button
            type="button"
            title="Remove icon"
            aria-label="Remove icon"
            onClick={() => {
              onSelect(null);
              onClose();
            }}
            className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-[var(--border)] text-[var(--danger)] hover:bg-[var(--danger-soft)]"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      <div className="grid max-h-[210px] grid-cols-7 gap-1 overflow-y-auto">
        {visible.map((item) => (
          <button
            key={item.emoji}
            type="button"
            onClick={() => {
              onSelect(item.emoji);
              onClose();
            }}
            className={`flex h-9 w-9 items-center justify-center rounded-lg text-lg transition-transform hover:scale-110 hover:bg-[var(--hover)] ${
              currentEmoji === item.emoji ? "bg-[var(--active)]" : ""
            }`}
          >
            {item.emoji}
          </button>
        ))}
      </div>
    </div>,
    document.body,
  );
}

interface CoverPickerPopoverProps {
  anchorEl: HTMLElement;
  currentCover: string | null;
  onSelect: (cover: string | null) => void;
  onClose: () => void;
}

function CoverPickerPopover({
  anchorEl,
  currentCover,
  onSelect,
  onClose,
}: CoverPickerPopoverProps) {
  const [urlInput, setUrlInput] = useState("");
  const popoverRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useLayoutEffect(() => {
    const el = popoverRef.current;
    if (!el || typeof window === "undefined") return;
    const rect = anchorEl.getBoundingClientRect();
    const popRect = el.getBoundingClientRect();
    const left = Math.max(
      12,
      Math.min(rect.right - 320, window.innerWidth - 320 - 12),
    );
    const top = Math.max(
      12,
      Math.min(rect.bottom + 8, window.innerHeight - popRect.height - 12),
    );
    el.style.left = `${left}px`;
    el.style.top = `${top}px`;
  }, [anchorEl]);

  useEffect(() => {
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (
        popoverRef.current?.contains(target) ||
        anchorEl.contains(target)
      ) {
        return;
      }
      onClose();
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("pointerdown", onPointerDown, true);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("pointerdown", onPointerDown, true);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [anchorEl, onClose]);

  if (typeof document === "undefined") return null;

  const gradients = COVER_PRESETS.filter((p) => p.category === "gradient");
  const solids = COVER_PRESETS.filter((p) => p.category === "solid");

  return createPortal(
    <div
      ref={popoverRef}
      role="dialog"
      aria-label="Choose page cover"
      data-testid="page-cover-picker"
      style={{
        position: "fixed",
        left: 48,
        top: 140,
        width: 320,
        zIndex: 10040,
      }}
      className="ds-popover ds-popover-enter space-y-3 p-3 text-[var(--foreground)]"
    >
      <div className="flex items-center justify-between">
        <span className="ds-eyebrow">Cover Gallery</span>
        {currentCover && (
          <button
            type="button"
            onClick={() => {
              onSelect(null);
              onClose();
            }}
            className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-medium text-[var(--danger)] hover:bg-[var(--danger-soft)]"
          >
            <X className="h-3 w-3" />
            Remove
          </button>
        )}
      </div>

      <div>
        <div className="mb-1.5 text-[11px] text-[var(--muted)]">Gradients</div>
        <div className="grid grid-cols-3 gap-1.5">
          {gradients.map((preset) => (
            <button
              key={preset.id}
              type="button"
              title={preset.label}
              aria-label={preset.label}
              onClick={() => onSelect(preset.value)}
              style={{ background: preset.value }}
              className={`h-11 rounded-lg border transition-transform hover:scale-[1.03] ${
                currentCover === preset.value
                  ? "border-[var(--accent)] ring-2 ring-[var(--accent)]"
                  : "border-[var(--border)]"
              }`}
            />
          ))}
        </div>
      </div>

      <div>
        <div className="mb-1.5 text-[11px] text-[var(--muted)]">Solids</div>
        <div className="grid grid-cols-4 gap-1.5">
          {solids.map((preset) => (
            <button
              key={preset.id}
              type="button"
              title={preset.label}
              aria-label={preset.label}
              onClick={() => onSelect(preset.value)}
              style={{ background: preset.value }}
              className={`h-8 rounded-lg border transition-transform hover:scale-[1.03] ${
                currentCover === preset.value
                  ? "border-[var(--accent)] ring-2 ring-[var(--accent)]"
                  : "border-[var(--border)]"
              }`}
            />
          ))}
        </div>
      </div>

      <div className="space-y-1.5 border-t border-[var(--border-subtle)] pt-2">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const trimmed = urlInput.trim();
            if (!trimmed) return;
            onSelect(trimmed);
            setUrlInput("");
            onClose();
          }}
          className="flex items-center gap-1.5"
        >
          <input
            type="url"
            value={urlInput}
            onChange={(e) => setUrlInput(e.target.value)}
            placeholder="Paste image URL..."
            className="min-w-0 flex-1 rounded-lg border border-[var(--border)] bg-[var(--surface-subtle)] px-2.5 py-1 text-xs outline-none placeholder:text-[var(--muted)] focus:border-[var(--accent)]"
          />
          <button
            type="submit"
            className="rounded-lg bg-[var(--accent)] px-2.5 py-1 text-xs font-medium text-white hover:opacity-90"
          >
            Set
          </button>
        </form>

        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (!file) return;
            const reader = new FileReader();
            reader.onload = () => {
              if (typeof reader.result === "string") {
                onSelect(reader.result);
                onClose();
              }
            };
            reader.readAsDataURL(file);
            e.target.value = "";
          }}
        />
        <button
          type="button"
          onClick={() => fileRef.current?.click()}
          className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface-subtle)] py-1.5 text-xs font-medium text-[var(--foreground)] hover:bg-[var(--hover)]"
        >
          <Upload className="h-3.5 w-3.5" />
          Upload image
        </button>
      </div>
    </div>,
    document.body,
  );
}

export function PageCoverBanner({
  cover,
  readOnly = false,
  onChangeCover,
}: {
  cover?: string | null;
  readOnly?: boolean;
  onChangeCover: (next: string | null) => void;
}) {
  const [pickerAnchor, setPickerAnchor] = useState<HTMLElement | null>(null);

  if (!cover) return null;

  const isImg = isImageCover(cover);

  return (
    <div
      data-testid="page-cover-banner"
      className="group/cover relative h-36 w-full shrink-0 overflow-hidden border-b border-[var(--border-subtle)] sm:h-44"
      style={isImg ? undefined : { background: cover }}
    >
      {isImg && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={cover}
          alt="Page cover"
          className="h-full w-full object-cover"
        />
      )}

      {!readOnly && (
        <div className="absolute bottom-3 right-4 z-20 flex items-center gap-1.5 opacity-0 transition-opacity group-hover/cover:opacity-100 focus-within:opacity-100 [@media(hover:none)]:opacity-100">
        <button
          type="button"
          onClick={(e) =>
            setPickerAnchor((prev) => (prev ? null : e.currentTarget))
          }
          className="rounded-lg border border-[var(--border)] bg-[var(--surface)]/90 px-2.5 py-1 text-xs font-medium text-[var(--foreground)] shadow-sm backdrop-blur-md hover:bg-[var(--surface)]"
        >
          Change cover
        </button>
          <button
            type="button"
            aria-label="Remove cover"
            onClick={() => {
              setPickerAnchor(null);
              onChangeCover(null);
            }}
            className="rounded-lg border border-[var(--border)] bg-[var(--surface)]/90 px-2 py-1 text-xs font-medium text-[var(--danger)] shadow-sm backdrop-blur-md hover:bg-[var(--surface)]"
          >
            Remove
          </button>
        </div>
      )}

      {pickerAnchor && (
        <CoverPickerPopover
          anchorEl={pickerAnchor}
          currentCover={cover}
          onSelect={onChangeCover}
          onClose={() => setPickerAnchor(null)}
        />
      )}
    </div>
  );
}

export function PageIconAndControls({
  icon,
  cover,
  readOnly = false,
  onChangeIcon,
  onChangeCover,
}: {
  icon?: string | null;
  cover?: string | null;
  readOnly?: boolean;
  onChangeIcon: (next: string | null) => void;
  onChangeCover: (next: string | null) => void;
}) {
  const [emojiAnchor, setEmojiAnchor] = useState<HTMLElement | null>(null);

  return (
    <div className="group/page-header relative mb-2">
      {/* Emoji medallion when present */}
      {icon?.trim() && (
        <div
          className={
            cover ? "relative z-10 -mt-12 mb-2.5 w-fit sm:-mt-14" : "mb-2 w-fit"
          }
        >
          <button
            type="button"
            data-testid="page-emoji-button"
            title={readOnly ? undefined : "Change icon"}
            aria-label="Page icon"
            onClick={(e) => {
              if (readOnly) return;
              setEmojiAnchor((prev) => (prev ? null : e.currentTarget));
            }}
            className={`inline-flex h-14 w-14 items-center justify-center rounded-2xl text-4xl transition-transform sm:h-16 sm:w-16 sm:text-5xl ${
              readOnly ? "cursor-default" : "hover:scale-105 hover:bg-[var(--hover)]"
            }`}
          >
            <span>{icon}</span>
          </button>
        </div>
      )}

      {/* Notion-style hover actions ("Add icon", "Add cover") */}
      {!readOnly && (!icon?.trim() || !cover) && (
        <div className="mb-1.5 flex items-center gap-1 opacity-0 transition-opacity group-hover/page-header:opacity-100 focus-within:opacity-100 [@media(hover:none)]:opacity-100">
          {!icon?.trim() && (
            <button
              type="button"
              data-testid="add-icon-btn"
              onClick={(e) => setEmojiAnchor(e.currentTarget)}
              className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium text-[var(--muted)] transition-colors hover:bg-[var(--hover)] hover:text-[var(--foreground)]"
            >
              <Smile className="h-3.5 w-3.5" />
              <span>Add icon</span>
            </button>
          )}

          {!cover && (
            <button
              type="button"
              data-testid="add-cover-btn"
              onClick={() => onChangeCover(COVER_PRESETS[0].value)}
              className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium text-[var(--muted)] transition-colors hover:bg-[var(--hover)] hover:text-[var(--foreground)]"
            >
              <ImagePlus className="h-3.5 w-3.5" />
              <span>Add cover</span>
            </button>
          )}
        </div>
      )}

      {emojiAnchor && (
        <EmojiPickerPopover
          anchorEl={emojiAnchor}
          currentEmoji={icon ?? null}
          onSelect={onChangeIcon}
          onClose={() => setEmojiAnchor(null)}
        />
      )}
    </div>
  );
}
