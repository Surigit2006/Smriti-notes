"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import Sidebar from "@/components/layout/Sidebar";
import HomeDashboard from "@/components/home/HomeDashboard";
import NoteActionsMenu from "@/components/notes/NoteActionsMenu";
import { SketchCreateChooserModal } from "@/components/sketchbook/SketchCreateChooserModal";
import type { SettingsTab } from "@/components/settings/WorkspaceSettingsModal";
import { CollabRoomProvider } from "@/components/collab/CollabContext";

const LibraryView = dynamic(() => import("@/components/library/LibraryView"), {
  ssr: false,
});
const SearchDialog = dynamic(() => import("@/components/search/SearchDialog"), {
  ssr: false,
});
const WorkbenchView = dynamic(
  () => import("@/components/workbench/WorkbenchView"),
  { ssr: false },
);
const NoteEditor = dynamic(() => import("@/components/notes/NoteEditor"), {
  ssr: false,
});
const SketchbookEditor = dynamic(
  () => import("@/components/sketchbook/SketchbookEditor"),
  { ssr: false },
);
const WorkspaceSettingsModal = dynamic(
  () => import("@/components/settings/WorkspaceSettingsModal"),
  { ssr: false },
);
const TrashView = dynamic(() => import("@/components/notes/TrashView"), {
  ssr: false,
});
const CollabChatSidebar = dynamic(
  () =>
    import("@/components/collab/CollabChatSidebar").then(
      (m) => m.CollabChatSidebar,
    ),
  { ssr: false },
);
const ShareModal = dynamic(
  () => import("@/components/collab/ShareModal").then((m) => m.ShareModal),
  { ssr: false },
);
import { db } from "@/database/dexie";
import { useIsMobile } from "@/hooks/useIsMobile";

import type {
  LocalFolder,
  LocalNote,
  LocalStickyNote,
  LocalWorkbench,
  LocalWorkspace,
  NoteKind,
  StickyColor,
} from "@/database/dexie";

import {
  belongsToWorkspace,
  createLocalWorkspace,
  deleteLocalWorkspace,
  ensureDefaultWorkspace,
  getLocalWorkspaces,
  updateLocalWorkspace,
} from "@/database/workspaces";

import {
  createStickyNote,
  deleteStickyNote,
  getStickyNotes,
  updateStickyNote,
} from "@/database/stickyNotes";
import { subscribeRemoteSyncApplied } from "@/database/syncEngine";
import { useSyncStatus } from "@/components/SyncProvider";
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
  truncateCleanTitle,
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
  renameLocalFolder,
  restoreLocalNoteFromTrash,
  restoreLocalNoteSnapshot,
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

type ActiveView = "home" | "notes" | "workbench" | "library" | "trash" | "settings";

