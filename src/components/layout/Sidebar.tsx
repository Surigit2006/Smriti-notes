"use client";

import type React from "react";
import Image from "next/image";
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import {
  ChevronDown,
  ChevronRight,
  ChevronsRight,
  Cloud,
  CloudOff,
  FileText,
  Folder,
  FolderOpen,
  Globe,
  Home,
  LayoutGrid,
  Library,
  Loader2,
  Lock,
  Menu,
  MoreHorizontal,
  PanelLeftClose,
  Pencil,
  Pin,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  Users,
} from "lucide-react";

import type { LocalFolder, LocalNote, LocalWorkspace } from "@/database/dexie";
import { isWorkbenchSketchbook } from "@/lib/sketchbookHelpers";
import { SketchPageIcon } from "@/components/icons/SketchPageIcon";
import { WorkspaceAccountPanel } from "@/components/layout/WorkspaceAccountPanel";
import NoteList, { NOTE_DRAG_TYPE } from "@/components/notes/NoteList";
import { useSyncStatus } from "@/components/SyncProvider";
import { useOptionalSmritiSettings } from "@/settings/SettingsProvider";

interface SidebarProps {
  notes?: LocalNote[];
  trashedNotes?: LocalNote[];
  selectedNoteId: string | null;
  activeView: "home" | "notes" | "workbench" | "library" | "trash" | "settings";
  libraryOpen?: boolean;
  trashOpen?: boolean;
  isMobileDrawer?: boolean;

  workspaces?: LocalWorkspace[];
  activeWorkspace?: LocalWorkspace | null;
  onSelectWorkspace?: (id: string) => void;
  onCreateWorkspace?: (name: string) => Promise<void>;
  onRenameWorkspace?: (id: string, name: string) => Promise<void>;
  onDeleteWorkspace?: (id: string) => Promise<void>;

  onSelectNote: (note: LocalNote) => void;
  onOpenNoteMenu: (
    event: React.MouseEvent<HTMLElement>,
    note: LocalNote,
  ) => void;

  onShowHome?: () => void;
  onShowNotes: () => void;
  onShowLibrary?: () => void;
  onShowWorkbench?: () => void;
  onShowTrash: () => void;
  onOpenSearch?: () => void;
  onNewNote?: (folderId?: string | null) => void;
  onNewSketchbook?: (folderId?: string | null) => void;
  onNewWorkbench?: () => void;

  /* Collections (folders). All optional so the parent never breaks. */
  folders?: LocalFolder[];
  selectedFolderId?: string | null;
  onSelectFolder?: (folderId: string | null) => void;
  onCreateFolder?: (name: string) => Promise<void>;
  onRenameFolder?: (id: string, name: string) => Promise<void>;
  onDeleteFolder?: (id: string) => Promise<void>;
  onTrashFolder?: (id: string) => Promise<void>;
  onMoveNoteToFolder?: (
    noteId: string,
    folderId: string | null,
  ) => Promise<void>;
  onCreateSubpage?: (parentId: string) => void;
}

/* ------------------------------ Style tokens ------------------------------ */

const HOVER_OPEN_DELAY = 220; // ms before a hovered collection expands
const HOVER_CLOSE_DELAY = 280; // ms before it collapses again
const LOOSE = "__loose__"; // drop-target id for the plain "Notes" list

const miniButton =
  "flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-[var(--muted)] transition-colors hover:bg-[var(--active)] hover:text-[var(--foreground)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]";

const navButton =
  "flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13px] transition-colors";

// Active = bright + highlighted, inactive = dim (brightens on hover)
const activeStyle = "bg-[var(--active)] text-[var(--foreground)] font-medium";
const inactiveStyle =
  "text-[var(--muted)] hover:bg-[var(--hover)] hover:text-[var(--foreground)]";

const sectionLabel =
  "text-[11px] font-medium uppercase tracking-[0.1em] text-[var(--muted)]";

// Visible on hover/keyboard focus, always visible on touch screens
const showOnHover =
  "opacity-0 transition-opacity group-hover:opacity-100 focus-visible:opacity-100 [@media(hover:none)]:opacity-100";

type MenuState = { folder: LocalFolder; x: number; y: number } | null;

function isNoteDrag(event: React.DragEvent) {
  return Array.from(event.dataTransfer.types).includes(NOTE_DRAG_TYPE);
}

/* -------------------------------- Component -------------------------------- */

