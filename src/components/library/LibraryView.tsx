"use client";

import { useEffect, useMemo, useState } from "react";
import {
  ArrowDownUp,
  Download,
  ExternalLink,
  FileText,
  Folder,
  LayoutGrid,
  Library,
  PenTool,
  Pin,
  Plus,
  Search,
  StickyNote,
} from "lucide-react";

import type {
  LocalAsset,
  LocalFolder,
  LocalNote,
  LocalStickyNote,
  LocalWorkbench,
} from "@/database/dexie";
import { getAllLocalAssets } from "@/database/assets";
import { getFileTypeMeta } from "@/components/workbench/fileTypeIcons";
import {
  downloadLocalAsset,
  formatBytes,
  formatRelativeTime,
  resolveAssetOwner,
  stripHtml,
} from "@/lib/libraryHelpers";
import {
  getSketchbookSearchText,
  getSketchbookSummary,
  isSketchbookNote,
  isWorkbenchSketchbook,
} from "@/lib/sketchbookHelpers";

type LibraryTab =
  | "all"
  | "pages"
  | "sketchbooks"
  | "workbenches"
  | "files"
  | "collections"
  | "stickies";

type SortMode = "recent" | "name";

const TABS: Array<{ id: LibraryTab; label: string }> = [
  { id: "all", label: "All" },
  { id: "pages", label: "Pages" },
  { id: "sketchbooks", label: "Sketchbooks" },
  { id: "workbenches", label: "Workbenches" },
  { id: "files", label: "Files & Media" },
  { id: "collections", label: "Collections" },
  { id: "stickies", label: "Stickies" },
];

const STICKY_DOT: Record<string, string> = {
  amber: "#f59e0b",
  sage: "#10b981",
  sky: "#0ea5e9",
  rose: "#f43f5e",
  lavender: "#8b5cf6",
  sand: "#a8a29e",
};

interface LibraryViewProps {
  notes: LocalNote[];
  folders: LocalFolder[];
  workbenches: LocalWorkbench[];
  stickyNotes: LocalStickyNote[];
  onOpenNote: (note: LocalNote) => void;
  onOpenWorkbenchById: (id: string) => void;
  onOpenCollection: (folderId: string) => void;
  onOpenHome: () => void;
  onOpenSearch: () => void;
  onNewNote: () => void;
  onNewSketchbook?: () => void;
  onCreateWorkbench: () => void;
}