const LAST_OPENED_NOTE_KEY = "smriti-last-opened-note";
const ACTIVE_WORKSPACE_KEY = "smriti-active-workspace";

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
  const {
    user: syncUser,
    sessionPending,
    state: syncState,
    lastSyncedAt,
  } = useSyncStatus();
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
  const [workspaces, setWorkspaces] = useState<LocalWorkspace[]>([]);
  const [activeWorkspaceId, setActiveWorkspaceId] = useState<string | null>(
    null,
  );
  const [selectedFolderId, setSelectedFolderId] = useState<string | null>(null);

  const [activeView, setActiveView] = useState<ActiveView>("home");
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [trashOpen, setTrashOpen] = useState(false);
  const [settingsInitialTab, setSettingsInitialTab] =
    useState<SettingsTab>("editor");
  const [sketchChooser, setSketchChooser] = useState<{
    folderId?: string | null;
    parentId?: string | null;
  } | null>(null);
  const [activeShareToken, setActiveShareToken] = useState<string | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [noteMenu, setNoteMenu] = useState<NoteMenuState | null>(null);
  const [isHydrated, setIsHydrated] = useState(false);

  // Mobile & Tablet (< 1024px) use the Notion-mobile Home Hub instead of a sidebar drawer
  const isCompactViewport = useIsMobile(1024);
  const poppingHistoryRef = useRef(false);
  const compactHistoryInitializedRef = useRef(false);

  const defaultWorkspace = useMemo(
    () => workspaces.find((w) => w.isDefault) ?? workspaces[0] ?? null,
    [workspaces],
  );
  const defaultWorkspaceId = defaultWorkspace?.id ?? null;
  const activeWorkspace = useMemo(
    () =>
      workspaces.find((w) => w.id === activeWorkspaceId) ??
      defaultWorkspace,
    [workspaces, activeWorkspaceId, defaultWorkspace],
  );
  const effectiveWorkspaceId = activeWorkspace?.id ?? null;

  const workspaceNotes = useMemo(
    () =>
      notes.filter((note) => {
        const isSharedFromOthers =
          Boolean(note.sharedRole) && note.sharedRole !== "OWNER";
        if (isSharedFromOthers) return true;
        return belongsToWorkspace(
          note.workspaceId,
          effectiveWorkspaceId,
          defaultWorkspaceId,
        );
      }),
    [notes, effectiveWorkspaceId, defaultWorkspaceId],
  );

  const workspaceFolders = useMemo(
    () =>
      folders.filter((folder) => {
        const isSharedFromOthers =
          Boolean(folder.sharedRole) && folder.sharedRole !== "OWNER";
        if (isSharedFromOthers) return true;
        return belongsToWorkspace(
          folder.workspaceId,
          effectiveWorkspaceId,
          defaultWorkspaceId,
        );
      }),
    [folders, effectiveWorkspaceId, defaultWorkspaceId],
  );

  const workspaceStickies = useMemo(
    () =>
      stickyNotes.filter((sticky) =>
        belongsToWorkspace(
          sticky.workspaceId,
          effectiveWorkspaceId,
          defaultWorkspaceId,
        ),
      ),
    [stickyNotes, effectiveWorkspaceId, defaultWorkspaceId],
  );

  const workbenches = useMemo(
    () =>
      workspaceNotes
        .filter((n) => !n.isTrashed && isWorkbenchSketchbook(n))
        .map(noteToWorkbench)
        .sort((a, b) =>
          (b.updatedAt ?? b.createdAt).localeCompare(a.updatedAt ?? a.createdAt),
        ),
    [workspaceNotes],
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
        const [localNotes, trashNotes, localFolders, localStickies, allWorkspaces] =
          await Promise.all([
            getLocalNotes(),
            getTrashedNotes(),
            getLocalFolders(),
            getStickyNotes(),
            getLocalWorkspaces(),
          ]);

        if (cancelled) return;

        const storedWorkspaceId =
          typeof window !== "undefined"
            ? window.localStorage.getItem(ACTIVE_WORKSPACE_KEY)
            : null;
        const defaultWs =
          allWorkspaces.find((w) => w.isDefault) ?? allWorkspaces[0] ?? null;
        const resolvedWorkspaceId =
          allWorkspaces.find((w) => w.id === storedWorkspaceId)?.id ??
          defaultWs?.id ??
          null;

        setWorkspaces(allWorkspaces);
        setActiveWorkspaceId(resolvedWorkspaceId);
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

        // On mobile & tablet (< 1024px), always land on the Home screen on startup
        // unless the user explicitly opened a deep link (?note=<id>).
        const isCompactOnBoot =
          typeof window !== "undefined" && window.innerWidth < 1024;
        const savedNoteId =
          targetNoteId || isCompactOnBoot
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
        getLocalWorkspaces(),
      ]).then(
        ([localNotes, trashNotes, localFolders, localStickies, allWs]) => {
          if (cancelled) return;
          const defWs = allWs.find((w) => w.isDefault) ?? allWs[0] ?? null;
          setWorkspaces(allWs);
          setActiveWorkspaceId((prev) =>
            prev && allWs.some((w) => w.id === prev)
              ? prev
              : (defWs?.id ?? null),
          );
          setNotes(localNotes);
          setTrashedNotes(trashNotes);
          setFolders(localFolders);
          setStickyNotes(localStickies);
          setActiveNoteId((prevId) => {
            if (!prevId) return null;
            if (draftNotesByIdRef.current.has(prevId)) return prevId;
            return localNotes.some((n) => n.id === prevId) ? prevId : null;
          });
        },
      );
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

  // Create a default workspace ONLY once we know no workspaces exist locally AND
  // (for authenticated users) after the initial cloud pull has completed so login
  // never creates duplicate "Personal Workspace" rows.
  useEffect(() => {
    if (!isHydrated || sessionPending || workspaces.length > 0) return;

    const isAuthenticated = Boolean(syncUser?.id);
    if (isAuthenticated) {
      const hasCompletedInitialPull =
        syncState === "synced" || Boolean(lastSyncedAt);
      const isOffline =
        syncState === "offline" ||
        (typeof navigator !== "undefined" && !navigator.onLine);
      if (!hasCompletedInitialPull && !isOffline) {
        return;
      }
    }

    let cancelled = false;
    void ensureDefaultWorkspace(syncUser?.name).then(async (defWs) => {
      if (cancelled) return;
      const allWs = await getLocalWorkspaces();
      if (cancelled) return;
      setWorkspaces(allWs);
      setActiveWorkspaceId((prev) =>
        prev && allWs.some((w) => w.id === prev) ? prev : defWs.id,
      );
    });

    return () => {
      cancelled = true;
    };
  }, [
    isHydrated,
    sessionPending,
    workspaces.length,
    syncUser?.id,
    syncUser?.name,
    syncState,
    lastSyncedAt,
  ]);

  // Global Ctrl+K / Cmd+K shortcut for Search Dialog.
  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (
        (event.metaKey || event.ctrlKey) &&
        event.key.toLowerCase() === "k" &&
        !event.defaultPrevented
      ) {
        event.preventDefault();
        setNoteMenu(null);
        setSearchOpen((open) => !open);
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  // Compact (< 1024px): open Settings as a full page on smriti:open-settings
  useEffect(() => {
    const handleOpenSettings = (event: Event) => {
      if (typeof window !== "undefined" && window.innerWidth >= 1024) {
        return;
      }
      const custom = event as CustomEvent<{ tab?: SettingsTab }>;
      if (custom.detail?.tab) {
        setSettingsInitialTab(custom.detail.tab);
      }
      setLibraryOpen(false);
      setTrashOpen(false);
      setSearchOpen(false);
      setActiveView("settings");
    };
    window.addEventListener("smriti:open-settings", handleOpenSettings);
    return () =>
      window.removeEventListener("smriti:open-settings", handleOpenSettings);
  }, []);

  // OS / Browser Back integration for Mobile & Tablet (< 1024px) sub-views
  useEffect(() => {
    if (!isCompactViewport || !isHydrated) {
      compactHistoryInitializedRef.current = false;
      return;
    }

    const compactHashFor = (view: ActiveView, noteId: string | null) => {
      if (view === "home") return "#home";
      if (view === "notes" && noteId) {
        return `#note=${encodeURIComponent(noteId)}`;
      }
      return `#${view}`;
    };

    const targetHash = compactHashFor(activeView, activeNoteId);
    const baseState =
      typeof window.history.state === "object" && window.history.state !== null
        ? (window.history.state as Record<string, unknown>)
        : {};
    const nextState = {
      ...baseState,
      smritiView: activeView,
      smritiNoteId: activeNoteId,
    };

    if (!compactHistoryInitializedRef.current) {
      compactHistoryInitializedRef.current = true;
      if (activeView !== "home") {
        // Seed a #home base entry first so OS/browser Back returns to Home
        // instead of exiting the app when landing directly on a deep-linked page.
        window.history.replaceState(
          { ...baseState, smritiView: "home", smritiNoteId: null },
          "",
          "#home",
        );
        window.history.pushState(nextState, "", targetHash);
      } else {
        window.history.replaceState(nextState, "", targetHash);
      }
      return;
    }

    if (poppingHistoryRef.current) {
      poppingHistoryRef.current = false;
      return;
    }

    if (window.location.hash !== targetHash) {
      window.history.pushState(nextState, "", targetHash);
    }
  }, [activeView, activeNoteId, isCompactViewport, isHydrated]);

  useEffect(() => {
    if (!isCompactViewport) return;

    const parseHashView = (): { view: ActiveView; noteId: string | null } => {
      const h = window.location.hash || "";
      if (h === "#library") return { view: "library", noteId: null };
      if (h === "#trash") return { view: "trash", noteId: null };
      if (h === "#settings") return { view: "settings", noteId: null };
      if (h === "#workbench") return { view: "workbench", noteId: null };
      if (h.startsWith("#note=")) {
        return {
          view: "notes",
          noteId: decodeURIComponent(h.slice("#note=".length)),
        };
      }
      return { view: "home", noteId: null };
    };

    const handlePopState = (event: PopStateEvent) => {
      const state = event.state as {
        smritiView?: ActiveView;
        smritiNoteId?: string | null;
      } | null;
      const fromHash = parseHashView();
      const targetView = state?.smritiView ?? fromHash.view;
      const targetNoteId = state?.smritiNoteId ?? fromHash.noteId;

      poppingHistoryRef.current = true;
      setSearchOpen(false);
      setNoteMenu(null);
      setSketchChooser(null);
      if (targetView === "notes" && targetNoteId) {
        setActiveNoteId(targetNoteId);
        setActiveView("notes");
      } else if (targetView && targetView !== "home") {
        setActiveView(targetView);
      } else {
        setActiveView("home");
      }
    };
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, [isCompactViewport]);

  // Persist the active note (excluding unsaved transient drafts).
  useEffect(() => {
    if (!isHydrated) return;

    if (activeNoteId && !draftNotesByIdRef.current.has(activeNoteId)) {
      localStorage.setItem(LAST_OPENED_NOTE_KEY, activeNoteId);
    } else if (!activeNoteId) {
      localStorage.removeItem(LAST_OPENED_NOTE_KEY);
    }
  }, [activeNoteId, isHydrated]);

  const cleanupLeavingNote = useCallback((leavingNoteId: string | null) => {
    setDraftNote(null);
    if (leavingNoteId && draftNotesByIdRef.current.has(leavingNoteId)) {
      draftNotesByIdRef.current.delete(leavingNoteId);
    }
  }, []);

  // Open an existing note.
  async function handleOpenNote(note: LocalNote) {
    if (note.isTrashed) return;

    if (activeNoteId && activeNoteId !== note.id) {
      cleanupLeavingNote(activeNoteId);
    } else {
      setDraftNote(null);
    }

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
    sketchEngine: "draw" | "design" = "draw",
  ): LocalNote {
    const timestamp = new Date().toISOString();
    const resolvedFolder = parentId ? null : (folderId ?? null);
    return {
      id: crypto.randomUUID(),
      ownerId: null,
      workspaceId: effectiveWorkspaceId,
      folderId: resolvedFolder,
      parentId: parentId ?? null,
      title: "",
      content: "",
      kind,
      ...(kind === "sketchbook"
        ? {
            sketchbookData: serializeSketchbookData(
              createDefaultSketchbookData(
                "notebook",
                defaultSketchTemplate,
                sketchEngine,
              ),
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
    sketchEngine: "draw" | "design" = "draw",
  ) {
    cleanupLeavingNote(activeNoteId);

    const draft = buildTransientDraft(
      folderId ?? null,
      parentId ?? null,
      "sketchbook",
      sketchEngine,
    );
    draftNotesByIdRef.current.set(draft.id, draft);
    setDraftNote(draft);
    setSelectedFolderId(draft.folderId ?? null);
    setActiveNoteId(draft.id);
    setActiveView("notes");
    setNoteMenu(null);
    return draft;
  }

  function requestNewSketchbook(
    folderId?: string | null,
    parentId?: string | null,
  ) {
    setSketchChooser({ folderId: folderId ?? null, parentId: parentId ?? null });
  }

  async function handleCreateVoiceNote(title: string, contentHtml: string) {
    const created = await createLocalNote(
      title || "Voice Note",
      contentHtml || "<p></p>",
      null,
      null,
      { workspaceId: effectiveWorkspaceId },
    );
    setNotes((current) => [created, ...current]);
    setActiveNoteId(created.id);
    setActiveView("notes");
    localStorage.setItem(LAST_OPENED_NOTE_KEY, created.id);
  }

  async function handleCreateSubpage(
    parentId: string,
    title = "",
    options?: {
      id?: string;
      openAfterCreate?: boolean;
      kind?: NoteKind;
      initialContent?: string;
    },
  ): Promise<LocalNote | null> {
    try {
      const kind = options?.kind ?? "note";
      const initialContent = options?.initialContent ?? "";
      let customTitle = title.trim();

      if (isUntitledPlaceholder(customTitle) && initialContent.trim()) {
        customTitle = deriveTitleFromNoteContent(initialContent) || "";
      }

      // Ensure an in-flight or transient parent draft is persisted in IndexedDB first
      // so `createLocalNote` does not clear `parentId` to null.
      const inFlightParentPromo = draftPromotionRef.current.get(parentId);
      if (inFlightParentPromo) {
        await inFlightParentPromo;
      }
      const pendingParentDraft = draftNotesByIdRef.current.get(parentId);
      if (pendingParentDraft) {
        const shouldPersistParent =
          !isEmptyUntitledNote(pendingParentDraft) || options?.openAfterCreate === false;
        if (shouldPersistParent) {
          const safeParentTitle = isUntitledPlaceholder(pendingParentDraft.title)
            ? deriveTitleFromNoteContent(pendingParentDraft.content) || "Parent Page"
            : pendingParentDraft.title;
          await handleNoteChange(parentId, { title: safeParentTitle });
        }
      }

      if (isUntitledPlaceholder(customTitle)) {
        if (options?.openAfterCreate === false) {
          const shortTime = new Date().toLocaleTimeString([], {
            hour: "2-digit",
            minute: "2-digit",
          });
          const defaultSubTitle =
            kind === "sketchbook"
              ? `Sketch · ${shortTime}`
              : `Subpage · ${shortTime}`;
          const newNote = await createLocalNote(
            defaultSubTitle,
            "",
            null,
            parentId,
            {
              ...(options?.id ? { id: options.id } : {}),
              ...(kind === "sketchbook"
                ? {
                    kind: "sketchbook",
                    sketchbookMode: "notebook",
                    sketchbookData: serializeSketchbookData(
                      createDefaultSketchbookData("notebook", defaultSketchTemplate),
                    ),
                  }
                : {}),
            },
          );
          setNotes((current) => [
            newNote,
            ...current.filter((item) => item.id !== newNote.id),
          ]);
          return newNote;
        }
        const parentIsTransientEmpty = Boolean(
          draftNotesByIdRef.current.get(parentId) &&
            isEmptyUntitledNote(draftNotesByIdRef.current.get(parentId)!),
        );
        const effectiveParentId = parentIsTransientEmpty ? null : parentId;
        cleanupLeavingNote(activeNoteId);
        const draft = buildTransientDraft(null, effectiveParentId, kind);
        draftNotesByIdRef.current.set(draft.id, draft);
        setDraftNote(draft);
        setSelectedFolderId(null);
        setActiveNoteId(draft.id);
        setActiveView("notes");
        setNoteMenu(null);
        return draft;
      }

      const newNote = await createLocalNote(
        customTitle,
        initialContent,
        null,
        parentId,
        {
          ...(options?.id ? { id: options.id } : {}),
          ...(kind === "sketchbook"
            ? {
                kind: "sketchbook",
                sketchbookMode: "notebook",
                sketchbookData: serializeSketchbookData(
                  createDefaultSketchbookData("notebook", defaultSketchTemplate),
                ),
              }
            : {}),
        },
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

  async function handleCreatePrimaryPage(
    title = "",
    options?: {
      id?: string;
      folderId?: string | null;
      openAfterCreate?: boolean;
      kind?: NoteKind;
      initialContent?: string;
    },
  ): Promise<LocalNote | null> {
    try {
      const kind = options?.kind ?? "note";
      const initialContent = options?.initialContent ?? "";
      const targetFolderId = options?.folderId ?? activeNote?.folderId ?? null;
      let customTitle = title.trim();
      if (isUntitledPlaceholder(customTitle) && initialContent.trim()) {
        customTitle = deriveTitleFromNoteContent(initialContent) || "Page";
      }
      if (isUntitledPlaceholder(customTitle)) {
        const shortTime = new Date().toLocaleTimeString([], {
          hour: "2-digit",
          minute: "2-digit",
        });
        customTitle = kind === "sketchbook" ? `Sketch · ${shortTime}` : `Page · ${shortTime}`;
      }

      const created = await createLocalNote(
        customTitle,
        initialContent,
        targetFolderId,
        null,
        {
          ...(options?.id ? { id: options.id } : {}),
          ...(kind === "sketchbook"
            ? {
                kind: "sketchbook",
                sketchbookMode: "notebook",
                sketchbookData: serializeSketchbookData(
                  createDefaultSketchbookData("notebook", defaultSketchTemplate),
                ),
              }
            : {}),
        },
      );

      setNotes((current) => [
        created,
        ...current.filter((item) => item.id !== created.id),
      ]);

      if (options?.openAfterCreate === true) {
        cleanupLeavingNote(activeNoteId);
        setSelectedFolderId(created.folderId ?? null);
        setActiveNoteId(created.id);
        setActiveView("notes");
        localStorage.setItem(LAST_OPENED_NOTE_KEY, created.id);
      }

      return created;
    } catch (error) {
      console.error("Could not create primary page:", error);
      return null;
    }
  }

  async function handleDeleteOwnedSubpage(subpageId: string) {
    if (draftNotesByIdRef.current.has(subpageId)) {
      draftNotesByIdRef.current.delete(subpageId);
      setDraftNote((curr) => (curr?.id === subpageId ? null : curr));
      if (activeNoteId === subpageId) setActiveNoteId(null);
      return;
    }
    const existing =
      notes.find((n) => n.id === subpageId) ?? (await db.notes.get(subpageId));
    // Optimistically strip the owned subpage and any descendants from live UI immediately
    setNotes((current) => {
      const toRemove = new Set<string>([subpageId]);
      let added = true;
      while (added) {
        added = false;
        for (const item of current) {
          if (item.parentId && toRemove.has(item.parentId) && !toRemove.has(item.id)) {
            toRemove.add(item.id);
            added = true;
          }
        }
      }
      return current.filter((item) => !toRemove.has(item.id));
    });
    if (activeNoteId === subpageId) {
      setActiveNoteId(existing?.parentId ?? null);
    }
    try {
      await permanentlyDeleteLocalNote(subpageId);
      const { localNotes } = await loadNotes();
      if (activeNoteId && activeNoteId !== subpageId && !localNotes.some((item) => item.id === activeNoteId)) {
        setActiveNoteId(null);
      }
    } catch {
      // Already deleted
    }
  }

  async function handleRestoreSubpageSnapshot(snapshot: LocalNote): Promise<LocalNote | null> {
    try {
      const restored = await restoreLocalNoteSnapshot(snapshot);
      setNotes((current) => [
        restored,
        ...current.filter((item) => item.id !== restored.id),
      ]);
      return restored;
    } catch (error) {
      console.error("Could not restore subpage snapshot:", error);
      return null;
    }
  }

  async function handleConvertSubpageToPrimary(
    subpageId: string,
    folderId: string | null = null,
  ) {
    await updateLocalNote(subpageId, {
      parentId: null,
      folderId,
    });
    await loadNotes();
  }

  async function handleOpenNoteById(noteId: string) {
    const target =
      notes.find((n) => n.id === noteId && !n.isTrashed) ??
      (await db.notes.get(noteId));
    if (target && !target.isTrashed) {
      await handleOpenNote(target);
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
          workspaceId: candidate.workspaceId ?? effectiveWorkspaceId,
          kind: candidate.kind,
          ...(candidate.icon !== undefined ? { icon: candidate.icon } : {}),
          ...(candidate.cover !== undefined ? { cover: candidate.cover } : {}),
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

    const persistedNote =
      notes.find((n) => n.id === noteId) ?? (await db.notes.get(noteId));
    if (!persistedNote) {
      return;
    }
    const enrichedChanges = { ...changes };
    const merged: LocalNote = { ...persistedNote, ...enrichedChanges };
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
    setActiveView("home");
    setNoteMenu(null);
  }

  function handleShowNotes() {
    cleanupLeavingNote(activeNoteId);
    setActiveView("notes");
    setNoteMenu(null);
  }

  function handleShowLibrary() {
    setNoteMenu(null);
    if (isCompactViewport) {
      setLibraryOpen(false);
      setTrashOpen(false);
      setActiveView("library");
      return;
    }
    setTrashOpen(false);
    setLibraryOpen(true);
  }

  function handleShowWorkbench() {
    cleanupLeavingNote(activeNoteId);
    setActiveView("workbench");
    setNoteMenu(null);
  }

  function handleOpenWorkbenchById(id: string) {
    cleanupLeavingNote(activeNoteId);
    setActiveWorkbenchId(id);
    setActiveView("workbench");
    setNoteMenu(null);
  }

  function handleOpenCollection(folderId: string) {
    cleanupLeavingNote(activeNoteId);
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
        workspaceId: effectiveWorkspaceId,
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

  // Quick notes handlers
  async function handleCreateSticky(color: StickyColor = "amber") {
    const created = await createStickyNote("", color, effectiveWorkspaceId);
    setStickyNotes((current) => [created, ...current]);
  }

  async function handleUpdateSticky(
    id: string,
    changes: Partial<Pick<LocalStickyNote, "content" | "color" | "isPinned">>,
  ) {
    const now = new Date().toISOString();
    setStickyNotes((current) => {
      const next = current.map((item) =>
        item.id === id ? { ...item, ...changes, updatedAt: now } : item,
      );
      if (changes.isPinned !== undefined) {
        return next.sort((a, b) => {
          if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1;
          return (b.createdAt ?? b.updatedAt).localeCompare(
            a.createdAt ?? a.updatedAt,
          );
        });
      }
      return next;
    });
    await updateStickyNote(id, changes);
  }

  async function handleDeleteSticky(id: string) {
    await deleteStickyNote(id);
    setStickyNotes((current) => current.filter((item) => item.id !== id));
  }

  async function handleConvertStickyToPage(sticky: LocalStickyNote) {
    const raw = sticky.content.trim();
    if (!raw) return;
    const firstLine = raw.split("\n")[0]?.trim() || "Quick Note";
    const title = truncateCleanTitle(firstLine, 48, 5) || "Quick Note";
    const bodyHtml = raw
      .split("\n")
      .map((line) => `<p>${escapeHtml(line)}</p>`)
      .join("");

    const created = await createLocalNote(title, bodyHtml, null, null, {
      workspaceId: effectiveWorkspaceId,
    });
    await deleteStickyNote(sticky.id);

    setStickyNotes((current) => current.filter((item) => item.id !== sticky.id));
    setNotes((current) => [created, ...current]);
    setActiveNoteId(created.id);
    setActiveView("notes");
    localStorage.setItem(LAST_OPENED_NOTE_KEY, created.id);
  }

  function handleShowTrash() {
    setNoteMenu(null);
    if (isCompactViewport) {
      setLibraryOpen(false);
      setTrashOpen(false);
      setActiveView("trash");
      return;
    }
    setLibraryOpen(false);
    setTrashOpen(true);
  }

  function handleSelectFolder(folderId: string | null) {
    setSelectedFolderId(folderId);
    setActiveView("notes");
    setNoteMenu(null);
  }

  // Folder CRUD and organization.
  async function handleCreateFolder(name: string) {
    await createLocalFolder(name.trim(), effectiveWorkspaceId);
    await loadFolders();
  }

  function handleSelectWorkspace(id: string) {
    setActiveWorkspaceId(id);
    setSelectedFolderId(null);
    setActiveNoteId(null);
    setActiveView("home");
    if (typeof window !== "undefined") {
      try {
        window.localStorage.setItem(ACTIVE_WORKSPACE_KEY, id);
      } catch {
        // Ignore storage quota errors
      }
    }
  }

  async function handleCreateWorkspace(name: string) {
    const created = await createLocalWorkspace(name);
    const all = await getLocalWorkspaces();
    setWorkspaces(all);
    handleSelectWorkspace(created.id);
  }

  async function handleRenameWorkspace(id: string, name: string) {
    await updateLocalWorkspace(id, { name });
    const all = await getLocalWorkspaces();
    setWorkspaces(all);
  }

  async function handleDeleteWorkspace(id: string) {
    const { fallbackWorkspaceId } = await deleteLocalWorkspace(id);
    const [allWs] = await Promise.all([
      getLocalWorkspaces(),
      loadNotes(),
      loadFolders(),
    ]);
    const localStickies = await getStickyNotes();
    setWorkspaces(allWs);
    setStickyNotes(localStickies);
    if (activeWorkspaceId === id) {
      handleSelectWorkspace(fallbackWorkspaceId);
    }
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

  const renderSidebar = (isMobileDrawer: boolean) => (
    <Sidebar
      notes={workspaceNotes}
      trashedNotes={trashedNotes}
      folders={workspaceFolders}
      workspaces={workspaces}
      activeWorkspace={activeWorkspace}
      onSelectWorkspace={handleSelectWorkspace}
      onCreateWorkspace={handleCreateWorkspace}
      onRenameWorkspace={handleRenameWorkspace}
      onDeleteWorkspace={handleDeleteWorkspace}
      selectedFolderId={selectedFolderId}
      selectedNoteId={activeNoteId}
      activeView={activeView}
      libraryOpen={libraryOpen}
      trashOpen={trashOpen}
      isMobileDrawer={isMobileDrawer}
      onSelectNote={handleOpenNote}
      onOpenNoteMenu={handleOpenNoteMenu}
      onShowHome={handleShowHome}
      onShowNotes={handleShowNotes}
      onShowLibrary={handleShowLibrary}
      onShowWorkbench={handleShowWorkbench}
      onShowTrash={handleShowTrash}
      onOpenSearch={handleOpenSearch}
      onNewNote={handleNewNote}
      onNewSketchbook={(folderId) => requestNewSketchbook(folderId)}
      onNewWorkbench={() => void handleCreateWorkbench()}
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

  async function handleEnsureNotePersistedForShare(targetNoteId: string) {
    const inFlightPromotion = draftPromotionRef.current.get(targetNoteId);
    if (inFlightPromotion) {
      await inFlightPromotion;
      return;
    }

    const draft = draftNotesByIdRef.current.get(targetNoteId);
    if (!draft) return;

    let nextTitle = draft.title;
    if (isUntitledPlaceholder(nextTitle)) {
      const derived = isSketchbookNote(draft)
        ? deriveTitleFromSketchbook(
            draft.sketchbookData,
            isWorkbenchSketchbook(draft) ? "workbench" : "notebook",
            draft.createdAt,
          )
        : deriveTitleFromNoteContent(draft.content);
      nextTitle =
        derived && !isUntitledPlaceholder(derived)
          ? derived
          : isWorkbenchSketchbook(draft)
            ? "Shared Workbench"
            : draft.kind === "sketchbook"
              ? "Shared Sketch"
              : "Shared Page";
    }

    await handleNoteChange(targetNoteId, { title: nextTitle });
  }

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
      {!isCompactViewport && renderSidebar(false)}

      <section className="flex min-w-0 flex-1 flex-col">

        <CollabRoomProvider
          note={collabActiveNote}
          surface={collabSurface}
          shareToken={activeShareToken}
          onEnsureNotePersisted={handleEnsureNotePersistedForShare}
        >
          <div className="flex min-h-0 flex-1 overflow-hidden">
            <div className="min-h-0 min-w-0 flex-1">
              {isCompactViewport && activeView === "library" ? (
                <LibraryView
                  open
                  asPage
                  onClose={handleShowHome}
                  notes={workspaceNotes}
                  trashedNotes={trashedNotes}
                  folders={workspaceFolders}
                  workbenches={workbenches}
                  stickyNotes={workspaceStickies}
                  onOpenNote={(note) => void handleOpenNote(note)}
                  onOpenWorkbenchById={handleOpenWorkbenchById}
                  onOpenCollection={handleOpenCollection}
                  onOpenHome={handleShowHome}
                  onOpenSearch={handleOpenSearch}
                  onOpenTrash={handleShowTrash}
                  onNewNote={() => void handleNewNote(null)}
                  onNewSketchbook={() => requestNewSketchbook(null)}
                  onCreateWorkbench={() => void handleCreateWorkbench()}
                />
              ) : isCompactViewport && activeView === "trash" ? (
                <TrashView
                  open
                  asPage
                  onClose={handleShowHome}
                  notes={trashedNotes}
                  onRestore={handleRestoreTrash}
                  onDeletePermanently={handleDeletePermanently}
                  onEmptyTrash={handleEmptyTrash}
                />
              ) : isCompactViewport && activeView === "settings" ? (
                <WorkspaceSettingsModal
                  open
                  asPage
                  initialTab={settingsInitialTab}
                  onClose={handleShowHome}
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
                  onGoHome={handleShowHome}
                />
              ) : activeView === "home" || !activeNote ? (
                <HomeDashboard
                  workspaceName={activeWorkspace?.name ?? null}
                  workspaces={workspaces}
                  activeWorkspace={activeWorkspace}
                  onSelectWorkspace={handleSelectWorkspace}
                  onCreateWorkspace={handleCreateWorkspace}
                  onRenameWorkspace={handleRenameWorkspace}
                  onDeleteWorkspace={handleDeleteWorkspace}
                  notes={workspaceNotes}
                  folders={workspaceFolders}
                  stickyNotes={workspaceStickies}
                  onOpenNote={(note) => void handleOpenNote(note)}
                  onNewNote={() => void handleNewNote(null)}
                  onNewNoteInFolder={(folderId) => void handleNewNote(folderId)}
                  onNewSketchbook={() => requestNewSketchbook(null)}
                  onNewSketchbookEngine={(engine) =>
                    void handleNewSketchbook(null, null, engine)
                  }
                  onCreateVoiceNote={handleCreateVoiceNote}
                  onOpenWorkbench={handleShowWorkbench}
                  onOpenLibrary={handleShowLibrary}
                  onOpenTrash={handleShowTrash}
                  onOpenSearch={handleOpenSearch}
                  onTogglePin={(note) => void handleTogglePin(note)}
                  onTrashNote={(note) => void handleTrash(note)}
                  onCreateFolder={handleCreateFolder}
                  onRenameFolder={handleRenameFolder}
                  onTrashFolder={handleTrashFolder}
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
                  onGoHome={handleShowHome}
                />
              ) : isSketchbookNote(activeNote) ? (
                <SketchbookEditor
                  key={activeNote.id}
                  note={activeNote}
                  notes={notes}
                  folders={folders}
                  onNoteChange={handleNoteChange}
                  onOpenNoteById={handleOpenNoteById}
                  onGoHome={handleShowHome}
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
                  onCreatePrimaryPage={handleCreatePrimaryPage}
                  onDeleteOwnedSubpage={handleDeleteOwnedSubpage}
                  onRestoreSubpageSnapshot={handleRestoreSubpageSnapshot}
                  onConvertSubpageToPrimary={handleConvertSubpageToPrimary}
                  onMoveNoteToFolder={(targetId, folderId) =>
                    handleMoveNoteToFolder(targetId, folderId)
                  }
                  onTogglePinById={async (targetId) => {
                    const target = notes.find((n) => n.id === targetId);
                    if (target) await handleTogglePin(target);
                  }}
                  onTogglePin={() => void handleTogglePin(activeNote)}
                  onTrashNote={() => void handleTrash(activeNote)}
                  onGoHome={handleShowHome}
                />
              )}
            </div>

            {collabActiveNote && <CollabChatSidebar />}
          </div>

          <ShareModal noteTitle={collabActiveNote?.title} />
        </CollabRoomProvider>
      </section>

      <LibraryView
        open={libraryOpen && !isCompactViewport}
        onClose={() => setLibraryOpen(false)}
        notes={workspaceNotes}
        trashedNotes={trashedNotes}
        folders={workspaceFolders}
        workbenches={workbenches}
        stickyNotes={workspaceStickies}
        onOpenNote={(note) => void handleOpenNote(note)}
        onOpenWorkbenchById={handleOpenWorkbenchById}
        onOpenCollection={handleOpenCollection}
        onOpenHome={handleShowHome}
        onOpenSearch={handleOpenSearch}
        onOpenTrash={handleShowTrash}
        onNewNote={() => void handleNewNote(null)}
        onNewSketchbook={() => requestNewSketchbook(null)}
        onCreateWorkbench={() => void handleCreateWorkbench()}
      />

      <TrashView
        open={trashOpen && !isCompactViewport}
        onClose={() => setTrashOpen(false)}
        notes={trashedNotes}
        onRestore={handleRestoreTrash}
        onDeletePermanently={handleDeletePermanently}
        onEmptyTrash={handleEmptyTrash}
      />

      <SearchDialog
        open={searchOpen}
        onClose={() => setSearchOpen(false)}
        notes={workspaceNotes}
        folders={workspaceFolders}
        workbenches={workbenches}
        stickyNotes={workspaceStickies}
        onOpenNote={(note) => void handleOpenNote(note)}
        onOpenWorkbenchById={handleOpenWorkbenchById}
        onOpenCollection={handleOpenCollection}
        onOpenHome={handleShowHome}
        onOpenLibrary={handleShowLibrary}
        onOpenWorkbench={handleShowWorkbench}
        onOpenTrash={handleShowTrash}
        onNewNote={() => void handleNewNote(null)}
        onNewSketchbook={() => requestNewSketchbook(null)}
        onCreateWorkbench={() => void handleCreateWorkbench()}
      />

      <SketchCreateChooserModal
        open={Boolean(sketchChooser)}
        onClose={() => setSketchChooser(null)}
        onChoose={(engine) => {
          const target = sketchChooser;
          setSketchChooser(null);
          void handleNewSketchbook(
            target?.folderId ?? null,
            target?.parentId ?? null,
            engine,
          );
        }}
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
