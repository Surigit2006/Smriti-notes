"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

import MobileDrawer from "@/components/layout/MobileDrawer";
import MobileTopBar from "@/components/layout/MobileTopbar";
import Sidebar from "@/components/layout/Sidebar";
import HomeDashboard from "@/components/home/HomeDashboard";
import LibraryView from "@/components/library/LibraryView";
import SearchDialog from "@/components/search/SearchDialog";
import WorkbenchView from "@/components/workbench/WorkbenchView";
import NoteContextMenu from "@/components/notes/NoteContextMenu";
import NoteEditor from "@/components/notes/NoteEditor";
import SketchbookEditor from "@/components/sketchbook/SketchbookEditor";
import TrashView from "@/components/notes/TrashView";
import { useIsMobile } from "@/hooks/useIsMobile";

import type {
  LocalFolder,
  LocalNote,
  LocalStickyNote,
  LocalWorkbench,
  NoteKind,
  SketchbookMode,
  StickyColor,
} from "@/database/dexie";

import {
  createStickyNote,
  deleteStickyNote,
  getStickyNotes,
  updateStickyNote,
} from "@/database/stickyNotes";
import { subscribeRemoteSyncApplied } from "@/database/syncEngine";
import { updateWorkbench } from "@/database/workbenches";
import {
  createSketchbookSheet,
  isSketchbookNote,
  isWorkbenchSketchbook,
  noteToWorkbench,
  parseSketchbookData,
  serializeSketchbookData,
} from "@/lib/sketchbookHelpers";

import {
  createLocalFolder,
  createLocalNote,
  deleteLocalFolder,
  emptyLocalTrash,
  getLocalFolders,
  getLocalNotes,
  getTrashedNotes,
  moveLocalNoteToFolder,
  openLocalNote,
  permanentlyDeleteLocalNote,
  renameLocalFolder,
  restoreLocalNoteFromTrash,
  togglePinLocalNote,
  trashLocalFolder,
  trashLocalNote,
  updateLocalNote,
} from "@/database/notes";

interface ContextMenuState {
  note: LocalNote;
  x: number;
  y: number;
}

type ActiveView = "home" | "notes" | "library" | "workbench" | "trash";