export default function Sidebar({
  notes = [],
  trashedNotes = [],
  folders = [],
  workspaces = [],
  activeWorkspace = null,
  onSelectWorkspace,
  onCreateWorkspace,
  onRenameWorkspace,
  onDeleteWorkspace,
  selectedNoteId,
  activeView,
  libraryOpen = false,
  trashOpen = false,
  isMobileDrawer = false,
  onSelectNote,
  onOpenNoteMenu,
  onShowHome,
  onShowNotes,
  onShowLibrary,
  onShowWorkbench,
  onShowTrash,
  onOpenSearch,
  onNewNote,
  onNewSketchbook,
  onNewWorkbench,
  onSelectFolder,
  onCreateFolder,
  onRenameFolder,
  onDeleteFolder,
  onMoveNoteToFolder,
  onCreateSubpage,
}: SidebarProps) {
  const showItemCounts =
    useOptionalSmritiSettings()?.settings.showItemCounts ?? false;
  const {
    user: syncUser,
    state: syncState,
    triggerSync,
  } = useSyncStatus();

  const [collapsed, setCollapsed] = useState(false);
  const [hoverPreviewOpen, setHoverPreviewOpen] = useState(false);
  const previewEnterTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const previewLeaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [createMenuOpen, setCreateMenuOpen] = useState(false);
  const createMenuEnterRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const createMenuLeaveRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const createMenuWrapRef = useRef<HTMLDivElement>(null);

  const [collectionsOpen, setCollectionsOpen] = useState(true);

  // Which collections are open: pinned by click, or temporarily by hover
  const [pinnedOpen, setPinnedOpen] = useState<Set<string>>(new Set());
  const [hoverId, setHoverId] = useState<string | null>(null);
  const enterTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const leaveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [draggingOver, setDraggingOver] = useState<string | null>(null);

  // Inline rename
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingValue, setEditingValue] = useState("");
  const [editError, setEditError] = useState<string | null>(null);
  const editingIdRef = useRef<string | null>(null);
  const committingRef = useRef(false);
  const pendingCreatedName = useRef<string | null>(null);

  const [menu, setMenu] = useState<MenuState>(null);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const accountBtnRef = useRef<HTMLButtonElement>(null);
  const accountMenuRef = useRef<HTMLDivElement>(null);

  // Sync collapsed attribute for Notion-style topbar padding adjustment
  useEffect(() => {
    if (typeof document === "undefined" || isMobileDrawer) return;
    document.documentElement.dataset.sidebarCollapsed = collapsed
      ? "true"
      : "false";
    return () => {
      document.documentElement.dataset.sidebarCollapsed = "false";
    };
  }, [collapsed, isMobileDrawer]);

  // Ctrl+\ toggles collapsed sidebar on desktop (Notion shortcut)
  useEffect(() => {
    if (isMobileDrawer) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (
        (event.metaKey || event.ctrlKey) &&
        !event.shiftKey &&
        event.key === "\\"
      ) {
        event.preventDefault();
        setCollapsed((prev) => !prev);
        setHoverPreviewOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isMobileDrawer]);

  useEffect(() => {
    if (!createMenuOpen) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!createMenuWrapRef.current?.contains(event.target as Node)) {
        setCreateMenuOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setCreateMenuOpen(false);
    };
    window.addEventListener("pointerdown", onPointerDown, true);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("pointerdown", onPointerDown, true);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [createMenuOpen]);

  useEffect(() => {
    if (!accountMenuOpen) return;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (
        accountMenuRef.current?.contains(target) ||
        accountBtnRef.current?.contains(target)
      ) {
        return;
      }
      setAccountMenuOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setAccountMenuOpen(false);
      }
    };
    window.addEventListener("pointerdown", onPointerDown, true);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("pointerdown", onPointerDown, true);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [accountMenuOpen]);

  /* ------------------------------ Derived data ------------------------------ */

  const safeNotes = Array.isArray(notes) ? notes : [];
  const safeTrashedNotes = Array.isArray(trashedNotes) ? trashedNotes : [];
  const safeFolders = Array.isArray(folders) ? folders : [];

  const sharedNotes = safeNotes.filter(
    (note) =>
      !note.isTrashed &&
      Boolean(note.sharedRole) &&
      note.sharedRole !== "OWNER" &&
      (!note.parentId ||
        !safeNotes.some(
          (p) =>
            p.id === note.parentId &&
            Boolean(p.sharedRole) &&
            p.sharedRole !== "OWNER",
        )),
  );
  const sharedNoteIds = new Set(sharedNotes.map((n) => n.id));

  const activeNotes = safeNotes.filter(
    (note) => !note.isTrashed && !isWorkbenchSketchbook(note),
  );

  // Collections act strictly as folders holding top-level pages (subpages live under their parent page).
  const rootNotes = activeNotes.filter(
    (note) => !note.parentId && !sharedNoteIds.has(note.id),
  );

  const collections = safeFolders
    .filter((folder) => !folder.isTrashed)
    .sort((a, b) => (a.createdAt ?? "").localeCompare(b.createdAt ?? ""));

  const collectionIds = new Set(collections.map((folder) => folder.id));

  const notesByFolder = new Map<string, LocalNote[]>();
  for (const note of rootNotes) {
    if (note.folderId && collectionIds.has(note.folderId)) {
      const list = notesByFolder.get(note.folderId) ?? [];
      list.push(note);
      notesByFolder.set(note.folderId, list);
    }
  }

  const looseNotes = rootNotes.filter(
    (note) => !note.folderId || !collectionIds.has(note.folderId),
  );

  const pinnedNotes = activeNotes.filter((note) => note.isPinned);

  /* -------------------------------- Effects --------------------------------- */

  // Keep the selected note visible: open the collection that contains it or its root ancestor
  const [prevSelectedNoteId, setPrevSelectedNoteId] = useState(selectedNoteId);
  if (selectedNoteId !== prevSelectedNoteId) {
    setPrevSelectedNoteId(selectedNoteId);
    if (selectedNoteId) {
      const noteMap = new Map(safeNotes.map((n) => [n.id, n]));
      let cur = noteMap.get(selectedNoteId);
      const visited = new Set<string>();
      while (cur?.parentId && !visited.has(cur.id)) {
        visited.add(cur.id);
        cur = noteMap.get(cur.parentId);
      }
      const folderId = cur?.folderId ?? null;
      if (folderId && !pinnedOpen.has(folderId)) {
        setPinnedOpen((prev) => new Set(prev).add(folderId));
      }
    }
  }

  // After creating a collection, wait for it to appear, then rename it inline
  useEffect(() => {
    const pending = pendingCreatedName.current;
    if (!pending) return;

    const created = safeFolders.find((folder) => folder.name === pending);
    if (created) {
      pendingCreatedName.current = null;
      startRename(created);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [folders]);

  useEffect(() => {
    const enterT = enterTimer.current;
    const leaveT = leaveTimer.current;
    const prevEnter = previewEnterTimerRef.current;
    const prevLeave = previewLeaveTimerRef.current;
    const createEnter = createMenuEnterRef.current;
    const createLeave = createMenuLeaveRef.current;
    return () => {
      if (enterT) clearTimeout(enterT);
      if (leaveT) clearTimeout(leaveT);
      if (prevEnter) clearTimeout(prevEnter);
      if (prevLeave) clearTimeout(prevLeave);
      if (createEnter) clearTimeout(createEnter);
      if (createLeave) clearTimeout(createLeave);
    };
  }, []);

  /* ------------------------------ Hover expand ------------------------------ */

  function hoverEnter(id: string) {
    if (leaveTimer.current) clearTimeout(leaveTimer.current);
    if (enterTimer.current) clearTimeout(enterTimer.current);
    if (hoverId === id) return;

    enterTimer.current = setTimeout(() => setHoverId(id), HOVER_OPEN_DELAY);
  }

  function hoverLeave(id: string) {
    if (enterTimer.current) clearTimeout(enterTimer.current);
    if (leaveTimer.current) clearTimeout(leaveTimer.current);

    leaveTimer.current = setTimeout(
      () => setHoverId((current) => (current === id ? null : current)),
      HOVER_CLOSE_DELAY,
    );
  }

  function toggleOpen(id: string) {
    const wasPinned = pinnedOpen.has(id);

    setPinnedOpen((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

    // Collapse right away instead of waiting for the mouse to leave
    if (wasPinned) setHoverId(null);
  }

  function openPinned(id: string) {
    setPinnedOpen((prev) => (prev.has(id) ? prev : new Set(prev).add(id)));
  }

  /* ----------------------------- Create / rename ---------------------------- */

  function nextUntitledName() {
    const taken = new Set(safeFolders.map((folder) => folder.name.toLowerCase()));
    if (!taken.has("untitled")) return "Untitled";

    let n = 2;
    while (taken.has(`untitled ${n}`)) n += 1;
    return `Untitled ${n}`;
  }

  async function createCollection() {
    if (!onCreateFolder) return;

    const name = nextUntitledName();
    pendingCreatedName.current = name;
    setCollectionsOpen(true);

    try {
      await onCreateFolder(name);
    } catch (error) {
      pendingCreatedName.current = null;
      window.alert(
        error instanceof Error ? error.message : "Could not create collection.",
      );
    }
  }

  function startRename(folder: LocalFolder) {
    editingIdRef.current = folder.id;
    setEditingId(folder.id);
    setEditingValue(folder.name);
    setEditError(null);
    setMenu(null);
  }

  function closeEditor() {
    editingIdRef.current = null;
    committingRef.current = false;
    setEditingId(null);
    setEditError(null);
  }

  async function commitRename(folder: LocalFolder, fromBlur = false) {
    if (committingRef.current) return;

    const name = editingValue.trim();

    if (!name || name === folder.name) {
      closeEditor();
      return;
    }

    if (!onRenameFolder) {
      closeEditor();
      return;
    }

    committingRef.current = true;

    try {
      await onRenameFolder(folder.id, name);
      closeEditor();
    } catch (error) {
      committingRef.current = false;

      if (fromBlur) {
        closeEditor();
      } else {
        setEditError(
          error instanceof Error ? error.message : "Could not rename.",
        );
      }
    }
  }

  async function deleteCollection(folder: LocalFolder) {
    setMenu(null);

    const count = notesByFolder.get(folder.id)?.length ?? 0;
    const detail =
      count > 0
        ? ` Its ${count} note${count === 1 ? "" : "s"} will move back to Notes.`
        : "";

    if (!window.confirm(`Delete "${folder.name}"?${detail}`)) return;

    try {
      await onDeleteFolder?.(folder.id);

      setPinnedOpen((prev) => {
        const next = new Set(prev);
        next.delete(folder.id);
        return next;
      });
    } catch (error) {
      window.alert(
        error instanceof Error ? error.message : "Could not delete collection.",
      );
    }
  }

  /* ------------------------------ Drag and drop ----------------------------- */

  async function dropNote(
    event: React.DragEvent<HTMLElement>,
    folderId: string | null,
  ) {
    event.preventDefault();
    event.stopPropagation();

    const noteId =
      event.dataTransfer.getData(NOTE_DRAG_TYPE) ||
      event.dataTransfer.getData("text/plain");

    setDraggingOver(null);

    if (!noteId || !onMoveNoteToFolder) return;

    const note = safeNotes.find((item) => item.id === noteId);
    if (note && (note.folderId ?? null) === folderId) return;

    try {
      await onMoveNoteToFolder(noteId, folderId);
      if (folderId) openPinned(folderId);
    } catch (error) {
      window.alert(
        error instanceof Error ? error.message : "Could not move note.",
      );
    }
  }

  /* ------------------------------- Small helpers ----------------------------- */

  function showAllNotes() {
    onSelectFolder?.(null);
    onShowNotes();
  }

  function newNoteIn(folderId: string | null) {
    if (folderId) openPinned(folderId);
    onNewNote?.(folderId);
  }

  function openMenuFromButton(
    event: React.MouseEvent<HTMLElement>,
    folder: LocalFolder,
  ) {
    event.stopPropagation();
    event.preventDefault();

    if (event.type === "contextmenu") {
      setMenu({ folder, x: event.clientX, y: event.clientY });
      return;
    }

    const rect = event.currentTarget.getBoundingClientRect();
    setMenu({ folder, x: rect.left, y: rect.bottom + 4 });
  }

  /* ------------------------------ Collection row ----------------------------- */

  function renderCollection(folder: LocalFolder) {
    const folderNotes = notesByFolder.get(folder.id) ?? [];
    const isEditing = editingId === folder.id;
    const expanded = pinnedOpen.has(folder.id) || hoverId === folder.id;
    const isDropTarget = draggingOver === folder.id;
    const menuOpen = menu?.folder.id === folder.id;

    return (
      <div
        key={folder.id}
        onMouseEnter={() => hoverEnter(folder.id)}
        onMouseLeave={() => hoverLeave(folder.id)}
        onDragEnter={(event) => {
          if (isNoteDrag(event)) hoverEnter(folder.id);
        }}
        onDragOver={(event) => {
          if (!isNoteDrag(event)) return;
          event.preventDefault();
          event.dataTransfer.dropEffect = "move";
          setDraggingOver(folder.id);
        }}
        onDragLeave={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
            setDraggingOver((current) =>
              current === folder.id ? null : current,
            );
          }
        }}
        onDrop={(event) => void dropNote(event, folder.id)}
        className={`rounded-lg transition-colors ${
          isDropTarget ? "bg-[var(--active)] ring-1 ring-[var(--accent)]" : ""
        }`}
      >
        {isEditing ? (
          <div className="px-1 py-1">
            <div className="flex items-center gap-2 px-1.5">
              <Folder size={15} className="shrink-0 text-[var(--muted)]" />
              <input
                autoFocus
                value={editingValue}
                onFocus={(event) => event.target.select()}
                onChange={(event) => {
                  setEditingValue(event.target.value);
                  setEditError(null);
                }}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.preventDefault();
                    void commitRename(folder);
                  } else if (event.key === "Escape") {
                    event.preventDefault();
                    closeEditor();
                  }
                }}
                onBlur={() => {
                  if (editingIdRef.current !== folder.id) return;
                  void commitRename(folder, true);
                }}
                aria-label="Collection name"
                className={`min-w-0 flex-1 rounded-md border bg-[var(--surface)] px-2 py-1 text-[13px] text-[var(--foreground)] outline-none ${
                  editError ? "border-red-500" : "border-[var(--accent)]"
                }`}
              />
            </div>

            {editError && (
              <p className="px-2 pl-8 pt-1 text-[11px] text-red-500">
                {editError}
              </p>
            )}
          </div>
        ) : (
          <div
            className="group relative"
            onContextMenu={(event) => openMenuFromButton(event, folder)}
          >
            <button
              type="button"
              onClick={() => toggleOpen(folder.id)}
              aria-expanded={expanded}
              className={`${navButton} ${
                expanded
                  ? "text-[var(--foreground)] hover:bg-[var(--hover)]"
                  : inactiveStyle
              }`}
            >
              <ChevronRight
                size={12}
                className={`shrink-0 transition-transform duration-200 ${
                  expanded ? "rotate-90" : ""
                }`}
              />
              {expanded ? (
                <FolderOpen size={15} className="shrink-0" />
              ) : (
                <Folder size={15} className="shrink-0" />
              )}
              <span className="min-w-0 flex-1 truncate text-left">
                {folder.name}
              </span>
              {folder.isPublic ? (
                <span title="Public collection" className="shrink-0 text-emerald-500">
                  <Globe size={11} />
                </span>
              ) : folder.isPrivate === false ? (
                <span title="Shared collection" className="shrink-0 text-[var(--accent)]">
                  <Users size={11} />
                </span>
              ) : null}
              {showItemCounts && (
                <span
                  className={`text-[11px] tabular-nums opacity-70 transition-opacity ${
                    menuOpen
                      ? "opacity-0"
                      : "group-hover:opacity-0 [@media(hover:none)]:opacity-0"
                  }`}
                >
                  {folderNotes.length}
                </span>
              )}
            </button>

            <div
              className={`absolute right-1 top-1/2 flex -translate-y-1/2 items-center gap-0.5 transition-opacity ${
                menuOpen
                  ? "opacity-100"
                  : "opacity-0 focus-within:opacity-100 group-hover:opacity-100 [@media(hover:none)]:opacity-100"
              }`}
            >
              <button
                type="button"
                title="New note in this collection"
                aria-label={`New note in ${folder.name}`}
                onClick={(event) => {
                  event.stopPropagation();
                  newNoteIn(folder.id);
                }}
                className={miniButton}
              >
                <Plus size={14} />
              </button>

              <button
                type="button"
                title="Collection options"
                aria-label={`Options for ${folder.name}`}
                onClick={(event) => openMenuFromButton(event, folder)}
                className={miniButton}
              >
                <MoreHorizontal size={14} />
              </button>
            </div>
          </div>
        )}

        {/* Notes inside the collection (animated open/close) */}
        <div
          aria-hidden={!expanded}
          className={`grid transition-[grid-template-rows,opacity,visibility] duration-200 ease-out ${
            expanded && !isEditing
              ? "visible grid-rows-[1fr] opacity-100"
              : "invisible grid-rows-[0fr] opacity-0"
          }`}
        >
          <div className="overflow-hidden">
            <div className="ml-[17px] border-l border-[var(--border)] pb-1 pl-1.5 pt-0.5">
              <NoteList
                notes={folderNotes}
                allNotes={activeNotes}
                selectedNoteId={activeView === "notes" ? selectedNoteId : null}
                onSelectNote={onSelectNote}
                onOpenNoteMenu={onOpenNoteMenu}
                onCreateSubpage={onCreateSubpage}
                onMoveNoteToFolder={onMoveNoteToFolder}
                className="space-y-0.5"
                emptyMessage="Drop pages here"
              />
            </div>
          </div>
        </div>
      </div>
    );
  }

  /* -------------------------- Hover preview (Notion) ------------------------- */

  function openHoverPreview() {
    if (previewLeaveTimerRef.current) clearTimeout(previewLeaveTimerRef.current);
    if (previewEnterTimerRef.current) clearTimeout(previewEnterTimerRef.current);
    previewEnterTimerRef.current = setTimeout(() => {
      setHoverPreviewOpen(true);
    }, 60);
  }

  function closeHoverPreviewDelayed() {
    if (previewEnterTimerRef.current) clearTimeout(previewEnterTimerRef.current);
    if (previewLeaveTimerRef.current) clearTimeout(previewLeaveTimerRef.current);
    previewLeaveTimerRef.current = setTimeout(() => {
      if (accountMenuOpen || createMenuOpen || menu || editingIdRef.current) {
        return;
      }
      setHoverPreviewOpen(false);
    }, 240);
  }

  function openCreateMenuHover() {
    if (createMenuLeaveRef.current) clearTimeout(createMenuLeaveRef.current);
    if (createMenuEnterRef.current) clearTimeout(createMenuEnterRef.current);
    createMenuEnterRef.current = setTimeout(() => setCreateMenuOpen(true), 90);
  }

  function closeCreateMenuHover() {
    if (createMenuEnterRef.current) clearTimeout(createMenuEnterRef.current);
    if (createMenuLeaveRef.current) clearTimeout(createMenuLeaveRef.current);
    createMenuLeaveRef.current = setTimeout(() => setCreateMenuOpen(false), 220);
  }

  /* ------------------------------- Collapsed view (Notion) ------------------- */

  const isCollapsedDesktop = collapsed && !isMobileDrawer;

  const sidebarContent = (floatingPreview: boolean) => (
    <aside
      data-testid={floatingPreview ? "sidebar-floating-preview" : "sidebar-panel"}
      onMouseEnter={floatingPreview ? openHoverPreview : undefined}
      onMouseLeave={floatingPreview ? closeHoverPreviewDelayed : undefined}
      className={
        floatingPreview
          ? "fixed left-2 top-12 z-[95] flex max-h-[calc(100dvh-64px)] w-[var(--sidebar-width)] flex-col overflow-visible rounded-2xl border border-[var(--border)] bg-[var(--sidebar-background)] text-[var(--foreground)] shadow-2xl ds-popover-enter"
          : "flex h-dvh w-[var(--sidebar-width)] shrink-0 flex-col border-r border-[var(--border)] bg-[var(--sidebar-background)] text-[var(--foreground)] transition-[width] duration-200"
      }
    >
      {/* Brand Header + Quick Create (+) + Collapse/Lock */}
      <div className="flex h-[var(--topbar-height)] shrink-0 items-center justify-between gap-1 border-b border-[var(--border)]/60 px-3">
        <button
          type="button"
          onClick={() => {
            (onShowHome ?? showAllNotes)();
            if (floatingPreview) setHoverPreviewOpen(false);
          }}
          className="flex min-w-0 items-center gap-2 rounded-md px-1 py-0.5 text-left text-[15px] font-semibold tracking-tight hover:bg-[var(--hover)]"
        >
          <Image
            src="/icons/smriti-icon-192.png"
            alt=""
            width={20}
            height={20}
            unoptimized
            className="h-5 w-5 shrink-0 rounded-[5px] shadow-2xs"
          />
          <span className="truncate">Smriti Notes</span>
        </button>

        <div className="flex shrink-0 items-center gap-0.5">
          {/* Top-bar + Create New Menu (hover or click) */}
          <div
            ref={createMenuWrapRef}
            className="relative"
            onMouseEnter={openCreateMenuHover}
            onMouseLeave={closeCreateMenuHover}
          >
            <button
              type="button"
              data-testid="sidebar-quick-create-btn"
              onClick={() => setCreateMenuOpen((prev) => !prev)}
              title="Create new page, sketch, or workbench"
              aria-label="Create new item"
              aria-expanded={createMenuOpen}
              className={miniButton + " h-7 w-7"}
            >
              <Plus size={16} />
            </button>

            {createMenuOpen && (
              <div
                role="menu"
                aria-label="Create new"
                data-testid="sidebar-quick-create-menu"
                className="ds-popover ds-popover-enter absolute right-0 top-[calc(100%+4px)] z-[110] w-52 p-1.5 text-[var(--foreground)]"
              >
                <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-[var(--muted)]">
                  Create new
                </div>
                <button
                  type="button"
                  role="menuitem"
                  data-testid="quick-create-page-btn"
                  onClick={() => {
                    setCreateMenuOpen(false);
                    if (floatingPreview) setHoverPreviewOpen(false);
                    newNoteIn(null);
                  }}
                  className="flex w-full items-center gap-2.5 rounded-[var(--radius-sm)] px-2.5 py-2 text-left text-xs font-medium transition-colors hover:bg-[var(--hover)]"
                >
                  <FileText size={14} className="shrink-0 text-[var(--muted)]" />
                  <span>New page</span>
                </button>

                {onNewSketchbook && (
                  <button
                    type="button"
                    role="menuitem"
                    data-testid="quick-create-sketch-btn"
                    onClick={() => {
                      setCreateMenuOpen(false);
                      if (floatingPreview) setHoverPreviewOpen(false);
                      onNewSketchbook(null);
                    }}
                    className="flex w-full items-center gap-2.5 rounded-[var(--radius-sm)] px-2.5 py-2 text-left text-xs font-medium transition-colors hover:bg-[var(--hover)]"
                  >
                    <SketchPageIcon
                      size={14}
                      className="shrink-0 text-[var(--accent)]"
                    />
                    <span>New sketch page</span>
                  </button>
                )}

                {(onNewWorkbench || onShowWorkbench) && (
                  <button
                    type="button"
                    role="menuitem"
                    data-testid="quick-create-workbench-btn"
                    onClick={() => {
                      setCreateMenuOpen(false);
                      if (floatingPreview) setHoverPreviewOpen(false);
                      if (onNewWorkbench) {
                        onNewWorkbench();
                      } else {
                        onShowWorkbench?.();
                      }
                    }}
                    className="flex w-full items-center gap-2.5 rounded-[var(--radius-sm)] px-2.5 py-2 text-left text-xs font-medium transition-colors hover:bg-[var(--hover)]"
                  >
                    <LayoutGrid
                      size={14}
                      className="shrink-0 text-[var(--accent)]"
                    />
                    <span>New workbench</span>
                  </button>
                )}
              </div>
            )}
          </div>

          {!isMobileDrawer && (
            <button
              type="button"
              data-testid={
                floatingPreview ? "sidebar-lock-open-btn" : "sidebar-collapse-btn"
              }
              onClick={() => {
                if (floatingPreview) {
                  setCollapsed(false);
                  setHoverPreviewOpen(false);
                } else {
                  setCollapsed(true);
                  setHoverPreviewOpen(false);
                }
              }}
              title={
                floatingPreview
                  ? "Lock sidebar open (Ctrl+\\)"
                  : "Collapse sidebar (Ctrl+\\)"
              }
              aria-label={
                floatingPreview ? "Lock sidebar open" : "Collapse sidebar"
              }
              className={miniButton + " h-7 w-7"}
            >
              {floatingPreview ? (
                <ChevronsRight size={16} />
              ) : (
                <PanelLeftClose size={16} />
              )}
            </button>
          )}
        </div>
      </div>

      {/* Primary Workspace Navigation */}
      <div className="shrink-0 space-y-0.5 px-2 pb-2 pt-1.5">
        <button
          type="button"
          onClick={onShowHome ?? showAllNotes}
          className={`${navButton} ${
            activeView === "home" ? activeStyle : inactiveStyle
          }`}
        >
          <Home size={15} className="ml-1 shrink-0" />
          <span>Home</span>
        </button>

        {onShowLibrary && (
          <button
            type="button"
            onClick={onShowLibrary}
            className={`${navButton} ${
              libraryOpen ? activeStyle : inactiveStyle
            }`}
          >
            <Library size={15} className="ml-1 shrink-0" />
            <span>Library</span>
          </button>
        )}

        {onShowWorkbench && (
          <button
            type="button"
            onClick={onShowWorkbench}
            className={`${navButton} ${
              activeView === "workbench" ? activeStyle : inactiveStyle
            }`}
          >
            <LayoutGrid size={15} className="ml-1 shrink-0" />
            <span>Workbench</span>
          </button>
        )}

        <button
          type="button"
          onClick={() => onOpenSearch?.()}
          className={`${navButton} ${inactiveStyle}`}
        >
          <Search size={15} className="ml-1 shrink-0" />
          <span>Search</span>
          <span className="ml-auto rounded border border-[var(--border)] bg-[var(--surface)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--muted)]">
            Ctrl+K
          </span>
        </button>
      </div>

      {/* Scrollable navigation */}
      <div className="smriti-scroll min-h-0 flex-1 overflow-y-auto px-2 pb-3 pt-2">
        <>
            {/* -------------------------------- Pinned ------------------------------- */}
            {pinnedNotes.length > 0 && (
              <section className="mb-5">
                <div
                  className={`flex items-center gap-1.5 px-2.5 pb-1.5 pt-1 ${sectionLabel}`}
                >
                  <Pin size={12} />
                  <span>Pinned</span>
                  {showItemCounts && (
                    <span className="ml-auto font-normal">
                      {pinnedNotes.length}
                    </span>
                  )}
                </div>

                <NoteList
                  notes={pinnedNotes}
                  selectedNoteId={activeView === "notes" ? selectedNoteId : null}
                  onSelectNote={onSelectNote}
                  onOpenNoteMenu={onOpenNoteMenu}
                  onMoveNoteToFolder={onMoveNoteToFolder}
                  flat
                  className="space-y-0.5"
                />
              </section>
            )}

            {/* ------------------------------ Collections ----------------------------- */}
            <section className="mb-5">
              <div className="group flex items-center justify-between pr-1">
                <button
                  type="button"
                  onClick={() => setCollectionsOpen((open) => !open)}
                  aria-expanded={collectionsOpen}
                  className={`flex items-center gap-1.5 rounded-md px-2.5 pb-1.5 pt-1 transition-colors hover:text-[var(--foreground)] ${sectionLabel}`}
                >
                  <ChevronRight
                    size={12}
                    className={`transition-transform duration-200 ${
                      collectionsOpen ? "rotate-90" : ""
                    }`}
                  />
                  <span>Collections</span>
                </button>

                {onCreateFolder && (
                  <button
                    type="button"
                    onClick={() => void createCollection()}
                    title="New collection"
                    aria-label="New collection"
                    className={`${miniButton} ${showOnHover}`}
                  >
                    <Plus size={14} />
                  </button>
                )}
              </div>

              {collectionsOpen && (
                <div className="space-y-0.5">
                  {collections.map(renderCollection)}

                  {collections.length === 0 && onCreateFolder && (
                    <button
                      type="button"
                      onClick={() => void createCollection()}
                      className="flex w-full items-center gap-2 rounded-lg border border-dashed border-[var(--border)] px-3 py-2.5 text-left text-xs text-[var(--muted)] transition-colors hover:bg-[var(--hover)] hover:text-[var(--foreground)]"
                    >
                      <Plus size={13} />
                      New collection
                    </button>
                  )}
                </div>
              )}
            </section>

            {/* ---------------------------------- Notes -------------------------------- */}
            <section
              onDragOver={(event) => {
                if (!isNoteDrag(event)) return;
                event.preventDefault();
                event.dataTransfer.dropEffect = "move";
                setDraggingOver(LOOSE);
              }}
              onDragLeave={(event) => {
                if (
                  !event.currentTarget.contains(event.relatedTarget as Node | null)
                ) {
                  setDraggingOver((current) =>
                    current === LOOSE ? null : current,
                  );
                }
              }}
              onDrop={(event) => void dropNote(event, null)}
              className={`rounded-lg transition-colors ${
                draggingOver === LOOSE
                  ? "bg-[var(--hover)] ring-1 ring-[var(--accent)]"
                  : ""
              }`}
            >
              <div
                className={`flex items-center gap-1.5 px-2.5 pb-1.5 pt-1 ${sectionLabel}`}
              >
                <FileText size={12} />
                <span>Recent</span>
                {showItemCounts && (
                  <span className="ml-auto font-normal">{looseNotes.length}</span>
                )}
              </div>

              <NoteList
                notes={looseNotes}
                allNotes={activeNotes}
                selectedNoteId={activeView === "notes" ? selectedNoteId : null}
                onSelectNote={onSelectNote}
                onOpenNoteMenu={onOpenNoteMenu}
                onCreateSubpage={onCreateSubpage}
                onMoveNoteToFolder={onMoveNoteToFolder}
                className="space-y-0.5"
                emptyMessage={
                  collections.length > 0 && activeNotes.length > 0
                    ? "All pages are in collections."
                    : "No pages yet."
                }
              />
            </section>

            {/* ------------------------------ Shared with me ---------------------------- */}
            {sharedNotes.length > 0 && (
              <section data-testid="sidebar-shared-section" className="pt-1">
                <div
                  className={`flex items-center gap-1.5 px-2.5 pb-1.5 pt-1 ${sectionLabel}`}
                >
                  <Users size={12} />
                  <span>Shared with me</span>
                  {showItemCounts && (
                    <span className="ml-auto font-normal">
                      {sharedNotes.length}
                    </span>
                  )}
                </div>

                <NoteList
                  notes={sharedNotes}
                  allNotes={safeNotes.filter((n) => !n.isTrashed)}
                  selectedNoteId={
                    activeView === "notes" || activeView === "workbench"
                      ? selectedNoteId
                      : null
                  }
                  onSelectNote={onSelectNote}
                  onOpenNoteMenu={onOpenNoteMenu}
                  onCreateSubpage={onCreateSubpage}
                  className="space-y-0.5"
                  emptyMessage="No shared documents."
                />
              </section>
            )}
          </>
      </div>

      {/* Bottom Notion-style footer bar: [Account + Status Icon v] [Trash] */}
      <div className="relative shrink-0 border-t border-[var(--border)] p-2">
        <div className="flex items-center gap-1">
          <button
            ref={accountBtnRef}
            type="button"
            data-testid="sidebar-account-pill"
            onClick={() => {
              setAccountMenuOpen((prev) => !prev);
            }}
            title={
              syncState === "offline"
                ? "Offline"
                : syncUser
                  ? `${syncUser.name || syncUser.email}`
                  : "Local workspace"
            }
            aria-label="Account and sync menu"
            aria-expanded={accountMenuOpen}
            className={`flex min-w-0 flex-1 items-center gap-2 rounded-lg px-2 py-1.5 text-left transition-colors ${
              accountMenuOpen
                ? "bg-[var(--active)] text-[var(--foreground)]"
                : "text-[var(--foreground)] hover:bg-[var(--hover)]"
            }`}
          >
            <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded bg-[var(--surface-subtle)] text-[10.5px] font-semibold text-[var(--foreground)] ring-1 ring-[var(--border)]">
              {(
                activeWorkspace?.name ||
                syncUser?.name ||
                syncUser?.email ||
                "S"
              )
                .charAt(0)
                .toUpperCase()}
            </span>

            <span className="min-w-0 flex-1 truncate text-[12px] font-medium">
              {activeWorkspace?.name ||
                (syncUser ? syncUser.name || syncUser.email : "Personal Workspace")}
            </span>

            {syncState === "syncing" ? (
              <Loader2
                size={14}
                aria-label="Syncing"
                className="shrink-0 animate-spin text-[var(--muted)]"
              />
            ) : syncState === "offline" ? (
              <CloudOff
                size={14}
                aria-label="Offline"
                className="shrink-0 text-[var(--muted)]"
              />
            ) : syncState === "error" ? (
              <RefreshCw
                size={14}
                aria-label="Sync error"
                className="shrink-0 text-[var(--danger)]"
              />
            ) : syncUser ? (
              <Cloud
                size={14}
                aria-label="Online"
                className="shrink-0 text-[var(--muted)]"
              />
            ) : null}

            <ChevronDown size={12} className="shrink-0 text-[var(--muted)]" />
          </button>

          <button
            type="button"
            onClick={onShowTrash}
            title="Trash"
            aria-label="Trash"
            data-testid="sidebar-trash-button"
            className={`relative flex h-10 w-10 shrink-0 items-center justify-center rounded-lg transition-colors md:h-9 md:w-9 ${
              trashOpen
                ? "bg-[var(--active)] text-[var(--foreground)]"
                : "text-[var(--muted)] hover:bg-[var(--hover)] hover:text-[var(--foreground)]"
            }`}
          >
            <Trash2 size={17} />
            {showItemCounts && safeTrashedNotes.length > 0 && (
              <span className="absolute -right-0.5 -top-0.5 rounded-full bg-[var(--accent)] px-1 text-[9px] font-semibold leading-tight text-white tabular-nums">
                {safeTrashedNotes.length}
              </span>
            )}
          </button>
        </div>

        {accountMenuOpen && (
          <div
            ref={accountMenuRef}
            role="menu"
            aria-label="Workspace and account menu"
            data-testid="sidebar-account-menu"
            className="ds-popover ds-popover-enter absolute bottom-[calc(100%+6px)] left-2 right-2 z-[120] max-h-[min(390px,calc(100dvh-110px))] overflow-y-auto overflow-x-hidden p-2 text-[var(--foreground)]"
          >
            <WorkspaceAccountPanel
              workspaces={workspaces}
              activeWorkspace={activeWorkspace}
              onSelectWorkspace={onSelectWorkspace}
              onCreateWorkspace={onCreateWorkspace}
              onRenameWorkspace={onRenameWorkspace}
              onDeleteWorkspace={onDeleteWorkspace}
              onClose={() => setAccountMenuOpen(false)}
            />
          </div>
        )}
      </div>

      {menu && (
        <CollectionMenu
          x={menu.x}
          y={menu.y}
          folder={menu.folder}
          onTogglePrivacy={async (mode) => {
            setMenu(null);
            await triggerSync();
            const res = await fetch(
              `/api/folders/${encodeURIComponent(menu.folder.id)}/sharing`,
              {
                method: "PATCH",
                credentials: "include",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(
                  mode === "PRIVATE"
                    ? { isPrivate: true, isPublic: false, sharePolicy: "PRIVATE" }
                    : mode === "PUBLIC"
                      ? { isPrivate: false, isPublic: true, sharePolicy: "VIEW" }
                      : { isPrivate: false, isPublic: false, sharePolicy: "EDIT" },
                ),
              },
            );
            if (res.ok) {
              await triggerSync();
            }
          }}
          onRename={() => startRename(menu.folder)}
          onDelete={() => void deleteCollection(menu.folder)}
          onClose={() => setMenu(null)}
        />
      )}
    </aside>
  );

  if (isCollapsedDesktop) {
    return (
      <>
        {/* Invisible left screen-edge hotzone so hovering near left expands sidebar like Notion */}
        <div
          aria-hidden="true"
          onMouseEnter={openHoverPreview}
          onMouseLeave={closeHoverPreviewDelayed}
          className="fixed left-0 top-0 z-[94] hidden h-dvh w-2.5 md:block"
        />

        {/* Notion-style top-left collapsed toggle trigger */}
        <div
          onMouseEnter={openHoverPreview}
          onMouseLeave={closeHoverPreviewDelayed}
          className="fixed left-2.5 top-2 z-[96] hidden md:block"
        >
          <button
            type="button"
            data-testid="sidebar-collapsed-trigger"
            onClick={() => {
              setCollapsed(false);
              setHoverPreviewOpen(false);
            }}
            title="Lock sidebar open (Ctrl+\)"
            aria-label="Lock sidebar open"
            className="flex h-7 w-7 items-center justify-center rounded-md text-[var(--muted)] transition-colors hover:bg-[var(--hover)] hover:text-[var(--foreground)]"
          >
            {hoverPreviewOpen ? <ChevronsRight size={17} /> : <Menu size={17} />}
          </button>
        </div>

        {hoverPreviewOpen && sidebarContent(true)}
      </>
    );
  }

  return sidebarContent(false);
}

