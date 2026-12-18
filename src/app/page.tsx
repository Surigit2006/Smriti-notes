"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import MobileDrawer from "@/components/layout/MobileDrawer";
import MobileTopBar from "@/components/layout/MobileTopbar";
import Sidebar from "@/components/layout/Sidebar";
import HomeDashboard from "@/components/home/HomeDashboard";
import LibraryView from "@/components/library/LibraryView";
import SearchDialog from "@/components/search/SearchDialog";
import WorkbenchView from "@/components/workbench/WorkbenchView";
import NoteActionsMenu from "@/components/notes/NoteActionsMenu";
import NoteEditor from "@/components/notes/NoteEditor";
import SketchbookEditor from "@/components/sketchbook/SketchbookEditor";
import TrashView from "@/components/notes/TrashView";
import { CollabRoomProvider } from "@/components/collab/CollabContext";
import { CollabChatSidebar } from "@/components/collab/CollabChatSidebar";
import { ShareModal } from "@/components/collab/ShareModal";
import { db } from "@/database/dexie";
import { useIsMobile } from "@/hooks/useIsMobile";

import type {
  LocalFolder,
  LocalNote,
  LocalStickyNote,
  LocalWorkbench,
  NoteKind,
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
  createDefaultSketchbookData,
  isSketchbookNote,
  isWorkbenchSketchbook,
  noteToWorkbench,
  parseSketchbookData,
  serializeSketchbookData,
} from "@/lib/sketchbookHelpers";
import { useOptionalSmritiSettings } from "@/settings/SettingsProvider";

import {
  deriveTitleFromNoteContent,
  deriveTitleFromSketchbook,
  isEmptyUntitledNote,
  isUntitledPlaceholder,
} from "@/lib/noteNaming";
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
  purgeEmptyUntitledNotes,
  renameLocalFolder,
  restoreLocalNoteFromTrash,
  subscribeRemoteCollabNotePatched,
  togglePinLocalNote,
  trashLocalFolder,
  trashLocalNote,
  updateLocalNote,
} from "@/database/notes";

interface NoteMenuState {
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
  const settingsCtx = useOptionalSmritiSettings();
  const defaultSketchTemplate =
    settingsCtx?.settings.defaultSketchTemplate ?? "grid";

  const [notes, setNotes] = useState<LocalNote[]>([]);
  const [draftNote, setDraftNote] = useState<LocalNote | null>(null);
  const [stickyNotes, setStickyNotes] = useState<LocalStickyNote[]>([]);
  const [activeWorkbenchId, setActiveWorkbenchId] = useState<string | null>(
    null,
  );
  const [activeNoteId, setActiveNoteId] = useState<string | null>(null);

  const draftNotesByIdRef = useRef<Map<string, LocalNote>>(new Map());
  const draftPromotionRef = useRef<Map<string, Promise<LocalNote>>>(new Map());

  const [trashedNotes, setTrashedNotes] = useState<LocalNote[]>([]);
  const [folders, setFolders] = useState<LocalFolder[]>([]);
  const [selectedFolderId, setSelectedFolderId] = useState<string | null>(null);

  const [activeView, setActiveView] = useState<ActiveView>("home");
  const [activeShareToken, setActiveShareToken] = useState<string | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [noteMenu, setNoteMenu] = useState<NoteMenuState | null>(null);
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

  const activeNote =
    (draftNote && draftNote.id === activeNoteId ? draftNote : null) ??
    notes.find((note) => note.id === activeNoteId) ??
    null;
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
        await purgeEmptyUntitledNotes();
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