const LAST_OPENED_NOTE_KEY = "smriti-last-opened-note";

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export default function HomePage() {
  const [notes, setNotes] = useState<LocalNote[]>([]);
  const [stickyNotes, setStickyNotes] = useState<LocalStickyNote[]>([]);
  const [activeWorkbenchId, setActiveWorkbenchId] = useState<string | null>(
    null,
  );
  const [activeNoteId, setActiveNoteId] = useState<string | null>(null);

  const [trashedNotes, setTrashedNotes] = useState<LocalNote[]>([]);
  const [folders, setFolders] = useState<LocalFolder[]>([]);
  const [selectedFolderId, setSelectedFolderId] = useState<string | null>(null);

  const [activeView, setActiveView] = useState<ActiveView>("home");
  const [searchOpen, setSearchOpen] = useState(false);
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null);
  const [isHydrated, setIsHydrated] = useState(false);

  // Phone layout: the sidebar lives in a slide-over drawer
  const isMobile = useIsMobile();
  const [drawerOpen, setDrawerOpen] = useState(false);

  const closeDrawer = useCallback(() => setDrawerOpen(false), []);

  // Leaving phone width closes the drawer without cascading effects
  if (!isMobile && drawerOpen) {
    setDrawerOpen(false);
  }

  const workbenches = useMemo(
    () =>
      notes
        .filter((n) => !n.isTrashed && isWorkbenchSketchbook(n))
        .map(noteToWorkbench)
        .sort((a, b) =>
          (b.updatedAt ?? b.createdAt).localeCompare(a.updatedAt ?? a.createdAt),
        ),
    [notes],
  );

  const activeNote = notes.find((note) => note.id === activeNoteId) ?? null;
  const activeWorkbench =
    workbenches.find((wb) => wb.id === activeWorkbenchId) ??
    workbenches[0] ??
    null;

  // Reload notes and trash after note actions.
  const loadNotes = useCallback(async () => {
    const [localNotes, trashNotes] = await Promise.all([
      getLocalNotes(),
      getTrashedNotes(),
    ]);

    setNotes(localNotes);
    setTrashedNotes(trashNotes);

    return { localNotes, trashNotes };
  }, []);

  // Reload folders after folder actions.
  const loadFolders = useCallback(async () => {
    const localFolders = await getLocalFolders();
    setFolders(localFolders);
    return localFolders;
  }, []);

  // Load IndexedDB data and restore the previously open note.
  useEffect(() => {
    let cancelled = false;

    async function loadInitialData() {
      try {
        const [localNotes, trashNotes, localFolders, localStickies] =
          await Promise.all([
            getLocalNotes(),
            getTrashedNotes(),
            getLocalFolders(),
            getStickyNotes(),
          ]);

        if (cancelled) return;

        setNotes(localNotes);
        setTrashedNotes(trashNotes);
        setFolders(localFolders);
        setStickyNotes(localStickies);
        const firstWb = localNotes.find((n) => isWorkbenchSketchbook(n));
        if (firstWb) {
          setActiveWorkbenchId(firstWb.id);
        }

        const savedNoteId = localStorage.getItem(LAST_OPENED_NOTE_KEY);

        if (savedNoteId) {
          const savedNote = localNotes.find((note) => note.id === savedNoteId);

          if (savedNote && !savedNote.isTrashed) {
            await openLocalNote(savedNote.id);

            if (cancelled) return;

            setActiveNoteId(savedNote.id);
            setSelectedFolderId(savedNote.folderId ?? null);
            setActiveView("notes");
          } else {
            localStorage.removeItem(LAST_OPENED_NOTE_KEY);
          }
        }
      } catch (error) {
        console.error("Failed to load Smriti data:", error);
      } finally {
        if (!cancelled) {
          setIsHydrated(true);
        }
      }
    }

    void loadInitialData();

    const unsubscribeSync = subscribeRemoteSyncApplied(() => {
      void Promise.all([
        getLocalNotes(),
        getTrashedNotes(),
        getLocalFolders(),
        getStickyNotes(),
      ]).then(([localNotes, trashNotes, localFolders, localStickies]) => {
        if (cancelled) return;
        setNotes(localNotes);
        setTrashedNotes(trashNotes);
        setFolders(localFolders);
        setStickyNotes(localStickies);
      });
    });

    return () => {
      cancelled = true;
      unsubscribeSync();
    };
  }, []);

  // Close the context menu when clicking elsewhere.
  useEffect(() => {
    function closeMenu() {
      setContextMenu(null);
    }

    window.addEventListener("click", closeMenu);

    return () => {
      window.removeEventListener("click", closeMenu);
    };
  }, []);

  // Global Ctrl+K / Cmd+K shortcut for Search Dialog.
  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (
        (event.metaKey || event.ctrlKey) &&
        event.key.toLowerCase() === "k" &&
        !event.defaultPrevented
      ) {
        event.preventDefault();
        setDrawerOpen(false);
        setContextMenu(null);
        setSearchOpen((open) => !open);
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  // Persist the active note.
  useEffect(() => {
    if (!isHydrated) return;

    if (activeNoteId) {
      localStorage.setItem(LAST_OPENED_NOTE_KEY, activeNoteId);
    } else {
      localStorage.removeItem(LAST_OPENED_NOTE_KEY);
    }
  }, [activeNoteId, isHydrated]);

  // Open an existing note.
  async function handleOpenNote(note: LocalNote) {
    if (note.isTrashed) return;

    setDrawerOpen(false);
    setActiveView("notes");
    setActiveNoteId(note.id);
    if (isWorkbenchSketchbook(note)) {
      setActiveWorkbenchId(note.id);
    }
    setSelectedFolderId(note.folderId ?? null);

    try {
      await openLocalNote(note.id);

      const now = new Date().toISOString();

      setNotes((current) =>
        current.map((item) =>
          item.id === note.id ? { ...item, lastOpenedAt: now } : item,
        ),
      );
    } catch (error) {
      console.error("Could not open note:", error);
      window.alert("Could not open this note. Please try again.");
    }
  }

  // Create a note, optionally inside a folder or as a subpage of a parent note.
  async function handleNewNote(
    folderId?: string | null,
    parentId?: string | null,
  ) {
    try {
      setDrawerOpen(false);

      const newNote = await createLocalNote(
        parentId ? "Untitled Subpage" : "Untitled Page",
        "",
        folderId ?? null,
        parentId ?? null,
      );

      setNotes((current) => [
        newNote,
        ...current.filter((item) => item.id !== newNote.id),
      ]);

      setSelectedFolderId(newNote.folderId ?? null);
      setActiveNoteId(newNote.id);
      setActiveView("notes");
      setContextMenu(null);

      localStorage.setItem(LAST_OPENED_NOTE_KEY, newNote.id);
      return newNote;
    } catch (error) {
      console.error("Could not create note:", error);
      window.alert(
        error instanceof Error ? error.message : "Could not create a new note.",
      );
      return null;
    }
  }

  async function handleNewSketchbook(
    folderId?: string | null,
    parentId?: string | null,
  ) {
    try {
      setDrawerOpen(false);

      const newNote = await createLocalNote(
        parentId ? "Untitled Sketchbook" : "Untitled Sketchbook",
        "",
        folderId ?? null,
        parentId ?? null,
        {
          kind: "sketchbook",
          sketchbookMode: "notebook",
        },
      );

      setNotes((current) => [
        newNote,
        ...current.filter((item) => item.id !== newNote.id),
      ]);

      setSelectedFolderId(newNote.folderId ?? null);
      setActiveNoteId(newNote.id);
      setActiveView("notes");
      setContextMenu(null);

      localStorage.setItem(LAST_OPENED_NOTE_KEY, newNote.id);
      return newNote;
    } catch (error) {
      console.error("Could not create sketchbook:", error);
      window.alert(
        error instanceof Error
          ? error.message
          : "Could not create a new sketchbook.",
      );
      return null;
    }
  }

  async function handleCreateSubpage(
    parentId: string,
    title = "Untitled Subpage",
    options?: { openAfterCreate?: boolean; kind?: NoteKind },
  ): Promise<LocalNote | null> {
    try {
      setDrawerOpen(false);
      const parent = notes.find((n) => n.id === parentId);
      const kind = options?.kind ?? "note";
      const fallbackTitle =
        kind === "sketchbook" ? "Untitled Sketchbook" : "Untitled Subpage";
      const newNote = await createLocalNote(
        title.trim() || fallbackTitle,
        "",
        parent?.folderId ?? null,
        parentId,
        kind === "sketchbook"
          ? { kind: "sketchbook", sketchbookMode: "notebook" }
          : undefined,
      );

      setNotes((current) => [
        newNote,
        ...current.filter((item) => item.id !== newNote.id),
      ]);

      if (options?.openAfterCreate !== false) {
        setSelectedFolderId(newNote.folderId ?? null);
        setActiveNoteId(newNote.id);
        setActiveView("notes");
        localStorage.setItem(LAST_OPENED_NOTE_KEY, newNote.id);
      }

      setContextMenu(null);
      return newNote;
    } catch (error) {
      console.error("Could not create subpage:", error);
      window.alert(
        error instanceof Error ? error.message : "Could not create subpage.",
      );
      return null;
    }
  }

  function handleOpenNoteById(noteId: string) {
    const target = notes.find((n) => n.id === noteId && !n.isTrashed);
    if (target) {
      void handleOpenNote(target);
    }
  }

  // Save editor changes.
  async function handleNoteChange(
    noteId: string,
    changes: Partial<Omit<LocalNote, "id" | "createdAt">>,
  ) {
    await updateLocalNote(noteId, changes);

    const now = new Date().toISOString();

    const applyChanges = (note: LocalNote): LocalNote =>
      note.id === noteId
        ? {
            ...note,
            ...changes,
            updatedAt: now,
            syncStatus: "pending",
          }
        : note;

    setNotes((current) => current.map(applyChanges));
  }

  // Sidebar navigation.
  function handleShowHome() {
    setDrawerOpen(false);
    setActiveView("home");
    setContextMenu(null);
  }

  function handleShowNotes() {
    setDrawerOpen(false);
    setActiveView("notes");
    setContextMenu(null);
  }

  function handleShowLibrary() {
    setDrawerOpen(false);
    setActiveView("library");
    setContextMenu(null);
  }

  function handleShowWorkbench() {
    setDrawerOpen(false);
    setActiveView("workbench");
    setContextMenu(null);
  }

  function handleOpenWorkbenchById(id: string) {
    setDrawerOpen(false);
    setActiveWorkbenchId(id);
    setActiveView("workbench");
    setContextMenu(null);
  }

  function handleOpenCollection(folderId: string) {
    setDrawerOpen(false);
    setSelectedFolderId(folderId);
    setContextMenu(null);
    const firstNote = notes.find(
      (n) => !n.isTrashed && n.folderId === folderId,
    );
    if (firstNote) {
      void handleOpenNote(firstNote);
    } else {
      setActiveView("notes");
    }
  }

  function handleOpenSearch() {
    setDrawerOpen(false);
    setContextMenu(null);
    setSearchOpen(true);
  }

  async function handleCreateWorkbench(title?: string) {
    const created = await createLocalNote(
      title?.trim() || "Untitled Workbench",
      "",
      null,
      null,
      {
        kind: "sketchbook",
        sketchbookMode: "workbench",
      },
    );
    setNotes((current) => [created, ...current]);
    setActiveWorkbenchId(created.id);
    setActiveView("workbench");
  }

  function handleUpdateWorkbench(
    id: string,
    changes: Partial<
      Pick<LocalWorkbench, "title" | "cards" | "edges" | "strokes" | "viewport">
    >,
  ) {
    void updateWorkbench(id, changes);
    const now = new Date().toISOString();
    setNotes((current) =>
      current.map((note) => {
        if (note.id !== id) return note;
        const data = parseSketchbookData(note.sketchbookData, "workbench");
        const nextData = {
          ...data,
          mode: "workbench" as const,
          cards: changes.cards ?? data.cards,
          edges: changes.edges ?? data.edges,
          strokes: changes.strokes ?? data.strokes,
          viewport: changes.viewport ?? data.viewport,
        };
        return {
          ...note,
          ...(changes.title !== undefined ? { title: changes.title } : {}),
          kind: "sketchbook",
          sketchbookData: serializeSketchbookData(nextData),
          updatedAt: now,
          syncStatus: "pending",
        };
      }),
    );
  }

  async function handleDeleteWorkbench(id: string) {
    await trashLocalNote(id);
    const { localNotes } = await loadNotes();
    if (activeWorkbenchId === id) {
      const nextWb = localNotes.find((n) => isWorkbenchSketchbook(n));
      setActiveWorkbenchId(nextWb?.id ?? null);
    }
    if (activeNoteId === id) {
      setActiveNoteId(null);
    }
  }

  async function handleSwitchSketchbookMode(
    noteId: string,
    targetMode: SketchbookMode,
  ) {
    const target = notes.find((n) => n.id === noteId);
    if (!target) return;
    const data = parseSketchbookData(target.sketchbookData, targetMode);
    const nextData = {
      ...data,
      mode: targetMode,
      layoutMode:
        targetMode === "workbench"
          ? ("infinite" as const)
          : data.layoutMode === "infinite" && data.sheets.length > 0
            ? ("vertical" as const)
            : data.layoutMode,
      sheets:
        targetMode === "notebook" && data.sheets.length === 0
          ? [createSketchbookSheet("grid")]
          : data.sheets,
    };

    await handleNoteChange(noteId, {
      kind: "sketchbook",
      sketchbookData: serializeSketchbookData(nextData),
    });

    if (targetMode === "workbench") {
      setActiveWorkbenchId(noteId);
      setActiveView("workbench");
    } else {
      setActiveNoteId(noteId);
      setActiveView("notes");
    }
  }

  // Sticky notes handlers
  async function handleCreateSticky(color: StickyColor = "amber") {
    const created = await createStickyNote("", color);
    setStickyNotes((current) => [created, ...current]);
  }

  async function handleUpdateSticky(
    id: string,
    changes: Partial<Pick<LocalStickyNote, "content" | "color" | "isPinned">>,
  ) {
    await updateStickyNote(id, changes);
    const now = new Date().toISOString();
    setStickyNotes((current) =>
      current
        .map((item) =>
          item.id === id ? { ...item, ...changes, updatedAt: now } : item,
        )
        .sort((a, b) => {
          if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1;
          return (b.updatedAt ?? b.createdAt).localeCompare(
            a.updatedAt ?? a.createdAt,
          );
        }),
    );
  }

  async function handleDeleteSticky(id: string) {
    await deleteStickyNote(id);
    setStickyNotes((current) => current.filter((item) => item.id !== id));
  }

  async function handleConvertStickyToPage(sticky: LocalStickyNote) {
    const raw = sticky.content.trim();
    const firstLine = raw.split("\n")[0]?.trim() || "Untitled Page";
    const title = firstLine.slice(0, 80);
    const bodyHtml = raw
      ? raw
          .split("\n")
          .map((line) => `<p>${escapeHtml(line)}</p>`)
          .join("")
      : "";

    const created = await createLocalNote(title, bodyHtml, null, null);
    await deleteStickyNote(sticky.id);

    setStickyNotes((current) => current.filter((item) => item.id !== sticky.id));
    setNotes((current) => [created, ...current]);
    setActiveNoteId(created.id);
    setActiveView("notes");
    localStorage.setItem(LAST_OPENED_NOTE_KEY, created.id);
  }

  function handleShowTrash() {
    setDrawerOpen(false);
    setActiveView("trash");
    setContextMenu(null);
  }

  function handleSelectFolder(folderId: string | null) {
    setSelectedFolderId(folderId);
    setActiveView("notes");
    setContextMenu(null);
  }

  // Folder CRUD and organization.
  async function handleCreateFolder(name: string) {
    await createLocalFolder(name.trim());
    await loadFolders();
  }

  async function handleRenameFolder(id: string, name: string) {
    await renameLocalFolder(id, name.trim());
    await loadFolders();
  }

  async function handleDeleteFolder(id: string) {
    await deleteLocalFolder(id);
    await Promise.all([loadFolders(), loadNotes()]);

    if (selectedFolderId === id) {
      setSelectedFolderId(null);
    }
  }

  async function handleTrashFolder(id: string) {
    await trashLocalFolder(id);
    const [, { localNotes }] = await Promise.all([loadFolders(), loadNotes()]);

    if (selectedFolderId === id) {
      setSelectedFolderId(null);
    }
    if (activeNoteId && !localNotes.some((n) => n.id === activeNoteId)) {
      setActiveNoteId(null);
    }
  }

  async function handleMoveNoteToFolder(
    noteId: string,
    folderId: string | null,
  ) {
    await moveLocalNoteToFolder(noteId, folderId);
    await loadNotes();
  }

  // Pin or unpin a note.
  async function handleTogglePin(note: LocalNote) {
    await togglePinLocalNote(note.id);
    await loadNotes();
  }

  // Move a note to Trash.
  async function handleTrash(note: LocalNote) {
    await trashLocalNote(note.id);
    const { localNotes } = await loadNotes();

    if (activeNoteId && !localNotes.some((item) => item.id === activeNoteId)) {
      setActiveNoteId(null);
    }
  }

  // Restore a trashed note.
  async function handleRestoreTrash(note: LocalNote) {
    await restoreLocalNoteFromTrash(note.id);
    await loadNotes();
    setActiveView("notes");
  }

  // Permanently delete a trashed note (and any trashed descendant subpages).
  async function handleDeletePermanently(note: LocalNote) {
    await permanentlyDeleteLocalNote(note.id);
    await loadNotes();
  }

  // Permanently delete all trashed notes in a single transaction.
  const handleEmptyTrash = async () => {
    await emptyLocalTrash();
    await loadNotes();
  };

  // Open the note context menu.
  function handleContextMenu(
    event: React.MouseEvent<HTMLButtonElement | HTMLDivElement>,
    note: LocalNote,
  ) {
    event.preventDefault();
    event.stopPropagation();

    setContextMenu({
      note,
      x: event.clientX,
      y: event.clientY,
    });
  }

  // Loading screen.
  if (!isHydrated) {
    return (
      <main className="flex h-dvh overflow-hidden bg-[var(--background)] text-[var(--foreground)]">
        <aside className="hidden w-64 shrink-0 border-r border-[var(--border)] bg-[var(--sidebar-background)] md:block">
          <div className="flex h-full flex-col p-5">
            <div className="mb-8 h-7 w-32 animate-pulse rounded-md bg-[var(--hover)]" />
            <div className="space-y-3">
              <div className="h-9 animate-pulse rounded-lg bg-[var(--hover)]" />
              <div className="h-9 animate-pulse rounded-lg bg-[var(--hover)]" />
              <div className="h-9 animate-pulse rounded-lg bg-[var(--hover)]" />
            </div>
            <div className="mt-8 space-y-3">
              <div className="h-4 w-20 animate-pulse rounded bg-[var(--hover)]" />
              <div className="h-8 animate-pulse rounded-lg bg-[var(--hover)]" />
              <div className="h-8 animate-pulse rounded-lg bg-[var(--hover)]" />
              <div className="h-8 animate-pulse rounded-lg bg-[var(--hover)]" />
            </div>
          </div>
        </aside>

        <section className="flex min-w-0 flex-1 flex-col">
          <header className="flex h-14 shrink-0 items-center border-b border-[var(--border)] bg-[var(--surface)] px-4">
            <div className="h-8 w-28 animate-pulse rounded-lg bg-[var(--hover)]" />
          </header>

          <div className="flex min-h-0 flex-1 flex-col">
            <div className="flex shrink-0 items-center justify-between border-b border-[var(--border)] px-4 py-4 sm:px-8 sm:py-5">
              <div className="h-8 w-48 animate-pulse rounded-md bg-[var(--hover)] sm:w-72" />
              <div className="h-4 w-12 animate-pulse rounded bg-[var(--hover)]" />
            </div>
            <div className="flex flex-1 items-start px-4 py-6 sm:px-8 sm:py-8">
              <div className="w-full max-w-3xl space-y-5">
                <div className="h-5 w-3/4 animate-pulse rounded bg-[var(--hover)]" />
                <div className="h-5 w-full animate-pulse rounded bg-[var(--hover)]" />
                <div className="h-5 w-5/6 animate-pulse rounded bg-[var(--hover)]" />
                <div className="h-5 w-2/3 animate-pulse rounded bg-[var(--hover)]" />
              </div>
            </div>
          </div>
        </section>
      </main>
    );
  }

  const sidebar = (
    <Sidebar
      notes={notes}
      trashedNotes={trashedNotes}
      folders={folders}
      selectedFolderId={selectedFolderId}
      selectedNoteId={activeNoteId}
      activeView={activeView}
      onSelectNote={handleOpenNote}
      onContextMenu={handleContextMenu}
      onShowHome={handleShowHome}
      onShowNotes={handleShowNotes}
      onShowLibrary={handleShowLibrary}
      onShowWorkbench={handleShowWorkbench}
      onShowTrash={handleShowTrash}
      onOpenSearch={handleOpenSearch}
      onNewNote={handleNewNote}
      onNewSketchbook={handleNewSketchbook}
      onSelectFolder={handleSelectFolder}
      onCreateFolder={handleCreateFolder}
      onRenameFolder={handleRenameFolder}
      onDeleteFolder={handleDeleteFolder}
      onTrashFolder={handleTrashFolder}
      onMoveNoteToFolder={handleMoveNoteToFolder}
      onCreateSubpage={(parentId) => {
        void handleCreateSubpage(parentId);
      }}
    />
  );

  return (
    <main className="flex h-dvh overflow-hidden bg-[var(--background)] text-[var(--foreground)]">
      {isMobile ? (
        <MobileDrawer open={drawerOpen} onClose={closeDrawer}>
          {sidebar}
        </MobileDrawer>
      ) : (
        sidebar
      )}

      <section className="flex min-w-0 flex-1 flex-col">
        {isMobile && (
          <MobileTopBar
            title={
              activeView === "trash"
                ? "Trash"
                : activeView === "library"
                  ? "Library"
                  : activeView === "workbench"
                    ? activeWorkbench?.title || "Workbench"
                    : activeView === "home" || !activeNote
                      ? "Home"
                      : activeNote.title?.trim() ||
                        (isWorkbenchSketchbook(activeNote)
                          ? "Untitled Workbench"
                          : isSketchbookNote(activeNote)
                            ? "Untitled Sketchbook"
                            : "Smriti Notes")
            }
            onOpenMenu={() => setDrawerOpen(true)}
            onNewNote={() => void handleNewNote(null)}
          />
        )}

        <div className="min-h-0 flex-1">
          {activeView === "trash" ? (
            <TrashView
              notes={trashedNotes}
              onRestore={handleRestoreTrash}
              onDeletePermanently={handleDeletePermanently}
              onEmptyTrash={handleEmptyTrash}
              onContextMenu={handleContextMenu}
            />
          ) : activeView === "library" ? (
            <LibraryView
              notes={notes}
              folders={folders}
              workbenches={workbenches}
              stickyNotes={stickyNotes}
              onOpenNote={(note) => void handleOpenNote(note)}
              onOpenWorkbenchById={handleOpenWorkbenchById}
              onOpenCollection={handleOpenCollection}
              onOpenHome={handleShowHome}
              onOpenSearch={handleOpenSearch}
              onNewNote={() => void handleNewNote(null)}
              onNewSketchbook={() => void handleNewSketchbook(null)}
              onCreateWorkbench={() => void handleCreateWorkbench()}
            />
          ) : activeView === "workbench" ? (
            <WorkbenchView
              workbenches={workbenches}
              activeWorkbench={activeWorkbench}
              notes={notes}
              onSelectWorkbench={(id) => setActiveWorkbenchId(id)}
              onCreateWorkbench={handleCreateWorkbench}
              onUpdateWorkbench={handleUpdateWorkbench}
              onDeleteWorkbench={handleDeleteWorkbench}
              onOpenNoteById={handleOpenNoteById}
              onCreateSubpage={handleCreateSubpage}
              onSwitchToNotebookMode={(id) =>
                void handleSwitchSketchbookMode(id, "notebook")
              }
            />
          ) : activeView === "home" || !activeNote ? (
            <HomeDashboard
              notes={notes}
              folders={folders}
              stickyNotes={stickyNotes}
              onOpenNote={(note) => void handleOpenNote(note)}
              onNewNote={() => void handleNewNote(null)}
              onNewSketchbook={() => void handleNewSketchbook(null)}
              onOpenWorkbench={handleShowWorkbench}
              onCreateSticky={(color) => void handleCreateSticky(color)}
              onUpdateSticky={(id, changes) =>
                void handleUpdateSticky(id, changes)
              }
              onDeleteSticky={(id) => void handleDeleteSticky(id)}
              onConvertStickyToPage={(sticky) =>
                void handleConvertStickyToPage(sticky)
              }
            />
          ) : isWorkbenchSketchbook(activeNote) ? (
            <WorkbenchView
              workbenches={workbenches}
              activeWorkbench={noteToWorkbench(activeNote)}
              notes={notes}
              onSelectWorkbench={(id) => {
                setActiveWorkbenchId(id);
                setActiveNoteId(id);
              }}
              onCreateWorkbench={handleCreateWorkbench}
              onUpdateWorkbench={handleUpdateWorkbench}
              onDeleteWorkbench={handleDeleteWorkbench}
              onOpenNoteById={handleOpenNoteById}
              onCreateSubpage={handleCreateSubpage}
              onSwitchToNotebookMode={(id) =>
                void handleSwitchSketchbookMode(id, "notebook")
              }
            />
          ) : isSketchbookNote(activeNote) ? (
            <SketchbookEditor
              key={activeNote.id}
              note={activeNote}
              notes={notes}
              folders={folders}
              onNoteChange={handleNoteChange}
              onOpenNoteById={handleOpenNoteById}
              onCreateSubpage={handleCreateSubpage}
              onSwitchToWorkbenchMode={(updatedNote) =>
                void handleSwitchSketchbookMode(updatedNote.id, "workbench")
              }
            />
          ) : (
            <NoteEditor
              key={activeNote.id}
              note={activeNote}
              notes={notes}
              folders={folders}
              onNoteChange={handleNoteChange}
              onOpenNoteById={handleOpenNoteById}
              onCreateSubpage={handleCreateSubpage}
            />
          )}
        </div>
      </section>

      <SearchDialog
        open={searchOpen}
        onClose={() => setSearchOpen(false)}
        notes={notes}
        folders={folders}
        workbenches={workbenches}
        stickyNotes={stickyNotes}
        onOpenNote={(note) => void handleOpenNote(note)}
        onOpenWorkbenchById={handleOpenWorkbenchById}
        onOpenCollection={handleOpenCollection}
        onOpenHome={handleShowHome}
        onOpenLibrary={handleShowLibrary}
        onOpenWorkbench={handleShowWorkbench}
        onOpenTrash={handleShowTrash}
        onNewNote={() => void handleNewNote(null)}
        onNewSketchbook={() => void handleNewSketchbook(null)}
        onCreateWorkbench={() => void handleCreateWorkbench()}
      />

      {contextMenu && (
        <NoteContextMenu
          note={contextMenu.note}
          x={contextMenu.x}
          y={contextMenu.y}
          onClose={() => setContextMenu(null)}
          onTogglePin={handleTogglePin}
          onTrash={handleTrash}
          onCreateSubpage={(parentNote) => {
            void handleCreateSubpage(parentNote.id);
          }}
          onCreateSketchbookSubpage={(parentNote) => {
            void handleCreateSubpage(parentNote.id, "Untitled Sketchbook", {
              kind: "sketchbook",
            });
          }}
          onRestoreFromTrash={handleRestoreTrash}
          onDeletePermanently={handleDeletePermanently}
          folders={folders}
          onMoveToFolder={(note, folderId) => {
            handleMoveNoteToFolder(note.id, folderId).catch((error) =>
              window.alert(
                error instanceof Error ? error.message : "Could not move note.",
              ),
            );
          }}
        />
      )}
    </main>
  );
}
