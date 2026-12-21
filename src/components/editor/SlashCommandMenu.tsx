"use client";

import { useEffect, useMemo, useRef } from "react";
import { createPortal } from "react-dom";
import type { Editor } from "@tiptap/react";
import { FilePlus2, PenTool, type LucideIcon } from "lucide-react";

import type { NoteKind } from "@/database/dexie";
import { BLOCK_INSERT_OPTIONS } from "@/components/editor/blockInsertOptions";

export interface SlashMenuItem {
  id: string;
  label: string;
  keywords: string;
  icon: LucideIcon;
  subpageKind?: NoteKind;
  run: (editor: Editor, range: { from: number; to: number }) => void;
}

export function buildSlashMenuItems(includeSubpages = false): SlashMenuItem[] {
  const baseItems: SlashMenuItem[] = BLOCK_INSERT_OPTIONS.map((opt) => ({
    id: opt.id,
    label: opt.label,
    keywords: opt.keywords,
    icon: opt.icon,
    run: (editor, range) => opt.apply(editor, range),
  }));

  if (!includeSubpages) return baseItems;

  return [
    ...baseItems,
    {
      id: "subpage",
      label: "Subpage",
      keywords: "subpage page nested child",
      icon: FilePlus2,
      subpageKind: "note",
      run: (editor, range) => {
        editor.chain().focus().deleteRange(range).run();
      },
    },
    {
      id: "sketchbookSubpage",
      label: "Sketch page",
      keywords: "sketchbook sketch page subpage canvas draw",
      icon: PenTool,
      subpageKind: "sketchbook",
      run: (editor, range) => {
        editor.chain().focus().deleteRange(range).run();
      },
    },
  ];
}

export function filterSlashMenuItems(
  items: SlashMenuItem[],
  query: string,
): SlashMenuItem[] {
  const normalized = query.trim().toLowerCase();
  if (!normalized) return items;
  return items.filter(
    (item) =>
      item.label.toLowerCase().includes(normalized) ||
      item.keywords.toLowerCase().includes(normalized),
  );
}

interface SlashCommandMenuProps {
  items: SlashMenuItem[];
  position: { x: number; y: number } | null;
  selectedIndex: number;
  onSelectIndex: (index: number) => void;
  onExecute: (item: SlashMenuItem) => void;
  onClose: () => void;
}

export default function SlashCommandMenu({
  items,
  position,
  selectedIndex,
  onSelectIndex,
  onExecute,
  onClose,
}: SlashCommandMenuProps) {
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleOutside = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        onClose();
      }
    };
    window.addEventListener("mousedown", handleOutside);
    return () => window.removeEventListener("mousedown", handleOutside);
  }, [onClose]);

  const coords = useMemo(() => {
    if (typeof window === "undefined") {
      return { left: position?.x ?? 200, top: position?.y ?? 200 };
    }
    const menuWidth = 232;
    const menuHeight = Math.min(300, Math.max(52, items.length * 36 + 16));
    const rawX = position?.x ?? 200;
    const rawY = position?.y ?? 200;
    const left = Math.min(
      Math.max(12, rawX),
      window.innerWidth - menuWidth - 12,
    );
    const top =
      rawY + menuHeight > window.innerHeight - 12
        ? Math.max(12, rawY - menuHeight - 28)
        : rawY;
    return { left, top };
  }, [items.length, position]);

  if (typeof document === "undefined") return null;

  return createPortal(
    <div
      ref={menuRef}
      role="listbox"
      aria-label="Insert block"
      onMouseDown={(e) => e.preventDefault()}
      style={{ position: "fixed", left: coords.left, top: coords.top, zIndex: 130 }}
      className="ds-popover ds-popover-enter max-h-[300px] w-[232px] overflow-y-auto p-1.5"
    >
      <div className="px-2 py-1 text-[10px] font-medium uppercase tracking-wider text-[var(--muted)]">
        Blocks
      </div>
      {items.length === 0 ? (
        <div className="px-2.5 py-2 text-xs text-[var(--muted)]">
          No matching blocks
        </div>
      ) : (
        items.map((item, idx) => {
          const Icon = item.icon;
          const active = idx === selectedIndex;
          return (
            <button
              key={item.id}
              type="button"
              role="option"
              aria-selected={active}
              onMouseEnter={() => onSelectIndex(idx)}
              onClick={() => {
                onExecute(item);
                onClose();
              }}
              className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left text-xs transition-colors ${
                active
                  ? "bg-[var(--hover)] text-[var(--foreground)]"
                  : "text-[var(--foreground)] hover:bg-[var(--hover)]"
              }`}
            >
              <Icon className="h-3.5 w-3.5 shrink-0 text-[var(--muted)]" />
              <span className="truncate font-medium">{item.label}</span>
            </button>
          );
        })
      )}
    </div>,
    document.body,
  );
}
