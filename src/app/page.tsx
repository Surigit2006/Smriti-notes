"use client";

import { useCallback, useEffect, useState } from "react";

import MobileDrawer from "@/components/layout/MobileDrawer";
import MobileTopBar from "@/components/layout/MobileTopbar";
import Sidebar from "@/components/layout/Sidebar";
import HomeDashboard from "@/components/home/HomeDashboard";
import WorkbenchView from "@/components/workbench/WorkbenchView";
import NoteContextMenu from "@/components/notes/NoteContextMenu";
import NoteEditor from "@/components/notes/NoteEditor";
import TrashView from "@/components/notes/TrashView";
import { useIsMobile } from "@/hooks/useIsMobile";

import type {
  LocalFolder,
  LocalNote,
  LocalStickyNote,
  LocalWorkbench,
  StickyColor,
} from "@/database/dexie";

import {
  createStickyNote,
  deleteStickyNote,
  getStickyNotes,
  updateStickyNote,
} from "@/database/stickyNotes";
import {
  createWorkbench,
  deleteWorkbench,
  getWorkbenches,
  updateWorkbench,
} from "@/database/workbenches";

import {
  createLocalFolder,
  createLocalNote,
  deleteLocalFolder,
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

type ActiveView = "home" | "notes" | "workbench" | "trash";

const LAST_OPENED_NOTE_KEY = "smriti-last-opened-note";

export default function HomePage() {
  const [notes, setNotes] = useState<LocalNote[]>([]);
  const [stickyNotes, setStickyNotes] = useState<LocalStickyNote[]>([]);
  const [workbenches, setWorkbenches] = useState<LocalWorkbench[]>([]);
  const [activeWorkbenchId, setActiveWorkbenchId] = useState<string | null>(
    null,
  );
  const [openedNotes, setOpenedNotes] = useState<LocalNote[]>([]);
  const [activeNoteId, setActiveNoteId] = useState<string | null>(null);

  const [trashedNotes, setTrashedNotes] = useState<LocalNote[]>([]);
  const [folders, setFolders] = useState<LocalFolder[]>([]);
  const [selectedFolderId, setSelectedFolderId] = useState<string | null>(null);

  const [previousNoteId, setPreviousNoteId] = useState<string | null>(null);
  const [activeView, setActiveView] = useState<ActiveView>("home");
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null);
  const [isHydrated, setIsHydrated] = useState(false);

  // Phone layout: the sidebar lives in a slide-over drawer
  const isMobile = useIsMobile();
  const [drawerOpen, setDrawerOpen] = useState(false);

  const closeDrawer = useCallback(() => setDrawerOpen(false), []);

  // Leaving phone width closes the drawer
  useEffect(() => {
    if (!isMobile) setDrawerOpen(false);
  }, [isMobile]);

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
        const [localNotes, trashNotes, localFolders, localStickies, localWbs] =
          await Promise.all([
            getLocalNotes(),
            getTrashedNotes(),
            getLocalFolders(),
            getStickyNotes(),
            getWorkbenches(),
          ]);

        if (cancelled) return;

        setNotes(localNotes);
        setTrashedNotes(trashNotes);
        setFolders(localFolders);
        setStickyNotes(localStickies);
        setWorkbenches(localWbs);
        if (localWbs.length > 0) {
          setActiveWorkbenchId(localWbs[0].id);
        }

        const savedNoteId = localStorage.getItem(LAST_OPENED_NOTE_KEY);

        if (savedNoteId) {
          const savedNote = localNotes.find((note) => note.id === savedNoteId);

          if (savedNote && !savedNote.isTrashed) {
            await openLocalNote(savedNote.id);

            if (cancelled) return;

            setActiveNoteId(savedNote.id);
            setOpenedNotes([savedNote]);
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

    return () => {
      cancelled = true;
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
    setSelectedFolderId(note.folderId ?? null);

    try {
      await openLocalNote(note.id);

      const now = new Date().toISOString();

      setNotes((current) =>
        current.map((item) =>
          item.id === note.id ? { ...item, lastOpenedAt: now } : item,
        ),
      );

      setOpenedNotes((current) => {
        const updatedNote = { ...note, lastOpenedAt: now };
        const exists = current.some((item) => item.id === note.id);

        return exists
          ? current.map((item) => (item.id === note.id ? updatedNote : item))
          : [...current, updatedNote];
      });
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

      setOpenedNotes((current) => [
        ...current.filter((item) => item.id !== newNote.id),
        newNote,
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

  async function handleCreateSubpage(
    parentId: string,
    title = "Untitled Subpage",
    options?: { openAfterCreate?: boolean },
  ): Promise<LocalNote | null> {
    try {
      setDrawerOpen(false);
      const parent = notes.find((n) => n.id === parentId);
      const newNote = await createLocalNote(
        title.trim() || "Untitled Subpage",
        "",
        parent?.folderId ?? null,
        parentId,
      );

      setNotes((current) => [
        newNote,
        ...current.filter((item) => item.id !== newNote.id),
      ]);

      if (options?.openAfterCreate !== false) {
        setOpenedNotes((current) => [
          ...current.filter((item) => item.id !== newNote.id),
          newNote,
        ]);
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

  // Select an already-open note.
  async function handleSelectNote(id: string) {
    const note = notes.find((item) => item.id === id);
    if (note) await handleOpenNote(note);
  }

  // Close a note tab.
  function handleCloseNote(id: string) {
    setOpenedNotes((current) => {
      const index = current.findIndex((note) => note.id === id);
      const next = current.filter((note) => note.id !== id);

      if (id === activeNoteId) {
        const replacement = next[index - 1] ?? next[index] ?? null;
        setActiveNoteId(replacement?.id ?? null);
      }

      return next;
    });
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
    setOpenedNotes((current) => current.map(applyChanges));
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

  function handleShowWorkbench() {
    setDrawerOpen(false);
    setActiveView("workbench");
    setContextMenu(null);
  }

  async function handleCreateWorkbench(title?: string) {
    const created = await createWorkbench(title);
    setWorkbenches((current) => [created, ...current]);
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
    setWorkbenches((current) =>
      current.map((wb) =>
        wb.id === id ? { ...wb, ...changes, updatedAt: now } : wb,
      ),
    );
  }

  async function handleDeleteWorkbench(id: string) {
    await deleteWorkbench(id);
    setWorkbenches((current) => {
      const next = current.filter((wb) => wb.id !== id);
      if (activeWorkbenchId === id) {
        setActiveWorkbenchId(next[0]?.id ?? null);
      }
      return next;
    });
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
          .map((line) => `<p>${line.replace(/</g, "&lt;").replace(/>/g, "&gt;")}</p>`)
          .join("")
      : "";

    const created = await createLocalNote(title, bodyHtml, null, null);
    await deleteStickyNote(sticky.id);

    setStickyNotes((current) => current.filter((item) => item.id !== sticky.id));
    setNotes((current) => [created, ...current]);
    setOpenedNotes((current) => [...current, created]);
    setActiveNoteId(created.id);
    setActiveView("notes");
    localStorage.setItem(LAST_OPENED_NOTE_KEY, created.id);
  }

  function handleShowTrash() {
    setDrawerOpen(false);

    if (activeView !== "trash") {
      setPreviousNoteId(activeNoteId);
    }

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
    await Promise.all([loadFolders(), loadNotes()]);

    if (selectedFolderId === id) {
      setSelectedFolderId(null);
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

    setOpenedNotes((current) => current.filter((item) => item.id !== note.id));

    if (activeNoteId === note.id) {
      setActiveNoteId(null);
    }

    await loadNotes();
  }

  // Restore a trashed note.
  async function handleRestoreTrash(note: LocalNote) {
    await restoreLocalNoteFromTrash(note.id);
    await loadNotes();
    setActiveView("notes");
  }

  // Permanently delete a trashed note.
  async function handleDeletePermanently(note: LocalNote) {
    await permanentlyDeleteLocalNote(note.id);

    setTrashedNotes((current) => current.filter((item) => item.id !== note.id));
  }

  // Permanently delete all trashed notes.
  const handleEmptyTrash = async () => {
    const notesToDelete = [...trashedNotes];

    for (const note of notesToDelete) {
      await handleDeletePermanently(note);
    }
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
      onShowWorkbench={handleShowWorkbench}
      onShowTrash={handleShowTrash}
      onNewNote={handleNewNote}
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
                : activeView === "workbench"
                  ? activeWorkbench?.title || "Workbench"
                  : activeView === "home" || !activeNote
                    ? "Home"
                    : activeNote.title?.trim() || "Smriti Notes"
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
            />
          ) : activeView === "home" || !activeNote ? (
            <HomeDashboard
              notes={notes}
              folders={folders}
              stickyNotes={stickyNotes}
              onOpenNote={(note) => void handleOpenNote(note)}
              onNewNote={() => void handleNewNote(null)}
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
