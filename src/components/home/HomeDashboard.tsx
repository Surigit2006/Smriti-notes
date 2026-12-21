"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  ChevronDown,
  ChevronRight,
  Clock,
  Cloud,
  CloudOff,
  FilePlus2,
  FileText,
  Folder,
  FolderOpen,
  FolderPlus,
  Globe,
  LayoutGrid,
  Library,
  List,
  Loader2,
  Lock,
  Menu,
  Mic,
  Pencil,
  Pin,
  Plus,
  RefreshCw,
  Search,
  Settings,
  Square,
  StickyNote,
  Trash2,
  Users,
  X,
} from "lucide-react";

import type {
  LocalFolder,
  LocalNote,
  LocalStickyNote,
  LocalWorkspace,
  StickyColor,
} from "@/database/dexie";
import { isSketchbookNote, isWorkbenchSketchbook } from "@/lib/sketchbookHelpers";
import { useOptionalSmritiSettings } from "@/settings/SettingsProvider";
import { useSyncStatus } from "@/components/SyncProvider";
import { SketchPageIcon } from "@/components/icons/SketchPageIcon";
import { WorkspaceAccountPanel } from "@/components/layout/WorkspaceAccountPanel";

interface HomeDashboardProps {
  workspaceName?: string | null;
  workspaces?: LocalWorkspace[];
  activeWorkspace?: LocalWorkspace | null;
  onSelectWorkspace?: (workspaceId: string) => void;
  onCreateWorkspace?: (name: string) => Promise<void>;
  onRenameWorkspace?: (workspaceId: string, name: string) => Promise<void>;
  onDeleteWorkspace?: (workspaceId: string) => Promise<void>;
  notes: LocalNote[];
  folders: LocalFolder[];
  stickyNotes: LocalStickyNote[];
  onOpenNote: (note: LocalNote) => void;
  onNewNote: () => void;
  onNewNoteInFolder?: (folderId: string) => void;
  onNewSketchbook?: () => void;
  onNewSketchbookEngine?: (engine: "draw" | "design") => void;
  onCreateVoiceNote?: (title: string, contentHtml: string) => void | Promise<void>;
  onOpenWorkbench?: () => void;
  onOpenLibrary?: () => void;
  onOpenTrash?: () => void;
  onOpenSearch?: () => void;
  onTogglePin?: (note: LocalNote) => void;
  onTrashNote?: (note: LocalNote) => void;
  onCreateFolder?: (name: string) => Promise<void>;
  onRenameFolder?: (id: string, name: string) => Promise<void>;
  onTrashFolder?: (id: string) => Promise<void>;
  onCreateSticky: (color?: StickyColor) => void;
  onUpdateSticky: (
    id: string,
    changes: Partial<Pick<LocalStickyNote, "content" | "color" | "isPinned">>,
  ) => void;
  onDeleteSticky: (id: string) => void;
  onConvertStickyToPage: (sticky: LocalStickyNote) => void;
}

type HubTab = "recent" | "collections" | "stickies" | "shared";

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
    bg: "color-mix(in srgb, #f59e0b 19%, var(--surface))",
    border: "color-mix(in srgb, #f59e0b 42%, var(--border))",
    accent: "#f59e0b",
  },
  {
    id: "sage",
    label: "Sage",
    swatch: "#10b981",
    bg: "color-mix(in srgb, #10b981 18%, var(--surface))",
    border: "color-mix(in srgb, #10b981 40%, var(--border))",
    accent: "#10b981",
  },
  {
    id: "sky",
    label: "Sky",
    swatch: "#0ea5e9",
    bg: "color-mix(in srgb, #0ea5e9 18%, var(--surface))",
    border: "color-mix(in srgb, #0ea5e9 40%, var(--border))",
    accent: "#0ea5e9",
  },
  {
    id: "rose",
    label: "Rose",
    swatch: "#f43f5e",
    bg: "color-mix(in srgb, #f43f5e 18%, var(--surface))",
    border: "color-mix(in srgb, #f43f5e 40%, var(--border))",
    accent: "#f43f5e",
  },
  {
    id: "lavender",
    label: "Lavender",
    swatch: "#8b5cf6",
    bg: "color-mix(in srgb, #8b5cf6 18%, var(--surface))",
    border: "color-mix(in srgb, #8b5cf6 40%, var(--border))",
    accent: "#8b5cf6",
  },
  {
    id: "sand",
    label: "Sand",
    swatch: "#a8a29e",
    bg: "color-mix(in srgb, #a8a29e 19%, var(--surface))",
    border: "color-mix(in srgb, #a8a29e 42%, var(--border))",
    accent: "#a8a29e",
  },
];

