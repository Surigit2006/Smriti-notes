"use client";

import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { Editor } from "@tiptap/react";
import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ArrowUpRight,
  Ban,
  Bold,
  Bookmark,
  CalendarDays,
  Check,
  CheckSquare,
  ChevronRightSquare,
  Code,
  Code2,
  Columns2,
  Copy,
  CopyPlus,
  Eye,
  FileCode2,
  FileDown,
  FilePlus2,
  FileText,
  FileUp,
  Film,
  Hash,
  Heading,
  Highlighter,
  Image as ImageIcon,
  Indent,
  Italic,
  Keyboard,
  Layers,
  Link2,
  List,
  ListOrdered,
  ListTree,
  Merge,
  MessageSquareQuote,
  Minus,
  Outdent,
  Paperclip,
  PenTool,
  Plus,
  Quote,
  Redo2,
  RemoveFormatting,
  Sigma,
  SlidersHorizontal,
  Smile,
  Split,
  Strikethrough,
  Subscript,
  Superscript,
  Table2,
  Trash2,
  Type,
  Underline,
  Undo2,
  X,
} from "lucide-react";

import type { LocalNote, NoteKind } from "@/database/dexie";
import { SketchPageIcon } from "@/components/icons/SketchPageIcon";
import { usePageNavigation } from "@/components/editor/PageNavigationContext";
import { UnifiedEmojiPicker } from "@/components/emoji/UnifiedEmojiPicker";
import VideoInsertModal from "@/components/editor/VideoInsertModal";
import BookmarkInsertModal from "@/components/editor/BookmarkInsertModal";
import {
  TABLE_CELL_COLORS,
  applyTableBackground,
  insertBookmarkToEditor,
  insertFileAttachmentToEditor,
  insertImageFileToEditor,
  insertVideoFileToEditor,
  insertVideoUrlToEditor,
  type TableBgTarget,
} from "@/components/editor/mediaAndTableActions";
import {
  BLOCK_INSERT_OPTIONS,
  type BlockInsertOption,
} from "@/components/editor/blockInsertOptions";
import {
  BLOCK_BG_COLORS,
  BLOCK_TEXT_COLORS,
  CONVERTIBLE_BLOCK_TYPES,
  TURN_INTO_OPTION_IDS,
  applyTurnIntoOption,
  buildDeleteBlockTransaction,
  buildDuplicateBlockTransaction,
  buildMoveBlockTransaction,
  getBlockInlineSelection,
  getSelectedTopLevelBlockPos,
  getTopLevelBlockInfo,
} from "@/components/editor/blockActions";
import {
  htmlToMarkdown,
  markdownToHtml,
} from "@/lib/editor/markdownConversion";
import { useSmritiSettings } from "@/settings/SettingsProvider";
import type { EditorFontStyle } from "@/settings/types";

interface CompactNoteBottomBarProps {
  note: LocalNote;
  editor: Editor | null;
  liveTitle: string;
  canEdit: boolean;
  onCreateSubpage?: (
    parentId: string,
    title?: string,
    options?: { openAfterCreate?: boolean; kind?: NoteKind },
  ) => Promise<LocalNote | null>;
  onTrashNote?: () => void;
}

type SheetKind = "format" | "insert" | "block" | "page" | null;
type FormatSubTab = "style" | "colors" | "lists";
type InsertSubTab = "media" | "blocks" | "smart";

const QUICK_FONT_SIZES = ["12px", "14px", "16px", "18px", "20px", "24px", "28px", "32px"];

const QUICK_FONT_FAMILIES = [
  { label: "Default", value: "" },
  { label: "Inter", value: "'Inter', sans-serif" },
  { label: "Georgia", value: "Georgia, serif" },
  { label: "Lora", value: "'Lora', serif" },
  { label: "JetBrains Mono", value: "'JetBrains Mono', monospace" },
];

function formatEditedLabel(iso: string | undefined): string {
  if (!iso) return "Edited recently";
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) return "Edited recently";
  const diffMin = Math.floor((Date.now() - ts) / 60000);
  if (diffMin < 1) return "Edited just now";
  if (diffMin < 60) return `Edited ${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `Edited ${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 30) return `Edited ${diffDay}d ago`;
  return new Date(ts).toLocaleDateString();
}

function SheetToggle({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full border transition-colors ${
        checked
          ? "border-[var(--accent)] bg-[var(--accent)]"
          : "border-[var(--border-strong)] bg-[var(--hover)]"
      }`}
    >
      <span
        className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow-xs transition-transform ${
          checked ? "translate-x-4" : "translate-x-0.5"
        }`}
      />
    </button>
  );
}

/**
 * Apple Notes-inspired docked bottom toolbar for Mobile and Tablet (< 1024px).
 * Houses all inline formatting, block transforms, colors/highlights, media inserts,
 * table tools, layout appearance, and document actions in nested expandable sheets,
 * eliminating topbar 3-dot menus and floating context popups on touch viewports.
 */