export default function LibraryView({
  notes,
  folders,
  workbenches,
  stickyNotes,
  onOpenNote,
  onOpenWorkbenchById,
  onOpenCollection,
  onOpenHome,
  onOpenSearch,
  onNewNote,
  onNewSketchbook,
  onCreateWorkbench,
}: LibraryViewProps) {
  const [activeTab, setActiveTab] = useState<LibraryTab>("all");
  const [filterText, setFilterText] = useState("");
  const [sortMode, setSortMode] = useState<SortMode>("recent");
  const [assets, setAssets] = useState<LocalAsset[]>([]);
  const [assetsLoaded, setAssetsLoaded] = useState(false);

  useEffect(() => {
    let cancelled = false;
    getAllLocalAssets()
      .then((list) => {
        if (!cancelled) {
          setAssets(list);
          setAssetsLoaded(true);
        }
      })
      .catch(() => {
        if (!cancelled) setAssetsLoaded(true);
      });
    return () => {
      cancelled = true;
    };
  }, [notes, workbenches]);

  const activeNotes = useMemo(
    () => notes.filter((n) => !n.isTrashed),
    [notes],
  );
  const activeFolders = useMemo(
    () => folders.filter((f) => !f.isTrashed),
    [folders],
  );

  const noteMap = useMemo(
    () => new Map(activeNotes.map((n) => [n.id, n])),
    [activeNotes],
  );
  const folderMap = useMemo(
    () => new Map(activeFolders.map((f) => [f.id, f])),
    [activeFolders],
  );
  const workbenchMap = useMemo(
    () => new Map(workbenches.map((wb) => [wb.id, wb])),
    [workbenches],
  );

  const noteCountByFolder = useMemo(() => {
    const counts = new Map<string, number>();
    for (const note of activeNotes) {
      if (note.folderId && folderMap.has(note.folderId)) {
        counts.set(note.folderId, (counts.get(note.folderId) ?? 0) + 1);
      }
    }
    return counts;
  }, [activeNotes, folderMap]);

  const q = filterText.trim().toLowerCase();

  const filteredPages = useMemo(() => {
    const items = activeNotes.filter((note) => {
      if (isSketchbookNote(note)) return false;
      if (!q) return true;
      const title = (note.title || "Untitled Page").toLowerCase();
      const body = stripHtml(note.content).toLowerCase();
      return title.includes(q) || body.includes(q);
    });
    return [...items].sort((a, b) =>
      sortMode === "name"
        ? (a.title || "Untitled Page").localeCompare(b.title || "Untitled Page")
        : (b.updatedAt ?? b.createdAt).localeCompare(a.updatedAt ?? a.createdAt),
    );
  }, [activeNotes, q, sortMode]);

  const filteredSketchbooks = useMemo(() => {
    const items = activeNotes.filter((note) => {
      if (!isSketchbookNote(note) || isWorkbenchSketchbook(note)) return false;
      if (!q) return true;
      const title = (note.title || "Untitled Sketchbook").toLowerCase();
      const body = getSketchbookSearchText(note).toLowerCase();
      return title.includes(q) || body.includes(q);
    });
    return [...items].sort((a, b) =>
      sortMode === "name"
        ? (a.title || "Untitled Sketchbook").localeCompare(
            b.title || "Untitled Sketchbook",
          )
        : (b.updatedAt ?? b.createdAt).localeCompare(a.updatedAt ?? a.createdAt),
    );
  }, [activeNotes, q, sortMode]);

  const filteredWorkbenches = useMemo(() => {
    const items = workbenches.filter((wb) => {
      if (!q) return true;
      if ((wb.title || "Untitled Workbench").toLowerCase().includes(q)) {
        return true;
      }
      return wb.cards.some(
        (c) =>
          (c.title ?? "").toLowerCase().includes(q) ||
          (c.content ?? "").toLowerCase().includes(q) ||
          (c.fileName ?? "").toLowerCase().includes(q),
      );
    });
    return [...items].sort((a, b) =>
      sortMode === "name"
        ? (a.title || "Untitled Workbench").localeCompare(
            b.title || "Untitled Workbench",
          )
        : (b.updatedAt ?? b.createdAt).localeCompare(a.updatedAt ?? a.createdAt),
    );
  }, [workbenches, q, sortMode]);

  const filteredAssets = useMemo(() => {
    const items = assets.filter((asset) => {
      if (!q) return true;
      const name = (asset.name || "Untitled File").toLowerCase();
      const mime = (asset.mime || "").toLowerCase();
      return name.includes(q) || mime.includes(q);
    });
    return [...items].sort((a, b) =>
      sortMode === "name"
        ? (a.name || "Untitled File").localeCompare(b.name || "Untitled File")
        : (b.createdAt ?? "").localeCompare(a.createdAt ?? ""),
    );
  }, [assets, q, sortMode]);

  const filteredCollections = useMemo(() => {
    const items = activeFolders.filter((folder) =>
      !q ? true : folder.name.toLowerCase().includes(q),
    );
    return [...items].sort((a, b) =>
      sortMode === "name"
        ? a.name.localeCompare(b.name)
        : (b.updatedAt ?? b.createdAt).localeCompare(a.updatedAt ?? a.createdAt),
    );
  }, [activeFolders, q, sortMode]);

  const filteredStickies = useMemo(() => {
    const items = stickyNotes.filter((sticky) =>
      !q ? true : (sticky.content || "").toLowerCase().includes(q),
    );
    return [...items].sort((a, b) =>
      sortMode === "name"
        ? (a.content || "").localeCompare(b.content || "")
        : (b.updatedAt ?? b.createdAt).localeCompare(a.updatedAt ?? a.createdAt),
    );
  }, [stickyNotes, q, sortMode]);

  const showSection = (tab: Exclude<LibraryTab, "all">) =>
    activeTab === "all" || activeTab === tab;

  const isEmpty =
    (activeTab === "all" &&
      filteredPages.length === 0 &&
      filteredSketchbooks.length === 0 &&
      filteredWorkbenches.length === 0 &&
      filteredAssets.length === 0 &&
      filteredCollections.length === 0 &&
      filteredStickies.length === 0) ||
    (activeTab === "pages" && filteredPages.length === 0) ||
    (activeTab === "sketchbooks" && filteredSketchbooks.length === 0) ||
    (activeTab === "workbenches" && filteredWorkbenches.length === 0) ||
    (activeTab === "files" && filteredAssets.length === 0) ||
    (activeTab === "collections" && filteredCollections.length === 0) ||
    (activeTab === "stickies" && filteredStickies.length === 0);

  return (
    <div className="smriti-scroll h-full overflow-y-auto bg-[var(--background)] text-[var(--foreground)]">
      <div className="mx-auto w-full max-w-6xl px-4 py-7 sm:px-8 sm:py-10">
        {/* Header */}
        <header className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <div className="flex items-center gap-2 text-xs font-medium uppercase tracking-[0.12em] text-[var(--muted)]">
              <Library className="h-3.5 w-3.5" />
              <span>Workspace Assets</span>
            </div>
            <h1 className="mt-1 text-2xl font-semibold tracking-tight sm:text-3xl">
              Library
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onOpenSearch}
              className="inline-flex items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-xs font-medium text-[var(--muted)] transition-colors hover:bg-[var(--hover)] hover:text-[var(--foreground)]"
            >
              <Search className="h-3.5 w-3.5" />
              <span>Search Anything</span>
              <kbd className="hidden rounded border border-[var(--border)] bg-[var(--background)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--muted)] sm:inline">
                Ctrl+K
              </kbd>
            </button>

            <button
              type="button"
              onClick={onCreateWorkbench}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2 text-xs font-medium text-[var(--foreground)] transition-colors hover:bg-[var(--hover)]"
            >
              <LayoutGrid className="h-3.5 w-3.5 text-[var(--muted)]" />
              New Workbench
            </button>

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
              onClick={onNewNote}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent)] px-3.5 py-2 text-xs font-medium text-[var(--accent-foreground)] transition-opacity hover:opacity-90"
            >
              <Plus className="h-3.5 w-3.5" />
              New Page
            </button>
          </div>
        </header>

        {/* Category Tabs + Filter/Sort */}
        <div className="mb-7 flex flex-col gap-3 border-b border-[var(--border)] pb-4 md:flex-row md:items-center md:justify-between">
          <div
            role="tablist"
            aria-label="Library categories"
            className="flex flex-wrap items-center gap-1.5"
          >
            {TABS.map((tab) => {
              const selected = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => setActiveTab(tab.id)}
                  className={`rounded-xl px-3 py-1.5 text-xs font-medium transition-colors ${
                    selected
                      ? "bg-[var(--accent)] text-[var(--accent-foreground)]"
                      : "border border-[var(--border)] bg-[var(--surface)] text-[var(--muted)] hover:bg-[var(--hover)] hover:text-[var(--foreground)]"
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2">
            <div className="relative flex-1 md:w-56">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--muted)]" />
              <input
                type="text"
                value={filterText}
                onChange={(e) => setFilterText(e.target.value)}
                placeholder="Filter library..."
                aria-label="Filter library"
                className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] py-1.5 pl-8 pr-3 text-xs text-[var(--foreground)] placeholder:text-[var(--muted)] focus:border-[var(--accent)] focus:outline-none"
              />
            </div>

            <button
              type="button"
              onClick={() =>
                setSortMode((prev) => (prev === "recent" ? "name" : "recent"))
              }
              title={sortMode === "recent" ? "Sorted by recent" : "Sorted by name"}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-xs font-medium text-[var(--muted)] transition-colors hover:bg-[var(--hover)] hover:text-[var(--foreground)]"
            >
              <ArrowDownUp className="h-3.5 w-3.5" />
              <span>{sortMode === "recent" ? "Recent" : "Name"}</span>
            </button>
          </div>
        </div>

        {isEmpty ? (
          <div className="rounded-2xl border border-dashed border-[var(--border)] bg-[var(--surface)]/50 px-6 py-14 text-center">
            <p className="text-sm font-medium text-[var(--foreground)]">
              {q
                ? "No matching assets found in your library."
                : activeTab === "files" && !assetsLoaded
                  ? "Loading files and media..."
                  : "Nothing here yet."}
            </p>
            <p className="mt-1 text-xs text-[var(--muted)]">
              {q
                ? "Try clearing the filter or press Ctrl+K to search everything."
                : "Create a page, start a workbench, or upload files to see them here."}
            </p>
          </div>
        ) : (
          <div className="space-y-9">
            {/* Workbenches */}
            {showSection("workbenches") && filteredWorkbenches.length > 0 && (
              <section>
                <div className="mb-3 flex items-center gap-2">
                  <LayoutGrid className="h-4 w-4 text-[var(--muted)]" />
                  <h2 className="text-xs font-semibold uppercase tracking-[0.1em] text-[var(--muted)]">
                    Workbenches
                  </h2>
                </div>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {filteredWorkbenches.map((wb) => (
                    <button
                      key={wb.id}
                      type="button"
                      onClick={() => onOpenWorkbenchById(wb.id)}
                      className="group flex flex-col justify-between rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 text-left transition-all hover:border-[var(--accent)]/60 hover:bg-[var(--hover)]"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-2.5">
                          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-[var(--border)] bg-[var(--background)] text-[var(--accent)]">
                            <LayoutGrid className="h-4 w-4" />
                          </span>
                          <span className="truncate text-sm font-semibold">
                            {wb.title || "Untitled Workbench"}
                          </span>
                        </div>
                        <ExternalLink className="h-3.5 w-3.5 shrink-0 text-[var(--muted)] opacity-0 transition-opacity group-hover:opacity-100" />
                      </div>

                      <div className="mt-3 flex items-center justify-between text-[11px] text-[var(--muted)]">
                        <span>
                          {wb.cards.length}{" "}
                          {wb.cards.length === 1 ? "item" : "items"}
                          {wb.strokes.length > 0
                            ? ` · ${wb.strokes.length} sketches`
                            : ""}
                        </span>
                        <span>
                          {formatRelativeTime(wb.updatedAt ?? wb.createdAt)}
                        </span>
                      </div>
                    </button>
                  ))}
                </div>
              </section>
            )}

            {/* Sketchbooks */}
            {showSection("sketchbooks") && filteredSketchbooks.length > 0 && (
              <section>
                <div className="mb-3 flex items-center gap-2">
                  <PenTool className="h-4 w-4 text-[var(--accent)]" />
                  <h2 className="text-xs font-semibold uppercase tracking-[0.1em] text-[var(--muted)]">
                    Sketchbooks
                  </h2>
                </div>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {filteredSketchbooks.map((note) => {
                    const folder = note.folderId
                      ? folderMap.get(note.folderId)
                      : undefined;
                    return (
                      <button
                        key={note.id}
                        type="button"
                        onClick={() => onOpenNote(note)}
                        className="group flex flex-col justify-between rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 text-left transition-all hover:border-[var(--accent)]/60 hover:bg-[var(--hover)]"
                      >
                        <div>
                          <div className="flex items-center justify-between gap-2">
                            <span className="truncate text-sm font-semibold">
                              {note.title?.trim() || "Untitled Sketchbook"}
                            </span>
                            {note.isPinned && (
                              <Pin className="h-3.5 w-3.5 shrink-0 text-[var(--accent)]" />
                            )}
                          </div>
                          <p className="mt-1.5 truncate text-xs text-[var(--muted)]">
                            {getSketchbookSummary(note)}
                          </p>
                        </div>

                        <div className="mt-3 flex items-center justify-between gap-2 text-[11px] text-[var(--muted)]">
                          <span className="truncate">
                            {folder ? folder.name : "Sketchbooks"}
                          </span>
                          <span className="shrink-0">
                            {formatRelativeTime(note.updatedAt ?? note.createdAt)}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </section>
            )}

            {/* Pages */}
            {showSection("pages") && filteredPages.length > 0 && (
              <section>
                <div className="mb-3 flex items-center gap-2">
                  <FileText className="h-4 w-4 text-[var(--muted)]" />
                  <h2 className="text-xs font-semibold uppercase tracking-[0.1em] text-[var(--muted)]">
                    Pages
                  </h2>
                </div>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {filteredPages.map((note) => {
                    const folder = note.folderId
                      ? folderMap.get(note.folderId)
                      : undefined;
                    const snippet = stripHtml(note.content).slice(0, 110);
                    return (
                      <button
                        key={note.id}
                        type="button"
                        onClick={() => onOpenNote(note)}
                        className="group flex flex-col justify-between rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 text-left transition-all hover:border-[var(--accent)]/60 hover:bg-[var(--hover)]"
                      >
                        <div>
                          <div className="flex items-center justify-between gap-2">
                            <span className="truncate text-sm font-semibold">
                              {note.title?.trim() || "Untitled Page"}
                            </span>
                            {note.isPinned && (
                              <Pin className="h-3.5 w-3.5 shrink-0 text-[var(--accent)]" />
                            )}
                          </div>
                          <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-[var(--muted)]">
                            {snippet || "Empty page"}
                          </p>
                        </div>

                        <div className="mt-3 flex items-center justify-between gap-2 text-[11px] text-[var(--muted)]">
                          <span className="truncate">
                            {folder ? folder.name : "Notes"}
                          </span>
                          <span className="shrink-0">
                            {formatRelativeTime(note.updatedAt ?? note.createdAt)}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </section>
            )}

            {/* Files & Media */}
            {showSection("files") && filteredAssets.length > 0 && (
              <section>
                <div className="mb-3 flex items-center gap-2">
                  <Download className="h-4 w-4 text-[var(--muted)]" />
                  <h2 className="text-xs font-semibold uppercase tracking-[0.1em] text-[var(--muted)]">
                    Files & Media
                  </h2>
                </div>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {filteredAssets.map((asset) => {
                    const fileName = asset.name || "Untitled File";
                    const meta = getFileTypeMeta(asset.mime, fileName);
                    const Icon = meta.icon;
                    const owner = resolveAssetOwner(asset, noteMap, workbenchMap);
                    const sizeLabel = formatBytes(asset.size ?? asset.blob.size);

                    return (
                      <div
                        key={asset.id}
                        className="flex flex-col justify-between rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 transition-colors hover:border-[var(--accent)]/40"
                      >
                        <div className="flex items-start gap-3">
                          <div
                            className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border ${meta.bgClass}`}
                          >
                            <Icon className={`h-5 w-5 ${meta.colorClass}`} />
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-semibold">
                              {fileName}
                            </p>
                            <p className="mt-0.5 truncate text-[11px] text-[var(--muted)]">
                              {meta.badge}
                              {sizeLabel ? ` · ${sizeLabel}` : ""}
                              {asset.createdAt
                                ? ` · ${formatRelativeTime(asset.createdAt)}`
                                : ""}
                            </p>
                          </div>
                        </div>

                        <div className="mt-3 flex items-center justify-between gap-2 pt-2 text-[11px]">
                          {owner.kind === "workbench" ? (
                            <button
                              type="button"
                              onClick={() =>
                                onOpenWorkbenchById(owner.workbench.id)
                              }
                              className="inline-flex min-w-0 items-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--background)] px-2 py-1 text-[var(--foreground)] hover:border-[var(--accent)]"
                            >
                              <LayoutGrid className="h-3 w-3 shrink-0 text-[var(--muted)]" />
                              <span className="truncate">
                                {owner.workbench.title || "Workbench"}
                              </span>
                            </button>
                          ) : owner.kind === "note" ? (
                            <button
                              type="button"
                              onClick={() => onOpenNote(owner.note)}
                              className="inline-flex min-w-0 items-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--background)] px-2 py-1 text-[var(--foreground)] hover:border-[var(--accent)]"
                            >
                              <FileText className="h-3 w-3 shrink-0 text-[var(--muted)]" />
                              <span className="truncate">
                                {owner.note.title?.trim() || "Untitled Page"}
                              </span>
                            </button>
                          ) : (
                            <span className="text-[var(--muted)]">
                              Local file
                            </span>
                          )}

                          <button
                            type="button"
                            onClick={() => downloadLocalAsset(asset)}
                            title={`Download ${fileName}`}
                            className="inline-flex shrink-0 items-center gap-1 rounded-lg px-2 py-1 text-[var(--muted)] hover:bg-[var(--hover)] hover:text-[var(--foreground)]"
                          >
                            <Download className="h-3.5 w-3.5" />
                            <span>Save</span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            )}

            {/* Collections */}
            {showSection("collections") && filteredCollections.length > 0 && (
              <section>
                <div className="mb-3 flex items-center gap-2">
                  <Folder className="h-4 w-4 text-[var(--muted)]" />
                  <h2 className="text-xs font-semibold uppercase tracking-[0.1em] text-[var(--muted)]">
                    Collections
                  </h2>
                </div>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {filteredCollections.map((folder) => {
                    const count = noteCountByFolder.get(folder.id) ?? 0;
                    return (
                      <button
                        key={folder.id}
                        type="button"
                        onClick={() => onOpenCollection(folder.id)}
                        className="group flex items-center justify-between gap-3 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 text-left transition-all hover:border-[var(--accent)]/60 hover:bg-[var(--hover)]"
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          <Folder className="h-4 w-4 shrink-0 text-[var(--accent)]" />
                          <span className="truncate text-sm font-semibold">
                            {folder.name}
                          </span>
                        </div>
                        <span className="shrink-0 text-xs text-[var(--muted)]">
                          {count} {count === 1 ? "page" : "pages"}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </section>
            )}

            {/* Sticky Notes */}
            {showSection("stickies") && filteredStickies.length > 0 && (
              <section>
                <div className="mb-3 flex items-center gap-2">
                  <StickyNote className="h-4 w-4 text-[var(--muted)]" />
                  <h2 className="text-xs font-semibold uppercase tracking-[0.1em] text-[var(--muted)]">
                    Sticky Notes
                  </h2>
                </div>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {filteredStickies.map((sticky) => (
                    <button
                      key={sticky.id}
                      type="button"
                      onClick={onOpenHome}
                      className="flex flex-col justify-between rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 text-left transition-all hover:border-[var(--accent)]/60 hover:bg-[var(--hover)]"
                    >
                      <div className="flex items-start gap-2.5">
                        <span
                          style={{
                            backgroundColor:
                              STICKY_DOT[sticky.color] ?? STICKY_DOT.amber,
                          }}
                          className="mt-1 h-2.5 w-2.5 shrink-0 rounded-full"
                        />
                        <p className="line-clamp-3 text-xs leading-relaxed text-[var(--foreground)]">
                          {sticky.content.trim() || "Empty sticky note"}
                        </p>
                      </div>
                      <div className="mt-3 flex items-center justify-between text-[11px] text-[var(--muted)]">
                        <span>{sticky.isPinned ? "Pinned" : "Home sticky"}</span>
                        <span>
                          {formatRelativeTime(
                            sticky.updatedAt ?? sticky.createdAt,
                          )}
                        </span>
                      </div>
                    </button>
                  ))}
                </div>
              </section>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