function getStickyTheme(color: StickyColor) {
  return STICKY_COLORS.find((c) => c.id === color) ?? STICKY_COLORS[0];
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

function PageTypeIcon({
  page,
  className = "h-4 w-4 shrink-0",
}: {
  page: LocalNote;
  className?: string;
}) {
  if (isWorkbenchSketchbook(page)) {
    return <LayoutGrid className={`${className} text-[var(--accent)]`} />;
  }
  if (isSketchbookNote(page)) {
    return <SketchPageIcon size={16} className="shrink-0 text-[var(--accent)]" />;
  }
  return <FileText className={`${className} text-[var(--muted)]`} />;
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
  const [prevStickyId, setPrevStickyId] = useState(sticky.id);
  const [isFocused, setIsFocused] = useState(false);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingContentRef = useRef<string | null>(null);
  const onUpdateRef = useRef(onUpdate);
  const stickyIdRef = useRef(sticky.id);

  useEffect(() => {
    onUpdateRef.current = onUpdate;
    stickyIdRef.current = sticky.id;
  }, [onUpdate, sticky.id]);

  if (sticky.id !== prevStickyId) {
    setPrevStickyId(sticky.id);
    setPrevContent(sticky.content);
    setDraft(sticky.content);
  } else if (sticky.content !== prevContent && !isFocused) {
    setPrevContent(sticky.content);
    setDraft(sticky.content);
  }

  useEffect(() => {
    return () => {
      if (saveTimerRef.current) {
        clearTimeout(saveTimerRef.current);
        if (pendingContentRef.current !== null) {
          onUpdateRef.current(stickyIdRef.current, {
            content: pendingContentRef.current,
          });
        }
      }
    };
  }, []);

  const theme = getStickyTheme(sticky.color);

  const handleTextChange = (next: string) => {
    setDraft(next);
    pendingContentRef.current = next;
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    saveTimerRef.current = setTimeout(() => {
      pendingContentRef.current = null;
      onUpdate(sticky.id, { content: next });
    }, 350);
  };

  const handleBlur = () => {
    setIsFocused(false);
    if (saveTimerRef.current) {
      clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    if (pendingContentRef.current !== null) {
      const value = pendingContentRef.current;
      pendingContentRef.current = null;
      onUpdate(sticky.id, { content: value });
    }
  };

  return (
    <div
      data-testid={`quick-note-card-${sticky.id}`}
      className="group relative flex min-h-[168px] flex-col rounded-2xl border p-3.5 transition-shadow hover:shadow-md"
      style={{
        backgroundColor: theme.bg,
        borderColor: theme.border,
      }}
    >
      <div
        data-testid={`quick-note-tools-${sticky.id}`}
        className="pointer-events-none mb-2 flex items-center justify-between gap-2 opacity-0 transition-opacity duration-150 group-hover:pointer-events-auto group-hover:opacity-100 group-focus-within:pointer-events-auto group-focus-within:opacity-100"
      >
        <div className="flex items-center gap-1">
          {STICKY_COLORS.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => onUpdate(sticky.id, { color: c.id })}
              title={`Color: ${c.label}`}
              aria-label={`Color ${c.label}`}
              className={`h-3 w-3 rounded-full transition-transform hover:scale-125 ${
                sticky.color === c.id
                  ? "ring-2 ring-[var(--foreground)] ring-offset-1 ring-offset-[var(--background)]"
                  : "opacity-75 hover:opacity-100"
              }`}
              style={{ backgroundColor: c.swatch }}
            />
          ))}
        </div>

        <div className="flex items-center gap-0.5">
          <button
            type="button"
            onClick={() =>
              onUpdate(sticky.id, { isPinned: !sticky.isPinned })
            }
            title={sticky.isPinned ? "Unpin quick note" : "Pin quick note"}
            aria-label={sticky.isPinned ? "Unpin quick note" : "Pin quick note"}
            className={`rounded-md p-1 transition-colors hover:bg-black/10 dark:hover:bg-white/10 ${
              sticky.isPinned
                ? "text-[var(--foreground)]"
                : "text-[var(--muted)]"
            }`}
          >
            <Pin
              className="h-3.5 w-3.5"
              fill={sticky.isPinned ? "currentColor" : "none"}
            />
          </button>

          <button
            type="button"
            onClick={() => onConvertToPage(sticky)}
            title="Convert to full page"
            aria-label="Convert to full page"
            className="rounded-md p-1 text-[var(--muted)] transition-colors hover:bg-black/10 hover:text-[var(--foreground)] dark:hover:bg-white/10"
          >
            <FilePlus2 className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            onClick={() => onDelete(sticky.id)}
            title="Delete quick note"
            aria-label="Delete quick note"
            className="rounded-md p-1 text-[var(--muted)] transition-colors hover:bg-red-500/15 hover:text-red-500"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      <textarea
        value={draft}
        onFocus={() => {
          setIsFocused(true);
        }}
        onChange={(e) => handleTextChange(e.target.value)}
        onBlur={handleBlur}
        placeholder="Jot down a quick thought..."
        rows={4}
        className="min-h-[92px] w-full flex-1 resize-none bg-transparent text-sm leading-relaxed text-[var(--foreground)] placeholder:text-[var(--muted)] focus:outline-none"
      />

      <div className="mt-1.5 flex items-center justify-between text-[10px] text-[var(--muted)]">
        <span>{sticky.isPinned ? "Pinned" : "Quick note"}</span>
        <span>{formatRelativeTime(sticky.updatedAt || sticky.createdAt)}</span>
      </div>
    </div>
  );
}