/* ------------------------------ Collection menu ------------------------------ */

function CollectionMenu({
  x,
  y,
  folder,
  onTogglePrivacy,
  onRename,
  onDelete,
  onClose,
}: {
  x: number;
  y: number;
  folder: LocalFolder;
  onTogglePrivacy: (mode: "PRIVATE" | "SHARED" | "PUBLIC") => Promise<void>;
  onRename: () => void;
  onDelete: () => void;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState({ left: x, top: y });

  // Keep the menu fully on screen (flip above the cursor near the bottom)
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;

    const margin = 8;
    const { width, height } = el.getBoundingClientRect();

    let top = y;
    if (y + height > window.innerHeight - margin) top = y - height;

    top = Math.max(margin, Math.min(top, window.innerHeight - height - margin));

    const left = Math.max(
      margin,
      Math.min(x, window.innerWidth - width - margin),
    );

    setPosition({ left, top });
  }, [x, y]);

  useEffect(() => {
    function onMouseDown(event: MouseEvent) {
      if (event.button === 2 || (event.buttons & 2) !== 0) return;
      if (ref.current?.contains(event.target as Node)) return;
      onClose();
    }

    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }

    document.addEventListener("mousedown", onMouseDown);
    document.addEventListener("keydown", onKey);
    window.addEventListener("resize", onClose);
    window.addEventListener("scroll", onClose, true);

    return () => {
      document.removeEventListener("mousedown", onMouseDown);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", onClose);
      window.removeEventListener("scroll", onClose, true);
    };
  }, [onClose]);

  return createPortal(
    <div
      ref={ref}
      role="menu"
      onContextMenu={(e) => e.preventDefault()}
      style={{
        position: "fixed",
        left: position.left,
        top: position.top,
        zIndex: 9999,
      }}
      className="w-48 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-1.5 text-[var(--foreground)] shadow-2xl"
    >
      <button
        type="button"
        role="menuitem"
        onClick={onRename}
        className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm transition-colors hover:bg-[var(--hover)]"
      >
        <Pencil size={15} className="text-[var(--muted)]" />
        Rename
      </button>

      {folder.isPrivate !== false ? (
        <>
          <button
            type="button"
            role="menuitem"
            onClick={() => void onTogglePrivacy("SHARED")}
            className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm transition-colors hover:bg-[var(--hover)]"
          >
            <Users size={15} className="text-[var(--accent)]" />
            Make Shared folder
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => void onTogglePrivacy("PUBLIC")}
            className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm transition-colors hover:bg-[var(--hover)]"
          >
            <Globe size={15} className="text-emerald-500" />
            Make Public folder
          </button>
        </>
      ) : (
        <button
          type="button"
          role="menuitem"
          onClick={() => void onTogglePrivacy("PRIVATE")}
          className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm transition-colors hover:bg-[var(--hover)]"
        >
          <Lock size={15} className="text-[var(--muted)]" />
          Make Private folder
        </button>
      )}

      <div className="my-1 border-t border-[var(--border)]" />

      <button
        type="button"
        role="menuitem"
        onClick={onDelete}
        className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm text-red-500 transition-colors hover:bg-[color-mix(in_srgb,#ef4444_14%,transparent)]"
      >
        <Trash2 size={15} />
        Delete collection
      </button>
    </div>,
    document.body,
  );
}