        // Check URL deep link (?note=<id>&share=<token>) first before restoring last-opened note
        const urlParams =
          typeof window !== "undefined"
            ? new URLSearchParams(window.location.search)
            : null;
        const deepLinkNoteId = urlParams?.get("note")?.trim() || null;
        let deepLinkShare = urlParams?.get("share")?.trim() || null;
        if (deepLinkNoteId && typeof window !== "undefined") {
          const storageKey = `smriti-received-share-token:${deepLinkNoteId}`;
          if (deepLinkShare) {
            try {
              window.localStorage.setItem(storageKey, deepLinkShare);
            } catch {
              // Ignore storage quota errors
            }
          } else {
            try {
              deepLinkShare = window.localStorage.getItem(storageKey);
            } catch {
              // Ignore storage errors
            }
          }
        }
        if (deepLinkShare && !cancelled) {
          setActiveShareToken(deepLinkShare);
        }

        let targetNoteId = deepLinkNoteId;
        if (deepLinkNoteId) {
          let targetNote = localNotes.find((n) => n.id === deepLinkNoteId);
          if (!targetNote) {
            try {
              const qs = deepLinkShare
                ? `?shareToken=${encodeURIComponent(deepLinkShare)}`
                : "";
              const res = await fetch(
                `/api/collab/${encodeURIComponent(deepLinkNoteId)}/sync${qs}`,
                { credentials: "include" },
              );
              if (res.ok) {
                const payload = (await res.json()) as {
                  effectiveRole?: LocalNote["sharedRole"];
                  note?: {
                    id: string;
                    ownerId: string;
                    ownerName?: string | null;
                    parentId?: string | null;
                    title: string;
                    content: string;
                    kind: "note" | "sketchbook";
                    icon?: string | null;
                    cover?: string | null;
                    sketchbookData?: string | null;
                    createdAt: string;
                    updatedAt: string;
                    serverUpdatedAt?: string | null;
                  };
                };
                if (payload.note) {
                  const remoteAsLocal: LocalNote = {
                    id: payload.note.id,
                    ownerId: payload.note.ownerId,
                    ownerName: payload.note.ownerName ?? null,
                    sharedRole: payload.effectiveRole ?? "VIEWER",
                    folderId: null,
                    parentId: payload.note.parentId ?? null,
                    title: payload.note.title,
                    content: payload.note.content,
                    kind: payload.note.kind,
                    icon: payload.note.icon ?? null,
                    cover: payload.note.cover ?? null,
                    ...(payload.note.sketchbookData
                      ? { sketchbookData: payload.note.sketchbookData }
                      : {}),
                    isPinned: false,
                    isTrashed: false,
                    createdAt: payload.note.createdAt,
                    updatedAt: payload.note.updatedAt,
                    lastOpenedAt: new Date().toISOString(),
                    trashedAt: null,
                    serverUpdatedAt: payload.note.serverUpdatedAt ?? null,
                    syncStatus: "synced",
                  };
                  await db.notes.put(remoteAsLocal);
                  targetNote = remoteAsLocal;
                  if (!cancelled) {
                    setNotes((prev) => [
                      remoteAsLocal,
                      ...prev.filter((item) => item.id !== remoteAsLocal.id),
                    ]);
                  }
                }
              }
            } catch {
              // Offline or unavailable deep link falls back gracefully
            }
          }

          if (targetNote && !targetNote.isTrashed && !cancelled) {
            setActiveNoteId(targetNote.id);
            if (isWorkbenchSketchbook(targetNote)) {
              setActiveWorkbenchId(targetNote.id);
              setActiveView("workbench");
            } else {
              setActiveView("notes");
            }
            targetNoteId = targetNote.id;
          } else {
            targetNoteId = null;
          }
        }

        const savedNoteId = targetNoteId
          ? null
          : localStorage.getItem(LAST_OPENED_NOTE_KEY);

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

    const unsubscribeRemoteCollab = subscribeRemoteCollabNotePatched(
      (patchedId, changes) => {
        if (cancelled) return;
        setNotes((prev) =>
          prev.map((item) =>
            item.id === patchedId
              ? { ...item, ...changes, updatedAt: new Date().toISOString() }
              : item,
          ),
        );
      },
    );