export default function HomeDashboard({
  workspaceName,
  workspaces = [],
  activeWorkspace,
  onSelectWorkspace,
  onCreateWorkspace,
  onRenameWorkspace,
  onDeleteWorkspace,
  notes,
  folders,
  stickyNotes,
  onOpenNote,
  onNewNote,
  onNewNoteInFolder,
  onNewSketchbook,
  onNewSketchbookEngine,
  onCreateVoiceNote,
  onOpenWorkbench,
  onOpenLibrary,
  onOpenTrash,
  onOpenSearch,
  onTogglePin,
  onTrashNote,
  onCreateFolder,
  onRenameFolder,
  onTrashFolder,
  onCreateSticky,
  onUpdateSticky,
  onDeleteSticky,
  onConvertStickyToPage,
}: HomeDashboardProps) {
  const showItemCounts =
    useOptionalSmritiSettings()?.settings.showItemCounts ?? false;
  const { user, state: syncState } = useSyncStatus();

  const [pageQuery, setPageQuery] = useState("");
  const [notesViewMode, setNotesViewMode] = useState<"grid" | "list">("grid");
  const [hubTab, setHubTab] = useState<HubTab>("recent");
  const [accountOpen, setAccountOpen] = useState(false);
  const [bottomCreateOpen, setBottomCreateOpen] = useState(false);
  const [bottomHubMenuOpen, setBottomHubMenuOpen] = useState(false);
  const [voiceOpen, setVoiceOpen] = useState(false);
  const [voiceRecording, setVoiceRecording] = useState(false);
  const [voiceTitle, setVoiceTitle] = useState("");
  const [voiceTranscript, setVoiceTranscript] = useState("");
  const [voiceSeconds, setVoiceSeconds] = useState(0);
  const [voiceSupportError, setVoiceSupportError] = useState<string | null>(null);
  const [expandedFolders, setExpandedFolders] = useState<Set<string>>(
    () => new Set(),
  );
  const [creatingFolder, setCreatingFolder] = useState(false);
  const [newFolderName, setNewFolderName] = useState("");
  const [renamingFolderId, setRenamingFolderId] = useState<string | null>(null);
  const [renameFolderValue, setRenameFolderValue] = useState("");

  const accountWrapRef = useRef<HTMLDivElement>(null);
  const bottomBarRef = useRef<HTMLDivElement>(null);
  const recognitionRef = useRef<{ stop?: () => void; abort?: () => void } | null>(
    null,
  );

  useEffect(() => {
    if (!voiceRecording) return;
    const id = window.setInterval(() => {
      setVoiceSeconds((s) => s + 1);
    }, 1000);
    return () => window.clearInterval(id);
  }, [voiceRecording]);

  useEffect(() => {
    return () => {
      try {
        recognitionRef.current?.abort?.();
      } catch {
        // Ignore speech recognition teardown errors
      }
    };
  }, []);

  const stopVoiceCapture = () => {
    try {
      recognitionRef.current?.stop?.();
    } catch {
      // Ignore stop errors
    }
    recognitionRef.current = null;
    setVoiceRecording(false);
  };

  const startVoiceCapture = () => {
    setVoiceSupportError(null);
    if (typeof window === "undefined") return;
    const win = window as unknown as {
      SpeechRecognition?: new () => {
        continuous: boolean;
        interimResults: boolean;
        lang: string;
        onresult: ((event: unknown) => void) | null;
        onerror: ((event: { error?: string }) => void) | null;
        onend: (() => void) | null;
        start: () => void;
        stop: () => void;
        abort: () => void;
      };
      webkitSpeechRecognition?: new () => {
        continuous: boolean;
        interimResults: boolean;
        lang: string;
        onresult: ((event: unknown) => void) | null;
        onerror: ((event: { error?: string }) => void) | null;
        onend: (() => void) | null;
        start: () => void;
        stop: () => void;
        abort: () => void;
      };
    };
    const SpeechRec = win.SpeechRecognition ?? win.webkitSpeechRecognition;
    if (!SpeechRec) {
      setVoiceSupportError(
        "Live browser dictation is unavailable here. Type or paste your note below and save it.",
      );
      setVoiceRecording(false);
      return;
    }

    try {
      const rec = new SpeechRec();
      rec.continuous = true;
      rec.interimResults = true;
      rec.lang = navigator.language || "en-US";
      let committed = voiceTranscript ? `${voiceTranscript.trim()} ` : "";
      rec.onresult = (rawEvent) => {
        const ev = rawEvent as {
          resultIndex: number;
          results: ArrayLike<{
            isFinal: boolean;
            0?: { transcript?: string };
          }>;
        };
        let interim = "";
        for (let i = ev.resultIndex; i < ev.results.length; i += 1) {
          const item = ev.results[i];
          const text = item?.[0]?.transcript ?? "";
          if (item?.isFinal) {
            committed += `${text.trim()} `;
          } else {
            interim += text;
          }
        }
        setVoiceTranscript(`${committed}${interim}`.trim());
      };
      rec.onerror = (ev) => {
        setVoiceSupportError(
          ev?.error === "not-allowed"
            ? "Microphone permission was denied. You can still type your note below."
            : "Microphone capture ended. Edit your transcript below if needed.",
        );
        setVoiceRecording(false);
      };
      rec.onend = () => {
        setVoiceRecording(false);
      };
      recognitionRef.current = rec;
      rec.start();
      setVoiceRecording(true);
    } catch {
      setVoiceSupportError(
        "Could not access microphone on this device. Type your note below to save.",
      );
      setVoiceRecording(false);
    }
  };

  const openVoiceNoteSheet = () => {
    setBottomCreateOpen(false);
    setBottomHubMenuOpen(false);
    setVoiceTitle("");
    setVoiceTranscript("");
    setVoiceSeconds(0);
    setVoiceSupportError(null);
    setVoiceOpen(true);
    startVoiceCapture();
  };

  const closeVoiceSheet = () => {
    stopVoiceCapture();
    setVoiceOpen(false);
  };

  const handleSaveVoiceNote = async (e: React.FormEvent) => {
    e.preventDefault();
    stopVoiceCapture();
    const cleanedBody = voiceTranscript.trim();
    const cleanedTitle =
      voiceTitle.trim() ||
      (cleanedBody
        ? cleanedBody.split(/\s+/).slice(0, 6).join(" ")
        : `Voice Note · ${new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`);
    const paragraphs = (cleanedBody || "Recorded voice memo")
      .split(/\n+/)
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => `<p>${line.replace(/</g, "&lt;").replace(/>/g, "&gt;")}</p>`)
      .join("");
    setVoiceOpen(false);
    if (onCreateVoiceNote) {
      await onCreateVoiceNote(cleanedTitle, paragraphs || "<p></p>");
    } else {
      onNewNote();
    }
  };

  useEffect(() => {
    if (!accountOpen && !bottomCreateOpen && !bottomHubMenuOpen) {
      return;
    }
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (accountOpen && !accountWrapRef.current?.contains(target)) {
        setAccountOpen(false);
      }
      if (
        (bottomCreateOpen || bottomHubMenuOpen) &&
        !bottomBarRef.current?.contains(target)
      ) {
        setBottomCreateOpen(false);
        setBottomHubMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setAccountOpen(false);
        setBottomCreateOpen(false);
        setBottomHubMenuOpen(false);
      }
    };
    window.addEventListener("pointerdown", onPointerDown, true);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("pointerdown", onPointerDown, true);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [accountOpen, bottomCreateOpen, bottomHubMenuOpen]);

  const rawDisplayName = user?.name?.trim();
  const displayName = rawDisplayName
    ? rawDisplayName.split(/\s+/)[0]
    : user?.email
      ? user.email.split("@")[0]
      : null;

  const activeFolders = useMemo(
    () => folders.filter((f) => !f.isTrashed),
    [folders],
  );

  const folderMap = useMemo(
    () => new Map(activeFolders.map((f) => [f.id, f.name])),
    [activeFolders],
  );

  const activeNotes = useMemo(
    () => notes.filter((n) => !n.isTrashed),
    [notes],
  );

  const sharedNotes = useMemo(
    () =>
      activeNotes.filter(
        (n) => Boolean(n.sharedRole) && n.sharedRole !== "OWNER",
      ),
    [activeNotes],
  );

  const ownNotes = useMemo(
    () => activeNotes.filter((n) => !n.sharedRole || n.sharedRole === "OWNER"),
    [activeNotes],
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
    return list.slice(0, 12);
  }, [activeNotes, pageQuery]);

  const todayLabel = useMemo(() => {
    return new Date().toLocaleDateString(undefined, {
      weekday: "long",
      month: "long",
      day: "numeric",
    });
  }, []);

  const toggleFolderExpanded = (folderId: string) => {
    setExpandedFolders((prev) => {
      const next = new Set(prev);
      if (next.has(folderId)) next.delete(folderId);
      else next.add(folderId);
      return next;
    });
  };

  const handleSubmitNewFolder = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newFolderName.trim();
    if (!trimmed || !onCreateFolder) return;
    await onCreateFolder(trimmed);
    setNewFolderName("");
    setCreatingFolder(false);
    setHubTab("collections");
  };

  return (
    <div className="relative h-full overflow-y-auto bg-[var(--background)] pb-24 text-[var(--foreground)] lg:pb-10">
      {/* Notion Mobile App Top Utility Bar (Mobile & Tablet < 1024px where Sidebar is removed) */}
      <div
        data-testid="mobile-home-topbar"
        className="smriti-app-topbar sticky top-0 z-30 flex h-[var(--topbar-height)] items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--background)]/92 px-3 backdrop-blur-xl sm:px-5 lg:hidden"
      >
        {/* Left: Workspace & Account Switcher */}
        <div ref={accountWrapRef} className="relative min-w-0">
          <button
            type="button"
            data-testid="home-account-pill"
            aria-expanded={accountOpen}
            onClick={() => {
              setBottomCreateOpen(false);
              setBottomHubMenuOpen(false);
              setAccountOpen((o) => !o);
            }}
            className="flex min-w-0 max-w-[230px] items-center gap-2 rounded-xl px-2 py-1 text-left transition-colors hover:bg-[var(--hover)] sm:max-w-[300px]"
          >
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-[var(--surface-subtle)] text-[11px] font-semibold ring-1 ring-[var(--border)]">
              {(
                activeWorkspace?.name ||
                workspaceName ||
                user?.name ||
                user?.email ||
                "S"
              )
                .charAt(0)
                .toUpperCase()}
            </span>
            <span className="min-w-0 flex-1 truncate text-xs font-semibold">
              {activeWorkspace?.name || workspaceName || "Personal Workspace"}
            </span>
            {syncState === "syncing" ? (
              <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-[var(--muted)]" />
            ) : syncState === "offline" ? (
              <CloudOff className="h-3.5 w-3.5 shrink-0 text-[var(--muted)]" />
            ) : syncState === "error" ? (
              <RefreshCw className="h-3.5 w-3.5 shrink-0 text-[var(--danger)]" />
            ) : user ? (
              <Cloud className="h-3.5 w-3.5 shrink-0 text-[var(--muted)]" />
            ) : null}
            <ChevronDown className="h-3 w-3 shrink-0 text-[var(--muted)]" />
          </button>

          {accountOpen && (
            <div
              role="menu"
              data-testid="home-account-menu"
              className="ds-popover ds-popover-enter fixed left-3 top-12 z-[120] max-h-[min(420px,calc(100dvh-72px))] w-[min(300px,calc(100vw-24px))] overflow-y-auto p-2 shadow-2xl"
            >
              <WorkspaceAccountPanel
                workspaces={workspaces}
                activeWorkspace={activeWorkspace}
                onSelectWorkspace={onSelectWorkspace}
                onCreateWorkspace={onCreateWorkspace}
                onRenameWorkspace={onRenameWorkspace}
                onDeleteWorkspace={onDeleteWorkspace}
                onClose={() => setAccountOpen(false)}
              />
            </div>
          )}
        </div>

        {/* Right: Quick View Density Toggle on Compact Home */}
        <div
          role="group"
          aria-label="Notes layout"
          className="flex shrink-0 items-center rounded-lg border border-[var(--border)] bg-[var(--surface)] p-0.5"
        >
          <button
            type="button"
            data-testid="home-topbar-grid-btn"
            onClick={() => setNotesViewMode("grid")}
            aria-pressed={notesViewMode === "grid"}
            title="Grid view"
            aria-label="Grid view"
            className={`flex h-6 w-6 items-center justify-center rounded-md transition-colors ${
              notesViewMode === "grid"
                ? "bg-[var(--accent)] text-[var(--accent-foreground)]"
                : "text-[var(--muted)] hover:text-[var(--foreground)]"
            }`}
          >
            <LayoutGrid className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            data-testid="home-topbar-list-btn"
            onClick={() => setNotesViewMode("list")}
            aria-pressed={notesViewMode === "list"}
            title="List view"
            aria-label="List view"
            className={`flex h-6 w-6 items-center justify-center rounded-md transition-colors ${
              notesViewMode === "list"
                ? "bg-[var(--accent)] text-[var(--accent-foreground)]"
                : "text-[var(--muted)] hover:text-[var(--foreground)]"
            }`}
          >
            <List className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      <div className="mx-auto w-full max-w-[var(--dashboard-measure)] px-4 py-4 sm:px-6 sm:py-6 lg:px-8 lg:py-10">
        {/* Hero Greeting Header */}
        <header className="smriti-collapsed-topbar-pad mb-4 flex flex-col gap-3 sm:mb-6 lg:mb-8 lg:flex-row lg:items-end lg:justify-between lg:gap-4">
          <div>
            <p className="ds-eyebrow">
              {todayLabel}
              {workspaceName ? ` · ${workspaceName}` : ""}
            </p>
            <h1
              data-testid="home-greeting-heading"
              className="ds-display mt-1 text-xl sm:text-2xl lg:mt-1.5 lg:text-3xl"
            >
              {displayName ? `${getGreeting()}, ${displayName}` : getGreeting()}
            </h1>
          </div>

          {/* Desktop Action Chips (lg: only; < lg uses Home Hub tiles + top '+' button) */}
          <div className="hidden lg:flex lg:flex-wrap lg:items-center lg:gap-2">
            {onOpenWorkbench && (
              <button
                type="button"
                onClick={onOpenWorkbench}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2 text-xs font-medium text-[var(--foreground)] transition-colors hover:bg-[var(--hover)]"
              >
                <LayoutGrid className="h-3.5 w-3.5 text-[var(--muted)]" />
                <span>Workbench</span>
              </button>
            )}

            {onNewSketchbook && (
              <button
                type="button"
                onClick={onNewSketchbook}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2 text-xs font-medium text-[var(--foreground)] transition-colors hover:border-[var(--accent)]/60 hover:bg-[var(--hover)]"
              >
                <SketchPageIcon size={14} className="text-[var(--accent)]" />
                <span>New sketch page</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => onCreateSticky("amber")}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2 text-xs font-medium text-[var(--foreground)] transition-colors hover:bg-[var(--hover)]"
            >
              <StickyNote className="h-3.5 w-3.5 text-amber-500" />
              <span>New quick note</span>
            </button>

            <button
              type="button"
              onClick={onNewNote}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent)] px-3.5 py-2 text-xs font-medium text-[var(--accent-foreground)] transition-opacity hover:opacity-90"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>New page</span>
            </button>
          </div>
        </header>

        {/* Mobile & Tablet Workspace Feed Switcher (Recent | Collections | Stickies | Shared) */}
        <div
          role="tablist"
          aria-label="Home workspace sections"
          data-testid="home-mobile-tabs"
          className="mb-4 grid grid-cols-4 gap-1 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-1 lg:hidden"
        >
          {(
            [
              { id: "recent", label: "Recent" },
              { id: "collections", label: "Collections" },
              { id: "stickies", label: "Quick Notes" },
              { id: "shared", label: "Shared" },
            ] as Array<{ id: HubTab; label: string }>
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              data-testid={`home-tab-${t.id}`}
              aria-selected={hubTab === t.id}
              onClick={() => setHubTab(t.id)}
              className={`rounded-lg px-2 py-1.5 text-xs font-medium transition-colors ${
                hubTab === t.id
                  ? "bg-[var(--accent)] text-[var(--accent-foreground)]"
                  : "text-[var(--muted)] hover:text-[var(--foreground)]"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* Quick Notes Board (Quick Notes tab on < 1024px; always visible on Desktop lg+) */}
        <section
          className={
            hubTab === "stickies" ? "mb-6 lg:mb-10" : "hidden lg:mb-10 lg:block"
          }
        >
          <div className="mb-3.5 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <StickyNote className="h-4 w-4 text-[var(--muted)]" />
              <h2 className="ds-eyebrow">Quick Notes</h2>
              {showItemCounts && stickyNotes.length > 0 && (
                <span className="rounded-full border border-[var(--border)] bg-[var(--surface)] px-2 py-0.5 text-[11px] tabular-nums text-[var(--muted)]">
                  {stickyNotes.length}
                </span>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <button
              type="button"
              data-testid="add-quick-note-btn"
              onClick={() => onCreateSticky("amber")}
              className="flex min-h-[168px] flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-[var(--border)] bg-[var(--surface)]/30 p-4 text-center text-[var(--muted)] transition-colors hover:border-[var(--accent)]/60 hover:bg-[var(--hover)] hover:text-[var(--foreground)]"
            >
              <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--border)] bg-[var(--surface)]">
                <Plus className="h-4 w-4" />
              </span>
              <span className="text-xs font-medium">Add quick note</span>
            </button>

            {stickyNotes.map((sticky) => (
              <StickyCard
                key={sticky.id}
                sticky={sticky}
                onUpdate={onUpdateSticky}
                onDelete={onDeleteSticky}
                onConvertToPage={onConvertStickyToPage}
              />
            ))}
          </div>
        </section>

        {/* Pinned Pages (Recent tab on < 1024px; always visible on Desktop lg+) */}
        {pinnedPages.length > 0 && (
          <section
            className={
              hubTab === "recent" ? "mb-6 lg:mb-9" : "hidden lg:mb-9 lg:block"
            }
          >
            <div className="mb-3 flex items-center gap-2">
              <Pin className="h-3.5 w-3.5 text-[var(--muted)]" />
              <h2 className="ds-eyebrow">Pinned Pages</h2>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {pinnedPages.map((page) => {
                const folderName = page.folderId
                  ? folderMap.get(page.folderId)
                  : null;
                return (
                  <button
                    key={page.id}
                    type="button"
                    onClick={() => onOpenNote(page)}
                    className="ds-card group flex items-center gap-3 p-3 text-left transition-colors"
                  >
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--background)]">
                      <PageTypeIcon page={page} />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-[var(--foreground)]">
                        {page.title?.trim() ||
                          (isWorkbenchSketchbook(page)
                            ? "Untitled Workbench"
                            : isSketchbookNote(page)
                              ? "Untitled Sketch Page"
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

        {/* Recent Pages (Recent tab on < 1024px; always visible on Desktop lg+) */}
        <section className={hubTab === "recent" ? "block" : "hidden lg:block"}>
          <div className="mb-3 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Clock className="h-3.5 w-3.5 text-[var(--muted)]" />
                <h2 className="ds-eyebrow">Recent Pages</h2>
              </div>

              <div
                role="group"
                aria-label="Notes view format"
                className="flex items-center rounded-lg border border-[var(--border)] bg-[var(--surface)] p-0.5"
              >
                <button
                  type="button"
                  data-testid="home-view-grid-btn"
                  onClick={() => setNotesViewMode("grid")}
                  aria-pressed={notesViewMode === "grid"}
                  title="Grid view"
                  aria-label="Grid view"
                  className={`flex h-6 w-6 items-center justify-center rounded-md transition-colors ${
                    notesViewMode === "grid"
                      ? "bg-[var(--accent)] text-[var(--accent-foreground)]"
                      : "text-[var(--muted)] hover:text-[var(--foreground)]"
                  }`}
                >
                  <LayoutGrid className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  data-testid="home-view-list-btn"
                  onClick={() => setNotesViewMode("list")}
                  aria-pressed={notesViewMode === "list"}
                  title="List view"
                  aria-label="List view"
                  className={`flex h-6 w-6 items-center justify-center rounded-md transition-colors ${
                    notesViewMode === "list"
                      ? "bg-[var(--accent)] text-[var(--accent-foreground)]"
                      : "text-[var(--muted)] hover:text-[var(--foreground)]"
                  }`}
                >
                  <List className="h-3.5 w-3.5" />
                </button>
              </div>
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
                  ? "Try another keyword."
                  : "Create your first page to start writing."}
              </p>
              {!pageQuery && (
                <button
                  type="button"
                  onClick={onNewNote}
                  className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent)] px-3.5 py-2 text-xs font-medium text-[var(--accent-foreground)] hover:opacity-90"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Create page
                </button>
              )}
            </div>
          ) : notesViewMode === "list" ? (
            <div
              data-testid="home-notes-list"
              className="divide-y divide-[var(--border-subtle)] overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--surface)]/75"
            >
              {recentPages.map((page) => {
                const folderName = page.folderId
                  ? folderMap.get(page.folderId)
                  : null;
                return (
                  <div
                    key={page.id}
                    className="group flex items-center justify-between gap-2 px-3.5 py-2.5 transition-colors hover:bg-[var(--hover)]"
                  >
                    <button
                      type="button"
                      onClick={() => onOpenNote(page)}
                      className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                    >
                      <PageTypeIcon page={page} className="h-4 w-4 shrink-0" />
                      <span className="min-w-0 flex-1 truncate text-sm font-medium text-[var(--foreground)]">
                        {page.title?.trim() ||
                          (isWorkbenchSketchbook(page)
                            ? "Untitled Workbench"
                            : isSketchbookNote(page)
                              ? "Untitled Sketch Page"
                              : "Untitled Page")}
                      </span>
                    </button>

                    <div className="flex shrink-0 items-center gap-2 text-[11px] text-[var(--muted)]">
                      <span className="hidden truncate sm:inline">
                        {folderName ??
                          (isWorkbenchSketchbook(page)
                            ? "Workbench"
                            : isSketchbookNote(page)
                              ? "Sketch Page"
                              : "Page")}
                      </span>
                      <span className="tabular-nums">
                        {formatRelativeTime(
                          page.lastOpenedAt ?? page.updatedAt,
                        )}
                      </span>
                      {onTogglePin && (
                        <button
                          type="button"
                          onClick={() => onTogglePin(page)}
                          title={page.isPinned ? "Unpin" : "Pin"}
                          aria-label={page.isPinned ? "Unpin page" : "Pin page"}
                          className={`rounded p-1 transition-colors hover:bg-[var(--hover)] ${
                            page.isPinned
                              ? "text-[var(--warning)]"
                              : "text-[var(--muted)]"
                          }`}
                        >
                          <Pin
                            className="h-3 w-3"
                            fill={page.isPinned ? "currentColor" : "none"}
                          />
                        </button>
                      )}
                      {onTrashNote && (
                        <button
                          type="button"
                          onClick={() => onTrashNote(page)}
                          title="Move to Trash"
                          aria-label="Move page to Trash"
                          className="rounded p-1 text-[var(--muted)] transition-colors hover:bg-[var(--danger-soft)] hover:text-[var(--danger)]"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div
              data-testid="home-notes-grid"
              className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4"
            >
              {recentPages.map((page) => {
                const folderName = page.folderId
                  ? folderMap.get(page.folderId)
                  : null;
                return (
                  <div
                    key={page.id}
                    className="ds-card group relative flex flex-col justify-between p-3.5 transition-colors"
                  >
                    <button
                      type="button"
                      onClick={() => onOpenNote(page)}
                      className="flex items-start gap-2.5 text-left"
                    >
                      <PageTypeIcon page={page} className="mt-0.5 h-4 w-4 shrink-0" />
                      <span className="line-clamp-2 flex-1 text-sm font-medium text-[var(--foreground)]">
                        {page.title?.trim() ||
                          (isWorkbenchSketchbook(page)
                            ? "Untitled Workbench"
                            : isSketchbookNote(page)
                              ? "Untitled Sketch Page"
                              : "Untitled Page")}
                      </span>
                    </button>

                    <div className="mt-3 flex items-center justify-between gap-2 text-[11px] text-[var(--muted)]">
                      <span className="truncate">
                        {folderName ??
                          (isWorkbenchSketchbook(page)
                            ? "Workbench"
                            : isSketchbookNote(page)
                              ? "Sketch Page"
                              : "Page")}
                      </span>

                      <div className="flex shrink-0 items-center gap-1.5">
                        <span>
                          {formatRelativeTime(
                            page.lastOpenedAt ?? page.updatedAt,
                          )}
                        </span>
                        {onTogglePin && (
                          <button
                            type="button"
                            onClick={() => onTogglePin(page)}
                            title={page.isPinned ? "Unpin" : "Pin"}
                            aria-label={page.isPinned ? "Unpin page" : "Pin page"}
                            className={`rounded p-1 transition-colors hover:bg-[var(--hover)] lg:hidden ${
                              page.isPinned
                                ? "text-[var(--warning)]"
                                : "text-[var(--muted)]"
                            }`}
                          >
                            <Pin
                              className="h-3 w-3"
                              fill={page.isPinned ? "currentColor" : "none"}
                            />
                          </button>
                        )}
                        {onTrashNote && (
                          <button
                            type="button"
                            onClick={() => onTrashNote(page)}
                            title="Move to Trash"
                            aria-label="Move page to Trash"
                            className="rounded p-1 text-[var(--muted)] transition-colors hover:bg-[var(--danger-soft)] hover:text-[var(--danger)] lg:hidden"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Collections Section (Mobile & Tablet Hub < 1024px) */}
        {hubTab === "collections" && (
          <section data-testid="home-collections-section" className="space-y-3 lg:hidden">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Folder className="h-4 w-4 text-[var(--muted)]" />
                <h2 className="ds-eyebrow">Collections</h2>
              </div>
              {onCreateFolder && (
                <button
                  type="button"
                  data-testid="home-new-collection-btn"
                  onClick={() => {
                    setCreatingFolder((v) => !v);
                    setNewFolderName("");
                  }}
                  className="inline-flex items-center gap-1 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1.5 text-xs font-medium hover:bg-[var(--hover)]"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>New collection</span>
                </button>
              )}
            </div>

            {creatingFolder && (
              <form
                onSubmit={(e) => void handleSubmitNewFolder(e)}
                className="flex items-center gap-2 rounded-xl border border-[var(--accent)] bg-[var(--surface)] p-2"
              >
                <input
                  type="text"
                  autoFocus
                  value={newFolderName}
                  onChange={(e) => setNewFolderName(e.target.value)}
                  placeholder="Collection name..."
                  className="min-w-0 flex-1 bg-transparent px-1 text-xs outline-none"
                />
                <button
                  type="submit"
                  className="rounded-lg bg-[var(--accent)] px-3 py-1 text-xs font-medium text-[var(--accent-foreground)]"
                >
                  Create
                </button>
              </form>
            )}

            {activeFolders.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-[var(--border)] bg-[var(--surface)]/30 py-8 text-center text-xs text-[var(--muted)]">
                No collections yet. Group related pages into collections.
              </div>
            ) : (
              <div className="space-y-2">
                {activeFolders.map((folder) => {
                  const isOpen = expandedFolders.has(folder.id);
                  const folderNotes = ownNotes.filter(
                    (n) => n.folderId === folder.id,
                  );
                  const isRenaming = renamingFolderId === folder.id;

                  return (
                    <div
                      key={folder.id}
                      className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-3"
                    >
                      <div className="flex items-center justify-between gap-2">
                        {isRenaming ? (
                          <form
                            onSubmit={async (e) => {
                              e.preventDefault();
                              if (renameFolderValue.trim() && onRenameFolder) {
                                await onRenameFolder(
                                  folder.id,
                                  renameFolderValue.trim(),
                                );
                              }
                              setRenamingFolderId(null);
                            }}
                            className="flex flex-1 items-center gap-1.5"
                          >
                            <input
                              type="text"
                              autoFocus
                              value={renameFolderValue}
                              onChange={(e) =>
                                setRenameFolderValue(e.target.value)
                              }
                              className="min-w-0 flex-1 rounded-lg border border-[var(--accent)] bg-[var(--background)] px-2 py-1 text-xs outline-none"
                            />
                            <button
                              type="submit"
                              className="rounded-lg bg-[var(--accent)] px-2.5 py-1 text-[11px] font-medium text-[var(--accent-foreground)]"
                            >
                              Save
                            </button>
                          </form>
                        ) : (
                          <button
                            type="button"
                            onClick={() => toggleFolderExpanded(folder.id)}
                            className="flex min-w-0 flex-1 items-center gap-2 text-left"
                          >
                            <ChevronRight
                              className={`h-4 w-4 shrink-0 text-[var(--muted)] transition-transform ${
                                isOpen ? "rotate-90" : ""
                              }`}
                            />
                            {isOpen ? (
                              <FolderOpen className="h-4 w-4 shrink-0 text-[var(--accent)]" />
                            ) : (
                              <Folder className="h-4 w-4 shrink-0 text-[var(--muted)]" />
                            )}
                            <span className="truncate text-sm font-medium">
                              {folder.name}
                            </span>
                            {folder.isPublic ? (
                              <Globe className="h-3 w-3 shrink-0 text-[var(--accent)]" />
                            ) : folder.sharedRole && folder.sharedRole !== "OWNER" ? (
                              <Users className="h-3 w-3 shrink-0 text-[var(--muted)]" />
                            ) : (
                              <Lock className="h-3 w-3 shrink-0 text-[var(--muted)]/60" />
                            )}
                          </button>
                        )}

                        <div className="flex shrink-0 items-center gap-1">
                          {onNewNoteInFolder && (
                            <button
                              type="button"
                              onClick={() => onNewNoteInFolder(folder.id)}
                              title="New page in collection"
                              aria-label={`New page in ${folder.name}`}
                              className="rounded-lg p-1.5 text-[var(--muted)] hover:bg-[var(--hover)] hover:text-[var(--foreground)]"
                            >
                              <Plus className="h-3.5 w-3.5" />
                            </button>
                          )}
                          {onRenameFolder && (
                            <button
                              type="button"
                              onClick={() => {
                                setRenamingFolderId(folder.id);
                                setRenameFolderValue(folder.name);
                              }}
                              title="Rename collection"
                              aria-label={`Rename ${folder.name}`}
                              className="rounded-lg p-1.5 text-[var(--muted)] hover:bg-[var(--hover)] hover:text-[var(--foreground)]"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                          )}
                          {onTrashFolder && (
                            <button
                              type="button"
                              onClick={() => void onTrashFolder(folder.id)}
                              title="Move collection to Trash"
                              aria-label={`Trash ${folder.name}`}
                              className="rounded-lg p-1.5 text-[var(--muted)] hover:bg-[var(--danger-soft)] hover:text-[var(--danger)]"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </div>

                      {isOpen && (
                        <div className="mt-2.5 space-y-1 border-t border-[var(--border-subtle)] pt-2">
                          {folderNotes.length === 0 ? (
                            <div className="px-2 py-1 text-xs text-[var(--muted)]">
                              Empty collection.
                            </div>
                          ) : (
                            folderNotes.map((note) => (
                              <button
                                key={note.id}
                                type="button"
                                onClick={() => onOpenNote(note)}
                                className="flex w-full items-center gap-2 rounded-xl px-2 py-1.5 text-left text-xs hover:bg-[var(--hover)]"
                              >
                                <PageTypeIcon page={note} className="h-3.5 w-3.5 shrink-0" />
                                <span className="truncate font-medium">
                                  {note.title?.trim() || "Untitled Page"}
                                </span>
                              </button>
                            ))
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        )}

        {/* Shared With Me Section (Mobile & Tablet Hub < 1024px) */}
        {hubTab === "shared" && (
          <section data-testid="home-shared-section" className="space-y-3 lg:hidden">
            <div className="flex items-center gap-2">
              <Users className="h-4 w-4 text-[var(--muted)]" />
              <h2 className="ds-eyebrow">Shared With Me</h2>
            </div>

            {sharedNotes.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-[var(--border)] bg-[var(--surface)]/30 py-8 text-center text-xs text-[var(--muted)]">
                No shared pages yet. Shared documents from teammates appear here.
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                {sharedNotes.map((page) => (
                  <button
                    key={page.id}
                    type="button"
                    onClick={() => onOpenNote(page)}
                    className="ds-card flex items-center gap-3 p-3 text-left"
                  >
                    <PageTypeIcon page={page} />
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-medium">
                        {page.title?.trim() || "Shared Page"}
                      </div>
                      <div className="text-[11px] text-[var(--muted)]">
                        {page.sharedRole?.toLowerCase()}
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </section>
        )}
      </div>

      {/* Home Bottom Bar (Mobile & Tablet < 1024px) */}
      <div
        ref={bottomBarRef}
        data-testid="home-bottom-bar"
        className="fixed bottom-3 left-1/2 z-40 flex w-[min(430px,calc(100%-24px))] -translate-x-1/2 items-center justify-between rounded-2xl border border-[var(--border)] bg-[var(--surface)]/95 px-2.5 py-1.5 shadow-2xl backdrop-blur-xl lg:hidden"
      >
        <button
          type="button"
          data-testid="home-bottom-search-btn"
          onClick={() => {
            setBottomCreateOpen(false);
            setBottomHubMenuOpen(false);
            onOpenSearch?.();
          }}
          title="Search"
          aria-label="Search workspace"
          className="flex h-10 w-10 flex-col items-center justify-center rounded-xl text-[var(--muted-strong)] transition-colors hover:bg-[var(--hover)] hover:text-[var(--foreground)]"
        >
          <Search className="h-4.5 w-4.5" />
        </button>

        <button
          type="button"
          data-testid="home-bottom-mic-btn"
          onClick={openVoiceNoteSheet}
          title="Record voice note"
          aria-label="Record voice note"
          className="flex h-10 w-10 flex-col items-center justify-center rounded-xl text-[var(--muted-strong)] transition-colors hover:bg-[var(--hover)] hover:text-[var(--foreground)]"
        >
          <Mic className="h-4.5 w-4.5" />
        </button>

        {/* Center Create + Button */}
        <div className="relative">
          <button
            type="button"
            data-testid="home-bottom-create-btn"
            aria-expanded={bottomCreateOpen}
            aria-label="Create new item"
            onClick={() => {
              setBottomHubMenuOpen(false);
              setBottomCreateOpen((o) => !o);
            }}
            className="flex h-11 w-14 items-center justify-center rounded-xl bg-[var(--accent)] text-[var(--accent-foreground)] shadow-md transition-transform active:scale-95"
          >
            <Plus className="h-5 w-5" />
          </button>

          {bottomCreateOpen && (
            <div
              role="menu"
              data-testid="home-bottom-create-menu"
              className="ds-popover ds-popover-enter absolute bottom-[calc(100%+12px)] left-1/2 z-50 w-60 -translate-x-1/2 p-1.5 shadow-2xl"
            >
              <div className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-[var(--muted)]">
                Create New
              </div>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setBottomCreateOpen(false);
                  onNewNote();
                }}
                className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-xs font-medium hover:bg-[var(--hover)]"
              >
                <FileText className="h-4 w-4 text-[var(--muted)]" />
                <span>New page</span>
              </button>
              {onNewSketchbookEngine ? (
                <>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setBottomCreateOpen(false);
                      onNewSketchbookEngine("draw");
                    }}
                    className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-xs font-medium hover:bg-[var(--hover)]"
                  >
                    <Pencil className="h-4 w-4 text-[var(--accent)]" />
                    <div>
                      <div>Draw sketch</div>
                      <div className="text-[10px] text-[var(--muted)]">
                        Freehand pens, textures &amp; brushes
                      </div>
                    </div>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setBottomCreateOpen(false);
                      onNewSketchbookEngine("design");
                    }}
                    className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-xs font-medium hover:bg-[var(--hover)]"
                  >
                    <SketchPageIcon size={15} className="text-[var(--accent)]" />
                    <div>
                      <div>Design studio (Excalidraw)</div>
                      <div className="text-[10px] text-[var(--muted)]">
                        Editable diagrams &amp; shapes
                      </div>
                    </div>
                  </button>
                </>
              ) : onNewSketchbook ? (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setBottomCreateOpen(false);
                    onNewSketchbook();
                  }}
                  className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-xs font-medium hover:bg-[var(--hover)]"
                >
                  <SketchPageIcon size={15} className="text-[var(--accent)]" />
                  <span>New sketch page</span>
                </button>
              ) : null}
              {onOpenWorkbench && (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setBottomCreateOpen(false);
                    onOpenWorkbench();
                  }}
                  className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-xs font-medium hover:bg-[var(--hover)]"
                >
                  <LayoutGrid className="h-4 w-4 text-[var(--accent)]" />
                  <span>New workbench</span>
                </button>
              )}
              {onCreateFolder && (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setBottomCreateOpen(false);
                    setHubTab("collections");
                    setCreatingFolder(true);
                  }}
                  className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-xs font-medium hover:bg-[var(--hover)]"
                >
                  <FolderPlus className="h-4 w-4 text-[var(--muted)]" />
                  <span>New collection</span>
                </button>
              )}
            </div>
          )}
        </div>

        <button
          type="button"
          data-testid="home-bottom-sticky-btn"
          onClick={() => {
            setBottomCreateOpen(false);
            setBottomHubMenuOpen(false);
            onCreateSticky("amber");
            setHubTab("stickies");
          }}
          title="New quick note"
          aria-label="Add quick note"
          className="flex h-10 w-10 flex-col items-center justify-center rounded-xl text-[var(--muted-strong)] transition-colors hover:bg-[var(--hover)] hover:text-[var(--foreground)]"
        >
          <StickyNote className="h-4.5 w-4.5 text-amber-500" />
        </button>

        <div className="relative">
          <button
            type="button"
            data-testid="home-bottom-hub-btn"
            aria-expanded={bottomHubMenuOpen}
            aria-label="Library, Settings & Trash"
            title="Workspace menu"
            onClick={() => {
              setBottomCreateOpen(false);
              setBottomHubMenuOpen((o) => !o);
            }}
            className={`flex h-10 w-10 items-center justify-center rounded-xl transition-colors ${
              bottomHubMenuOpen
                ? "bg-[var(--active)] text-[var(--foreground)]"
                : "text-[var(--muted-strong)] hover:bg-[var(--hover)] hover:text-[var(--foreground)]"
            }`}
          >
            <Menu className="h-4.5 w-4.5" />
          </button>

          {bottomHubMenuOpen && (
            <div
              role="menu"
              data-testid="home-bottom-hub-menu"
              className="ds-popover ds-popover-enter absolute bottom-[calc(100%+12px)] right-0 z-50 w-52 p-1.5 shadow-2xl"
            >
              {onOpenLibrary && (
                <button
                  type="button"
                  role="menuitem"
                  data-testid="home-hub-library-btn"
                  onClick={() => {
                    setBottomHubMenuOpen(false);
                    onOpenLibrary();
                  }}
                  className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-xs font-medium hover:bg-[var(--hover)]"
                >
                  <Library className="h-4 w-4 text-[var(--accent)]" />
                  <span>Library</span>
                </button>
              )}
              {onOpenWorkbench && (
                <button
                  type="button"
                  role="menuitem"
                  data-testid="home-hub-workbench-btn"
                  onClick={() => {
                    setBottomHubMenuOpen(false);
                    onOpenWorkbench();
                  }}
                  className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-xs font-medium hover:bg-[var(--hover)]"
                >
                  <LayoutGrid className="h-4 w-4 text-[var(--muted)]" />
                  <span>Workbench</span>
                </button>
              )}
              <button
                type="button"
                role="menuitem"
                data-testid="home-hub-settings-btn"
                onClick={() => {
                  setBottomHubMenuOpen(false);
                  window.dispatchEvent(new CustomEvent("smriti:open-settings"));
                }}
                className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-xs font-medium hover:bg-[var(--hover)]"
              >
                <Settings className="h-4 w-4 text-[var(--muted)]" />
                <span>Settings</span>
              </button>
              {onOpenTrash && (
                <button
                  type="button"
                  role="menuitem"
                  data-testid="home-hub-trash-btn"
                  onClick={() => {
                    setBottomHubMenuOpen(false);
                    onOpenTrash();
                  }}
                  className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-xs font-medium text-[var(--danger)] hover:bg-[var(--danger-soft)]"
                >
                  <Trash2 className="h-4 w-4" />
                  <span>Trash</span>
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Voice Note Recorder Sheet */}
      {voiceOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Record voice note"
          data-testid="voice-note-dialog"
          className="fixed inset-0 z-[10060] flex items-end justify-center bg-black/50 p-0 backdrop-blur-xs sm:items-center sm:p-4"
        >
          <form
            onSubmit={(e) => void handleSaveVoiceNote(e)}
            className="w-full max-w-md rounded-t-3xl border border-[var(--border)] bg-[var(--surface)] p-4 pb-[calc(env(safe-area-inset-bottom)+1rem)] shadow-2xl sm:rounded-3xl sm:p-5"
          >
            <div className="mb-3 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span
                  className={`flex h-8 w-8 items-center justify-center rounded-full ${
                    voiceRecording
                      ? "animate-pulse bg-red-500/15 text-red-500"
                      : "bg-[var(--accent-soft)] text-[var(--accent)]"
                  }`}
                >
                  <Mic className="h-4 w-4" />
                </span>
                <div>
                  <div className="text-sm font-semibold">Voice Note</div>
                  <div className="text-[11px] tabular-nums text-[var(--muted)]">
                    {voiceRecording
                      ? `Listening · ${Math.floor(voiceSeconds / 60)}:${String(voiceSeconds % 60).padStart(2, "0")}`
                      : "Ready to save as page"}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={closeVoiceSheet}
                aria-label="Cancel voice note"
                className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--muted)] hover:bg-[var(--hover)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {voiceSupportError && (
              <p className="mb-2.5 rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] px-3 py-2 text-[11px] text-[var(--muted)]">
                {voiceSupportError}
              </p>
            )}

            <input
              type="text"
              value={voiceTitle}
              onChange={(e) => setVoiceTitle(e.target.value)}
              placeholder="Note title (optional)"
              className="mb-2.5 w-full rounded-xl border border-[var(--border)] bg-[var(--background)] px-3 py-2 text-xs text-[var(--foreground)] placeholder:text-[var(--muted)] focus:border-[var(--accent)] focus:outline-none"
            />

            <textarea
              value={voiceTranscript}
              onChange={(e) => setVoiceTranscript(e.target.value)}
              rows={4}
              placeholder="Speak or type your voice memo transcript..."
              className="w-full resize-none rounded-xl border border-[var(--border)] bg-[var(--background)] p-3 text-xs leading-relaxed text-[var(--foreground)] placeholder:text-[var(--muted)] focus:border-[var(--accent)] focus:outline-none"
            />

            <div className="mt-3 flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() =>
                  voiceRecording ? stopVoiceCapture() : startVoiceCapture()
                }
                className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border)] px-3 py-2 text-xs font-medium hover:bg-[var(--hover)]"
              >
                {voiceRecording ? (
                  <>
                    <Square className="h-3.5 w-3.5 fill-current text-red-500" />
                    <span>Stop</span>
                  </>
                ) : (
                  <>
                    <Mic className="h-3.5 w-3.5 text-[var(--accent)]" />
                    <span>Resume Mic</span>
                  </>
                )}
              </button>

              <button
                type="submit"
                data-testid="voice-note-save-btn"
                className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-[var(--accent-foreground)] hover:opacity-90"
              >
                <Check className="h-3.5 w-3.5" />
                <span>Save Voice Note</span>
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
