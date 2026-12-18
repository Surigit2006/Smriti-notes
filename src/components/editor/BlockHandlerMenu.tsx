"use client";

import React, {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import type { Editor } from "@tiptap/react";
import { TextSelection } from "@tiptap/pm/state";
import {
  ArrowDown,
  ArrowUp,
  Check,
  ChevronRight,
  Copy,
  Eraser,
  Link2,
  PaintRoller,
  Plus,
  Repeat2,
  Search,
  Trash2,
} from "lucide-react";

import { useSession } from "@/lib/auth-client";
import { useOptionalSmritiSettings } from "@/settings/SettingsProvider";
import { StudioBlockHandlerMenu } from "./StudioBlockHandlerMenu";
import { RadialBlockHandlerMenu } from "./RadialBlockHandlerMenu";
import { CommandBlockHandlerMenu } from "./CommandBlockHandlerMenu";
import {
  BLOCK_INSERT_OPTIONS,
  type BlockInsertOption,
} from "./blockInsertOptions";
import {
  BLOCK_BG_COLORS,
  BLOCK_TEXT_COLORS,
  CONVERTIBLE_BLOCK_TYPES,
  TURN_INTO_OPTION_IDS,
  applyTurnIntoOption,
  buildDeleteBlockTransaction,
  buildDuplicateBlockTransaction,
  buildMoveBlockTransaction,
  countWordsAndChars,
  getBlockInlineSelection,
  getBlockTurnIntoId,
  getBlockTypeLabel,
  getTopLevelBlockInfo,
} from "./blockActions";

const MENU_WIDTH = 264;
const SUBMENU_WIDTH = 220;

interface BlockHandlerMenuProps {
  editor: Editor;
  blockPos: number;
  anchor: { top: number; left: number };
  menuRef: React.RefObject<HTMLDivElement | null>;
  noteId?: string;
  noteUpdatedAt?: string;
  onClose: () => void;
}

type ActiveSubmenu = "turnInto" | "color" | null;

function formatLastEdited(iso?: string): string {
  if (!iso) return "Saved locally";
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) return "Saved locally";
  return new Date(ts).toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

export function BlockHandlerMenu(props: BlockHandlerMenuProps) {
  const style = useOptionalSmritiSettings()?.settings.blockMenuStyle ?? "studio";
  if (style === "studio") {
    return <StudioBlockHandlerMenu {...props} />;
  }
  if (style === "radial") {
    return <RadialBlockHandlerMenu {...props} />;
  }
  if (style === "command") {
    return <CommandBlockHandlerMenu {...props} />;
  }
  return <NotionBlockHandlerMenu {...props} />;
}

function NotionBlockHandlerMenu({
  editor,
  blockPos,
  anchor,
  menuRef,
  noteId,
  noteUpdatedAt,
  onClose,
}: BlockHandlerMenuProps) {
  const { data: session } = useSession();
  const [search, setSearch] = useState("");
  const [activeSubmenu, setActiveSubmenu] = useState<ActiveSubmenu>(null);
  const [copiedLabel, setCopiedLabel] = useState<string | null>(null);

  const searchInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      searchInputRef.current?.focus();
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  useLayoutEffect(() => {
    const el = menuRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const padding = 12;
    const clampedLeft = Math.max(
      padding,
      Math.min(anchor.left, window.innerWidth - MENU_WIDTH - padding),
    );
    const clampedTop = Math.max(
      padding,
      Math.min(anchor.top, window.innerHeight - rect.height - padding),
    );
    el.style.left = `${clampedLeft}px`;
    el.style.top = `${clampedTop}px`;
  }, [anchor.left, anchor.top, menuRef]);

  useEffect(() => {
    if (!copiedLabel) return;
    const timer = window.setTimeout(() => setCopiedLabel(null), 1300);
    return () => window.clearTimeout(timer);
  }, [copiedLabel]);

  const blockInfo = getTopLevelBlockInfo(editor.state.doc, blockPos);
  const turnIntoOptions = useMemo(
    () => BLOCK_INSERT_OPTIONS.filter((opt) => TURN_INTO_OPTION_IDS.has(opt.id)),
    [],
  );

  if (!blockInfo) return null;

  const blockLabel = getBlockTypeLabel(blockInfo.node);
  const canConvert = CONVERTIBLE_BLOCK_TYPES.has(blockInfo.node.type.name);
  const canColor = blockInfo.node.type.name !== "horizontalRule";
  const currentOptionId = getBlockTurnIntoId(blockInfo.node);
  const blockText = blockInfo.node.textContent;
  const hasText = blockText.trim().length > 0;
  const { words, chars } = countWordsAndChars(blockText);
  const authorName = session?.user?.name?.trim() || "Local workspace";
  const authorInitial = authorName.charAt(0).toUpperCase() || "S";

  const handleMove = (direction: "up" | "down") => {
    const result = buildMoveBlockTransaction(editor.state, blockPos, direction);
    if (!result) return;
    editor.view.dispatch(result.tr.scrollIntoView());
    editor.view.focus();
    onClose();
  };

  const handleDuplicate = () => {
    const result = buildDuplicateBlockTransaction(editor.state, blockPos);
    if (!result) return;
    editor.view.dispatch(result.tr.scrollIntoView());
    editor.view.focus();
    onClose();
  };

  const handleDelete = () => {
    const tr = buildDeleteBlockTransaction(editor.state, blockPos);
    if (!tr) return;
    editor.view.dispatch(tr.scrollIntoView());
    editor.view.focus();
    onClose();
  };

  const handleInsertAbove = () => {
    const paragraphType = editor.state.schema.nodes.paragraph;
    if (!paragraphType) return;
    const tr = editor.state.tr.insert(blockInfo.pos, paragraphType.create());
    const selPos = Math.min(blockInfo.pos + 1, tr.doc.content.size);
    tr.setSelection(TextSelection.near(tr.doc.resolve(selPos)));
    editor.view.dispatch(tr.scrollIntoView());
    editor.view.focus();
    onClose();
  };

  const handleCopyText = async () => {
    if (!hasText) return;
    try {
      await navigator.clipboard?.writeText(blockText);
      setCopiedLabel("text");
      window.setTimeout(() => onClose(), 180);
    } catch {
      onClose();
    }
  };

  const handleCopyLink = async () => {
    const url = new URL(window.location.href);
    const headingId =
      typeof blockInfo.node.attrs?.id === "string"
        ? blockInfo.node.attrs.id
        : null;
    url.hash = headingId
      ? `block=${headingId}`
      : `note=${noteId ?? "local"}&block=${blockInfo.index}`;
    try {
      await navigator.clipboard?.writeText(url.toString());
      setCopiedLabel("link");
      window.setTimeout(() => onClose(), 180);
    } catch {
      onClose();
    }
  };

  const handleClearFormatting = () => {
    const range = getBlockInlineSelection(
      editor.state.doc,
      blockInfo.pos,
      blockInfo.endPos,
    );
    if (!range) return;
    editor.chain().focus().setTextSelection(range).unsetAllMarks().run();
    onClose();
  };

  const handleTurnInto = (option: BlockInsertOption) => {
    applyTurnIntoOption(editor, blockPos, option);
    onClose();
  };

  const handleApplyTextColor = (value: string) => {
    const range = getBlockInlineSelection(
      editor.state.doc,
      blockInfo.pos,
      blockInfo.endPos,
    );
    if (!range) return;
    const chain = editor.chain().focus().setTextSelection(range);
    if (!value) {
      chain.unsetColor().run();
    } else {
      chain.setColor(value).run();
    }
    onClose();
  };

  const handleApplyBgColor = (value: string) => {
    const range = getBlockInlineSelection(
      editor.state.doc,
      blockInfo.pos,
      blockInfo.endPos,
    );
    if (!range) return;
    const chain = editor.chain().focus().setTextSelection(range);
    if (!value) {
      chain.unsetHighlight().run();
    } else {
      chain.setHighlight({ color: value }).run();
    }
    onClose();
  };

  const normalizedQuery = search.trim().toLowerCase();

  type SearchResultItem = {
    id: string;
    label: string;
    group?: string;
    shortcut?: string;
    danger?: boolean;
    disabled?: boolean;
    icon: React.ReactNode;
    run: () => void;
  };

  const rawSearchItems: SearchResultItem[] = normalizedQuery
    ? [
        ...(canConvert
          ? turnIntoOptions.map((opt) => {
              const Icon = opt.icon;
              return {
                id: `turn-${opt.id}`,
                label: `Turn into ${opt.label}`,
                group: "Turn into",
                icon: <Icon className="h-3.5 w-3.5 text-[var(--muted)]" />,
                run: () => handleTurnInto(opt),
              };
            })
          : []),
        ...(canColor
          ? [
              ...BLOCK_TEXT_COLORS.map((c) => ({
                id: `color-${c.name}`,
                label: `${c.name} text color`,
                group: "Color",
                icon: (
                  <span
                    className="flex h-4 w-4 items-center justify-center rounded border border-[var(--border)] text-[10px] font-semibold"
                    style={{ color: c.value || "var(--foreground)" }}
                  >
                    A
                  </span>
                ),
                run: () => handleApplyTextColor(c.value),
              })),
              ...BLOCK_BG_COLORS.map((bg) => ({
                id: `bg-${bg.name}`,
                label: bg.name,
                group: "Background",
                icon: (
                  <span
                    className="h-3.5 w-3.5 rounded border border-[var(--border)]"
                    style={{
                      backgroundColor: bg.value || "var(--surface-subtle)",
                    }}
                  />
                ),
                run: () => handleApplyBgColor(bg.value),
              })),
            ]
          : []),
        {
          id: "copy-link",
          label: "Copy link to block",
          shortcut: "Alt+Shift+L",
          icon: <Link2 className="h-3.5 w-3.5 text-[var(--muted)]" />,
          run: () => void handleCopyLink(),
        },
        {
          id: "duplicate",
          label: "Duplicate block",
          shortcut: "Ctrl+D",
          icon: <Copy className="h-3.5 w-3.5 text-[var(--muted)]" />,
          run: handleDuplicate,
        },
        {
          id: "move-up",
          label: "Move up",
          shortcut: "Alt+Up",
          disabled: !blockInfo.canMoveUp,
          icon: <ArrowUp className="h-3.5 w-3.5 text-[var(--muted)]" />,
          run: () => handleMove("up"),
        },
        {
          id: "move-down",
          label: "Move down",
          shortcut: "Alt+Down",
          disabled: !blockInfo.canMoveDown,
          icon: <ArrowDown className="h-3.5 w-3.5 text-[var(--muted)]" />,
          run: () => handleMove("down"),
        },
        {
          id: "add-above",
          label: "Add block above",
          icon: <Plus className="h-3.5 w-3.5 text-[var(--muted)]" />,
          run: handleInsertAbove,
        },
        {
          id: "copy-text",
          label: "Copy text",
          disabled: !hasText,
          icon: <Copy className="h-3.5 w-3.5 text-[var(--muted)]" />,
          run: () => void handleCopyText(),
        },
        ...(canConvert
          ? [
              {
                id: "clear-formatting",
                label: "Clear formatting",
                disabled: !hasText,
                icon: <Eraser className="h-3.5 w-3.5 text-[var(--muted)]" />,
                run: handleClearFormatting,
              },
            ]
          : []),
        {
          id: "delete",
          label: "Delete block",
          shortcut: "Del",
          danger: true,
          icon: <Trash2 className="h-3.5 w-3.5" />,
          run: handleDelete,
        },
      ]
    : [];

  const searchableItems = rawSearchItems.filter((item) => {
    if (item.disabled) return false;
    const haystack = `${item.label} ${item.group ?? ""}`.toLowerCase();
    return haystack.includes(normalizedQuery);
  });

  if (typeof document === "undefined") return null;

  const flipSubmenuLeft =
    typeof window !== "undefined" &&
    anchor.left + MENU_WIDTH + 6 + SUBMENU_WIDTH > window.innerWidth - 12;

  const rowCls =
    "flex w-full items-center justify-between gap-2 rounded-[var(--radius-sm)] px-2.5 py-1.5 text-left text-[13px] transition-colors hover:bg-[var(--hover)] disabled:cursor-not-allowed disabled:opacity-40";

  return createPortal(
    <div
      ref={menuRef}
      data-testid="block-handler-menu-root"
      style={{
        position: "fixed",
        top: anchor.top,
        left: anchor.left,
        width: MENU_WIDTH,
        zIndex: 9999,
      }}
      onMouseDown={(e) => e.stopPropagation()}
    >
      <div
        role="menu"
        aria-label="Block actions"
        data-testid="block-handler-menu"
        data-menu-style="notion"
        className="ds-popover ds-popover-enter relative max-h-[82dvh] overflow-y-auto p-1.5 text-[var(--foreground)]"
      >
        {/* Search actions input */}
        <div className="p-1">
          <div className="relative flex items-center">
            <Search className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-[var(--muted)]" />
            <input
              ref={searchInputRef}
              type="text"
              value={search}
              aria-label="Search actions"
              placeholder="Search actions..."
              onChange={(e) => {
                setSearch(e.target.value);
                setActiveSubmenu(null);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter" && searchableItems.length > 0) {
                  e.preventDefault();
                  e.stopPropagation();
                  const topItem = searchableItems[0];
                  window.requestAnimationFrame(() => topItem.run());
                } else if (e.key === "Escape") {
                  e.preventDefault();
                  e.stopPropagation();
                  onClose();
                }
              }}
              className="w-full rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--surface-subtle)] py-1.5 pl-8 pr-2.5 text-[12.5px] text-[var(--foreground)] outline-none transition-colors placeholder:text-[var(--muted)] focus:border-[var(--accent)] focus:ring-2 focus:ring-[var(--accent-soft)]"
            />
          </div>
        </div>

        {/* Block type header */}
        <div className="px-2.5 pb-1 pt-1 text-[11.5px] font-medium text-[var(--muted)]">
          {blockLabel}
        </div>

        {normalizedQuery ? (
          <div className="space-y-0.5 py-0.5">
            {searchableItems.length === 0 ? (
              <div className="px-2.5 py-3 text-center text-xs text-[var(--muted)]">
                No matching actions
              </div>
            ) : (
              searchableItems.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  role="menuitem"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={item.run}
                  className={`${rowCls} ${
                    item.danger
                      ? "text-[var(--danger)] hover:bg-[var(--danger-soft)]"
                      : ""
                  }`}
                >
                  <span className="flex min-w-0 items-center gap-2.5">
                    {item.icon}
                    <span className="truncate">{item.label}</span>
                  </span>
                  {item.shortcut && (
                    <span className="shrink-0 text-[11px] text-[var(--muted)] tabular-nums">
                      {item.shortcut}
                    </span>
                  )}
                </button>
              ))
            )}
          </div>
        ) : (
          <>
            {(canConvert || canColor) && (
              <div className="space-y-0.5">
                {canConvert && (
                  <button
                    type="button"
                    role="menuitem"
                    aria-haspopup="menu"
                    aria-expanded={activeSubmenu === "turnInto"}
                    onMouseEnter={() => setActiveSubmenu("turnInto")}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() =>
                      setActiveSubmenu((prev) =>
                        prev === "turnInto" ? null : "turnInto",
                      )
                    }
                    className={`${rowCls} ${
                      activeSubmenu === "turnInto" ? "bg-[var(--hover)]" : ""
                    }`}
                  >
                    <span className="flex items-center gap-2.5">
                      <Repeat2 className="h-3.5 w-3.5 text-[var(--muted)]" />
                      <span>Turn into</span>
                    </span>
                    <ChevronRight className="h-3.5 w-3.5 text-[var(--muted)]" />
                  </button>
                )}

                {canColor && (
                  <button
                    type="button"
                    role="menuitem"
                    aria-haspopup="menu"
                    aria-expanded={activeSubmenu === "color"}
                    onMouseEnter={() => setActiveSubmenu("color")}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() =>
                      setActiveSubmenu((prev) =>
                        prev === "color" ? null : "color",
                      )
                    }
                    className={`${rowCls} ${
                      activeSubmenu === "color" ? "bg-[var(--hover)]" : ""
                    }`}
                  >
                    <span className="flex items-center gap-2.5">
                      <PaintRoller className="h-3.5 w-3.5 text-[var(--muted)]" />
                      <span>Color</span>
                    </span>
                    <ChevronRight className="h-3.5 w-3.5 text-[var(--muted)]" />
                  </button>
                )}
              </div>
            )}

            <div className="my-1.5 h-px bg-[var(--border-subtle)]" />

            <div
              className="space-y-0.5"
              onMouseEnter={() => setActiveSubmenu(null)}
            >
              <button
                type="button"
                role="menuitem"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => void handleCopyLink()}
                className={rowCls}
              >
                <span className="flex items-center gap-2.5">
                  <Link2 className="h-3.5 w-3.5 text-[var(--muted)]" />
                  <span>
                    {copiedLabel === "link"
                      ? "Copied link!"
                      : "Copy link to block"}
                  </span>
                </span>
                <span className="text-[11px] text-[var(--muted)] tabular-nums">
                  Alt+⇧+L
                </span>
              </button>

              <button
                type="button"
                role="menuitem"
                onMouseDown={(e) => e.preventDefault()}
                onClick={handleDuplicate}
                className={rowCls}
              >
                <span className="flex items-center gap-2.5">
                  <Copy className="h-3.5 w-3.5 text-[var(--muted)]" />
                  <span>Duplicate</span>
                </span>
                <span className="text-[11px] text-[var(--muted)] tabular-nums">
                  Ctrl+D
                </span>
              </button>

              <button
                type="button"
                role="menuitem"
                disabled={!blockInfo.canMoveUp}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => handleMove("up")}
                className={rowCls}
              >
                <span className="flex items-center gap-2.5">
                  <ArrowUp className="h-3.5 w-3.5 text-[var(--muted)]" />
                  <span>Move up</span>
                </span>
                <span className="text-[11px] text-[var(--muted)] tabular-nums">
                  Alt+↑
                </span>
              </button>

              <button
                type="button"
                role="menuitem"
                disabled={!blockInfo.canMoveDown}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => handleMove("down")}
                className={rowCls}
              >
                <span className="flex items-center gap-2.5">
                  <ArrowDown className="h-3.5 w-3.5 text-[var(--muted)]" />
                  <span>Move down</span>
                </span>
                <span className="text-[11px] text-[var(--muted)] tabular-nums">
                  Alt+↓
                </span>
              </button>

              <button
                type="button"
                role="menuitem"
                onMouseDown={(e) => e.preventDefault()}
                onClick={handleInsertAbove}
                className={rowCls}
              >
                <span className="flex items-center gap-2.5">
                  <Plus className="h-3.5 w-3.5 text-[var(--muted)]" />
                  <span>Add block above</span>
                </span>
              </button>

              <button
                type="button"
                role="menuitem"
                disabled={!hasText}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => void handleCopyText()}
                className={rowCls}
              >
                <span className="flex items-center gap-2.5">
                  <Copy className="h-3.5 w-3.5 text-[var(--muted)]" />
                  <span>
                    {copiedLabel === "text" ? "Copied text!" : "Copy text"}
                  </span>
                </span>
              </button>

              {canConvert && (
                <button
                  type="button"
                  role="menuitem"
                  disabled={!hasText}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={handleClearFormatting}
                  className={rowCls}
                >
                  <span className="flex items-center gap-2.5">
                    <Eraser className="h-3.5 w-3.5 text-[var(--muted)]" />
                    <span>Clear formatting</span>
                  </span>
                </button>
              )}
            </div>

            <div className="my-1.5 h-px bg-[var(--border-subtle)]" />

            <button
              type="button"
              role="menuitem"
              onMouseEnter={() => setActiveSubmenu(null)}
              onMouseDown={(e) => e.preventDefault()}
              onClick={handleDelete}
              className="flex w-full items-center justify-between gap-2 rounded-[var(--radius-sm)] px-2.5 py-1.5 text-left text-[13px] text-[var(--danger)] transition-colors hover:bg-[var(--danger-soft)]"
            >
              <span className="flex items-center gap-2.5">
                <Trash2 className="h-3.5 w-3.5" />
                <span>Delete</span>
              </span>
              <span className="text-[11px] opacity-80 tabular-nums">Del</span>
            </button>

            <div className="my-1.5 h-px bg-[var(--border-subtle)]" />

            {/* Last edited & block stats footer */}
            <div className="space-y-1 px-2.5 py-1 text-[11.5px] text-[var(--muted)]">
              <div>Last edited</div>
              <div className="flex items-center gap-1.5 text-[var(--muted-strong)]">
                <span className="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-[var(--surface-subtle)] text-[9.5px] font-semibold text-[var(--foreground)] ring-1 ring-[var(--border)]">
                  {authorInitial}
                </span>
                <span className="truncate font-medium">{authorName}</span>
              </div>
              <div className="tabular-nums">{formatLastEdited(noteUpdatedAt)}</div>
              <div className="tabular-nums">
                {words} {words === 1 ? "word" : "words"}, {chars}{" "}
                {chars === 1 ? "character" : "characters"}
              </div>
            </div>
          </>
        )}
      </div>

      {/* Cascading Turn into / Color submenu */}
      {!normalizedQuery && activeSubmenu === "turnInto" && canConvert && (
        <div
          role="menu"
          aria-label="Turn into submenu"
          data-testid="block-turn-into-submenu"
          style={{ width: SUBMENU_WIDTH }}
          className={`ds-popover ds-popover-enter absolute top-14 max-h-[360px] overflow-y-auto p-1.5 text-[var(--foreground)] ${
            flipSubmenuLeft ? "right-[calc(100%+6px)]" : "left-[calc(100%+6px)]"
          }`}
        >
          <div className="px-2.5 pb-1 pt-0.5">
            <span className="ds-eyebrow">Turn into</span>
          </div>
          <div className="space-y-0.5">
            {turnIntoOptions.map((option) => {
              const Icon = option.icon;
              const isActive = currentOptionId === option.id;
              return (
                <button
                  key={option.id}
                  type="button"
                  role="menuitem"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => handleTurnInto(option)}
                  className="flex w-full items-center justify-between gap-2 rounded-[var(--radius-sm)] px-2.5 py-1.5 text-left text-[13px] transition-colors hover:bg-[var(--hover)]"
                >
                  <span className="flex items-center gap-2.5">
                    <Icon className="h-3.5 w-3.5 text-[var(--muted)]" />
                    <span>{option.label}</span>
                  </span>
                  {isActive && (
                    <Check className="h-3.5 w-3.5 text-[var(--accent)]" />
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {!normalizedQuery && activeSubmenu === "color" && canColor && (
        <div
          role="menu"
          aria-label="Color submenu"
          data-testid="block-color-submenu"
          style={{ width: SUBMENU_WIDTH }}
          className={`ds-popover ds-popover-enter absolute top-16 max-h-[380px] overflow-y-auto p-2 text-[var(--foreground)] ${
            flipSubmenuLeft ? "right-[calc(100%+6px)]" : "left-[calc(100%+6px)]"
          }`}
        >
          <div className="px-1 pb-1.5">
            <span className="ds-eyebrow">Text color</span>
          </div>
          <div className="grid grid-cols-5 gap-1 pb-2">
            {BLOCK_TEXT_COLORS.map((c) => (
              <button
                key={c.name}
                type="button"
                role="menuitem"
                title={`${c.name} text`}
                aria-label={`${c.name} text color`}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => handleApplyTextColor(c.value)}
                className="flex h-7 items-center justify-center rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--surface-subtle)] text-xs font-semibold transition-transform hover:scale-105"
                style={{ color: c.value || "var(--foreground)" }}
              >
                A
              </button>
            ))}
          </div>

          <div className="my-1.5 h-px bg-[var(--border-subtle)]" />

          <div className="px-1 pb-1.5 pt-0.5">
            <span className="ds-eyebrow">Background</span>
          </div>
          <div className="grid grid-cols-5 gap-1">
            {BLOCK_BG_COLORS.map((bg) => (
              <button
                key={bg.name}
                type="button"
                role="menuitem"
                title={bg.name}
                aria-label={bg.name}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => handleApplyBgColor(bg.value)}
                className="h-7 rounded-[var(--radius-sm)] border border-[var(--border)] transition-transform hover:scale-105"
                style={{
                  backgroundColor: bg.value || "var(--surface-subtle)",
                }}
              />
            ))}
          </div>
        </div>
      )}
    </div>,
    document.body,
  );
}
