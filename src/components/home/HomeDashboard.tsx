"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  Clock,
  FilePlus2,
  FileText,
  Folder,
  LayoutGrid,
  PenTool,
  Pin,
  Plus,
  Search,
  StickyNote,
  Trash2,
} from "lucide-react";

import type {
  LocalFolder,
  LocalNote,
  LocalStickyNote,
  StickyColor,
} from "@/database/dexie";
import { isSketchbookNote, isWorkbenchSketchbook } from "@/lib/sketchbookHelpers";

interface HomeDashboardProps {
  notes: LocalNote[];
  folders: LocalFolder[];
  stickyNotes: LocalStickyNote[];
  onOpenNote: (note: LocalNote) => void;
  onNewNote: () => void;
  onNewSketchbook?: () => void;
  onOpenWorkbench?: () => void;
  onCreateSticky: (color?: StickyColor) => void;
  onUpdateSticky: (
    id: string,
    changes: Partial<Pick<LocalStickyNote, "content" | "color" | "isPinned">>,
  ) => void;
  onDeleteSticky: (id: string) => void;
  onConvertStickyToPage: (sticky: LocalStickyNote) => void;
}

const STICKY_COLORS: Array<{
  id: StickyColor;
  label: string;
  swatch: string;
  bg: string;
  border: string;
  accent: string;
}> = [
  {
    id: "amber",
    label: "Amber",
    swatch: "#f59e0b",
    bg: "color-mix(in srgb, #f59e0b 12%, var(--surface))",
    border: "color-mix(in srgb, #f59e0b 32%, var(--border))",
    accent: "#f59e0b",
  },
  {
    id: "sage",
    label: "Sage",
    swatch: "#10b981",
    bg: "color-mix(in srgb, #10b981 11%, var(--surface))",
    border: "color-mix(in srgb, #10b981 30%, var(--border))",
    accent: "#10b981",
  },
  {
    id: "sky",
    label: "Sky",
    swatch: "#0ea5e9",
    bg: "color-mix(in srgb, #0ea5e9 11%, var(--surface))",
    border: "color-mix(in srgb, #0ea5e9 30%, var(--border))",
    accent: "#0ea5e9",
  },
  {
    id: "rose",
    label: "Rose",
    swatch: "#f43f5e",
    bg: "color-mix(in srgb, #f43f5e 11%, var(--surface))",
    border: "color-mix(in srgb, #f43f5e 30%, var(--border))",
    accent: "#f43f5e",
  },
  {
    id: "lavender",
    label: "Lavender",
    swatch: "#8b5cf6",
    bg: "color-mix(in srgb, #8b5cf6 11%, var(--surface))",
    border: "color-mix(in srgb, #8b5cf6 30%, var(--border))",
    accent: "#8b5cf6",
  },
  {
    id: "sand",
    label: "Sand",
    swatch: "#a8a29e",
    bg: "color-mix(in srgb, #a8a29e 12%, var(--surface))",
    border: "color-mix(in srgb, #a8a29e 30%, var(--border))",
    accent: "#a8a29e",
  },
];

function getStickyTheme(color: StickyColor) {
  return (
    STICKY_COLORS.find((c) => c.id === color) ?? STICKY_COLORS[0]
  );
}

function getGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

function formatRelativeTime(iso: string | null | undefined): string {
  if (!iso) return "";
  const time = new Date(iso).getTime();
  if (Number.isNaN(time)) return "";
  const diffSec = Math.max(0, Math.floor((Date.now() - time) / 1000));
  if (diffSec < 60) return "Just now";
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 7) return `${diffDay}d ago`;
  return new Date(iso).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
  });
}