export default function CompactNoteBottomBar({
  note,
  editor,
  liveTitle,
  canEdit,
  onCreateSubpage,
  onTrashNote,
}: CompactNoteBottomBarProps) {
  const { settings, updateSetting } = useSmritiSettings();
  const pageNav = usePageNavigation();

  const [activeSheet, setActiveSheet] = useState<SheetKind>(null);
  const [formatTab, setFormatTab] = useState<FormatSubTab>("style");
  const [insertTab, setInsertTab] = useState<InsertSubTab>("media");
  const [tableBgTarget, setTableBgTarget] = useState<TableBgTarget>("cell");
  const [linkDraft, setLinkDraft] = useState("");
  const [linkEditorOpen, setLinkEditorOpen] = useState(false);
  const [emojiPickerOpen, setEmojiPickerOpen] = useState(false);
  const [videoModalOpen, setVideoModalOpen] = useState(false);
  const [bookmarkModalOpen, setBookmarkModalOpen] = useState(false);
  const [markdownImportOpen, setMarkdownImportOpen] = useState(false);
  const [markdownDraft, setMarkdownDraft] = useState("");
  const [copied, setCopied] = useState(false);
  const [copiedMd, setCopiedMd] = useState(false);
  const [tick, setTick] = useState(0);

  const rootRef = useRef<HTMLDivElement>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const fileAttachmentInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!editor || editor.isDestroyed) return;
    const bump = () => setTick((t) => t + 1);
    editor.on("selectionUpdate", bump);
    editor.on("transaction", bump);
    return () => {
      editor.off("selectionUpdate", bump);
      editor.off("transaction", bump);
    };
  }, [editor]);

  useEffect(() => {
    if (!activeSheet) return;
    const onPointerDown = (e: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setActiveSheet(null);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setActiveSheet(null);
    };
    window.addEventListener("pointerdown", onPointerDown, true);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("pointerdown", onPointerDown, true);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [activeSheet]);

  const toggleSheet = (next: Exclude<SheetKind, null>) => {
    setActiveSheet((prev) => (prev === next ? null : next));
  };

  if (!editor) return null;

  // Derived editor snapshot (re-evaluated on tick updates)
  const inTable = tick >= 0 && editor.isActive("table");
  const activeTextColor =
    (editor.getAttributes("textStyle").color as string | undefined) ?? "";
  const activeHighlight =
    (editor.getAttributes("highlight").color as string | undefined) ?? "";
  const activeFontSize =
    (editor.getAttributes("textStyle").fontSize as string | undefined) ?? "";
  const activeFontFamily =
    (editor.getAttributes("textStyle").fontFamily as string | undefined) ?? "";
  const activeHref =
    (editor.getAttributes("link").href as string | undefined) ?? "";

  const storageWords = editor.storage.characterCount?.words?.();
  const storageChars = editor.storage.characterCount?.characters?.();
  const wordCount =
    typeof storageWords === "number"
      ? storageWords
      : (() => {
          const trimmed = editor.getText().trim();
          return trimmed ? trimmed.split(/\s+/).length : 0;
        })();
  const charCount =
    typeof storageChars === "number" ? storageChars : editor.getText().length;
  const readMinutes = Math.max(1, Math.ceil(wordCount / 200));

  const topBlockPos =
    getSelectedTopLevelBlockPos(editor.state) ??
    (editor.state.doc.childCount > 0 ? 0 : null);
  const blockInfo =
    topBlockPos !== null
      ? getTopLevelBlockInfo(editor.state.doc, topBlockPos)
      : null;
  const canConvertBlock = blockInfo
    ? CONVERTIBLE_BLOCK_TYPES.has(blockInfo.node.type.name)
    : false;
  const canColorBlock = blockInfo
    ? blockInfo.node.type.name !== "horizontalRule"
    : false;

  const turnIntoOptions = BLOCK_INSERT_OPTIONS.filter((opt) =>
    TURN_INTO_OPTION_IDS.has(opt.id),
  );

  const handleTurnInto = (option: BlockInsertOption) => {
    if (topBlockPos !== null) {
      applyTurnIntoOption(editor, topBlockPos, option);
    } else {
      option.apply(editor);
    }
    setActiveSheet(null);
  };

  const handleBlockMove = (direction: "up" | "down") => {
    if (topBlockPos === null) return;
    const result = buildMoveBlockTransaction(editor.state, topBlockPos, direction);
    if (!result) return;
    editor.view.dispatch(result.tr.scrollIntoView());
    editor.view.focus();
  };

  const handleBlockDuplicate = () => {
    if (topBlockPos === null) return;
    const result = buildDuplicateBlockTransaction(editor.state, topBlockPos);
    if (!result) return;
    editor.view.dispatch(result.tr.scrollIntoView());
    editor.view.focus();
    setActiveSheet(null);
  };

  const handleBlockDelete = () => {
    if (topBlockPos === null) return;
    const tr = buildDeleteBlockTransaction(editor.state, topBlockPos);
    if (!tr) return;
    editor.view.dispatch(tr.scrollIntoView());
    editor.view.focus();
    setActiveSheet(null);
  };

  const handleBlockClearFormatting = () => {
    if (!blockInfo) {
      editor.chain().focus().clearNodes().unsetAllMarks().run();
      return;
    }
    const range = getBlockInlineSelection(
      editor.state.doc,
      blockInfo.pos,
      blockInfo.endPos,
    );
    if (!range) return;
    editor.chain().focus().setTextSelection(range).unsetAllMarks().run();
  };

  const handleApplyBlockTextColor = (value: string) => {
    const chain = editor.chain().focus();
    if (!editor.state.selection.empty || !blockInfo) {
      if (!value) chain.unsetColor().run();
      else chain.setColor(value).run();
      return;
    }
    const range = getBlockInlineSelection(
      editor.state.doc,
      blockInfo.pos,
      blockInfo.endPos,
    );
    if (!range) return;
    const ranged = chain.setTextSelection(range);
    if (!value) ranged.unsetColor().run();
    else ranged.setColor(value).run();
  };

  const handleApplyBlockBgColor = (value: string) => {
    const chain = editor.chain().focus();
    if (!editor.state.selection.empty || !blockInfo) {
      if (!value) chain.unsetHighlight().run();
      else chain.setHighlight({ color: value }).run();
      return;
    }
    const range = getBlockInlineSelection(
      editor.state.doc,
      blockInfo.pos,
      blockInfo.endPos,
    );
    if (!range) return;
    const ranged = chain.setTextSelection(range);
    if (!value) ranged.unsetHighlight().run();
    else ranged.setHighlight({ color: value }).run();
  };

  const handleImageFileChange = async (
    e: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    await insertImageFileToEditor(editor, file, note.id);
    e.target.value = "";
    setActiveSheet(null);
  };

  const handleFileAttachmentChange = async (
    e: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    await insertFileAttachmentToEditor(editor, file, note.id);
    e.target.value = "";
    setActiveSheet(null);
  };

  const handleCopyContent = async () => {
    const text = [liveTitle.trim(), editor.getText()].filter(Boolean).join("\n\n");
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      // Ignore clipboard failures
    }
  };

  const handleCopyMarkdown = async () => {
    const md = htmlToMarkdown(editor.getHTML(), liveTitle);
    try {
      await navigator.clipboard.writeText(md);
      setCopiedMd(true);
      window.setTimeout(() => setCopiedMd(false), 1500);
    } catch {
      // Ignore clipboard failures
    }
  };

  const handleExportMarkdown = () => {
    const md = htmlToMarkdown(editor.getHTML(), liveTitle);
    const blob = new Blob([md], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    const safeName = (liveTitle.trim() || "note")
      .toLowerCase()
      .replace(/[^a-z0-9-_]+/g, "-")
      .replace(/^-|-$/g, "");
    a.href = url;
    a.download = `${safeName || "note"}.md`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    setActiveSheet(null);
  };

  const handleImportMarkdownSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!markdownDraft.trim()) return;
    const html = markdownToHtml(markdownDraft);
    if (html) {
      editor.chain().focus().insertContent(html).run();
    }
    setMarkdownDraft("");
    setMarkdownImportOpen(false);
  };

  const applyLink = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = linkDraft.trim();
    if (!trimmed) {
      editor.chain().focus().unsetLink().run();
    } else {
      const normalized = /^https?:\/\//i.test(trimmed)
        ? trimmed
        : `https://${trimmed}`;
      editor.chain().focus().setLink({ href: normalized }).run();
    }
    setLinkEditorOpen(false);
  };

  const iconTile = (active = false, danger = false) =>
    `flex h-9 items-center justify-center rounded-xl border text-xs font-medium transition-colors ${
      danger
        ? "border-[var(--border)] bg-[var(--surface)] text-[var(--danger)] hover:bg-[var(--danger-soft)]"
        : active
          ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)] font-semibold"
          : "border-[var(--border)] bg-[var(--surface)] text-[var(--foreground)] hover:bg-[var(--hover)]"
    }`;

  const pillBtn = (active = false) =>
    `inline-flex h-8 shrink-0 items-center justify-center gap-1 rounded-xl px-2 @[560px]:px-2.5 text-xs font-medium transition-colors ${
      active
        ? "bg-[var(--accent)] text-[var(--accent-foreground)] shadow-xs"
        : "text-[var(--muted-strong)] hover:bg-[var(--hover)] hover:text-[var(--foreground)]"
    }`;

  const barIconBtn = (active = false) =>
    `inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-xs transition-colors ${
      active
        ? "bg-[var(--accent)] text-[var(--accent-foreground)]"
        : "text-[var(--muted-strong)] hover:bg-[var(--hover)] hover:text-[var(--foreground)]"
    }`;

  return (
    <div
      ref={rootRef}
      data-testid="compact-note-bottom-bar"
      className="@container relative z-40 shrink-0 border-t border-[var(--border)] bg-[var(--surface)]/95 text-[var(--foreground)] backdrop-blur-xl lg:hidden pb-[env(safe-area-inset-bottom)]"
    >
      {/* Nested Expandable Sheet (Apple Notes / Studio drawer above bottom strip) */}
      {activeSheet && (
        <div
          data-testid="compact-bottom-sheet"
          className="ds-popover ds-popover-enter absolute bottom-[calc(100%+8px)] left-2 right-2 mx-auto max-h-[56dvh] max-w-2xl overflow-y-auto p-3 shadow-2xl"
        >
          {/* Sheet Header */}
          <div className="mb-2.5 flex items-center justify-between border-b border-[var(--border-subtle)] pb-2">
            <span className="ds-eyebrow">
              {activeSheet === "format"
                ? "Format & Typography"
                : activeSheet === "insert"
                  ? "Insert Content"
                  : activeSheet === "block"
                    ? inTable
                      ? "Table & Block Controls"
                      : "Current Block"
                    : "Page & Actions"}
            </span>
            <button
              type="button"
              onClick={() => setActiveSheet(null)}
              aria-label="Close toolbar panel"
              className="flex h-6 w-6 items-center justify-center rounded-lg text-[var(--muted)] hover:bg-[var(--hover)] hover:text-[var(--foreground)]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          {/* 1. Aa FORMAT SHEET (Nested Tabs: Text & Style | Color & Highlight | Lists & Align) */}
          {activeSheet === "format" && canEdit && (
            <div className="space-y-3" onMouseDown={(e) => e.preventDefault()}>
              <div className="grid grid-cols-3 gap-1 rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] p-1">
                {(
                  [
                    { id: "style", label: "Text & Style" },
                    { id: "colors", label: "Color & Wash" },
                    { id: "lists", label: "Lists & Align" },
                  ] as Array<{ id: FormatSubTab; label: string }>
                ).map((sub) => (
                  <button
                    key={sub.id}
                    type="button"
                    data-testid={`compact-format-tab-${sub.id}`}
                    onClick={() => setFormatTab(sub.id)}
                    className={`rounded-lg py-1.5 text-[11px] font-semibold transition-colors ${
                      formatTab === sub.id
                        ? "bg-[var(--surface)] text-[var(--foreground)] shadow-xs"
                        : "text-[var(--muted)] hover:text-[var(--foreground)]"
                    }`}
                  >
                    {sub.label}
                  </button>
                ))}
              </div>

              {formatTab === "style" && (
                <div className="space-y-2.5">
                  {/* Apple Notes Typography Style Strip */}
                  <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-6">
                    <button
                      type="button"
                      onClick={() => editor.chain().focus().setParagraph().run()}
                      className={iconTile(editor.isActive("paragraph"))}
                    >
                      Body
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        editor.chain().focus().toggleHeading({ level: 1 }).run()
                      }
                      className={iconTile(
                        editor.isActive("heading", { level: 1 }),
                      )}
                    >
                      Title
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        editor.chain().focus().toggleHeading({ level: 2 }).run()
                      }
                      className={iconTile(
                        editor.isActive("heading", { level: 2 }),
                      )}
                    >
                      Heading
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        editor.chain().focus().toggleHeading({ level: 3 }).run()
                      }
                      className={iconTile(
                        editor.isActive("heading", { level: 3 }),
                      )}
                    >
                      Subhead
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        editor.chain().focus().toggleHeading({ level: 4 }).run()
                      }
                      className={iconTile(
                        editor.isActive("heading", { level: 4 }),
                      )}
                    >
                      H4
                    </button>
                    <button
                      type="button"
                      onClick={() => editor.chain().focus().toggleCodeBlock().run()}
                      className={iconTile(editor.isActive("codeBlock"))}
                    >
                      Monospace
                    </button>
                  </div>

                  {/* Inline Character Formatting Grid */}
                  <div className="grid grid-cols-5 gap-1.5">
                    <button
                      type="button"
                      title="Bold"
                      onClick={() => editor.chain().focus().toggleBold().run()}
                      className={iconTile(editor.isActive("bold"))}
                    >
                      <Bold className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      title="Italic"
                      onClick={() => editor.chain().focus().toggleItalic().run()}
                      className={iconTile(editor.isActive("italic"))}
                    >
                      <Italic className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      title="Underline"
                      onClick={() =>
                        editor.chain().focus().toggleUnderline().run()
                      }
                      className={iconTile(editor.isActive("underline"))}
                    >
                      <Underline className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      title="Strikethrough"
                      onClick={() => editor.chain().focus().toggleStrike().run()}
                      className={iconTile(editor.isActive("strike"))}
                    >
                      <Strikethrough className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      title="Inline code"
                      onClick={() => editor.chain().focus().toggleCode().run()}
                      className={iconTile(editor.isActive("code"))}
                    >
                      <Code className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      title="Subscript"
                      onClick={() =>
                        editor.chain().focus().toggleSubscript().run()
                      }
                      className={iconTile(editor.isActive("subscript"))}
                    >
                      <Subscript className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      title="Superscript"
                      onClick={() =>
                        editor.chain().focus().toggleSuperscript().run()
                      }
                      className={iconTile(editor.isActive("superscript"))}
                    >
                      <Superscript className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      title="Keyboard shortcut"
                      onClick={() => editor.chain().focus().toggleKbd().run()}
                      className={iconTile(editor.isActive("kbd"))}
                    >
                      <Keyboard className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      title="Insert or edit link"
                      onClick={() => {
                        setLinkDraft(activeHref);
                        setLinkEditorOpen((o) => !o);
                      }}
                      className={iconTile(
                        linkEditorOpen || editor.isActive("link"),
                      )}
                    >
                      <Link2 className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      title="Clear formatting"
                      onClick={() =>
                        editor.chain().focus().clearNodes().unsetAllMarks().run()
                      }
                      className={iconTile(false)}
                    >
                      <RemoveFormatting className="h-4 w-4" />
                    </button>
                  </div>

                  {linkEditorOpen && (
                    <form
                      onSubmit={applyLink}
                      className="flex items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] p-1.5"
                    >
                      <input
                        type="url"
                        value={linkDraft}
                        onChange={(e) => setLinkDraft(e.target.value)}
                        placeholder="https://example.com"
                        autoFocus
                        className="min-w-0 flex-1 rounded-lg border border-[var(--border)] bg-[var(--background)] px-2.5 py-1.5 text-xs outline-none focus:border-[var(--accent)]"
                      />
                      <button
                        type="submit"
                        className="rounded-lg bg-[var(--accent)] px-3 py-1.5 text-xs font-medium text-[var(--accent-foreground)]"
                      >
                        Apply
                      </button>
                    </form>
                  )}

                  {/* Font Family + Font Size Inline Chips */}
                  <div className="space-y-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-subtle)] p-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10px] font-semibold uppercase tracking-wider text-[var(--muted)]">
                        Font Family &amp; Size
                      </span>
                      <span className="text-[11px] tabular-nums text-[var(--muted)]">
                        {activeFontSize || "16px"}
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {QUICK_FONT_FAMILIES.map((f) => (
                        <button
                          key={f.label}
                          type="button"
                          onClick={() => {
                            const chain = editor.chain().focus();
                            if (!f.value) chain.unsetFontFamily().run();
                            else chain.setFontFamily(f.value).run();
                          }}
                          className={`rounded-lg border px-2 py-1 text-[11px] font-medium transition-colors ${
                            activeFontFamily === f.value
                              ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]"
                              : "border-[var(--border)] bg-[var(--surface)] text-[var(--foreground)]"
                          }`}
                        >
                          {f.label}
                        </button>
                      ))}
                    </div>
                    <div className="flex flex-wrap gap-1 pt-0.5">
                      {QUICK_FONT_SIZES.map((sz) => (
                        <button
                          key={sz}
                          type="button"
                          onClick={() =>
                            editor.chain().focus().setFontSize(sz).run()
                          }
                          className={`rounded-lg border px-2 py-1 text-[11px] tabular-nums transition-colors ${
                            activeFontSize === sz
                              ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)] font-semibold"
                              : "border-[var(--border)] bg-[var(--surface)] text-[var(--muted-strong)]"
                          }`}
                        >
                          {sz.replace("px", "")}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {formatTab === "colors" && (
                <div
                  data-testid="compact-color-panel"
                  className="space-y-3"
                >
                  <div>
                    <div className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-[var(--muted)]">
                      Text Color
                    </div>
                    <div className="grid grid-cols-5 gap-1.5">
                      {BLOCK_TEXT_COLORS.map((c) => {
                        const selected =
                          (!c.value && !activeTextColor) ||
                          (Boolean(c.value) && activeTextColor === c.value);
                        return (
                          <button
                            key={c.name}
                            type="button"
                            title={`${c.name} text`}
                            aria-label={`${c.name} text color`}
                            onClick={() => handleApplyBlockTextColor(c.value)}
                            className={`flex h-9 items-center justify-center rounded-xl border text-xs font-bold transition-transform active:scale-95 ${
                              selected
                                ? "border-[var(--accent)] ring-1 ring-[var(--accent)] bg-[var(--surface)]"
                                : "border-[var(--border)] bg-[var(--surface-subtle)]"
                            }`}
                            style={{ color: c.value || "var(--foreground)" }}
                          >
                            A
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div>
                    <div className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-[var(--muted)]">
                      Highlight / Background
                    </div>
                    <div className="grid grid-cols-5 gap-1.5">
                      {BLOCK_BG_COLORS.map((bg) => {
                        const selected =
                          (!bg.value && !activeHighlight) ||
                          (Boolean(bg.value) && activeHighlight === bg.value);
                        return (
                          <button
                            key={bg.name}
                            type="button"
                            title={bg.name}
                            aria-label={bg.name}
                            onClick={() => handleApplyBlockBgColor(bg.value)}
                            className={`flex h-9 items-center justify-center rounded-xl border transition-transform active:scale-95 ${
                              selected
                                ? "border-[var(--accent)] ring-1 ring-[var(--accent)]"
                                : "border-[var(--border)]"
                            }`}
                            style={{
                              backgroundColor:
                                bg.value || "var(--surface-subtle)",
                            }}
                          >
                            {!bg.value && (
                              <Ban className="h-3.5 w-3.5 text-[var(--muted)]" />
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}

              {formatTab === "lists" && (
                <div className="space-y-2.5">
                  <div className="grid grid-cols-3 gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        editor.chain().focus().toggleBulletList().run()
                      }
                      className={`${iconTile(editor.isActive("bulletList"))} gap-1.5`}
                    >
                      <List className="h-4 w-4" />
                      <span>Bulleted</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        editor.chain().focus().toggleOrderedList().run()
                      }
                      className={`${iconTile(editor.isActive("orderedList"))} gap-1.5`}
                    >
                      <ListOrdered className="h-4 w-4" />
                      <span>Numbered</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        editor.chain().focus().toggleTaskList().run()
                      }
                      className={`${iconTile(editor.isActive("taskList"))} gap-1.5`}
                    >
                      <CheckSquare className="h-4 w-4" />
                      <span>Checklist</span>
                    </button>
                  </div>

                  <div className="grid grid-cols-4 gap-1.5">
                    <button
                      type="button"
                      title="Align left"
                      onClick={() =>
                        editor.chain().focus().setTextAlign("left").run()
                      }
                      className={iconTile(editor.isActive({ textAlign: "left" }))}
                    >
                      <AlignLeft className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      title="Align center"
                      onClick={() =>
                        editor.chain().focus().setTextAlign("center").run()
                      }
                      className={iconTile(
                        editor.isActive({ textAlign: "center" }),
                      )}
                    >
                      <AlignCenter className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      title="Align right"
                      onClick={() =>
                        editor.chain().focus().setTextAlign("right").run()
                      }
                      className={iconTile(
                        editor.isActive({ textAlign: "right" }),
                      )}
                    >
                      <AlignRight className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      title="Justify"
                      onClick={() =>
                        editor.chain().focus().setTextAlign("justify").run()
                      }
                      className={iconTile(
                        editor.isActive({ textAlign: "justify" }),
                      )}
                    >
                      <AlignJustify className="h-4 w-4" />
                    </button>
                  </div>

                  <div className="grid grid-cols-3 gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        editor.chain().focus().outdentBlock().run()
                      }
                      className={`${iconTile(false)} gap-1.5`}
                    >
                      <Outdent className="h-4 w-4" />
                      <span>Outdent</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        editor.chain().focus().indentBlock().run()
                      }
                      className={`${iconTile(false)} gap-1.5`}
                    >
                      <Indent className="h-4 w-4" />
                      <span>Indent</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        editor.chain().focus().toggleInvisibles().run();
                        setTick((t) => t + 1);
                      }}
                      className={`${iconTile(Boolean(editor.storage.invisibleCharacters?.enabled))} gap-1.5`}
                    >
                      <Eye className="h-4 w-4" />
                      <span>Marks</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* 2. + INSERT SHEET (Nested Tabs: Media & Files | Structure Blocks | Smart & Pages) */}
          {activeSheet === "insert" && canEdit && (
            <div className="space-y-3" onMouseDown={(e) => e.preventDefault()}>
              <div className="grid grid-cols-3 gap-1 rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] p-1">
                {(
                  [
                    { id: "media", label: "Media & Files" },
                    { id: "blocks", label: "Blocks" },
                    { id: "smart", label: "Smart & Pages" },
                  ] as Array<{ id: InsertSubTab; label: string }>
                ).map((sub) => (
                  <button
                    key={sub.id}
                    type="button"
                    data-testid={`compact-insert-tab-${sub.id}`}
                    onClick={() => setInsertTab(sub.id)}
                    className={`rounded-lg py-1.5 text-[11px] font-semibold transition-colors ${
                      insertTab === sub.id
                        ? "bg-[var(--surface)] text-[var(--foreground)] shadow-xs"
                        : "text-[var(--muted)] hover:text-[var(--foreground)]"
                    }`}
                  >
                    {sub.label}
                  </button>
                ))}
              </div>

              {insertTab === "media" && (
                <div className="grid grid-cols-2 gap-1.5 text-xs">
                  <button
                    type="button"
                    onClick={() => imageInputRef.current?.click()}
                    className="flex items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2.5 text-left hover:bg-[var(--hover)]"
                  >
                    <ImageIcon className="h-4 w-4 text-[var(--accent)]" />
                    <span>Insert Image</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setActiveSheet(null);
                      setVideoModalOpen(true);
                    }}
                    className="flex items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2.5 text-left hover:bg-[var(--hover)]"
                  >
                    <Film className="h-4 w-4 text-[var(--accent)]" />
                    <span>Insert Video</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      editor.chain().focus().setExcalidrawBlock().run();
                      setActiveSheet(null);
                    }}
                    className="flex items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2.5 text-left hover:bg-[var(--hover)]"
                  >
                    <PenTool className="h-4 w-4 text-[var(--accent)]" />
                    <span>Excalidraw</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setActiveSheet(null);
                      setBookmarkModalOpen(true);
                    }}
                    className="flex items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2.5 text-left hover:bg-[var(--hover)]"
                  >
                    <Bookmark className="h-4 w-4 text-[var(--muted)]" />
                    <span>Bookmark Card</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => fileAttachmentInputRef.current?.click()}
                    className="col-span-2 flex items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2.5 text-left hover:bg-[var(--hover)]"
                  >
                    <Paperclip className="h-4 w-4 text-[var(--muted)]" />
                    <span>Attach File / PDF</span>
                  </button>
                </div>
              )}

              {insertTab === "blocks" && (
                <div className="grid grid-cols-2 gap-1.5 text-xs">
                  <button
                    type="button"
                    onClick={() => {
                      editor
                        .chain()
                        .focus()
                        .insertTable({ rows: 3, cols: 3, withHeaderRow: true })
                        .run();
                      setActiveSheet("block");
                    }}
                    className="flex items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-left hover:bg-[var(--hover)]"
                  >
                    <Table2 className="h-4 w-4 text-[var(--muted)]" />
                    <span>Table (3×3)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      editor
                        .chain()
                        .focus()
                        .toggleCallout({ tone: "info", emoji: "💡" })
                        .run();
                      setActiveSheet(null);
                    }}
                    className="flex items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-left hover:bg-[var(--hover)]"
                  >
                    <MessageSquareQuote className="h-4 w-4 text-[var(--muted)]" />
                    <span>Callout Box</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      editor
                        .chain()
                        .focus()
                        .setToggleBlock({
                          summary: "Toggle section",
                          open: true,
                        })
                        .run();
                      setActiveSheet(null);
                    }}
                    className="flex items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-left hover:bg-[var(--hover)]"
                  >
                    <ChevronRightSquare className="h-4 w-4 text-[var(--muted)]" />
                    <span>Toggle List</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      editor.chain().focus().toggleBlockquote().run();
                      setActiveSheet(null);
                    }}
                    className="flex items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-left hover:bg-[var(--hover)]"
                  >
                    <Quote className="h-4 w-4 text-[var(--muted)]" />
                    <span>Quote</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      editor.chain().focus().toggleCodeBlock().run();
                      setActiveSheet(null);
                    }}
                    className="flex items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-left hover:bg-[var(--hover)]"
                  >
                    <Code2 className="h-4 w-4 text-[var(--muted)]" />
                    <span>Code Block</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      editor.chain().focus().insertColumns(2).run();
                      setActiveSheet(null);
                    }}
                    className="flex items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-left hover:bg-[var(--hover)]"
                  >
                    <Columns2 className="h-4 w-4 text-[var(--muted)]" />
                    <span>2 Columns</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      editor.chain().focus().setHorizontalRule().run();
                      setActiveSheet(null);
                    }}
                    className="flex items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-left hover:bg-[var(--hover)]"
                  >
                    <Minus className="h-4 w-4 text-[var(--muted)]" />
                    <span>Divider</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      editor.chain().focus().insertTocBlock().run();
                      setActiveSheet(null);
                    }}
                    className="flex items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-left hover:bg-[var(--hover)]"
                  >
                    <ListTree className="h-4 w-4 text-[var(--muted)]" />
                    <span>Contents</span>
                  </button>
                </div>
              )}

              {insertTab === "smart" && (
                <div className="grid grid-cols-2 gap-1.5 text-xs">
                  <button
                    type="button"
                    onClick={() => {
                      editor
                        .chain()
                        .focus()
                        .insertBlockMath("\\sum_{i=1}^{n} i = \\frac{n(n+1)}{2}")
                        .run();
                      setActiveSheet(null);
                    }}
                    className="flex items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-left hover:bg-[var(--hover)]"
                  >
                    <Sigma className="h-4 w-4 text-[var(--muted)]" />
                    <span>Block Equation</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      editor.chain().focus().insertInlineMath("E = mc^2").run();
                      setActiveSheet(null);
                    }}
                    className="flex items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-left hover:bg-[var(--hover)]"
                  >
                    <Sigma className="h-4 w-4 text-[var(--accent)]" />
                    <span>Inline Math</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setActiveSheet(null);
                      setEmojiPickerOpen(true);
                    }}
                    className="flex items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-left hover:bg-[var(--hover)]"
                  >
                    <Smile className="h-4 w-4 text-[var(--muted)]" />
                    <span>Insert Emoji</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      editor.chain().focus().insertTagPill("tag").run();
                      setActiveSheet(null);
                    }}
                    className="flex items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-left hover:bg-[var(--hover)]"
                  >
                    <Hash className="h-4 w-4 text-[var(--muted)]" />
                    <span>Insert Tag</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const formatted = new Date().toLocaleDateString(undefined, {
                        year: "numeric",
                        month: "short",
                        day: "numeric",
                      });
                      editor
                        .chain()
                        .focus()
                        .insertContent(`${formatted} `)
                        .run();
                      setActiveSheet(null);
                    }}
                    className="flex items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-left hover:bg-[var(--hover)]"
                  >
                    <CalendarDays className="h-4 w-4 text-[var(--muted)]" />
                    <span>Today&apos;s Date</span>
                  </button>
                  {pageNav.onOpenPagePicker && (
                    <button
                      type="button"
                      onClick={() => {
                        setActiveSheet(null);
                        pageNav.onOpenPagePicker?.();
                      }}
                      className="flex items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-left hover:bg-[var(--hover)]"
                    >
                      <FileText className="h-4 w-4 text-[var(--muted)]" />
                      <span>Link to Page</span>
                    </button>
                  )}
                  {onCreateSubpage && (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          setActiveSheet(null);
                          void onCreateSubpage(note.id, "", {
                            openAfterCreate: true,
                            kind: "note",
                          });
                        }}
                        className="flex items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-left hover:bg-[var(--hover)]"
                      >
                        <FilePlus2 className="h-4 w-4 text-[var(--muted)]" />
                        <span>New Subpage</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setActiveSheet(null);
                          void onCreateSubpage(note.id, "", {
                            openAfterCreate: true,
                            kind: "sketchbook",
                          });
                        }}
                        className="flex items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-left hover:bg-[var(--hover)]"
                      >
                        <SketchPageIcon size={15} className="text-[var(--accent)]" />
                        <span>New Sketch Page</span>
                      </button>
                    </>
                  )}
                </div>
              )}
            </div>
          )}

          {/* 3. BLOCK SHEET (Contextual Table + Block Move/Duplicate/TurnInto/Delete — Zero Context Menu!) */}
          {activeSheet === "block" && (
            <div className="space-y-3" onMouseDown={(e) => e.preventDefault()}>
              {inTable && (
                <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] p-2.5">
                  <div className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-[var(--accent)]">
                    Active Table Tools
                  </div>
                  <div className="grid grid-cols-5 gap-1">
                    <button
                      type="button"
                      title="Add row above"
                      onClick={() => editor.chain().focus().addRowBefore().run()}
                      className={iconTile()}
                    >
                      <ArrowUp className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      title="Add row below"
                      onClick={() => editor.chain().focus().addRowAfter().run()}
                      className={iconTile()}
                    >
                      <ArrowDown className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      title="Add column left"
                      onClick={() => editor.chain().focus().addColumnBefore().run()}
                      className={iconTile()}
                    >
                      <ArrowLeft className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      title="Add column right"
                      onClick={() => editor.chain().focus().addColumnAfter().run()}
                      className={iconTile()}
                    >
                      <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      title="Toggle header row"
                      onClick={() => editor.chain().focus().toggleHeaderRow().run()}
                      className={iconTile()}
                    >
                      <Heading className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      title="Merge cells"
                      onClick={() => editor.chain().focus().mergeCells().run()}
                      className={iconTile()}
                    >
                      <Merge className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      title="Split cell"
                      onClick={() => editor.chain().focus().splitCell().run()}
                      className={iconTile()}
                    >
                      <Split className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      title="Delete row"
                      onClick={() => editor.chain().focus().deleteRow().run()}
                      className={iconTile(false, true)}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      title="Delete column"
                      onClick={() => editor.chain().focus().deleteColumn().run()}
                      className={iconTile(false, true)}
                    >
                      <Minus className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      title="Delete table"
                      onClick={() => {
                        editor.chain().focus().deleteTable().run();
                        setActiveSheet(null);
                      }}
                      className={`${iconTile(false, true)} text-[10px]`}
                    >
                      Del All
                    </button>
                  </div>

                  <div className="mt-2.5 border-t border-[var(--border-subtle)] pt-2">
                    <div className="mb-1.5 flex rounded-lg border border-[var(--border)] bg-[var(--surface)] p-0.5">
                      {(["cell", "row", "table"] as TableBgTarget[]).map((t) => (
                        <button
                          key={t}
                          type="button"
                          onClick={() => setTableBgTarget(t)}
                          className={`flex-1 rounded-md py-1 text-[11px] font-medium capitalize transition-colors ${
                            tableBgTarget === t
                              ? "bg-[var(--active)] text-[var(--foreground)]"
                              : "text-[var(--muted)]"
                          }`}
                        >
                          {t}
                        </button>
                      ))}
                    </div>
                    <div className="flex items-center justify-between gap-1">
                      {TABLE_CELL_COLORS.map((color) => (
                        <button
                          key={color.name}
                          type="button"
                          title={`${color.name} (${tableBgTarget})`}
                          onClick={() =>
                            applyTableBackground(
                              editor,
                              tableBgTarget,
                              color.value,
                            )
                          }
                          className="flex h-6 w-6 items-center justify-center rounded-full border border-[var(--border)]"
                          style={{ backgroundColor: color.swatch || "transparent" }}
                        >
                          {!color.swatch && (
                            <Ban className="h-3 w-3 text-[var(--muted)]" />
                          )}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {canEdit && (
                <>
                  <div>
                    <div className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-[var(--muted)]">
                      Block Actions
                    </div>
                    <div className="grid grid-cols-5 gap-1.5">
                      <button
                        type="button"
                        disabled={!blockInfo?.canMoveUp}
                        onClick={() => handleBlockMove("up")}
                        className={`${iconTile()} disabled:opacity-35`}
                        title="Move block up"
                      >
                        <ArrowUp className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        disabled={!blockInfo?.canMoveDown}
                        onClick={() => handleBlockMove("down")}
                        className={`${iconTile()} disabled:opacity-35`}
                        title="Move block down"
                      >
                        <ArrowDown className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        disabled={!blockInfo}
                        onClick={handleBlockDuplicate}
                        className={`${iconTile()} disabled:opacity-35`}
                        title="Duplicate block"
                      >
                        <CopyPlus className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        disabled={!canColorBlock}
                        onClick={handleBlockClearFormatting}
                        className={`${iconTile()} disabled:opacity-35`}
                        title="Clear block formatting"
                      >
                        <RemoveFormatting className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        disabled={!blockInfo}
                        onClick={handleBlockDelete}
                        className={`${iconTile(false, true)} disabled:opacity-35`}
                        title="Delete block"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>

                  {canConvertBlock && (
                    <div>
                      <div className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-[var(--muted)]">
                        Turn Block Into
                      </div>
                      <div className="grid grid-cols-3 gap-1.5 text-xs">
                        {turnIntoOptions.map((opt) => (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => handleTurnInto(opt)}
                            className="flex items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-2.5 py-2 text-left text-[11px] font-medium hover:bg-[var(--hover)]"
                          >
                            <opt.icon className="h-3.5 w-3.5 shrink-0 text-[var(--muted)]" />
                            <span className="truncate">{opt.label}</span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          {/* 4. PAGE & LAYOUT SHEET (All former topbar 3-dots Layout & Document Actions) */}
          {activeSheet === "page" && (
            <div className="space-y-3 text-xs">
              <div className="flex items-center justify-between rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-subtle)] px-3 py-2 text-[11px] text-[var(--muted)]">
                <span>{formatEditedLabel(note.updatedAt)}</span>
                <span className="tabular-nums font-medium text-[var(--foreground)]">
                  {wordCount}w · {charCount}c · {readMinutes}m
                </span>
              </div>

              {/* Typography & Width */}
              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-subtle)] p-2.5 space-y-2.5">
                <div className="grid grid-cols-3 gap-1.5">
                  {(
                    [
                      { id: "sans", label: "Default", cls: "font-sans" },
                      { id: "serif", label: "Serif", cls: "font-serif" },
                      { id: "mono", label: "Mono", cls: "font-mono" },
                    ] as Array<{ id: EditorFontStyle; label: string; cls: string }>
                  ).map((font) => (
                    <button
                      key={font.id}
                      type="button"
                      onClick={() => updateSetting("editorFont", font.id)}
                      className={`flex flex-col items-center justify-center rounded-xl border py-1.5 transition-colors ${
                        settings.editorFont === font.id
                          ? "border-[var(--accent)] bg-[var(--active)] text-[var(--foreground)]"
                          : "border-[var(--border)] text-[var(--muted)] hover:bg-[var(--hover)]"
                      }`}
                    >
                      <span className={`text-sm font-semibold ${font.cls}`}>
                        Ag
                      </span>
                      <span className="text-[10px]">{font.label}</span>
                    </button>
                  ))}
                </div>

                <div className="flex items-center justify-between">
                  <span>Small text</span>
                  <SheetToggle
                    label="Small text"
                    checked={settings.smallText}
                    onChange={(next) => updateSetting("smallText", next)}
                  />
                </div>
                <div className="flex items-center justify-between">
                  <span>Full width</span>
                  <SheetToggle
                    label="Full width"
                    checked={settings.fullWidth}
                    onChange={(next) => updateSetting("fullWidth", next)}
                  />
                </div>
              </div>

              {/* Page Actions */}
              <div className="grid grid-cols-1 gap-1 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={() => void handleCopyContent()}
                  className="flex items-center gap-2 rounded-xl px-2.5 py-2 text-left hover:bg-[var(--hover)]"
                >
                  {copied ? (
                    <Check className="h-3.5 w-3.5 text-[var(--success)]" />
                  ) : (
                    <Copy className="h-3.5 w-3.5 text-[var(--muted)]" />
                  )}
                  <span>{copied ? "Copied contents" : "Copy page contents"}</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleCopyMarkdown()}
                  className="flex items-center gap-2 rounded-xl px-2.5 py-2 text-left hover:bg-[var(--hover)]"
                >
                  {copiedMd ? (
                    <Check className="h-3.5 w-3.5 text-[var(--success)]" />
                  ) : (
                    <FileCode2 className="h-3.5 w-3.5 text-[var(--muted)]" />
                  )}
                  <span>{copiedMd ? "Copied Markdown" : "Copy as Markdown"}</span>
                </button>
                <button
                  type="button"
                  onClick={handleExportMarkdown}
                  className="flex items-center gap-2 rounded-xl px-2.5 py-2 text-left hover:bg-[var(--hover)]"
                >
                  <FileDown className="h-3.5 w-3.5 text-[var(--muted)]" />
                  <span>Export Markdown (.md)</span>
                </button>
                {canEdit && (
                  <button
                    type="button"
                    onClick={() => {
                      setActiveSheet(null);
                      setMarkdownImportOpen(true);
                    }}
                    className="flex items-center gap-2 rounded-xl px-2.5 py-2 text-left hover:bg-[var(--hover)]"
                  >
                    <FileUp className="h-3.5 w-3.5 text-[var(--muted)]" />
                    <span>Import Markdown…</span>
                  </button>
                )}
                {onCreateSubpage && (
                  <button
                    type="button"
                    onClick={() => {
                      setActiveSheet(null);
                      void onCreateSubpage(note.id, "", {
                        openAfterCreate: true,
                        kind: "note",
                      });
                    }}
                    className="flex items-center gap-2 rounded-xl px-2.5 py-2 text-left hover:bg-[var(--hover)]"
                  >
                    <FilePlus2 className="h-3.5 w-3.5 text-[var(--muted)]" />
                    <span>Add subpage</span>
                  </button>
                )}
                {note.parentId && pageNav.onConvertSubpageToPrimary && (
                  <button
                    type="button"
                    onClick={() => {
                      setActiveSheet(null);
                      void pageNav.onConvertSubpageToPrimary?.(note.id, null);
                    }}
                    className="flex items-center gap-2 rounded-xl px-2.5 py-2 text-left hover:bg-[var(--hover)]"
                  >
                    <ArrowUpRight className="h-3.5 w-3.5 text-[var(--muted)]" />
                    <span>Convert to primary</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setActiveSheet(null);
                    window.dispatchEvent(new CustomEvent("smriti:open-settings"));
                  }}
                  className="flex items-center gap-2 rounded-xl px-2.5 py-2 text-left hover:bg-[var(--hover)]"
                >
                  <SlidersHorizontal className="h-3.5 w-3.5 text-[var(--muted)]" />
                  <span>Workspace settings…</span>
                </button>
                {onTrashNote && (
                  <button
                    type="button"
                    onClick={() => {
                      setActiveSheet(null);
                      onTrashNote();
                    }}
                    className="flex items-center gap-2 rounded-xl px-2.5 py-2 text-left text-[var(--danger)] hover:bg-[var(--danger-soft)]"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>Move to Trash</span>
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Docked Apple Notes-Style Bottom Bar */}
      <div
        className="mx-auto flex h-12 max-w-3xl items-center justify-between gap-1 px-2 sm:px-3"
        onMouseDown={(e) => e.preventDefault()}
      >
        {/* Left: Undo, Redo & Tablet Quick Formatting */}
        <div className="flex min-w-0 items-center gap-0.5">
          {canEdit && (
            <>
              <button
                type="button"
                title="Undo"
                aria-label="Undo"
                onClick={() => editor.chain().focus().undo().run()}
                className={barIconBtn()}
              >
                <Undo2 className="h-4 w-4" />
              </button>
              <button
                type="button"
                title="Redo"
                aria-label="Redo"
                onClick={() => editor.chain().focus().redo().run()}
                className={barIconBtn()}
              >
                <Redo2 className="h-4 w-4" />
              </button>
              <div className="mx-0.5 h-4 w-px bg-[var(--border)]" />
              <button
                type="button"
                title="Checklist"
                aria-label="Checklist"
                onClick={() => editor.chain().focus().toggleTaskList().run()}
                className={barIconBtn(editor.isActive("taskList"))}
              >
                <CheckSquare className="h-4 w-4" />
              </button>

              {/* Extra 1-tap formatting buttons on Tablet (container-aware so nothing occludes behind right pills) */}
              <div className="hidden @[460px]:flex @[460px]:items-center @[460px]:gap-0.5">
                <button
                  type="button"
                  title="Bold"
                  aria-label="Bold"
                  onClick={() => editor.chain().focus().toggleBold().run()}
                  className={barIconBtn(editor.isActive("bold"))}
                >
                  <Bold className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  title="Italic"
                  aria-label="Italic"
                  onClick={() => editor.chain().focus().toggleItalic().run()}
                  className={barIconBtn(editor.isActive("italic"))}
                >
                  <Italic className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  title="Underline"
                  aria-label="Underline"
                  onClick={() => editor.chain().focus().toggleUnderline().run()}
                  className={barIconBtn(editor.isActive("underline"))}
                >
                  <Underline className="h-4 w-4" />
                </button>
                <div className="hidden @[580px]:flex @[580px]:items-center @[580px]:gap-0.5">
                  <button
                    type="button"
                    title="Highlight"
                    aria-label="Highlight"
                    onClick={() =>
                      editor
                        .chain()
                        .focus()
                        .toggleHighlight({ color: "rgba(250, 204, 21, 0.34)" })
                        .run()
                    }
                    className={barIconBtn(editor.isActive("highlight"))}
                  >
                    <Highlighter className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    title="Bullet list"
                    aria-label="Bullet list"
                    onClick={() =>
                      editor.chain().focus().toggleBulletList().run()
                    }
                    className={barIconBtn(editor.isActive("bulletList"))}
                  >
                    <List className="h-4 w-4" />
                  </button>
                </div>
              </div>
            </>
          )}
        </div>

        {/* Right: Apple Notes Nested Sheet Triggers */}
        <div className="flex shrink-0 items-center gap-1">
          {canEdit && (
            <>
              <button
                type="button"
                data-testid="compact-bottom-format-btn"
                aria-expanded={activeSheet === "format"}
                onClick={() => toggleSheet("format")}
                className={pillBtn(activeSheet === "format")}
              >
                <Type className="h-3.5 w-3.5" />
                <span>Aa</span>
              </button>

              <button
                type="button"
                data-testid="compact-bottom-insert-btn"
                aria-expanded={activeSheet === "insert"}
                onClick={() => toggleSheet("insert")}
                className={pillBtn(activeSheet === "insert")}
              >
                <Plus className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Insert</span>
              </button>

              <button
                type="button"
                data-testid="compact-bottom-block-btn"
                aria-expanded={activeSheet === "block"}
                onClick={() => toggleSheet("block")}
                className={pillBtn(activeSheet === "block" || inTable)}
              >
                {inTable ? (
                  <Table2 className="h-3.5 w-3.5" />
                ) : (
                  <Layers className="h-3.5 w-3.5" />
                )}
                <span>{inTable ? "Table" : "Block"}</span>
              </button>
            </>
          )}

          <button
            type="button"
            data-testid="compact-bottom-page-btn"
            aria-expanded={activeSheet === "page"}
            onClick={() => toggleSheet("page")}
            className={pillBtn(activeSheet === "page")}
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            <span>Page</span>
          </button>
        </div>
      </div>

      {/* Hidden File Inputs & Portaled Modals */}
      <input
        ref={imageInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => void handleImageFileChange(e)}
      />
      <input
        ref={fileAttachmentInputRef}
        type="file"
        className="hidden"
        onChange={(e) => void handleFileAttachmentChange(e)}
      />

      {emojiPickerOpen &&
        typeof document !== "undefined" &&
        createPortal(
          <div className="fixed inset-0 z-[10040] flex items-center justify-center bg-black/30 p-4">
            <button
              type="button"
              aria-label="Close emoji picker"
              onClick={() => setEmojiPickerOpen(false)}
              className="absolute inset-0 cursor-default"
            />
            <div className="ds-popover relative z-10 w-80 max-w-[calc(100vw-24px)] p-3">
              <UnifiedEmojiPicker
                showRandom
                onSelect={(emoji) => {
                  editor.chain().focus().insertContent(emoji).run();
                  setEmojiPickerOpen(false);
                }}
              />
            </div>
          </div>,
          document.body,
        )}

      {markdownImportOpen &&
        typeof document !== "undefined" &&
        createPortal(
          <div className="fixed inset-0 z-[10040] flex items-center justify-center bg-[var(--scrim)] p-4">
            <button
              type="button"
              aria-label="Close markdown import"
              onClick={() => setMarkdownImportOpen(false)}
              className="absolute inset-0 cursor-default"
            />
            <form
              onSubmit={handleImportMarkdownSubmit}
              className="ds-modal relative z-10 w-full max-w-lg space-y-3 p-4"
            >
              <div className="text-sm font-semibold">Import Markdown</div>
              <textarea
                value={markdownDraft}
                onChange={(e) => setMarkdownDraft(e.target.value)}
                rows={7}
                autoFocus
                placeholder="Paste Markdown headings, lists, code fences, or tables..."
                className="w-full rounded-xl border border-[var(--border)] bg-[var(--background)] p-3 font-mono text-xs focus:border-[var(--accent)] focus:outline-none"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setMarkdownImportOpen(false)}
                  className="rounded-lg border border-[var(--border)] px-3 py-1.5 text-xs font-medium hover:bg-[var(--hover)]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={!markdownDraft.trim()}
                  className="rounded-lg bg-[var(--accent)] px-3.5 py-1.5 text-xs font-medium text-[var(--accent-foreground)] disabled:opacity-50"
                >
                  Insert
                </button>
              </div>
            </form>
          </div>,
          document.body,
        )}

      <VideoInsertModal
        open={videoModalOpen}
        onClose={() => setVideoModalOpen(false)}
        onInsertUrl={(payload) => insertVideoUrlToEditor(editor, payload)}
        onUploadFile={(file) =>
          insertVideoFileToEditor(editor, file, note.id)
        }
      />
      <BookmarkInsertModal
        open={bookmarkModalOpen}
        onClose={() => setBookmarkModalOpen(false)}
        onInsert={(payload) => insertBookmarkToEditor(editor, payload)}
      />
    </div>
  );
}