    return () => {
      cancelled = true;
      unsubscribeSync();
      unsubscribeRemoteCollab();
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
        setNoteMenu(null);
        setSearchOpen((open) => !open);
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  // Persist the active note (excluding unsaved transient drafts).
  useEffect(() => {
    if (!isHydrated) return;

    if (activeNoteId && !draftNotesByIdRef.current.has(activeNoteId)) {
      localStorage.setItem(LAST_OPENED_NOTE_KEY, activeNoteId);
    } else if (!activeNoteId) {
      localStorage.removeItem(LAST_OPENED_NOTE_KEY);
    }
  }, [activeNoteId, isHydrated]);

  const cleanupLeavingNote = useCallback(
    (leavingNoteId: string | null) => {
      setDraftNote(null);
      if (!leavingNoteId || draftNotesByIdRef.current.has(leavingNoteId)) return;
      const persisted = notes.find((n) => n.id === leavingNoteId);
      if (persisted && isEmptyUntitledNote(persisted)) {
        void purgeEmptyUntitledNotes([persisted.id]).then((deleted) => {
          if (deleted.length > 0) {
            setNotes((current) =>
              current.filter((item) => !deleted.includes(item.id)),
            );
          }
        });
      }
    },
    [notes],
  );

  // Open an existing note.
  async function handleOpenNote(note: LocalNote) {
    if (note.isTrashed) return;

    if (activeNoteId && activeNoteId !== note.id) {
      cleanupLeavingNote(activeNoteId);
    } else {
      setDraftNote(null);
    }

    setDrawerOpen(false);
    setActiveView("notes");
    setActiveNoteId(note.id);
    if (isWorkbenchSketchbook(note)) {
      setActiveWorkbenchId(note.id);
    }
    setSelectedFolderId(note.folderId ?? null);

    if (typeof window !== "undefined") {
      try {
        const storedToken = window.localStorage.getItem(
          `smriti-received-share-token:${note.id}`,
        );
        setActiveShareToken(storedToken);
      } catch {
        setActiveShareToken(null);
      }
    }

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

  function buildTransientDraft(
    folderId?: string | null,
    parentId?: string | null,
    kind: NoteKind = "note",
  ): LocalNote {
    const timestamp = new Date().toISOString();
    const resolvedFolder = parentId ? null : (folderId ?? null);
    return {
      id: crypto.randomUUID(),
      ownerId: null,
      folderId: resolvedFolder,
      parentId: parentId ?? null,
      title: "",
      content: "",
      kind,
      ...(kind === "sketchbook"
        ? {
            sketchbookData: serializeSketchbookData(
              createDefaultSketchbookData("notebook", defaultSketchTemplate),
            ),
          }
        : {}),
      isPinned: false,
      isTrashed: false,
      createdAt: timestamp,
      updatedAt: timestamp,
      lastOpenedAt: timestamp,
      trashedAt: null,
      syncStatus: "synced",
    };
  }

  // Open a transient blank draft page; persisted only when user names it or adds content.
  async function handleNewNote(
    folderId?: string | null,
    parentId?: string | null,
  ) {
    cleanupLeavingNote(activeNoteId);
    setDrawerOpen(false);

    const draft = buildTransientDraft(folderId ?? null, parentId ?? null, "note");
    draftNotesByIdRef.current.set(draft.id, draft);
    setDraftNote(draft);
    setSelectedFolderId(draft.folderId ?? null);
    setActiveNoteId(draft.id);
    setActiveView("notes");
    setNoteMenu(null);
    return draft;
  }

  async function handleNewSketchbook(
    folderId?: string | null,
    parentId?: string | null,
  ) {
    cleanupLeavingNote(activeNoteId);
    setDrawerOpen(false);

    const draft = buildTransientDraft(
      folderId ?? null,
      parentId ?? null,
      "sketchbook",
    );
    draftNotesByIdRef.current.set(draft.id, draft);
    setDraftNote(draft);
    setSelectedFolderId(draft.folderId ?? null);
    setActiveNoteId(draft.id);
    setActiveView("notes");
    setNoteMenu(null);
    return draft;
  }

  async function handleCreateSubpage(
    parentId: string,
    title = "",
    options?: { openAfterCreate?: boolean; kind?: NoteKind },
  ): Promise<LocalNote | null> {
    try {
      setDrawerOpen(false);
      const kind = options?.kind ?? "note";
      const customTitle = title.trim();

      if (
        isUntitledPlaceholder(customTitle) &&
        options?.openAfterCreate !== false
      ) {
        cleanupLeavingNote(activeNoteId);
        const draft = buildTransientDraft(null, parentId, kind);
        draftNotesByIdRef.current.set(draft.id, draft);
        setDraftNote(draft);
        setSelectedFolderId(null);
        setActiveNoteId(draft.id);
        setActiveView("notes");
        setNoteMenu(null);
        return draft;
      }

      const persistedTitle =
        customTitle ||
        (kind === "sketchbook" ? "Sketchbook" : "Subpage");

      const newNote = await createLocalNote(
        persistedTitle,
        "",
        null,
        parentId,
        kind === "sketchbook"
          ? {
              kind: "sketchbook",
              sketchbookMode: "notebook",
              sketchbookData: serializeSketchbookData(
                createDefaultSketchbookData("notebook", defaultSketchTemplate),
              ),
            }
          : undefined,
      );

      setNotes((current) => [
        newNote,
        ...current.filter((item) => item.id !== newNote.id),
      ]);

      if (options?.openAfterCreate !== false) {
        cleanupLeavingNote(activeNoteId);
        setSelectedFolderId(newNote.folderId ?? null);
        setActiveNoteId(newNote.id);
        setActiveView("notes");
        localStorage.setItem(LAST_OPENED_NOTE_KEY, newNote.id);
      }

      setNoteMenu(null);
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

  // Save editor changes (promotes transient drafts to IndexedDB only once named or containing data).
  async function handleNoteChange(
    noteId: string,
    changes: Partial<Omit<LocalNote, "id" | "createdAt">>,
  ) {
    const inFlightPromotion = draftPromotionRef.current.get(noteId);
    if (inFlightPromotion) {
      await inFlightPromotion;
    }

    const draft = draftNotesByIdRef.current.get(noteId);
    if (draft) {
      const candidate: LocalNote = {
        ...draft,
        ...changes,
        updatedAt: new Date().toISOString(),
      };

      if (isUntitledPlaceholder(candidate.title)) {
        const derived = isSketchbookNote(candidate)
          ? deriveTitleFromSketchbook(
              candidate.sketchbookData,
              isWorkbenchSketchbook(candidate) ? "workbench" : "notebook",
              candidate.createdAt,
            )
          : deriveTitleFromNoteContent(candidate.content);
        if (derived) {
          candidate.title = derived;
        }
      }

      if (isEmptyUntitledNote(candidate)) {
        draftNotesByIdRef.current.set(noteId, candidate);
        setDraftNote((curr) => (curr?.id === noteId ? candidate : curr));
        return;
      }

      const promoPromise = createLocalNote(
        candidate.title,
        candidate.content,
        candidate.folderId,
        candidate.parentId,
        {
          id: candidate.id,
          kind: candidate.kind,
          ...(candidate.sketchbookData !== undefined
            ? { sketchbookData: candidate.sketchbookData }
            : {}),
        },
      );
      draftPromotionRef.current.set(noteId, promoPromise);
      try {
        const created = await promoPromise;
        draftNotesByIdRef.current.delete(noteId);
        setDraftNote((curr) => (curr?.id === noteId ? null : curr));
        setNotes((current) => [
          created,
          ...current.filter((item) => item.id !== created.id),
        ]);
        localStorage.setItem(LAST_OPENED_NOTE_KEY, created.id);
      } finally {
        draftPromotionRef.current.delete(noteId);
      }
      return;
    }

    const existingNote = notes.find((n) => n.id === noteId);
    const enrichedChanges = { ...changes };
    if (existingNote) {
      const merged: LocalNote = { ...existingNote, ...enrichedChanges };
      if (isUntitledPlaceholder(merged.title)) {
        const derived = isSketchbookNote(merged)
          ? deriveTitleFromSketchbook(
              merged.sketchbookData,
              isWorkbenchSketchbook(merged) ? "workbench" : "notebook",
              merged.createdAt,
            )
          : deriveTitleFromNoteContent(merged.content);
        if (derived) {
          enrichedChanges.title = derived;
        }
      }
    }

    await updateLocalNote(noteId, enrichedChanges);

    const now = new Date().toISOString();

    const applyChanges = (note: LocalNote): LocalNote =>
      note.id === noteId
        ? {
            ...note,
            ...enrichedChanges,
            updatedAt: now,
            syncStatus: "pending",
          }
        : note;

    setNotes((current) => current.map(applyChanges));
  }

  // Sidebar navigation.
  function handleShowHome() {
    cleanupLeavingNote(activeNoteId);
    setDrawerOpen(false);
    setActiveView("home");
    setNoteMenu(null);
  }

  function handleShowNotes() {
    cleanupLeavingNote(activeNoteId);
    setDrawerOpen(false);
    setActiveView("notes");
    setNoteMenu(null);
  }

  function handleShowLibrary() {
    cleanupLeavingNote(activeNoteId);
    setDrawerOpen(false);
    setActiveView("library");
    setNoteMenu(null);
  }

  function handleShowWorkbench() {
    cleanupLeavingNote(activeNoteId);
    setDrawerOpen(false);
    setActiveView("workbench");
    setNoteMenu(null);
  }

  function handleOpenWorkbenchById(id: string) {
    cleanupLeavingNote(activeNoteId);
    setDrawerOpen(false);
    setActiveWorkbenchId(id);
    setActiveView("workbench");
    setNoteMenu(null);
  }

  function handleOpenCollection(folderId: string) {
    cleanupLeavingNote(activeNoteId);
    setDrawerOpen(false);
    setSelectedFolderId(folderId);
    setNoteMenu(null);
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
    setNoteMenu(null);
    setSearchOpen(true);
  }

  async function handleCreateWorkbench(title?: string) {
    const defaultBoardTitle = `Board ${workbenches.length + 1}`;
    const created = await createLocalNote(
      title?.trim() || defaultBoardTitle,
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
    setNoteMenu(null);
  }

  function handleSelectFolder(folderId: string | null) {
    setSelectedFolderId(folderId);
    setActiveView("notes");
    setNoteMenu(null);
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
    if (draftNotesByIdRef.current.has(note.id)) {
      const updatedDraft = { ...note, isPinned: !note.isPinned };
      draftNotesByIdRef.current.set(note.id, updatedDraft);
      setDraftNote((curr) => (curr?.id === note.id ? updatedDraft : curr));
      return;
    }
    await togglePinLocalNote(note.id);
    await loadNotes();
  }

  // Move a note to Trash (or discard an unsaved draft).
  async function handleTrash(note: LocalNote) {
    if (draftNotesByIdRef.current.has(note.id)) {
      draftNotesByIdRef.current.delete(note.id);
      setDraftNote(null);
      if (activeNoteId === note.id) setActiveNoteId(null);
      return;
    }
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

  // Open note actions menu (supports both "..." button click and right-click).
  function handleOpenNoteMenu(
    event: React.MouseEvent<HTMLElement>,
    note: LocalNote,
  ) {
    event.preventDefault();
    event.stopPropagation();

    if (event.type === "contextmenu") {
      setNoteMenu({
        note,
        x: event.clientX,
        y: event.clientY,
      });
      return;
    }

    const rect = event.currentTarget.getBoundingClientRect();
    setNoteMenu({
      note,
      x: rect.right + 4,
      y: rect.top,
    });
  }

  // Loading screen.
  if (!isHydrated) {
    return (
      <main className="flex h-dvh overflow-hidden bg-[var(--background)] text-[var(--foreground)]">
        <aside className="hidden w-[var(--sidebar-width)] shrink-0 border-r border-[var(--border)] bg-[var(--sidebar-background)] md:block">
          <div className="flex h-full flex-col p-4">
            <div className="mb-7 h-6 w-28 animate-pulse rounded-md bg-[var(--hover)]" />
            <div className="space-y-2.5">
              <div className="h-9 animate-pulse rounded-lg bg-[var(--hover)]" />
              <div className="h-9 animate-pulse rounded-lg bg-[var(--hover)]" />
              <div className="h-9 animate-pulse rounded-lg bg-[var(--hover)]" />
            </div>
            <div className="mt-7 space-y-2.5">
              <div className="h-4 w-20 animate-pulse rounded bg-[var(--hover)]" />
              <div className="h-8 animate-pulse rounded-lg bg-[var(--hover)]" />
              <div className="h-8 animate-pulse rounded-lg bg-[var(--hover)]" />
              <div className="h-8 animate-pulse rounded-lg bg-[var(--hover)]" />
            </div>
          </div>
        </aside>

        <section className="flex min-w-0 flex-1 flex-col">
          <header className="flex h-[var(--topbar-height)] shrink-0 items-center border-b border-[var(--border)] bg-[var(--surface)] px-4">
            <div className="h-6 w-28 animate-pulse rounded-md bg-[var(--hover)]" />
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
      onOpenNoteMenu={handleOpenNoteMenu}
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

  const collabActiveNote =
    activeView === "workbench"
      ? activeWorkbench
        ? (notes.find((n) => n.id === activeWorkbench.id) ?? null)
        : null
      : activeView === "notes"
        ? activeNote
        : null;

  const collabSurface: "page" | "sketchbook" | "workbench" =
    activeView === "workbench" ||
    (activeNote && isWorkbenchSketchbook(activeNote))
      ? "workbench"
      : activeNote && isSketchbookNote(activeNote)
        ? "sketchbook"
        : "page";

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

        <CollabRoomProvider
          note={collabActiveNote}
          surface={collabSurface}
          shareToken={activeShareToken}
        >
          <div className="flex min-h-0 flex-1 overflow-hidden">
            <div className="min-h-0 min-w-0 flex-1">
              {activeView === "trash" ? (
                <TrashView
                  notes={trashedNotes}
                  onRestore={handleRestoreTrash}
                  onDeletePermanently={handleDeletePermanently}
                  onEmptyTrash={handleEmptyTrash}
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
                  key={activeWorkbench?.id ?? "workbench-empty"}
                  workbenches={workbenches}
                  activeWorkbench={activeWorkbench}
                  notes={notes}
                  onSelectWorkbench={(id) => setActiveWorkbenchId(id)}
                  onCreateWorkbench={handleCreateWorkbench}
                  onUpdateWorkbench={handleUpdateWorkbench}
                  onDeleteWorkbench={handleDeleteWorkbench}
                  onOpenNoteById={handleOpenNoteById}
                  onCreateSubpage={handleCreateSubpage}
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
                  key={activeNote.id}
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
                />
              ) : isSketchbookNote(activeNote) ? (
                <SketchbookEditor
                  key={activeNote.id}
                  note={activeNote}
                  notes={notes}
                  folders={folders}
                  onNoteChange={handleNoteChange}
                  onOpenNoteById={handleOpenNoteById}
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
                  onTogglePin={() => void handleTogglePin(activeNote)}
                  onTrashNote={() => void handleTrash(activeNote)}
                />
              )}
            </div>

            {collabActiveNote && <CollabChatSidebar />}
          </div>

          <ShareModal noteTitle={collabActiveNote?.title} />
        </CollabRoomProvider>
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

      {noteMenu && (
        <NoteActionsMenu
          note={noteMenu.note}
          x={noteMenu.x}
          y={noteMenu.y}
          onClose={() => setNoteMenu(null)}
          onTogglePin={handleTogglePin}
          onTrash={handleTrash}
          onCreateSubpage={(parentNote) => {
            void handleCreateSubpage(parentNote.id);
          }}
          onCreateSketchbookSubpage={(parentNote) => {
            void handleCreateSubpage(parentNote.id, "", {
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