function StickyCard({
  sticky,
  onUpdate,
  onDelete,
  onConvertToPage,
}: {
  sticky: LocalStickyNote;
  onUpdate: (
    id: string,
    changes: Partial<Pick<LocalStickyNote, "content" | "color" | "isPinned">>,
  ) => void;
  onDelete: (id: string) => void;
  onConvertToPage: (sticky: LocalStickyNote) => void;
}) {
  const [draft, setDraft] = useState(sticky.content);
  const [prevContent, setPrevContent] = useState(sticky.content);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingContentRef = useRef<string | null>(null);
  const onUpdateRef = useRef(onUpdate);
  const stickyIdRef = useRef(sticky.id);

  useEffect(() => {
    onUpdateRef.current = onUpdate;
    stickyIdRef.current = sticky.id;
  }, [onUpdate, sticky.id]);

  if (sticky.content !== prevContent) {
    setPrevContent(sticky.content);
    setDraft(sticky.content);
  }

  useEffect(() => {
    return () => {
      if (saveTimerRef.current) {
        clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }
      if (pendingContentRef.current !== null) {
        const unsaved = pendingContentRef.current;
        pendingContentRef.current = null;
        onUpdateRef.current(stickyIdRef.current, { content: unsaved });
      }
    };
  }, []);

  const theme = getStickyTheme(sticky.color);

  const handleTextChange = (value: string) => {
    setDraft(value);
    pendingContentRef.current = value;
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    saveTimerRef.current = setTimeout(() => {
      pendingContentRef.current = null;
      saveTimerRef.current = null;
      onUpdate(sticky.id, { content: value });
    }, 250);
  };

  return (
    <div
      style={{
        backgroundColor: theme.bg,
        borderColor: theme.border,
      }}
      className="group relative flex min-h-[168px] flex-col rounded-2xl border p-3.5 shadow-xs transition-all hover:shadow-md"
    >
      {/* Top Color Accent Strip */}
      <div
        style={{ backgroundColor: theme.accent }}
        className="mb-2.5 h-1 w-10 rounded-full opacity-80"
      />

      {/* Card Header Controls */}
      <div className="mb-2 flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          {STICKY_COLORS.map((c) => (
            <button
              key={c.id}
              type="button"
              title={`Color: ${c.label}`}
              aria-label={`Set sticky note color to ${c.label}`}
              onClick={() => onUpdate(sticky.id, { color: c.id })}
              style={{ backgroundColor: c.swatch }}
              className={`h-3 w-3 rounded-full transition-transform hover:scale-125 ${
                sticky.color === c.id
                  ? "ring-2 ring-[var(--foreground)] ring-offset-1 ring-offset-[var(--surface)]"
                  : "opacity-65 hover:opacity-100"
              }`}
            />
          ))}
        </div>

        <div className="flex items-center gap-0.5 opacity-80 transition-opacity group-hover:opacity-100">
          <button
            type="button"
            title={sticky.isPinned ? "Unpin sticky" : "Pin sticky"}
            onClick={() => onUpdate(sticky.id, { isPinned: !sticky.isPinned })}
            className={`rounded-lg p-1 transition-colors hover:bg-black/10 dark:hover:bg-white/10 ${
              sticky.isPinned
                ? "text-[var(--foreground)]"
                : "text-[var(--muted)] hover:text-[var(--foreground)]"
            }`}
          >
            <Pin
              className={`h-3.5 w-3.5 ${sticky.isPinned ? "fill-current" : ""}`}
            />
          </button>

          <button
            type="button"
            title="Convert to full page"
            onClick={() => onConvertToPage({ ...sticky, content: draft })}
            className="rounded-lg p-1 text-[var(--muted)] transition-colors hover:bg-black/10 hover:text-[var(--foreground)] dark:hover:bg-white/10"
          >
            <FilePlus2 className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            title="Delete sticky note"
            onClick={() => onDelete(sticky.id)}
            className="rounded-lg p-1 text-[var(--muted)] transition-colors hover:bg-black/10 hover:text-red-500 dark:hover:bg-white/10"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Inline Editable Text */}
      <textarea
        value={draft}
        onChange={(e) => handleTextChange(e.target.value)}
        placeholder="Jot down a quick thought..."
        rows={4}
        className="w-full flex-1 resize-none bg-transparent text-[13.5px] leading-relaxed text-[var(--foreground)] placeholder:text-[var(--muted)]/70 focus:outline-none"
      />

      {/* Footer Timestamp */}
      <div className="mt-2 flex items-center justify-between text-[11px] text-[var(--muted)]">
        <span>{sticky.isPinned ? "Pinned" : "Sticky"}</span>
        <span>{formatRelativeTime(sticky.updatedAt)}</span>
      </div>
    </div>
  );
}

