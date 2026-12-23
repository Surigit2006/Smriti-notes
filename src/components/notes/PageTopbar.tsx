"use client";

import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { Editor } from "@tiptap/react";
import { CollabPresenceBar } from "@/components/collab/CollabPresenceBar";
import { SketchPageIcon } from "@/components/icons/SketchPageIcon";
import { useOptionalCollab } from "@/components/collab/CollabContext";
import {
  AlignCenter,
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
  Eye,
  FileCode2,
  FileDown,
  FilePlus2,
  FileText,
  FileUp,
  Film,
  Hash,
  Heading,
  Heading1,
  Heading2,
  Heading3,
  Image as ImageIcon,
  Indent,
  Italic,
  Keyboard,
  Link2,
  List,
  ListOrdered,
  ListTree,
  Merge,
  MessageSquareQuote,
  Minus,
  MoreHorizontal,
  Outdent,
  PanelTop,
  Paperclip,
  PenTool,
  Pilcrow,
  Quote,
  Redo2,
  RemoveFormatting,
  Sigma,
  SlidersHorizontal,
  Smile,
  Split,
  Star,
  Strikethrough,
  Subscript,
  Superscript,
  Table2,
  Trash2,
  Underline,
  Undo2,
} from "lucide-react";

import type { LocalFolder, LocalNote, NoteKind } from "@/database/dexie";
import { NotionPagesMenu } from "@/components/notes/NotionPagesMenu";
import EditorToolbar from "@/components/editor/EditorToolbar";
import VideoInsertModal from "@/components/editor/VideoInsertModal";
import BookmarkInsertModal from "@/components/editor/BookmarkInsertModal";
import LinkEditPopover from "@/components/editor/LinkEditPopover";
import { usePageNavigation } from "@/components/editor/PageNavigationContext";
import {
  TABLE_CELL_COLORS,
  applyTableBackground,
  insertBookmarkToEditor,
  insertFileAttachmentToEditor,
  insertImageFileToEditor,
  insertVideoFileToEditor,
  insertVideoUrlToEditor,
  subscribeEditorMediaAction,
  type TableBgTarget,
} from "@/components/editor/mediaAndTableActions";
import { UnifiedEmojiPicker } from "@/components/emoji/UnifiedEmojiPicker";
import {
  htmlToMarkdown,
  markdownToHtml,
} from "@/lib/editor/markdownConversion";
import { useSmritiSettings } from "@/settings/SettingsProvider";
import type { EditorFontStyle } from "@/settings/types";

interface PageTopbarProps {
  note: LocalNote;
  notes: LocalNote[];
  folders: LocalFolder[];
  editor: Editor | null;
  liveTitle: string;
  onOpenNoteById?: (noteId: string) => void;
  onCreateSubpage?: (
    parentId: string,
    title?: string,
    options?: { openAfterCreate?: boolean; kind?: NoteKind },
  ) => Promise<LocalNote | null>;
  onTogglePin?: () => void;
  onTrashNote?: () => void;
  onGoHome?: () => void;
}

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

function ToggleSwitch({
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
      className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${
        checked ? "bg-[var(--accent)]" : "bg-[var(--border)]"
      }`}
    >
      <span
        className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow transition-transform ${
          checked ? "translate-x-4.5" : "translate-x-1"
        }`}
      />
    </button>
  );
}

