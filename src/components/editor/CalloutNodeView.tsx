"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  NodeViewContent,
  NodeViewWrapper,
  type NodeViewProps,
} from "@tiptap/react";
import {
  CALLOUT_DEFAULT_EMOJI,
  type CalloutTone,
} from "./extensions/CalloutBlock";

const TONE_OPTIONS: Array<{
  tone: CalloutTone;
  label: string;
  emoji: string;
  containerClass: string;
  badgeClass: string;
}> = [
  {
    tone: "info",
    label: "Info",
    emoji: "ℹ️",
    containerClass:
      "border-sky-500/30 bg-sky-500/10 text-[var(--foreground)]",
    badgeClass: "bg-sky-500/15 hover:bg-sky-500/25",
  },
  {
    tone: "tip",
    label: "Tip",
    emoji: "💡",
    containerClass:
      "border-emerald-500/30 bg-emerald-500/10 text-[var(--foreground)]",
    badgeClass: "bg-emerald-500/15 hover:bg-emerald-500/25",
  },
  {
    tone: "warning",
    label: "Warning",
    emoji: "⚠️",
    containerClass:
      "border-amber-500/35 bg-amber-500/10 text-[var(--foreground)]",
    badgeClass: "bg-amber-500/15 hover:bg-amber-500/25",
  },
  {
    tone: "danger",
    label: "Alert",
    emoji: "🚨",
    containerClass:
      "border-rose-500/35 bg-rose-500/10 text-[var(--foreground)]",
    badgeClass: "bg-rose-500/15 hover:bg-rose-500/25",
  },
  {
    tone: "note",
    label: "Note",
    emoji: "📌",
    containerClass:
      "border-[var(--border)] bg-[var(--surface-subtle)] text-[var(--foreground)]",
    badgeClass: "bg-[var(--hover)] hover:bg-[var(--active)]",
  },
];

const QUICK_EMOJIS = ["💡", "ℹ️", "⚠️", "🚨", "📌", "✅", "🚀", "🔥", "📝", "🔍"];

export default function CalloutNodeView({
  node,
  updateAttributes,
  editor,
  selected,
}: NodeViewProps) {
  const tone = (node.attrs.tone as CalloutTone) || "info";
  const emoji =
    (node.attrs.emoji as string) || CALLOUT_DEFAULT_EMOJI[tone] || "💡";
  const [pickerOpen, setPickerOpen] = useState(false);
  const pickerRef = useRef<HTMLDivElement>(null);

  const style =
    TONE_OPTIONS.find((item) => item.tone === tone) ?? TONE_OPTIONS[0];

  useEffect(() => {
    if (!pickerOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      if (pickerRef.current && !pickerRef.current.contains(e.target as Node)) {
        setPickerOpen(false);
      }
    };
    window.addEventListener("pointerdown", onPointerDown, true);
    return () => window.removeEventListener("pointerdown", onPointerDown, true);
  }, [pickerOpen]);

  return (
    <NodeViewWrapper
      data-callout-block=""
      data-tone={tone}
      className={`relative my-3 flex items-start gap-3 rounded-xl border px-3.5 py-3 transition-shadow ${
        style.containerClass
      } ${selected ? "ring-2 ring-[var(--accent)]" : ""}`}
    >
      <div
        ref={pickerRef}
        contentEditable={false}
        className="relative shrink-0 pt-0.5 select-none"
      >
        <button
          type="button"
          disabled={!editor.isEditable}
          title="Change callout style & icon"
          aria-label="Change callout style and icon"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => setPickerOpen((v) => !v)}
          className={`flex h-7 w-7 items-center justify-center rounded-lg text-base transition-colors disabled:pointer-events-none ${style.badgeClass}`}
        >
          {emoji}
        </button>

        {pickerOpen && editor.isEditable && (
          <div className="ds-popover ds-popover-enter absolute left-0 top-9 z-40 w-56 p-2">
            <div className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-[var(--muted)]">
              Callout Style
            </div>
            <div className="mb-2 flex flex-wrap gap-1">
              {TONE_OPTIONS.map((opt) => (
                <button
                  key={opt.tone}
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    updateAttributes({ tone: opt.tone, emoji: opt.emoji });
                    setPickerOpen(false);
                  }}
                  className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium transition-colors ${
                    tone === opt.tone
                      ? "bg-[var(--active)] text-[var(--foreground)]"
                      : "text-[var(--muted)] hover:bg-[var(--hover)] hover:text-[var(--foreground)]"
                  }`}
                >
                  <span>{opt.emoji}</span>
                  <span>{opt.label}</span>
                </button>
              ))}
            </div>
            <div className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-[var(--muted)]">
              Icon
            </div>
            <div className="grid grid-cols-5 gap-1">
              {QUICK_EMOJIS.map((em) => (
                <button
                  key={em}
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    updateAttributes({ emoji: em });
                    setPickerOpen(false);
                  }}
                  className="flex h-7 items-center justify-center rounded-md text-sm hover:bg-[var(--hover)]"
                >
                  {em}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      <NodeViewContent className="min-w-0 flex-1 [&>*:first-child]:mt-0 [&>*:last-child]:mb-0" />
    </NodeViewWrapper>
  );
}