export default function HomeDashboard({
  notes,
  folders,
  stickyNotes,
  onOpenNote,
  onNewNote,
  onNewSketchbook,
  onOpenWorkbench,
  onCreateSticky,
  onUpdateSticky,
  onDeleteSticky,
  onConvertStickyToPage,
}: HomeDashboardProps) {
  const [pageQuery, setPageQuery] = useState("");

  const folderMap = useMemo(
    () => new Map(folders.filter((f) => !f.isTrashed).map((f) => [f.id, f.name])),
    [folders],
  );

  const activeNotes = useMemo(
    () => notes.filter((n) => !n.isTrashed),
    [notes],
  );

  const pinnedPages = useMemo(
    () => activeNotes.filter((n) => n.isPinned).slice(0, 6),
    [activeNotes],
  );

  const recentPages = useMemo(() => {
    const q = pageQuery.trim().toLowerCase();
    const list = q
      ? activeNotes.filter((n) =>
          (n.title || "Untitled Page").toLowerCase().includes(q),
        )
      : activeNotes;
    return list.slice(0, 8);
  }, [activeNotes, pageQuery]);

  const todayLabel = useMemo(() => {
    return new Date().toLocaleDateString(undefined, {
      weekday: "long",
      month: "long",
      day: "numeric",
    });
  }, []);

  return (
    <div className="h-full overflow-y-auto bg-[var(--background)] text-[var(--foreground)]">
      <div className="mx-auto w-full max-w-5xl px-4 py-8 sm:px-8 sm:py-12">
        {/* Hero Greeting Header */}
        <header className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-xs font-medium uppercase tracking-[0.12em] text-[var(--muted)]">
              {todayLabel}
            </p>
            <h1 className="mt-1 text-2xl font-semibold tracking-tight sm:text-3xl">
              {getGreeting()}
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {onOpenWorkbench && (
              <button
                type="button"
                onClick={onOpenWorkbench}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2 text-xs font-medium text-[var(--foreground)] transition-colors hover:bg-[var(--hover)]"
              >
                <LayoutGrid className="h-3.5 w-3.5 text-[var(--muted)]" />
                Workbench
              </button>
            )}

            {onNewSketchbook && (
              <button
                type="button"
                onClick={onNewSketchbook}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2 text-xs font-medium text-[var(--foreground)] transition-colors hover:border-[var(--accent)]/60 hover:bg-[var(--hover)]"
              >
                <PenTool className="h-3.5 w-3.5 text-[var(--accent)]" />
                New Sketchbook
              </button>
            )}

            <button
              type="button"
              onClick={() => onCreateSticky("amber")}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2 text-xs font-medium text-[var(--foreground)] transition-colors hover:bg-[var(--hover)]"
            >
              <StickyNote className="h-3.5 w-3.5 text-amber-500" />
              New Sticky
            </button>

            <button
              type="button"
              onClick={onNewNote}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent)] px-3.5 py-2 text-xs font-medium text-[var(--accent-foreground)] transition-opacity hover:opacity-90"
            >
              <Plus className="h-3.5 w-3.5" />
              New Page
            </button>
          </div>
        </header>

        {/* Sticky Notes Board */}
        <section className="mb-10">
          <div className="mb-3.5 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <StickyNote className="h-4 w-4 text-[var(--muted)]" />
              <h2 className="text-xs font-semibold uppercase tracking-[0.1em] text-[var(--muted)]">
                Sticky Notes
              </h2>
              {stickyNotes.length > 0 && (
                <span className="rounded-full bg-[var(--surface)] px-2 py-0.5 text-[11px] text-[var(--muted)] border border-[var(--border)]">
                  {stickyNotes.length}
                </span>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
            {stickyNotes.map((sticky) => (
              <StickyCard
                key={sticky.id}
                sticky={sticky}
                onUpdate={onUpdateSticky}
                onDelete={onDeleteSticky}
                onConvertToPage={onConvertStickyToPage}
              />
            ))}

            {/* Quick Add Sticky Card */}
            <button
              type="button"
              onClick={() => onCreateSticky("amber")}
              className="flex min-h-[168px] flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-[var(--border)] bg-[var(--surface)]/30 p-4 text-center text-[var(--muted)] transition-colors hover:border-[var(--accent)]/60 hover:bg-[var(--hover)] hover:text-[var(--foreground)]"
            >
              <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--border)] bg-[var(--surface)]">
                <Plus className="h-4 w-4" />
              </span>
              <span className="text-xs font-medium">Add sticky note</span>
            </button>
          </div>
        </section>

        {/* Pinned Pages */}
        {pinnedPages.length > 0 && (
          <section className="mb-9">
            <div className="mb-3 flex items-center gap-2">
              <Pin className="h-3.5 w-3.5 text-[var(--muted)]" />
              <h2 className="text-xs font-semibold uppercase tracking-[0.1em] text-[var(--muted)]">
                Pinned Pages
              </h2>
            </div>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
              {pinnedPages.map((page) => {
                const folderName = page.folderId
                  ? folderMap.get(page.folderId)
                  : null;
                return (
                  <button
                    key={page.id}
                    type="button"
                    onClick={() => onOpenNote(page)}
                    className="group flex items-center gap-3 rounded-xl border border-[var(--border)] bg-[var(--surface)]/70 p-3 text-left transition-colors hover:border-[var(--accent)]/50 hover:bg-[var(--hover)]"
                  >
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--background)] text-[var(--muted)] group-hover:text-[var(--foreground)]">
                      {isWorkbenchSketchbook(page) ? (
                        <LayoutGrid className="h-4 w-4 text-[var(--accent)]" />
                      ) : isSketchbookNote(page) ? (
                        <PenTool className="h-4 w-4 text-[var(--accent)]" />
                      ) : (
                        <FileText className="h-4 w-4" />
                      )}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-[var(--foreground)]">
                        {page.title?.trim() ||
                          (isWorkbenchSketchbook(page)
                            ? "Untitled Workbench"
                            : isSketchbookNote(page)
                              ? "Untitled Sketchbook"
                              : "Untitled Page")}
                      </p>
                      <div className="mt-0.5 flex items-center gap-2 text-[11px] text-[var(--muted)]">
                        {folderName && (
                          <span className="inline-flex items-center gap-1 truncate">
                            <Folder className="h-3 w-3 shrink-0" />
                            {folderName}
                          </span>
                        )}
                        <span>
                          {formatRelativeTime(
                            page.lastOpenedAt ?? page.updatedAt,
                          )}
                        </span>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </section>
        )}

        {/* Recent Pages */}
        <section>
          <div className="mb-3 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-2">
              <Clock className="h-3.5 w-3.5 text-[var(--muted)]" />
              <h2 className="text-xs font-semibold uppercase tracking-[0.1em] text-[var(--muted)]">
                Recent Pages
              </h2>
            </div>

            {activeNotes.length > 0 && (
              <div className="relative w-full sm:w-56">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--muted)]" />
                <input
                  type="text"
                  value={pageQuery}
                  onChange={(e) => setPageQuery(e.target.value)}
                  placeholder="Jump to page..."
                  className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] py-1.5 pl-8 pr-3 text-xs text-[var(--foreground)] placeholder:text-[var(--muted)] focus:border-[var(--accent)] focus:outline-none"
                />
              </div>
            )}
          </div>

          {recentPages.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-[var(--border)] bg-[var(--surface)]/30 py-10 text-center">
              <FileText className="mb-2 h-6 w-6 text-[var(--muted)]" />
              <p className="text-sm font-medium text-[var(--foreground)]">
                {pageQuery ? "No matching pages" : "No pages yet"}
              </p>
              <p className="mt-1 text-xs text-[var(--muted)]">
                {pageQuery
                  ? "Try a different search term."
                  : "Create your first page to start organizing your notes."}
              </p>
              {!pageQuery && (
                <button
                  type="button"
                  onClick={onNewNote}
                  className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent)] px-3.5 py-2 text-xs font-medium text-[var(--accent-foreground)] hover:opacity-90"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Create Page
                </button>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
              {recentPages.map((page) => {
                const folderName = page.folderId
                  ? folderMap.get(page.folderId)
                  : null;
                return (
                  <button
                    key={page.id}
                    type="button"
                    onClick={() => onOpenNote(page)}
                    className="group flex flex-col justify-between rounded-xl border border-[var(--border)] bg-[var(--surface)]/60 p-3.5 text-left transition-colors hover:border-[var(--accent)]/50 hover:bg-[var(--hover)]"
                  >
                    <div className="flex items-start gap-2.5">
                      {isWorkbenchSketchbook(page) ? (
                        <LayoutGrid className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent)]" />
                      ) : isSketchbookNote(page) ? (
                        <PenTool className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent)]" />
                      ) : (
                        <FileText className="mt-0.5 h-4 w-4 shrink-0 text-[var(--muted)] group-hover:text-[var(--foreground)]" />
                      )}
                      <span className="line-clamp-2 text-sm font-medium text-[var(--foreground)]">
                        {page.title?.trim() ||
                          (isWorkbenchSketchbook(page)
                            ? "Untitled Workbench"
                            : isSketchbookNote(page)
                              ? "Untitled Sketchbook"
                              : "Untitled Page")}
                      </span>
                    </div>

                    <div className="mt-3 flex items-center justify-between gap-2 text-[11px] text-[var(--muted)]">
                      <span className="truncate">
                        {folderName ??
                          (isWorkbenchSketchbook(page)
                            ? "Workbench"
                            : isSketchbookNote(page)
                              ? "Sketchbook"
                              : "Page")}
                      </span>
                      <span className="shrink-0">
                        {formatRelativeTime(
                          page.lastOpenedAt ?? page.updatedAt,
                        )}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