export default function PageTopbar({
  note,
  notes,
  folders,
  editor,
  liveTitle,
  onOpenNoteById,
  onCreateSubpage,
  onTogglePin,
  onTrashNote,
  onGoHome,
}: PageTopbarProps) {
  const { settings, updateSetting } = useSmritiSettings();
  const collab = useOptionalCollab();
  const pageNav = usePageNavigation();
  const { onOpenPagePicker } = pageNav;
  const canCopyContents =
    !collab?.isPublic || collab.publicAllowCopy || collab.canManageSharingDoc;
  const [menuOpen, setMenuOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [menuPos, setMenuPos] = useState({ top: 48, left: 0 });
  const [toolbarTick, setToolbarTick] = useState(0);
  const [editorSnapshot, setEditorSnapshot] = useState({
    words: 0,
    chars: 0,
    inTable: false,
  });
  const [videoModalOpen, setVideoModalOpen] = useState(false);
  const [bookmarkModalOpen, setBookmarkModalOpen] = useState(false);
  const [linkPopoverOpen, setLinkPopoverOpen] = useState(false);
  const [emojiPopoverOpen, setEmojiPopoverOpen] = useState(false);
  const [markdownImportOpen, setMarkdownImportOpen] = useState(false);
  const [markdownDraft, setMarkdownDraft] = useState("");
  const [copiedMd, setCopiedMd] = useState(false);
  const [linkAnchorPos, setLinkAnchorPos] = useState<{
    top: number;
    left: number;
  } | null>(null);
  const [tableBgTarget, setTableBgTarget] = useState<TableBgTarget>("cell");

  const dotsBtnRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const fileAttachmentInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    return subscribeEditorMediaAction((action) => {
      if (!editor || !editor.isEditable) return;
      if (action === "insert-image") {
        imageInputRef.current?.click();
      } else if (action === "insert-video") {
        setVideoModalOpen(true);
      } else if (action === "insert-bookmark") {
        setBookmarkModalOpen(true);
      } else if (action === "insert-file") {
        fileAttachmentInputRef.current?.click();
      } else if (action === "insert-emoji") {
        setEmojiPopoverOpen(true);
      } else if (action === "import-markdown") {
        setMarkdownImportOpen(true);
      }
    });
  }, [editor]);

  useEffect(() => {
    if (!menuOpen || !editor || editor.isDestroyed) return;
    let cancelled = false;
    const sync = () => {
      if (cancelled || editor.isDestroyed) return;
      setToolbarTick((t) => t + 1);
      const storageWords = editor.storage.characterCount?.words?.();
      const storageChars = editor.storage.characterCount?.characters?.();
      const words =
        typeof storageWords === "number"
          ? storageWords
          : (() => {
              const trimmed = editor.getText().trim();
              return trimmed ? trimmed.split(/\s+/).length : 0;
            })();
      const chars =
        typeof storageChars === "number"
          ? storageChars
          : editor.getText().length;
      let activeTable = false;
      try {
        activeTable = editor.isActive("table");
      } catch {
        activeTable = false;
      }
      setEditorSnapshot({ words, chars, inTable: activeTable });
    };
    queueMicrotask(sync);
    editor.on("selectionUpdate", sync);
    editor.on("transaction", sync);
    return () => {
      cancelled = true;
      editor.off("selectionUpdate", sync);
      editor.off("transaction", sync);
    };
  }, [editor, menuOpen]);

  useEffect(() => {
    if (!menuOpen) return;

    const handleOutside = (e: PointerEvent) => {
      const target = e.target as Node;
      if (
        menuRef.current?.contains(target) ||
        dotsBtnRef.current?.contains(target)
      ) {
        return;
      }
      setMenuOpen(false);
    };

    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMenuOpen(false);
    };

    window.addEventListener("pointerdown", handleOutside, true);
    window.addEventListener("keydown", handleEsc);
    return () => {
      window.removeEventListener("pointerdown", handleOutside, true);
      window.removeEventListener("keydown", handleEsc);
    };
  }, [menuOpen]);

  const openThreeDotsMenu = () => {
    if (menuOpen) {
      setMenuOpen(false);
      return;
    }
    if (editor && !editor.isDestroyed) {
      const storageWords = editor.storage.characterCount?.words?.();
      const storageChars = editor.storage.characterCount?.characters?.();
      const words =
        typeof storageWords === "number"
          ? storageWords
          : (() => {
              const trimmed = editor.getText().trim();
              return trimmed ? trimmed.split(/\s+/).length : 0;
            })();
      const chars =
        typeof storageChars === "number"
          ? storageChars
          : editor.getText().length;
      let activeTable = false;
      try {
        activeTable = editor.isActive("table");
      } catch {
        activeTable = false;
      }
      setEditorSnapshot({ words, chars, inTable: activeTable });
      setToolbarTick((t) => t + 1);
    }
    const rect = dotsBtnRef.current?.getBoundingClientRect();
    if (rect && typeof window !== "undefined") {
      const menuW = Math.min(324, window.innerWidth - 16);
      setMenuPos({
        top: Math.min(rect.bottom + 6, window.innerHeight - 240),
        left: Math.max(
          8,
          Math.min(rect.right - menuW, window.innerWidth - menuW - 8),
        ),
      });
    }
    setMenuOpen(true);
  };

  const wordCount = editorSnapshot.words;
  const charCount = editorSnapshot.chars;
  const readMinutes = Math.max(1, Math.ceil(wordCount / 200));
  const inTable = editorSnapshot.inTable && toolbarTick >= 0;

  const handleImageFileChange = async (
    e: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = e.target.files?.[0];
    if (!file || !editor) return;
    await insertImageFileToEditor(editor, file, note.id);
    e.target.value = "";
    setMenuOpen(false);
  };

  const handleFileAttachmentChange = async (
    e: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = e.target.files?.[0];
    if (!file || !editor) return;
    await insertFileAttachmentToEditor(editor, file, note.id);
    e.target.value = "";
    setMenuOpen(false);
  };

  const handleCopyMarkdown = async () => {
    if (!editor) return;
    const md = htmlToMarkdown(editor.getHTML(), liveTitle);
    let ok = false;
    try {
      await navigator.clipboard.writeText(md);
      ok = true;
    } catch {
      try {
        const textarea = document.createElement("textarea");
        textarea.value = md;
        textarea.setAttribute("readonly", "");
        textarea.style.position = "fixed";
        textarea.style.opacity = "0";
        document.body.appendChild(textarea);
        textarea.select();
        ok = document.execCommand("copy");
        document.body.removeChild(textarea);
      } catch {
        ok = false;
      }
    }
    if (ok) {
      setCopiedMd(true);
      setTimeout(() => setCopiedMd(false), 1600);
    }
  };

  const handleExportMarkdown = () => {
    if (!editor) return;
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
    setMenuOpen(false);
  };

  const handleImportMarkdownSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editor || !markdownDraft.trim()) return;
    const html = markdownToHtml(markdownDraft);
    if (html) {
      editor.chain().focus().insertContent(html).run();
    }
    setMarkdownDraft("");
    setMarkdownImportOpen(false);
  };

  const handleCopyContent = async () => {
    const text = [liveTitle.trim(), editor?.getText() ?? ""]
      .filter(Boolean)
      .join("\n\n");
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      // Ignore clipboard failures
    }
  };

  const toolBtn = (active = false) =>
    `inline-flex h-8 w-8 items-center justify-center rounded-lg text-xs transition-colors ${
      active
        ? "bg-[var(--active)] text-[var(--foreground)] font-semibold"
        : "text-[var(--muted)] hover:bg-[var(--hover)] hover:text-[var(--foreground)]"
    }`;

  const segmentedBtn = (active: boolean) =>
    `flex-1 rounded-md px-2 py-1 text-[11px] font-medium transition-colors ${
      active
        ? "bg-[var(--active)] text-[var(--foreground)] shadow-sm"
        : "text-[var(--muted)] hover:text-[var(--foreground)]"
    }`;

  const displayTitle = liveTitle.trim() || "Untitled Page";

  const showInlineTools = Boolean(editor && settings.topbarMode === "tools");

  return (
    <header
      className={`smriti-app-topbar smriti-collapsed-topbar-pad @container relative z-30 h-[var(--topbar-height)] shrink-0 border-b border-[var(--border-subtle)] bg-[var(--surface)]/80 px-2.5 text-[var(--foreground)] backdrop-blur-md sm:px-4 ${
        showInlineTools
          ? "flex items-center justify-between gap-1.5 @[1080px]:grid @[1080px]:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]"
          : "flex items-center justify-between gap-2"
      }`}
    >
      {/* Left: Back to Home (Mobile/Tablet) + Page hierarchy */}
      <div
        className={`flex min-w-0 items-center gap-1 ${
          showInlineTools
            ? "max-w-[34%] shrink @[640px]:max-w-[38%] @[1080px]:max-w-full @[1080px]:justify-self-start"
            : "flex-1"
        }`}
      >
        {onGoHome && (
          <button
            type="button"
            onClick={onGoHome}
            title="Back to Home"
            aria-label="Back to Home"
            data-testid="topbar-back-home-btn"
            className="inline-flex lg:hidden h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[var(--muted)] transition-colors hover:bg-[var(--hover)] hover:text-[var(--foreground)] active:bg-[var(--active)]"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>
        )}
        <div className="min-w-0 flex-1">
        {settings.pageIndicatorPlacement === "topbar" ? (
          <NotionPagesMenu
            currentNote={note}
            notes={notes}
            folders={folders}
            compact
            align="left"
            onOpenNoteById={onOpenNoteById}
            onCreateSubpage={onCreateSubpage}
            onDeleteSubpage={pageNav.onDeleteOwnedSubpage}
          />
        ) : (
          <div className="flex min-w-0 items-center gap-1.5 text-xs font-medium text-[var(--muted)]">
            {note.icon?.trim() ? (
              <span className="shrink-0 text-sm leading-none">{note.icon}</span>
            ) : (
              <FileText className="h-3.5 w-3.5 shrink-0" />
            )}
            <span className="truncate text-[var(--foreground)]">
              {displayTitle}
            </span>
          </div>
        )}
        </div>
      </div>

      {/* Center: Editor tools aligned cleanly in the middle of the topbar (desktop lg+; mobile/tablet use bottom toolbar) */}
      {showInlineTools && editor && (
        <div
          data-testid="topbar-inline-tools"
          className="hidden lg:flex min-w-0 flex-1 items-center justify-center overflow-hidden @[1080px]:justify-self-center"
        >
          <EditorToolbar editor={editor} noteId={note.id} embedded />
        </div>
      )}

      {/* Right: Metadata, Pin, Quick Toolbar Toggle & 3-Dots Page/Tools Menu */}
      <div className="flex shrink-0 items-center gap-1 md:justify-self-end">
        <span
          className={`hidden pr-1.5 text-[11px] text-[var(--muted)] ${
            showInlineTools ? "2xl:inline" : "sm:inline"
          }`}
        >
          {formatEditedLabel(note.updatedAt)}
        </span>

        <CollabPresenceBar compact={showInlineTools} />

        {onTogglePin && (
          <button
            type="button"
            onClick={onTogglePin}
            title={note.isPinned ? "Unpin page" : "Pin page"}
            aria-label={note.isPinned ? "Unpin page" : "Pin page"}
            className={`inline-flex h-7 w-7 items-center justify-center rounded-lg transition-colors ${
              note.isPinned
                ? "text-[var(--warning)] hover:bg-[var(--hover)]"
                : "text-[var(--muted)] hover:bg-[var(--hover)] hover:text-[var(--foreground)]"
            }`}
          >
            <Star
              className="h-3.5 w-3.5"
              fill={note.isPinned ? "currentColor" : "none"}
            />
          </button>
        )}

        <button
          ref={dotsBtnRef}
          type="button"
          data-testid="topbar-three-dots-btn"
          onMouseDown={(e) => e.preventDefault()}
          onClick={openThreeDotsMenu}
          title={
            settings.topbarMode === "clean"
              ? "Editor tools, page layout & actions"
              : "Page layout & options"
          }
          aria-label="Page tools and settings"
          aria-expanded={menuOpen}
          className={`hidden lg:inline-flex h-7 w-7 items-center justify-center rounded-lg transition-colors ${
            menuOpen
              ? "bg-[var(--active)] text-[var(--foreground)]"
              : "text-[var(--muted)] hover:bg-[var(--hover)] hover:text-[var(--foreground)]"
          }`}
        >
          <MoreHorizontal className="h-4 w-4" />
        </button>
      </div>

      {menuOpen &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            ref={menuRef}
            style={{
              position: "fixed",
              top: menuPos.top,
              left: menuPos.left,
              width: "min(324px, calc(100vw - 16px))",
              zIndex: 99999,
            }}
            data-testid="topbar-three-dots-menu"
            className="ds-popover ds-popover-enter max-h-[82dvh] overflow-y-auto p-2"
          >
            {/* Tools inside 3-dots (always usable when clean mode is on, or quick access anytime) */}
            {editor && (
              <div className="mb-2 space-y-2">
                <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-subtle)] p-2">
                  <div className="mb-1.5 flex items-center justify-between px-1">
                    <span className="text-[10px] font-semibold uppercase tracking-wider text-[var(--muted)]">
                      Editor Tools
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        updateSetting(
                          "topbarMode",
                          settings.topbarMode === "clean" ? "tools" : "clean",
                        )
                      }
                      className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-medium text-[var(--accent)] hover:bg-[var(--hover)]"
                    >
                      <PanelTop className="h-3 w-3" />
                      {settings.topbarMode === "clean"
                        ? "Pin toolbar"
                        : "Hide into 3 dots"}
                    </button>
                  </div>

                  <div
                    className="grid grid-cols-7 gap-0.5"
                    onMouseDown={(e) => e.preventDefault()}
                  >
                    <button
                      type="button"
                      title="Undo"
                      onClick={() => editor.chain().focus().undo().run()}
                      className={toolBtn()}
                    >
                      <Undo2 className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      title="Redo"
                      onClick={() => editor.chain().focus().redo().run()}
                      className={toolBtn()}
                    >
                      <Redo2 className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      title="Paragraph"
                      onClick={() => editor.chain().focus().setParagraph().run()}
                      className={toolBtn(editor.isActive("paragraph"))}
                    >
                      <Pilcrow className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      title="Heading 1"
                      onClick={() =>
                        editor.chain().focus().toggleHeading({ level: 1 }).run()
                      }
                      className={toolBtn(
                        editor.isActive("heading", { level: 1 }),
                      )}
                    >
                      <Heading1 className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      title="Heading 2"
                      onClick={() =>
                        editor.chain().focus().toggleHeading({ level: 2 }).run()
                      }
                      className={toolBtn(
                        editor.isActive("heading", { level: 2 }),
                      )}
                    >
                      <Heading2 className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      title="Heading 3"
                      onClick={() =>
                        editor.chain().focus().toggleHeading({ level: 3 }).run()
                      }
                      className={toolBtn(
                        editor.isActive("heading", { level: 3 }),
                      )}
                    >
                      <Heading3 className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      title="Inline code"
                      onClick={() => editor.chain().focus().toggleCode().run()}
                      className={toolBtn(editor.isActive("code"))}
                    >
                      <Code className="h-3.5 w-3.5" />
                    </button>

                    <button
                      type="button"
                      title="Bold"
                      onClick={() => editor.chain().focus().toggleBold().run()}
                      className={toolBtn(editor.isActive("bold"))}
                    >
                      <Bold className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      title="Italic"
                      onClick={() => editor.chain().focus().toggleItalic().run()}
                      className={toolBtn(editor.isActive("italic"))}
                    >
                      <Italic className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      title="Underline"
                      onClick={() =>
                        editor.chain().focus().toggleUnderline().run()
                      }
                      className={toolBtn(editor.isActive("underline"))}
                    >
                      <Underline className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      title="Strikethrough"
                      onClick={() => editor.chain().focus().toggleStrike().run()}
                      className={toolBtn(editor.isActive("strike"))}
                    >
                      <Strikethrough className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      title="Subscript"
                      onClick={() =>
                        editor.chain().focus().toggleSubscript().run()
                      }
                      className={toolBtn(editor.isActive("subscript"))}
                    >
                      <Subscript className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      title="Superscript"
                      onClick={() =>
                        editor.chain().focus().toggleSuperscript().run()
                      }
                      className={toolBtn(editor.isActive("superscript"))}
                    >
                      <Superscript className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      title="Keyboard shortcut (<kbd>)"
                      onClick={() => editor.chain().focus().toggleKbd().run()}
                      className={toolBtn(editor.isActive("kbd"))}
                    >
                      <Keyboard className="h-3.5 w-3.5" />
                    </button>

                    <button
                      type="button"
                      title="Bullet list"
                      onClick={() =>
                        editor.chain().focus().toggleBulletList().run()
                      }
                      className={toolBtn(editor.isActive("bulletList"))}
                    >
                      <List className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      title="Numbered list"
                      onClick={() =>
                        editor.chain().focus().toggleOrderedList().run()
                      }
                      className={toolBtn(editor.isActive("orderedList"))}
                    >
                      <ListOrdered className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      title="Checklist"
                      onClick={() =>
                        editor.chain().focus().toggleTaskList().run()
                      }
                      className={toolBtn(editor.isActive("taskList"))}
                    >
                      <CheckSquare className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      title="Align left"
                      onClick={() =>
                        editor.chain().focus().setTextAlign("left").run()
                      }
                      className={toolBtn(
                        editor.isActive({ textAlign: "left" }),
                      )}
                    >
                      <AlignLeft className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      title="Align center"
                      onClick={() =>
                        editor.chain().focus().setTextAlign("center").run()
                      }
                      className={toolBtn(
                        editor.isActive({ textAlign: "center" }),
                      )}
                    >
                      <AlignCenter className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      title="Align right"
                      onClick={() =>
                        editor.chain().focus().setTextAlign("right").run()
                      }
                      className={toolBtn(
                        editor.isActive({ textAlign: "right" }),
                      )}
                    >
                      <AlignRight className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      title="Insert link"
                      onClick={() => {
                        const rect =
                          dotsBtnRef.current?.getBoundingClientRect();
                        if (rect) {
                          setLinkAnchorPos({
                            top: rect.bottom + 8,
                            left: Math.max(16, rect.right - 320),
                          });
                        }
                        setMenuOpen(false);
                        setLinkPopoverOpen(true);
                      }}
                      className={toolBtn(editor.isActive("link"))}
                    >
                      <Link2 className="h-3.5 w-3.5" />
                    </button>

                    <button
                      type="button"
                      title="Quote"
                      onClick={() =>
                        editor.chain().focus().toggleBlockquote().run()
                      }
                      className={toolBtn(editor.isActive("blockquote"))}
                    >
                      <Quote className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      title="Code block"
                      onClick={() =>
                        editor.chain().focus().toggleCodeBlock().run()
                      }
                      className={toolBtn(editor.isActive("codeBlock"))}
                    >
                      <Code2 className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      title="Divider"
                      onClick={() =>
                        editor.chain().focus().setHorizontalRule().run()
                      }
                      className={toolBtn()}
                    >
                      <Minus className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      title="Callout box"
                      onClick={() => {
                        editor
                          .chain()
                          .focus()
                          .toggleCallout({ tone: "info", emoji: "💡" })
                          .run();
                        setMenuOpen(false);
                      }}
                      className={toolBtn(editor.isActive("calloutBlock"))}
                    >
                      <MessageSquareQuote className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      title="Collapsible toggle"
                      onClick={() => {
                        editor
                          .chain()
                          .focus()
                          .setToggleBlock({
                            summary: "Toggle section",
                            open: true,
                          })
                          .run();
                        setMenuOpen(false);
                      }}
                      className={toolBtn(editor.isActive("toggleBlock"))}
                    >
                      <ChevronRightSquare className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      title="2 Columns layout"
                      onClick={() => {
                        editor.chain().focus().insertColumns(2).run();
                        setMenuOpen(false);
                      }}
                      className={toolBtn(editor.isActive("columnsBlock"))}
                    >
                      <Columns2 className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      title="Table of contents"
                      onClick={() => {
                        editor.chain().focus().insertTocBlock().run();
                        setMenuOpen(false);
                      }}
                      className={toolBtn()}
                    >
                      <ListTree className="h-3.5 w-3.5" />
                    </button>

                    <button
                      type="button"
                      title="Insert Table"
                      onClick={() => {
                        editor
                          .chain()
                          .focus()
                          .insertTable({
                            rows: 3,
                            cols: 3,
                            withHeaderRow: true,
                          })
                          .run();
                        setMenuOpen(false);
                      }}
                      className={toolBtn(editor.isActive("table"))}
                    >
                      <Table2 className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      title="Inline math ($...$)"
                      onClick={() => {
                        editor.chain().focus().insertInlineMath("E = mc^2").run();
                        setMenuOpen(false);
                      }}
                      className={toolBtn()}
                    >
                      <Sigma className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      title="Insert tag (#)"
                      onClick={() => {
                        editor.chain().focus().insertTagPill("tag").run();
                        setMenuOpen(false);
                      }}
                      className={toolBtn()}
                    >
                      <Hash className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      title="Indent block (Tab)"
                      onClick={() => editor.chain().focus().indentBlock().run()}
                      className={toolBtn()}
                    >
                      <Indent className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      title="Outdent block (Shift+Tab)"
                      onClick={() => editor.chain().focus().outdentBlock().run()}
                      className={toolBtn()}
                    >
                      <Outdent className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      title="Toggle invisible marks (¶ · →)"
                      onClick={() => {
                        editor.chain().focus().toggleInvisibles().run();
                        setToolbarTick((t) => t + 1);
                      }}
                      className={toolBtn(
                        toolbarTick >= 0 &&
                          Boolean(editor.storage.invisibleCharacters?.enabled),
                      )}
                    >
                      <Eye className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      title="Insert today's date"
                      onClick={() => {
                        const formatted = new Date().toLocaleDateString(
                          undefined,
                          { year: "numeric", month: "short", day: "numeric" },
                        );
                        editor
                          .chain()
                          .focus()
                          .insertContent(`${formatted} `)
                          .run();
                      }}
                      className={toolBtn()}
                    >
                      <CalendarDays className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      title="Clear formatting"
                      onClick={() =>
                        editor
                          .chain()
                          .focus()
                          .clearNodes()
                          .unsetAllMarks()
                          .run()
                      }
                      className={toolBtn()}
                    >
                      <RemoveFormatting className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                {/* Media & Embeds (all tools previously in EditorMoreMenu) */}
                <div
                  data-testid="topbar-media-tools"
                  className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-subtle)] p-2"
                >
                  <div className="mb-1.5 px-1 text-[10px] font-semibold uppercase tracking-wider text-[var(--muted)]">
                    Media &amp; Blocks
                  </div>
                  <div
                    className="grid grid-cols-2 gap-1 text-xs"
                    onMouseDown={(e) => e.preventDefault()}
                  >
                    <button
                      type="button"
                      data-testid="topbar-tool-image"
                      onClick={() => imageInputRef.current?.click()}
                      className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-left text-[var(--foreground)] transition-colors hover:bg-[var(--hover)]"
                    >
                      <ImageIcon className="h-3.5 w-3.5 shrink-0 text-[var(--muted)]" />
                      <span className="truncate">Insert image</span>
                    </button>
                    <button
                      type="button"
                      data-testid="topbar-tool-video"
                      onClick={() => {
                        setMenuOpen(false);
                        setVideoModalOpen(true);
                      }}
                      className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-left text-[var(--foreground)] transition-colors hover:bg-[var(--hover)]"
                    >
                      <Film className="h-3.5 w-3.5 shrink-0 text-[var(--muted)]" />
                      <span className="truncate">Insert video</span>
                    </button>
                    <button
                      type="button"
                      data-testid="topbar-tool-bookmark"
                      onClick={() => {
                        setMenuOpen(false);
                        setBookmarkModalOpen(true);
                      }}
                      className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-left text-[var(--foreground)] transition-colors hover:bg-[var(--hover)]"
                    >
                      <Bookmark className="h-3.5 w-3.5 shrink-0 text-[var(--muted)]" />
                      <span className="truncate">Bookmark card</span>
                    </button>
                    <button
                      type="button"
                      data-testid="topbar-tool-excalidraw"
                      onClick={() => {
                        editor.chain().focus().setExcalidrawBlock().run();
                        setMenuOpen(false);
                      }}
                      className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-left text-[var(--foreground)] transition-colors hover:bg-[var(--hover)]"
                    >
                      <PenTool className="h-3.5 w-3.5 shrink-0 text-[var(--muted)]" />
                      <span className="truncate">Excalidraw</span>
                    </button>
                    <button
                      type="button"
                      data-testid="topbar-tool-file"
                      onClick={() => fileAttachmentInputRef.current?.click()}
                      className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-left text-[var(--foreground)] transition-colors hover:bg-[var(--hover)]"
                    >
                      <Paperclip className="h-3.5 w-3.5 shrink-0 text-[var(--muted)]" />
                      <span className="truncate">Attach file</span>
                    </button>
                    <button
                      type="button"
                      data-testid="topbar-tool-math"
                      onClick={() => {
                        editor
                          .chain()
                          .focus()
                          .insertBlockMath("\\sum_{i=1}^{n} i = \\frac{n(n+1)}{2}")
                          .run();
                        setMenuOpen(false);
                      }}
                      className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-left text-[var(--foreground)] transition-colors hover:bg-[var(--hover)]"
                    >
                      <Sigma className="h-3.5 w-3.5 shrink-0 text-[var(--muted)]" />
                      <span className="truncate">Equation (LaTeX)</span>
                    </button>
                    <button
                      type="button"
                      data-testid="topbar-tool-emoji"
                      onClick={() => {
                        setMenuOpen(false);
                        setEmojiPopoverOpen(true);
                      }}
                      className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-left text-[var(--foreground)] transition-colors hover:bg-[var(--hover)]"
                    >
                      <Smile className="h-3.5 w-3.5 shrink-0 text-[var(--muted)]" />
                      <span className="truncate">Insert emoji</span>
                    </button>
                    {onOpenPagePicker && (
                      <button
                        type="button"
                        data-testid="topbar-tool-link-page"
                        onClick={() => {
                          setMenuOpen(false);
                          onOpenPagePicker();
                        }}
                        className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-left text-[var(--foreground)] transition-colors hover:bg-[var(--hover)]"
                      >
                        <FileText className="h-3.5 w-3.5 shrink-0 text-[var(--muted)]" />
                        <span className="truncate">Link to page</span>
                      </button>
                    )}
                    {onCreateSubpage && (
                      <button
                        type="button"
                        data-testid="topbar-tool-subsketch"
                        onClick={() => {
                          setMenuOpen(false);
                          void onCreateSubpage(note.id, "", {
                            openAfterCreate: true,
                            kind: "sketchbook",
                          });
                        }}
                        className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-left text-[var(--foreground)] transition-colors hover:bg-[var(--hover)]"
                      >
                        <SketchPageIcon size={14} className="shrink-0 text-[var(--muted)]" />
                        <span className="truncate">Sketch page</span>
                      </button>
                    )}
                  </div>
                </div>

                {/* Contextual Table Controls when cursor is inside a table */}
                {inTable && (
                  <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-subtle)] p-2">
                    <div className="mb-1.5 px-1 text-[10px] font-semibold uppercase tracking-wider text-[var(--muted)]">
                      Table Tools
                    </div>
                    <div
                      className="grid grid-cols-6 gap-0.5"
                      onMouseDown={(e) => e.preventDefault()}
                    >
                      <button
                        type="button"
                        title="Add row above"
                        onClick={() =>
                          editor.chain().focus().addRowBefore().run()
                        }
                        className={toolBtn()}
                      >
                        <ArrowUp className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        title="Add row below"
                        onClick={() =>
                          editor.chain().focus().addRowAfter().run()
                        }
                        className={toolBtn()}
                      >
                        <ArrowDown className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        title="Add column left"
                        onClick={() =>
                          editor.chain().focus().addColumnBefore().run()
                        }
                        className={toolBtn()}
                      >
                        <ArrowLeft className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        title="Add column right"
                        onClick={() =>
                          editor.chain().focus().addColumnAfter().run()
                        }
                        className={toolBtn()}
                      >
                        <ArrowRight className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        title="Toggle header row"
                        onClick={() =>
                          editor.chain().focus().toggleHeaderRow().run()
                        }
                        className={toolBtn()}
                      >
                        <Heading className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        title="Merge selected cells"
                        onClick={() =>
                          editor.chain().focus().mergeCells().run()
                        }
                        className={toolBtn()}
                      >
                        <Merge className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        title="Split cell"
                        onClick={() =>
                          editor.chain().focus().splitCell().run()
                        }
                        className={toolBtn()}
                      >
                        <Split className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        title="Delete row"
                        onClick={() =>
                          editor.chain().focus().deleteRow().run()
                        }
                        className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-xs text-[var(--danger)] transition-colors hover:bg-[var(--danger-soft)]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        title="Delete column"
                        onClick={() =>
                          editor.chain().focus().deleteColumn().run()
                        }
                        className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-xs text-[var(--danger)] transition-colors hover:bg-[var(--danger-soft)]"
                      >
                        <Minus className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        title="Delete entire table"
                        onClick={() => {
                          editor.chain().focus().deleteTable().run();
                          setMenuOpen(false);
                        }}
                        className="col-span-3 inline-flex h-8 items-center justify-center gap-1 rounded-lg text-[11px] font-medium text-[var(--danger)] transition-colors hover:bg-[var(--danger-soft)]"
                      >
                        <Trash2 className="h-3 w-3" />
                        <span>Delete table</span>
                      </button>
                    </div>

                    <div className="mt-2 border-t border-[var(--border-subtle)] pt-2">
                      <div
                        className="mb-1.5 flex rounded-lg border border-[var(--border)] bg-[var(--surface)] p-0.5"
                        onMouseDown={(e) => e.preventDefault()}
                      >
                        {(["cell", "row", "table"] as TableBgTarget[]).map(
                          (t) => (
                            <button
                              key={t}
                              type="button"
                              onClick={() => setTableBgTarget(t)}
                              className={segmentedBtn(tableBgTarget === t)}
                            >
                              {t.charAt(0).toUpperCase() + t.slice(1)}
                            </button>
                          ),
                        )}
                      </div>
                      <div
                        className="flex items-center justify-between gap-1"
                        onMouseDown={(e) => e.preventDefault()}
                      >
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
                            className="flex h-6 w-6 items-center justify-center rounded-full border border-[var(--border)] transition-transform hover:scale-110"
                            style={{
                              backgroundColor: color.swatch || "transparent",
                            }}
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
              </div>
            )}

            {/* Appearance & Layout (Notion-inspired) */}
            <div className="mb-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-subtle)] p-2.5">
              <div className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-[var(--muted)]">
                Appearance & Layout
              </div>

              {/* Font style */}
              <div className="mb-3 grid grid-cols-3 gap-1.5">
                {(
                  [
                    { id: "sans", label: "Default", cls: "font-sans" },
                    { id: "serif", label: "Serif", cls: "font-serif" },
                    { id: "mono", label: "Mono", cls: "font-mono" },
                  ] as Array<{
                    id: EditorFontStyle;
                    label: string;
                    cls: string;
                  }>
                ).map((font) => {
                  const selected = settings.editorFont === font.id;
                  return (
                    <button
                      key={font.id}
                      type="button"
                      onClick={() => updateSetting("editorFont", font.id)}
                      className={`flex flex-col items-center justify-center rounded-lg border py-2 transition-colors ${
                        selected
                          ? "border-[var(--accent)] bg-[var(--active)] text-[var(--foreground)]"
                          : "border-[var(--border)] text-[var(--muted)] hover:bg-[var(--hover)] hover:text-[var(--foreground)]"
                      }`}
                    >
                      <span className={`text-base font-semibold ${font.cls}`}>
                        Ag
                      </span>
                      <span className="mt-0.5 text-[10px]">{font.label}</span>
                    </button>
                  );
                })}
              </div>

              {/* Switches */}
              <div className="space-y-2 text-xs">
                <div className="flex items-center justify-between">
                  <span>Small text</span>
                  <ToggleSwitch
                    label="Small text"
                    checked={settings.smallText}
                    onChange={(next) => updateSetting("smallText", next)}
                  />
                </div>
                <div className="flex items-center justify-between">
                  <span>Full width</span>
                  <ToggleSwitch
                    label="Full width"
                    checked={settings.fullWidth}
                    onChange={(next) => updateSetting("fullWidth", next)}
                  />
                </div>
                <div className="flex items-center justify-between">
                  <span>Clean topbar</span>
                  <ToggleSwitch
                    label="Clean topbar"
                    checked={settings.topbarMode === "clean"}
                    onChange={(next) =>
                      updateSetting("topbarMode", next ? "clean" : "tools")
                    }
                  />
                </div>
              </div>
            </div>

            {/* Page Actions */}
            <div className="space-y-0.5 text-xs">
              {canCopyContents && (
                <>
                  <button
                    type="button"
                    onClick={() => void handleCopyContent()}
                    className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left hover:bg-[var(--hover)]"
                  >
                    {copied ? (
                      <Check className="h-3.5 w-3.5 text-[var(--success)]" />
                    ) : (
                      <Copy className="h-3.5 w-3.5 text-[var(--muted)]" />
                    )}
                    <span>{copied ? "Copied page contents" : "Copy page contents"}</span>
                  </button>
                  <button
                    type="button"
                    data-testid="topbar-copy-markdown"
                    onClick={() => void handleCopyMarkdown()}
                    className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left hover:bg-[var(--hover)]"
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
                    data-testid="topbar-export-markdown"
                    onClick={handleExportMarkdown}
                    className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left hover:bg-[var(--hover)]"
                  >
                    <FileDown className="h-3.5 w-3.5 text-[var(--muted)]" />
                    <span>Export Markdown (.md)</span>
                  </button>
                </>
              )}

              {editor?.isEditable && (
                <button
                  type="button"
                  data-testid="topbar-import-markdown"
                  onClick={() => {
                    setMenuOpen(false);
                    setMarkdownImportOpen(true);
                  }}
                  className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left hover:bg-[var(--hover)]"
                >
                  <FileUp className="h-3.5 w-3.5 text-[var(--muted)]" />
                  <span>Import Markdown…</span>
                </button>
              )}

              {onCreateSubpage && (
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    void onCreateSubpage(note.id, "", {
                      openAfterCreate: true,
                      kind: "note",
                    });
                  }}
                  className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left hover:bg-[var(--hover)]"
                >
                  <FilePlus2 className="h-3.5 w-3.5 text-[var(--muted)]" />
                  <span>Add subpage</span>
                </button>
              )}

              {note.parentId && pageNav.onConvertSubpageToPrimary && (
                <button
                  type="button"
                  data-testid="topbar-convert-to-primary-btn"
                  onClick={() => {
                    setMenuOpen(false);
                    void pageNav.onConvertSubpageToPrimary?.(note.id, null);
                  }}
                  className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left hover:bg-[var(--hover)]"
                >
                  <ArrowUpRight className="h-3.5 w-3.5 text-[var(--muted)]" />
                  <span>Convert to primary page</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  window.dispatchEvent(new CustomEvent("smriti:open-settings"));
                }}
                className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left hover:bg-[var(--hover)]"
              >
                <SlidersHorizontal className="h-3.5 w-3.5 text-[var(--muted)]" />
                <span>All workspace settings…</span>
              </button>

              {onTrashNote && (
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    onTrashNote();
                  }}
                  className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left text-[var(--danger)] hover:bg-[var(--danger-soft)]"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>Move to Trash</span>
                </button>
              )}
            </div>

            <div className="mt-2 border-t border-[var(--border)] px-2.5 pt-2 text-[11px] text-[var(--muted)]">
              <div className="flex items-center justify-between gap-2">
                <span>{formatEditedLabel(note.updatedAt)}</span>
                <span
                  data-testid="topbar-doc-stats"
                  className="tabular-nums"
                >
                  {wordCount} words · {charCount} chars · {readMinutes} min
                </span>
              </div>
            </div>
          </div>,
          document.body,
        )}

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
        data-testid="file-attachment-input"
        className="hidden"
        onChange={(e) => void handleFileAttachmentChange(e)}
      />

      {editor && emojiPopoverOpen && typeof document !== "undefined" &&
        createPortal(
          <div className="fixed inset-0 z-[10030] flex items-center justify-center bg-black/25 p-4">
            <button
              type="button"
              aria-label="Close emoji picker"
              onClick={() => setEmojiPopoverOpen(false)}
              className="absolute inset-0 cursor-default"
            />
            <div
              data-testid="editor-emoji-popover"
              className="ds-popover relative z-10 w-80 p-3"
            >
              <UnifiedEmojiPicker
                showRandom
                onSelect={(emoji) => {
                  editor.chain().focus().insertContent(emoji).run();
                  setEmojiPopoverOpen(false);
                }}
              />
            </div>
          </div>,
          document.body,
        )}

      {editor && markdownImportOpen && typeof document !== "undefined" &&
        createPortal(
          <div className="fixed inset-0 z-[10030] flex items-center justify-center bg-[var(--scrim)] p-4">
            <button
              type="button"
              aria-label="Close markdown import"
              onClick={() => setMarkdownImportOpen(false)}
              className="absolute inset-0 cursor-default"
            />
            <form
              onSubmit={handleImportMarkdownSubmit}
              data-testid="markdown-import-modal"
              className="ds-modal relative z-10 w-full max-w-lg space-y-3 p-4"
            >
              <div className="text-sm font-semibold">Import Markdown</div>
              <textarea
                value={markdownDraft}
                onChange={(e) => setMarkdownDraft(e.target.value)}
                rows={8}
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
                  Insert into page
                </button>
              </div>
            </form>
          </div>,
          document.body,
        )}

      {editor && (
        <>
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
          <LinkEditPopover
            editor={editor}
            open={linkPopoverOpen}
            onClose={() => setLinkPopoverOpen(false)}
            anchorPosition={linkAnchorPos}
          />
        </>
      )}
    </header>
  );
}
