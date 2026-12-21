"use client";

import type { Editor } from "@tiptap/react";
import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  Check,
} from "lucide-react";

import {
  EditorDropdown,
  EditorDropdownItem,
} from "./EditorDropdown";

type Alignment = "left" | "center" | "right" | "justify";

interface AlignmentSwitchProps {
  editor: Editor;
  alignment: string | null;
}

const ALIGNMENT_OPTIONS: Array<{
  value: Alignment;
  label: string;
  shortcut: string;
  icon: typeof AlignLeft;
}> = [
  { value: "left", label: "Align left", shortcut: "Ctrl+Shift+L", icon: AlignLeft },
  { value: "center", label: "Align center", shortcut: "Ctrl+Shift+E", icon: AlignCenter },
  { value: "right", label: "Align right", shortcut: "Ctrl+Shift+R", icon: AlignRight },
  { value: "justify", label: "Justify", shortcut: "Ctrl+Shift+J", icon: AlignJustify },
];

function getAlignment(value: string | null): Alignment {
  if (
    value === "left" ||
    value === "center" ||
    value === "right" ||
    value === "justify"
  ) {
    return value;
  }

  return "left";
}

export default function AlignmentSwitch({
  editor,
  alignment,
}: AlignmentSwitchProps) {
  const currentAlignment = getAlignment(alignment);

  const renderActiveIcon = () => {
    switch (currentAlignment) {
      case "center":
        return <AlignCenter size={16} />;
      case "right":
        return <AlignRight size={16} />;
      case "justify":
        return <AlignJustify size={16} />;
      case "left":
      default:
        return <AlignLeft size={16} />;
    }
  };

  return (
    <EditorDropdown
      label={`Alignment: ${currentAlignment.charAt(0).toUpperCase() + currentAlignment.slice(1)}`}
      width={220}
      trigger={renderActiveIcon()}
      triggerClassName={
        currentAlignment !== "left"
          ? "bg-[var(--active)] text-[var(--foreground)]"
          : undefined
      }
    >
      {(close) => (
        <>
          <div className="px-2.5 pb-1.5 pt-1">
            <span className="text-[10px] font-semibold uppercase tracking-[0.12em] text-[var(--muted)]">
              Text alignment
            </span>
          </div>

          {ALIGNMENT_OPTIONS.map((item) => {
            const Icon = item.icon;
            const isSelected = currentAlignment === item.value;

            return (
              <EditorDropdownItem
                key={item.value}
                active={isSelected}
                onClick={() => {
                  editor.chain().focus().setTextAlign(item.value).run();
                  close();
                }}
              >
                <Icon size={15} className="shrink-0 text-[var(--muted)]" />
                <span className="flex-1">{item.label}</span>
                <span className="text-[10px] text-[var(--muted)]">
                  {item.shortcut}
                </span>
                {isSelected && (
                  <Check size={14} className="shrink-0 text-[var(--accent)]" />
                )}
              </EditorDropdownItem>
            );
          })}
        </>
      )}
    </EditorDropdown>
  );
}
