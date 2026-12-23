"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import {
  ArrowDownUp,
  ArrowLeft,
  Cloud,
  Database,
  Download,
  ExternalLink,
  FileText,
  Film,
  Folder,
  HardDrive,
  Image as ImageIcon,
  LayoutGrid,
  Library,
  Loader2,
  Pin,
  Plus,
  RefreshCw,
  Search,
  StickyNote,
  Trash2,
  Users,
  X,
} from "lucide-react";

import type {
  LocalAsset,
  LocalFolder,
  LocalNote,
  LocalStickyNote,
  LocalWorkbench,
} from "@/database/dexie";
import { deleteLocalAsset, getAllLocalAssets } from "@/database/assets";
import { useIsMounted } from "@/hooks/useIsMounted";
import { useOptionalSmritiSettings } from "@/settings/SettingsProvider";
import { useSyncStatus } from "@/components/SyncProvider";
import { SketchPageIcon } from "@/components/icons/SketchPageIcon";
import { getFileTypeMeta } from "@/components/workbench/fileTypeIcons";
import {
  downloadLocalAsset,
  formatBytes,
  formatRelativeTime,
  formatStorageBytes,
  resolveAssetOwner,
  stripHtml,
} from "@/lib/libraryHelpers";
import {
  getSketchbookSearchText,
  getSketchbookSummary,
  isSketchbookNote,
  isWorkbenchSketchbook,
} from "@/lib/sketchbookHelpers";
import {
  analyzeLocalWorkspaceStorage,
  type StorageReport,
} from "@/lib/storageAnalyser";

type LibraryTab =
  | "all"
  | "storage"
  | "shared"
  | "pages"
  | "sketchbooks"
  | "workbenches"
  | "files"
  | "collections"
  | "stickies";

type SortMode = "recent" | "name";

const TABS: Array<{ id: LibraryTab; label: string }> = [
  { id: "all", label: "All" },
  { id: "storage", label: "Storage" },
  { id: "shared", label: "Shared" },
  { id: "pages", label: "Pages" },
  { id: "sketchbooks", label: "Sketch Pages" },
  { id: "workbenches", label: "Workbenches" },
  { id: "files", label: "Files & Media" },
  { id: "collections", label: "Collections" },
  { id: "stickies", label: "Quick Notes" },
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
  open: boolean;
  asPage?: boolean;
  onClose: () => void;
  notes: LocalNote[];
  trashedNotes?: LocalNote[];
  folders: LocalFolder[];
  workbenches: LocalWorkbench[];
  stickyNotes: LocalStickyNote[];
  onOpenNote: (note: LocalNote) => void;
  onOpenWorkbenchById: (id: string) => void;
  onOpenCollection: (folderId: string) => void;
  onOpenHome: () => void;
  onOpenSearch: () => void;
  onOpenTrash?: () => void;
  onNewNote: () => void;
  onNewSketchbook?: () => void;
  onCreateWorkbench: () => void;
}

export default function LibraryView({
  open,
  asPage = false,
  onClose,
  notes,
  trashedNotes = [],
  folders,
  workbenches,
  stickyNotes,
  onOpenNote,
  onOpenWorkbenchById,
  onOpenCollection,
  onOpenHome,
  onOpenSearch,
  onOpenTrash,
  onNewNote,
  onNewSketchbook,
  onCreateWorkbench,
}: LibraryViewProps) {
  const mounted = useIsMounted();
  const showItemCounts =
    useOptionalSmritiSettings()?.settings.showItemCounts ?? false;
  const { user } = useSyncStatus();

  const [activeTab, setActiveTab] = useState<LibraryTab>("all");
  const [filterText, setFilterText] = useState("");
  const [sortMode, setSortMode] = useState<SortMode>("recent");
  const [assets, setAssets] = useState<LocalAsset[]>([]);
  const [assetsLoaded, setAssetsLoaded] = useState(false);

  const [cloudStorage, setCloudStorage] = useState<StorageReport | null>(null);
  const [cloudLoading, setCloudLoading] = useState(false);
  const [deviceEstimate, setDeviceEstimate] = useState<{
    usage?: number;
    quota?: number;
  } | null>(null);
  const [deletingAssetId, setDeletingAssetId] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  const refreshAssetsAndStorage = useCallback(
    async (signal?: { cancelled: boolean }) => {
      try {
        const list = await getAllLocalAssets();
        if (!signal?.cancelled) {
          setAssets(list);
          setAssetsLoaded(true);
        }
      } catch {
        if (!signal?.cancelled) setAssetsLoaded(true);
      }

      if (
        typeof navigator !== "undefined" &&
        navigator.storage &&
        typeof navigator.storage.estimate === "function"
      ) {
        try {
          const est = await navigator.storage.estimate();
          if (!signal?.cancelled) {
            setDeviceEstimate({
              usage: typeof est.usage === "number" ? est.usage : undefined,
              quota: typeof est.quota === "number" ? est.quota : undefined,
            });
          }
        } catch {
          // Ignore unsupported storage estimate errors.
        }
      }

      if (user?.id) {
        if (!signal?.cancelled) setCloudLoading(true);
        try {
          const res = await fetch("/api/account/storage", {
            credentials: "include",
          });
          if (res.ok && !signal?.cancelled) {
            const report = (await res.json()) as StorageReport;
            setCloudStorage(report);
          }
        } catch {
          // Fall back to local IndexedDB metrics when offline.
        } finally {
          if (!signal?.cancelled) setCloudLoading(false);
        }
      } else if (!signal?.cancelled) {
        setCloudStorage(null);
      }
    },
    [user?.id],
  );

  useEffect(() => {
    if (!open) return;
    const token = { cancelled: false };
    queueMicrotask(() => {
      if (!token.cancelled) {
        void refreshAssetsAndStorage(token);
      }
    });
    return () => {
      token.cancelled = true;
    };
  }, [open, notes, workbenches, trashedNotes, refreshAssetsAndStorage]);

  const localStorageReport = useMemo(
    () =>
      analyzeLocalWorkspaceStorage({
        notes,
        trashedNotes,
        folders,
        stickyNotes,
        assets,
      }),
    [notes, trashedNotes, folders, stickyNotes, assets],
  );

  const storageReport = cloudStorage ?? localStorageReport;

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
  const allNoteMap = useMemo(() => {
    const map = new Map<string, LocalNote>();
    for (const n of notes) map.set(n.id, n);
    for (const t of trashedNotes) map.set(t.id, t);
    return map;
  }, [notes, trashedNotes]);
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
      const title = (note.title || "Untitled Sketch Page").toLowerCase();
      const body = getSketchbookSearchText(note).toLowerCase();
      return title.includes(q) || body.includes(q);
    });
    return [...items].sort((a, b) =>
      sortMode === "name"
        ? (a.title || "Untitled Sketch Page").localeCompare(
            b.title || "Untitled Sketch Page",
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

  const filteredSharedNotes = useMemo(() => {
    const items = activeNotes.filter((note) => {
      const isShared = Boolean(
        note.isSharedOrPublic ||
          note.isPublic ||
          (note.sharedRole && note.sharedRole !== "OWNER"),
      );
      if (!isShared) return false;
      if (!q) return true;
      const title = (note.title || "Untitled").toLowerCase();
      const body = isSketchbookNote(note)
        ? getSketchbookSearchText(note).toLowerCase()
        : stripHtml(note.content).toLowerCase();
      return title.includes(q) || body.includes(q);
    });
    return [...items].sort((a, b) =>
      sortMode === "name"
        ? (a.title || "Untitled").localeCompare(b.title || "Untitled")
        : (b.updatedAt ?? b.createdAt).localeCompare(a.updatedAt ?? a.createdAt),
    );
  }, [activeNotes, q, sortMode]);

  const filteredSharedFolders = useMemo(() => {
    const items = activeFolders.filter((folder) => {
      const isShared = Boolean(
        folder.isPublic ||
          folder.isPrivate === false ||
          (folder.sharedRole && folder.sharedRole !== "OWNER"),
      );
      if (!isShared) return false;
      return !q ? true : folder.name.toLowerCase().includes(q);
    });
    return [...items].sort((a, b) =>
      sortMode === "name"
        ? a.name.localeCompare(b.name)
        : (b.updatedAt ?? b.createdAt).localeCompare(a.updatedAt ?? a.createdAt),
    );
  }, [activeFolders, q, sortMode]);

  const showSection = (tab: Exclude<LibraryTab, "all" | "storage">) =>
    activeTab === "all" || activeTab === tab;

  const handleDeleteAssetFromAnalyser = async (assetId: string) => {
    setDeletingAssetId(assetId);
    try {
      await deleteLocalAsset(assetId);
      setAssets((prev) => prev.filter((a) => a.id !== assetId));
      await refreshAssetsAndStorage();
    } finally {
      setDeletingAssetId(null);
    }
  };

  const handleOpenDocumentById = (id: string) => {
    const note = allNoteMap.get(id);
    if (!note) return;
    if (note.isTrashed && onOpenTrash) {
      onClose();
      onOpenTrash();
      return;
    }
    onClose();
    if (isWorkbenchSketchbook(note)) {
      onOpenWorkbenchById(note.id);
    } else {
      onOpenNote(note);
    }
  };

  if (!mounted || !open) return null;

  const isEmpty =
    activeTab !== "storage" &&
    ((activeTab === "all" &&
      filteredPages.length === 0 &&
      filteredSketchbooks.length === 0 &&
      filteredWorkbenches.length === 0 &&
      filteredAssets.length === 0 &&
      filteredCollections.length === 0 &&
      filteredStickies.length === 0) ||
      (activeTab === "pages" && filteredPages.length === 0) ||
      (activeTab === "shared" &&
        filteredSharedNotes.length === 0 &&
        filteredSharedFolders.length === 0) ||
      (activeTab === "sketchbooks" && filteredSketchbooks.length === 0) ||
      (activeTab === "workbenches" && filteredWorkbenches.length === 0) ||
      (activeTab === "files" && filteredAssets.length === 0) ||
      (activeTab === "collections" && filteredCollections.length === 0) ||
      (activeTab === "stickies" && filteredStickies.length === 0));

  const bytes = storageReport.bytes;
  const totalBytesSafe = Math.max(1, bytes.totalAccountBytes);
  const textAndMetaBytes =
    bytes.pagesTextBytes + bytes.foldersBytes + bytes.stickiesBytes;
  const canvasJsonBytes = bytes.sketchDataBytes + bytes.workbenchDataBytes;

  const storageSegments = [
    {
      id: "images",
      label: "Images",
      bytes: bytes.imagesBytes,
      color: "bg-sky-500",
      dotColor: "#0ea5e9",
      icon: ImageIcon,
    },
    {
      id: "media",
      label: "Video & Audio",
      bytes: bytes.videoAudioBytes,
      color: "bg-violet-500",
      dotColor: "#8b5cf6",
      icon: Film,
    },
    {
      id: "files",
      label: "Files & PDFs",
      bytes: bytes.filesBytes,
      color: "bg-emerald-500",
      dotColor: "#10b981",
      icon: Download,
    },
    {
      id: "canvas",
      label: "Sketch & Boards Data",
      bytes: canvasJsonBytes,
      color: "bg-amber-500",
      dotColor: "#f59e0b",
      icon: SketchPageIcon,
    },
    {
      id: "pages",
      label: "Pages & Stickies",
      bytes: textAndMetaBytes,
      color: "bg-indigo-500",
      dotColor: "#6366f1",
      icon: FileText,
    },
    {
      id: "trash",
      label: "Reclaimable Trash",
      bytes: bytes.totalTrashBytes,
      color: "bg-rose-500",
      dotColor: "#f43f5e",
      icon: Trash2,
    },
  ];

  const quotaPct =
    deviceEstimate?.usage && deviceEstimate?.quota
      ? Math.min(100, (deviceEstimate.usage / deviceEstimate.quota) * 100)
      : null;

  const content = (
    <section
      className={
        asPage
          ? "flex h-full min-h-0 w-full flex-col overflow-hidden bg-[var(--background)] text-[var(--foreground)]"
          : "ds-modal flex h-[90dvh] w-full max-w-5xl flex-col overflow-hidden rounded-t-3xl border border-[var(--border)] bg-[var(--background)] text-[var(--foreground)] shadow-2xl sm:h-[86vh] sm:rounded-3xl"
      }
    >
        {/* Dialog Header */}
        <header className="shrink-0 border-b border-[var(--border)] bg-[var(--surface)]/95 px-3.5 py-3 sm:px-7 sm:py-5">
          <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex min-w-0 items-center justify-between gap-3">
              <div className="flex min-w-0 items-center gap-2">
                {asPage && (
                  <button
                    type="button"
                    onClick={onClose}
                    aria-label="Back to Home"
                    title="Back to Home"
                    data-testid="library-back-home-btn"
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[var(--muted)] transition-colors hover:bg-[var(--hover)] hover:text-[var(--foreground)] active:bg-[var(--active)]"
                  >
                    <ArrowLeft className="h-4 w-4" />
                  </button>
                )}
              <div className="min-w-0">
                <div className="ds-eyebrow hidden items-center gap-2 sm:flex">
                  <Library className="h-3.5 w-3.5" />
                  <span>Workspace Assets &amp; Storage</span>
                </div>
                <div className="mt-0.5 flex items-center gap-2.5 sm:mt-1">
                  <h1 className="ds-display text-xl sm:text-2xl">Library</h1>
                  <button
                    type="button"
                    data-testid="library-storage-pill"
                    onClick={() => setActiveTab("storage")}
                    title="Open Account Storage Analyser"
                    className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition-colors ${
                      activeTab === "storage"
                        ? "border-[var(--accent)] bg-[var(--accent)]/12 text-[var(--accent)]"
                        : "border-[var(--border)] bg-[var(--surface-subtle)] text-[var(--muted)] hover:border-[var(--accent)]/60 hover:text-[var(--foreground)]"
                    }`}
                  >
                    <HardDrive className="h-3 w-3" />
                    <span className="tabular-nums">
                      {formatStorageBytes(bytes.totalAccountBytes)}
                    </span>
                  </button>
                </div>
              </div>
              </div>

              {!asPage && (
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close library"
                  data-testid="library-dialog-close-btn"
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-[var(--muted)] transition-colors hover:bg-[var(--hover)] hover:text-[var(--foreground)] sm:hidden"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenSearch();
                }}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--background)] px-2.5 py-1.5 text-xs font-medium text-[var(--muted)] transition-colors hover:bg-[var(--hover)] hover:text-[var(--foreground)]"
              >
                <Search className="h-3.5 w-3.5" />
                <span>Search</span>
                <kbd className="ds-kbd hidden md:inline-flex">Ctrl+K</kbd>
              </button>

              <button
                type="button"
                onClick={() => {
                  onClose();
                  onCreateWorkbench();
                }}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--background)] px-2.5 py-1.5 text-xs font-medium text-[var(--foreground)] transition-colors hover:bg-[var(--hover)]"
              >
                <LayoutGrid className="h-3.5 w-3.5 text-[var(--muted)]" />
                <span className="hidden sm:inline">New Workbench</span>
                <span className="sm:hidden">Board</span>
              </button>

              {onNewSketchbook && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onNewSketchbook();
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--background)] px-2.5 py-1.5 text-xs font-medium text-[var(--foreground)] transition-colors hover:border-[var(--accent)]/60 hover:bg-[var(--hover)]"
                >
                  <SketchPageIcon size={14} className="text-[var(--accent)]" />
                  <span className="hidden sm:inline">New Sketch Page</span>
                  <span className="sm:hidden">Sketch</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  onClose();
                  onNewNote();
                }}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent)] px-3 py-1.5 text-xs font-medium text-[var(--accent-foreground)] transition-opacity hover:opacity-90"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>New Page</span>
              </button>

              {!asPage && (
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close library"
                  data-testid="library-dialog-close-btn"
                  className="hidden h-8 w-8 items-center justify-center rounded-xl text-[var(--muted)] transition-colors hover:bg-[var(--hover)] hover:text-[var(--foreground)] sm:flex"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>
          </div>

          {/* Category Tabs + Filter/Sort */}
          <div className="mt-2.5 flex flex-col gap-2 sm:mt-4 sm:gap-3 md:flex-row md:items-center md:justify-between">
            <div
              role="tablist"
              aria-label="Library categories"
              className="flex flex-nowrap items-center gap-1.5 overflow-x-auto no-scrollbar sm:flex-wrap sm:overflow-visible"
            >
              {TABS.map((tab) => {
                const selected = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    data-testid={`library-tab-${tab.id}`}
                    aria-selected={selected}
                    onClick={() => setActiveTab(tab.id)}
                    className={`inline-flex shrink-0 items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-medium transition-colors sm:px-3 ${
                      selected
                        ? "bg-[var(--accent)] text-[var(--accent-foreground)]"
                        : "border border-[var(--border)] bg-[var(--background)] text-[var(--muted)] hover:bg-[var(--hover)] hover:text-[var(--foreground)]"
                    }`}
                  >
                    {tab.id === "storage" && <HardDrive className="h-3 w-3" />}
                    {tab.id === "shared" && <Users className="h-3 w-3" />}
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </div>

            {activeTab !== "storage" && (
              <div className="flex items-center gap-2">
                <div className="relative flex-1 md:w-52">
                  <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--muted)]" />
                  <input
                    type="text"
                    value={filterText}
                    onChange={(e) => setFilterText(e.target.value)}
                    placeholder="Filter library..."
                    aria-label="Filter library"
                    className="w-full rounded-xl border border-[var(--border)] bg-[var(--background)] py-1.5 pl-8 pr-3 text-xs text-[var(--foreground)] placeholder:text-[var(--muted)] focus:border-[var(--accent)] focus:outline-none"
                  />
                </div>

                <button
                  type="button"
                  onClick={() =>
                    setSortMode((prev) => (prev === "recent" ? "name" : "recent"))
                  }
                  title={
                    sortMode === "recent" ? "Sorted by recent" : "Sorted by name"
                  }
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--background)] px-3 py-1.5 text-xs font-medium text-[var(--muted)] transition-colors hover:bg-[var(--hover)] hover:text-[var(--foreground)]"
                >
                  <ArrowDownUp className="h-3.5 w-3.5" />
                  <span>{sortMode === "recent" ? "Recent" : "Name"}</span>
                </button>
              </div>
            )}
          </div>
        </header>

        {/* Scrollable Dialog Body */}
        <div className="smriti-scroll min-h-0 flex-1 overflow-y-auto px-5 py-5 sm:px-7 sm:py-6">
          {activeTab === "storage" ? (
            <div
              data-testid="library-storage-analyser"
              className="space-y-6"
            >
              {/* Account Storage Hero & Visual Breakdown Bar */}
              <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5">
                <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                  <div>
                    <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[var(--muted)]">
                      {user ? (
                        <>
                          <Cloud className="h-3.5 w-3.5 text-[var(--accent)]" />
                          <span>
                            Account Storage ({user.name || user.email})
                          </span>
                        </>
                      ) : (
                        <>
                          <Database className="h-3.5 w-3.5 text-[var(--accent)]" />
                          <span>Local Workspace Storage</span>
                        </>
                      )}
                    </div>
                    <div className="mt-1.5 flex items-baseline gap-2.5">
                      <span
                        data-testid="storage-total-bytes"
                        className="text-2xl font-bold tabular-nums sm:text-3xl"
                      >
                        {formatStorageBytes(bytes.totalAccountBytes)}
                      </span>
                      <span className="text-xs text-[var(--muted)]">
                        across{" "}
                        {storageReport.counts.pages +
                          storageReport.counts.sketchPages +
                          storageReport.counts.workbenches}{" "}
                        documents &{" "}
                        {storageReport.counts.activeAssets +
                          storageReport.counts.trashedAssets}{" "}
                        uploaded files
                      </span>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => void refreshAssetsAndStorage()}
                    disabled={cloudLoading}
                    className="inline-flex items-center gap-1.5 self-start rounded-xl border border-[var(--border)] bg-[var(--background)] px-3 py-1.5 text-xs font-medium text-[var(--foreground)] hover:bg-[var(--hover)] disabled:opacity-60"
                  >
                    {cloudLoading ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <RefreshCw className="h-3.5 w-3.5" />
                    )}
                    <span>Refresh</span>
                  </button>
                </div>

                {/* Segmented Stacked Progress Bar */}
                <div className="mt-4 flex h-3.5 w-full overflow-hidden rounded-full bg-[var(--surface-subtle)] ring-1 ring-[var(--border-subtle)]">
                  {bytes.totalAccountBytes === 0 ? (
                    <div className="h-full w-full bg-[var(--surface-subtle)]" />
                  ) : (
                    storageSegments.map((seg) => {
                      if (seg.bytes <= 0) return null;
                      const pct = Math.max(
                        1.5,
                        (seg.bytes / totalBytesSafe) * 100,
                      );
                      return (
                        <div
                          key={seg.id}
                          style={{ width: `${pct}%` }}
                          title={`${seg.label}: ${formatStorageBytes(seg.bytes)}`}
                          className={`h-full transition-all ${seg.color}`}
                        />
                      );
                    })
                  )}
                </div>

                {/* Category Legend Grid */}
                <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6">
                  {storageSegments.map((seg) => {
                    const pct =
                      bytes.totalAccountBytes > 0
                        ? Math.round((seg.bytes / bytes.totalAccountBytes) * 100)
                        : 0;
                    return (
                      <div
                        key={seg.id}
                        className="rounded-xl border border-[var(--border-subtle)] bg-[var(--background)] p-2.5"
                      >
                        <div className="flex items-center gap-1.5 text-[11px] font-medium text-[var(--muted)]">
                          <span
                            className="h-2 w-2 shrink-0 rounded-full"
                            style={{ backgroundColor: seg.dotColor }}
                          />
                          <span className="truncate">{seg.label}</span>
                        </div>
                        <div className="mt-1 flex items-baseline justify-between gap-1">
                          <span className="text-sm font-semibold tabular-nums">
                            {formatStorageBytes(seg.bytes)}
                          </span>
                          <span className="text-[10px] tabular-nums text-[var(--muted)]">
                            {pct}%
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Infrastructure & Quota Cards */}
              <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4">
                  <div className="flex items-center gap-2 text-xs font-semibold text-[var(--muted)]">
                    <Cloud className="h-4 w-4 text-[var(--accent)]" />
                    <span>Cloud Backend Allocation</span>
                  </div>
                  {user ? (
                    <div className="mt-2.5 space-y-1.5 text-xs">
                      <div className="flex justify-between">
                        <span className="text-[var(--muted)]">
                          Neon Postgres Text & Canvas
                        </span>
                        <span className="font-medium tabular-nums">
                          {formatStorageBytes(
                            textAndMetaBytes + canvasJsonBytes + bytes.trashedNotesBytes,
                          )}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-[var(--muted)]">
                          Neon Asset Blobs
                        </span>
                        <span className="font-medium tabular-nums">
                          {formatStorageBytes(bytes.neonDbAssetsBytes)}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-[var(--muted)]">
                          Cloudflare R2 Bucket
                        </span>
                        <span className="font-medium tabular-nums">
                          {storageReport.r2Configured
                            ? formatStorageBytes(bytes.r2AssetsBytes)
                            : "Not configured"}
                        </span>
                      </div>
                    </div>
                  ) : (
                    <p className="mt-2 text-xs leading-relaxed text-[var(--muted)]">
                      Working offline in local browser mode. Sign in to sync notes and inspect cloud Neon/R2 usage.
                    </p>
                  )}
                </div>

                <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4">
                  <div className="flex items-center gap-2 text-xs font-semibold text-[var(--muted)]">
                    <HardDrive className="h-4 w-4 text-[var(--accent)]" />
                    <span>Browser IndexedDB Cache</span>
                  </div>
                  <div className="mt-2 space-y-1.5 text-xs">
                    <div className="flex justify-between">
                      <span className="text-[var(--muted)]">
                        Smriti Local Data
                      </span>
                      <span className="font-medium tabular-nums">
                        {formatStorageBytes(localStorageReport.bytes.totalAccountBytes)}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[var(--muted)]">
                        Origin Browser Usage
                      </span>
                      <span className="font-medium tabular-nums">
                        {deviceEstimate?.usage !== undefined
                          ? formatStorageBytes(deviceEstimate.usage)
                          : "—"}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[var(--muted)]">
                        Browser Storage Quota
                      </span>
                      <span className="font-medium tabular-nums">
                        {deviceEstimate?.quota !== undefined
                          ? `${formatStorageBytes(deviceEstimate.quota)}${
                              quotaPct !== null ? ` (${quotaPct.toFixed(1)}%)` : ""
                            }`
                          : "—"}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="flex flex-col justify-between rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4">
                  <div>
                    <div className="flex items-center gap-2 text-xs font-semibold text-[var(--muted)]">
                      <Trash2 className="h-4 w-4 text-rose-500" />
                      <span>Reclaimable Trash Space</span>
                    </div>
                    <div className="mt-2 text-lg font-semibold tabular-nums">
                      {formatStorageBytes(bytes.totalTrashBytes)}
                    </div>
                    <p className="mt-0.5 text-xs text-[var(--muted)]">
                      {storageReport.counts.trashedNotes} trashed notes ·{" "}
                      {storageReport.counts.trashedAssets} trashed attachments
                    </p>
                  </div>
                  {onOpenTrash && (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenTrash();
                      }}
                      className="mt-3 inline-flex w-fit items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--background)] px-2.5 py-1 text-xs font-medium hover:bg-[var(--hover)]"
                    >
                      <Trash2 className="h-3.5 w-3.5 text-rose-500" />
                      <span>Manage Trash</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Heavy Items Breakdown (Largest Uploaded Files + Heaviest Documents) */}
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4">
                  <div className="mb-3 flex items-center justify-between">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--muted)]">
                      Largest Uploaded Files
                    </h3>
                    <span className="text-[11px] text-[var(--muted)]">
                      {storageReport.largestAssets.length} shown
                    </span>
                  </div>

                  {storageReport.largestAssets.length === 0 ? (
                    <p className="py-6 text-center text-xs text-[var(--muted)]">
                      No uploaded images, videos, audio, or PDFs yet.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {storageReport.largestAssets.map((item) => {
                        const meta = getFileTypeMeta(item.mime, item.name);
                        const Icon = meta.icon;
                        const localMatch = assets.find((a) => a.id === item.id);
                        return (
                          <div
                            key={item.id}
                            className="flex items-center justify-between gap-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--background)] px-3 py-2"
                          >
                            <div className="flex min-w-0 items-center gap-2.5">
                              <Icon
                                className={`h-4 w-4 shrink-0 ${meta.colorClass}`}
                              />
                              <div className="min-w-0">
                                <p className="truncate text-xs font-medium">
                                  {item.name}
                                </p>
                                <p className="truncate text-[10px] text-[var(--muted)]">
                                  {item.ownerTitle} · {item.storageProvider.toUpperCase()}
                                  {item.isTrashed ? " · In Trash" : ""}
                                </p>
                              </div>
                            </div>
                            <div className="flex shrink-0 items-center gap-1.5">
                              <span className="text-xs font-semibold tabular-nums">
                                {formatStorageBytes(item.size)}
                              </span>
                              {localMatch && (
                                <button
                                  type="button"
                                  disabled={deletingAssetId === item.id}
                                  onClick={() =>
                                    void handleDeleteAssetFromAnalyser(item.id)
                                  }
                                  title="Delete uploaded file"
                                  aria-label={`Delete ${item.name}`}
                                  className="rounded-lg p-1 text-[var(--muted)] hover:bg-red-500/10 hover:text-red-500 disabled:opacity-40"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4">
                  <div className="mb-3 flex items-center justify-between">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--muted)]">
                      Heaviest Pages & Canvases
                    </h3>
                    <span className="text-[11px] text-[var(--muted)]">
                      {storageReport.largestDocuments.length} shown
                    </span>
                  </div>

                  {storageReport.largestDocuments.length === 0 ? (
                    <p className="py-6 text-center text-xs text-[var(--muted)]">
                      No pages, sketch pages, or workbenches yet.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {storageReport.largestDocuments.map((doc) => (
                        <button
                          key={doc.id}
                          type="button"
                          onClick={() => handleOpenDocumentById(doc.id)}
                          className="flex w-full items-center justify-between gap-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--background)] px-3 py-2 text-left transition-colors hover:border-[var(--accent)]/50 hover:bg-[var(--hover)]"
                        >
                          <div className="flex min-w-0 items-center gap-2.5">
                            {doc.kind === "workbench" ? (
                              <LayoutGrid className="h-4 w-4 shrink-0 text-[var(--accent)]" />
                            ) : doc.kind === "sketch" ? (
                              <SketchPageIcon
                                size={15}
                                className="shrink-0 text-[var(--accent)]"
                              />
                            ) : (
                              <FileText className="h-4 w-4 shrink-0 text-[var(--muted)]" />
                            )}
                            <div className="min-w-0">
                              <p className="truncate text-xs font-medium">
                                {doc.title}
                              </p>
                              <p className="text-[10px] capitalize text-[var(--muted)]">
                                {doc.kind}
                                {doc.isTrashed ? " · In Trash" : ""}
                              </p>
                            </div>
                          </div>
                          <span className="shrink-0 text-xs font-semibold tabular-nums">
                            {formatStorageBytes(doc.bytes)}
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          ) : isEmpty ? (
            <div className="rounded-2xl border border-dashed border-[var(--border)] bg-[var(--surface)]/50 px-6 py-14 text-center">
              <p className="text-sm font-medium text-[var(--foreground)]">
                {q
                  ? "No matching items"
                  : activeTab === "files" && !assetsLoaded
                    ? "Loading files..."
                    : "No items yet"}
              </p>
                <p className="mt-1 text-xs text-[var(--muted)]">
                {q
                  ? "Clear the filter or press Ctrl+K to search everything."
                  : activeTab === "shared"
                    ? "Pages or folders shared with collaborators or published publicly will appear here."
                    : "Create a page, sketch page, or workbench to populate your library."}
              </p>
            </div>
          ) : (
            <div className="space-y-8">
              {/* Compact Storage Overview Strip on All Tab */}
              {activeTab === "all" && !q && (
                <button
                  type="button"
                  onClick={() => setActiveTab("storage")}
                  className="flex w-full flex-col gap-2 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 text-left transition-colors hover:border-[var(--accent)]/50"
                >
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="flex items-center gap-2 font-semibold text-[var(--foreground)]">
                      <HardDrive className="h-4 w-4 text-[var(--accent)]" />
                      Account Storage Analyser
                    </span>
                    <span className="tabular-nums text-[var(--muted)]">
                      {formatStorageBytes(bytes.totalAccountBytes)} used · View breakdown →
                    </span>
                  </div>
                  <div className="flex h-2 w-full overflow-hidden rounded-full bg-[var(--surface-subtle)]">
                    {storageSegments.map((seg) => {
                      if (seg.bytes <= 0) return null;
                      const pct = Math.max(
                        1.5,
                        (seg.bytes / totalBytesSafe) * 100,
                      );
                      return (
                        <div
                          key={seg.id}
                          style={{ width: `${pct}%` }}
                          className={seg.color}
                        />
                      );
                    })}
                  </div>
                </button>
              )}

              {/* Shared Documents & Folders */}
              {showSection("shared") &&
                (filteredSharedNotes.length > 0 ||
                  filteredSharedFolders.length > 0) && (
                  <section data-testid="library-shared-section">
                    <div className="mb-3 flex items-center gap-2">
                      <Users className="h-4 w-4 text-[var(--accent)]" />
                      <h2 className="ds-eyebrow">Shared &amp; Collaborative</h2>
                    </div>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                      {filteredSharedFolders.map((folder) => (
                        <button
                          key={`shared-folder-${folder.id}`}
                          type="button"
                          onClick={() => {
                            onClose();
                            onOpenCollection(folder.id);
                          }}
                          className="ds-card flex items-center justify-between gap-2 p-4 text-left transition-colors"
                        >
                          <div className="flex min-w-0 items-center gap-2.5">
                            <Folder className="h-4 w-4 shrink-0 text-[var(--accent)]" />
                            <div className="min-w-0">
                              <p className="truncate text-sm font-semibold">
                                {folder.name}
                              </p>
                              <p className="text-[11px] text-[var(--muted)]">
                                {folder.isPublic ? "Public collection" : "Shared collection"}
                              </p>
                            </div>
                          </div>
                          <span className="shrink-0 rounded-full bg-[var(--surface-subtle)] px-2 py-0.5 text-[10px] font-medium text-[var(--muted)]">
                            {folder.sharedRole ?? "SHARED"}
                          </span>
                        </button>
                      ))}

                      {filteredSharedNotes.map((note) => (
                        <button
                          key={`shared-note-${note.id}`}
                          type="button"
                          onClick={() => {
                            onClose();
                            if (isWorkbenchSketchbook(note)) {
                              onOpenWorkbenchById(note.id);
                            } else {
                              onOpenNote(note);
                            }
                          }}
                          className="ds-card group flex flex-col justify-between p-4 text-left transition-colors"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex min-w-0 items-center gap-2">
                              {isWorkbenchSketchbook(note) ? (
                                <LayoutGrid className="h-4 w-4 shrink-0 text-[var(--accent)]" />
                              ) : isSketchbookNote(note) ? (
                                <SketchPageIcon
                                  size={15}
                                  className="shrink-0 text-[var(--accent)]"
                                />
                              ) : (
                                <FileText className="h-4 w-4 shrink-0 text-[var(--muted)]" />
                              )}
                              <h3 className="truncate text-sm font-semibold">
                                {note.title || "Untitled"}
                              </h3>
                            </div>
                            <span className="shrink-0 rounded-full bg-[var(--accent)]/12 px-2 py-0.5 text-[10px] font-medium text-[var(--accent)]">
                              {note.isPublic
                                ? "Public"
                                : note.sharedRole && note.sharedRole !== "OWNER"
                                  ? note.sharedRole
                                  : "Shared"}
                            </span>
                          </div>
                          <div className="mt-3 flex items-center justify-between text-[11px] text-[var(--muted)]">
                            <span className="truncate">
                              {note.ownerName
                                ? `By ${note.ownerName}`
                                : "Workspace shared"}
                            </span>
                            <span>
                              {formatRelativeTime(note.updatedAt ?? note.createdAt)}
                            </span>
                          </div>
                        </button>
                      ))}
                    </div>
                  </section>
                )}

              {/* Workbenches */}
              {showSection("workbenches") && filteredWorkbenches.length > 0 && (
                <section>
                  <div className="mb-3 flex items-center gap-2">
                    <LayoutGrid className="h-4 w-4 text-[var(--muted)]" />
                    <h2 className="ds-eyebrow">Workbenches</h2>
                  </div>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    {filteredWorkbenches.map((wb) => (
                      <button
                        key={wb.id}
                        type="button"
                        onClick={() => {
                          onClose();
                          onOpenWorkbenchById(wb.id);
                        }}
                        className="ds-card group flex flex-col justify-between p-4 text-left transition-colors"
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
                          {showItemCounts ? (
                            <span>
                              {wb.cards.length}{" "}
                              {wb.cards.length === 1 ? "item" : "items"}
                              {wb.strokes.length > 0
                                ? ` · ${wb.strokes.length} sketches`
                                : ""}
                            </span>
                          ) : (
                            <span>Workbench</span>
                          )}
                          <span>
                            {formatRelativeTime(wb.updatedAt ?? wb.createdAt)}
                          </span>
                        </div>
                      </button>
                    ))}
                  </div>
                </section>
              )}

              {/* Sketch Pages */}
              {showSection("sketchbooks") && filteredSketchbooks.length > 0 && (
                <section>
                  <div className="mb-3 flex items-center gap-2">
                    <SketchPageIcon
                      size={16}
                      className="text-[var(--accent)]"
                    />
                    <h2 className="text-xs font-semibold uppercase tracking-[0.1em] text-[var(--muted)]">
                      Sketch Pages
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
                          onClick={() => {
                            onClose();
                            onOpenNote(note);
                          }}
                          className="ds-card group flex flex-col justify-between p-4 text-left transition-colors"
                        >
                          <div>
                            <div className="flex items-center justify-between gap-2">
                              <span className="truncate text-sm font-semibold">
                                {note.title?.trim() || "Untitled Sketch Page"}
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
                              {folder ? folder.name : "Sketch Pages"}
                            </span>
                            <span className="shrink-0">
                              {formatRelativeTime(
                                note.updatedAt ?? note.createdAt,
                              )}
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
                          onClick={() => {
                            onClose();
                            onOpenNote(note);
                          }}
                          className="ds-card group flex flex-col justify-between p-4 text-left transition-colors"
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
                              {formatRelativeTime(
                                note.updatedAt ?? note.createdAt,
                              )}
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
                      const owner = resolveAssetOwner(
                        asset,
                        noteMap,
                        workbenchMap,
                      );
                      const sizeLabel = formatBytes(
                        asset.size ?? asset.blob.size,
                      );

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
                                onClick={() => {
                                  onClose();
                                  onOpenWorkbenchById(owner.workbench.id);
                                }}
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
                                onClick={() => {
                                  onClose();
                                  onOpenNote(owner.note);
                                }}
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
                          onClick={() => {
                            onClose();
                            onOpenCollection(folder.id);
                          }}
                          className="group flex items-center justify-between gap-3 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 text-left transition-all hover:border-[var(--accent)]/60 hover:bg-[var(--hover)]"
                        >
                          <div className="flex min-w-0 items-center gap-2.5">
                            <Folder className="h-4 w-4 shrink-0 text-[var(--accent)]" />
                            <span className="truncate text-sm font-semibold">
                              {folder.name}
                            </span>
                          </div>
                          {showItemCounts && (
                            <span className="shrink-0 text-xs text-[var(--muted)]">
                              {count} {count === 1 ? "page" : "pages"}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </section>
              )}

              {/* Quick Notes */}
              {showSection("stickies") && filteredStickies.length > 0 && (
                <section>
                  <div className="mb-3 flex items-center gap-2">
                    <StickyNote className="h-4 w-4 text-[var(--muted)]" />
                    <h2 className="text-xs font-semibold uppercase tracking-[0.1em] text-[var(--muted)]">
                      Quick Notes
                    </h2>
                  </div>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    {filteredStickies.map((sticky) => (
                      <button
                        key={sticky.id}
                        type="button"
                        onClick={() => {
                          onClose();
                          onOpenHome();
                        }}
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
                            {sticky.content.trim() || "Empty quick note"}
                          </p>
                        </div>
                        <div className="mt-3 flex items-center justify-between text-[11px] text-[var(--muted)]">
                          <span>
                            {sticky.isPinned ? "Pinned" : "Home quick note"}
                          </span>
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
      </section>
  );

  if (asPage) {
    return (
      <div
        data-testid="library-page"
        className="flex h-full min-h-0 flex-1 flex-col overflow-hidden bg-[var(--background)]"
      >
        {content}
      </div>
    );
  }

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Library"
      data-testid="library-dialog"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      className="fixed inset-0 z-[10050] flex items-end justify-center bg-black/55 p-0 backdrop-blur-xs sm:items-center sm:p-5"
    >
      {content}
    </div>,
    document.body,
  );
}
