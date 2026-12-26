"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import type { LocalNote } from "@/database/dexie";
import { useSyncStatus, type SyncUserInfo } from "@/components/SyncProvider";
import {
  CollabRoomClient,
  type CollabRoomSnapshot,
} from "@/lib/collab/CollabRoomClient";
import {
  canComment,
  canEdit,
  canManageSharing,
  pickCollaboratorColor,
  type CollabAnchorData,
  type CollabAnchorType,
  type CollaboratorMembershipType,
  type LinkSharePolicy,
} from "@/lib/collab/types";

export type CollabSurface = "page" | "sketchbook" | "workbench";

export interface PendingThreadAnchor {
  anchorType: CollabAnchorType;
  anchorData: CollabAnchorData;
}

type AnchorJumpHandler = (
  anchorType: CollabAnchorType,
  anchorData: CollabAnchorData,
) => void;

interface CollabContextValue {
  noteId: string | null;
  surface: CollabSurface;
  shareToken: string | null;
  client: CollabRoomClient | null;
  snapshot: CollabRoomSnapshot | null;
  collabReady: boolean;
  hadServerCrdtState: boolean;
  userColor: string;
  userName: string;
  currentUserId: string | null;
  canEditDoc: boolean;
  canCommentDoc: boolean;
  canManageSharingDoc: boolean;
  isPrimaryOwner: boolean;
  membershipType: CollaboratorMembershipType | null;
  canReshare: boolean;
  isLocked: boolean;
  isPublic: boolean;
  sharePolicy: LinkSharePolicy;
  publicAllowComments: boolean;
  publicAllowCopy: boolean;
  isSharedOrPublic: boolean;
  collaboratorCount: number;
  pendingRequestsCount: number;
  unreadMessagesCount: number;
  chatOpen: boolean;
  setChatOpen: (open: boolean) => void;
  toggleChat: () => void;
  chatTab: "chat" | "threads";
  setChatTab: (tab: "chat" | "threads") => void;
  shareOpen: boolean;
  setShareOpen: (open: boolean) => void;
  pendingAnchor: PendingThreadAnchor | null;
  clearPendingAnchor: () => void;
  openThreadComposer: (
    anchorType: CollabAnchorType,
    anchorData: CollabAnchorData,
  ) => void;
  registerAnchorJumpHandler: (handler: AnchorJumpHandler | null) => void;
  jumpToAnchor: (
    anchorType: CollabAnchorType,
    anchorData: CollabAnchorData,
  ) => void;
  requestCanvasPinMode: boolean;
  setRequestCanvasPinMode: (active: boolean) => void;
  ensureNotePersisted?: () => Promise<void>;
}

const CollabContext = createContext<CollabContextValue | null>(null);

export function CollabRoomProvider({
  note,
  surface,
  shareToken,
  onEnsureNotePersisted,
  children,
}: {
  note: LocalNote | null;
  surface: CollabSurface;
  shareToken?: string | null;
  onEnsureNotePersisted?: (noteId: string) => Promise<void>;
  children: ReactNode;
}) {
  const { user } = useSyncStatus();
  const sessionKey = `${note?.id ?? "none"}|${user?.id ?? "anon"}|${shareToken ?? ""}|${surface}`;

  return (
    <CollabRoomSession
      key={sessionKey}
      note={note}
      surface={surface}
      shareToken={shareToken ?? null}
      user={user}
      onEnsureNotePersisted={onEnsureNotePersisted}
    >
      {children}
    </CollabRoomSession>
  );
}

function CollabRoomSession({
  note,
  surface,
  shareToken,
  user,
  onEnsureNotePersisted,
  children,
}: {
  note: LocalNote | null;
  surface: CollabSurface;
  shareToken: string | null;
  user: SyncUserInfo | null;
  onEnsureNotePersisted?: (noteId: string) => Promise<void>;
  children: ReactNode;
}) {
  const noteId = note?.id ?? null;

  const [client, setClient] = useState<CollabRoomClient | null>(null);
  const [snapshot, setSnapshot] = useState<CollabRoomSnapshot | null>(null);
  const [collabReady, setCollabReady] = useState(() => !noteId);
  const [hadServerCrdtState, setHadServerCrdtState] = useState(false);

  const [chatOpen, setChatOpen] = useState(false);
  const [chatTab, setChatTab] = useState<"chat" | "threads">("chat");
  const [shareOpen, setShareOpen] = useState(false);
  const [pendingAnchor, setPendingAnchor] =
    useState<PendingThreadAnchor | null>(null);
  const [requestCanvasPinMode, setRequestCanvasPinMode] = useState(false);

  const lastSeenStorageKey =
    noteId ? `smriti-chat-last-seen:${user?.id ?? "guest"}:${noteId}` : null;
  const [lastSeenChatSeq, setLastSeenChatSeq] = useState<number>(() => {
    if (typeof window === "undefined" || !lastSeenStorageKey) return 0;
    const raw = window.localStorage.getItem(lastSeenStorageKey);
    const parsed = raw ? Number(raw) : 0;
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
  });

  const jumpHandlerRef = useRef<AnchorJumpHandler | null>(null);
  const ensureNotePersistedRef = useRef(onEnsureNotePersisted);
  useEffect(() => {
    ensureNotePersistedRef.current = onEnsureNotePersisted;
  }, [onEnsureNotePersisted]);

  const ensureNotePersisted = useCallback(async () => {
    if (!noteId || !ensureNotePersistedRef.current) return;
    await ensureNotePersistedRef.current(noteId);
  }, [noteId]);

  useEffect(() => {
    if (!noteId) return;

    let cancelled = false;
    const roomClient = new CollabRoomClient({
      noteId,
      user: user
        ? { userId: user.id, name: user.name, email: user.email }
        : null,
      shareToken,
      initialRole: note?.sharedRole ?? "OWNER",
      initialNote: note,
      surface,
    });

    const unsub = roomClient.subscribe((nextSnap) => {
      if (!cancelled) {
        setSnapshot(nextSnap);
      }
    });

    queueMicrotask(() => {
      if (!cancelled) {
        setClient(roomClient);
      }
    });

    void roomClient.start().then((result) => {
      if (cancelled) return;
      setHadServerCrdtState(result.hadServerCrdtState);
      setCollabReady(true);
    });

    return () => {
      cancelled = true;
      unsub();
      roomClient.destroy();
    };
    // Session mounts cleanly per sessionKey in CollabRoomProvider
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const toggleChat = useCallback(() => {
    setChatOpen((prev) => !prev);
  }, []);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (
        (event.metaKey || event.ctrlKey) &&
        event.shiftKey &&
        event.key === "\\"
      ) {
        event.preventDefault();
        setChatOpen((prev) => !prev);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  const clearPendingAnchor = useCallback(() => {
    setPendingAnchor(null);
  }, []);

  const openThreadComposer = useCallback(
    (anchorType: CollabAnchorType, anchorData: CollabAnchorData) => {
      setPendingAnchor({ anchorType, anchorData });
      setChatTab("threads");
      setChatOpen(true);
      setRequestCanvasPinMode(false);
    },
    [],
  );

  const registerAnchorJumpHandler = useCallback(
    (handler: AnchorJumpHandler | null) => {
      jumpHandlerRef.current = handler;
    },
    [],
  );

  const jumpToAnchor = useCallback(
    (anchorType: CollabAnchorType, anchorData: CollabAnchorData) => {
      jumpHandlerRef.current?.(anchorType, anchorData);
    },
    [],
  );

  const effectiveRole =
    snapshot?.effectiveRole ?? note?.sharedRole ?? "OWNER";
  const isPrimaryOwner =
    snapshot?.isPrimaryOwner ?? effectiveRole === "OWNER";
  const membershipType = snapshot?.membershipType ?? null;
  const canReshare =
    snapshot?.canReshare ?? canManageSharing(effectiveRole);
  const isLocked = snapshot?.isLocked ?? Boolean(note?.isLocked);
  const isPublic = snapshot?.isPublic ?? Boolean(note?.isPublic);
  const sharePolicy = snapshot?.sharePolicy ?? "PRIVATE";
  const publicAllowComments = snapshot?.publicAllowComments ?? true;
  const publicAllowCopy = snapshot?.publicAllowCopy ?? true;
  const isSharedOrPublic =
    snapshot?.isSharedOrPublic ??
    Boolean(
      note?.isSharedOrPublic ||
        isPublic ||
        sharePolicy !== "PRIVATE" ||
        (note?.sharedRole && note.sharedRole !== "OWNER") ||
        shareToken,
    );
  const collaboratorCount = snapshot?.collaboratorCount ?? 0;
  const pendingRequestsCount = snapshot?.pendingRequestsCount ?? 0;

  const isChatVisible = chatOpen && isSharedOrPublic;
  const allMessages = snapshot?.messages ?? [];
  const maxMessageSeq = allMessages.reduce(
    (max, msg) => (!msg.deletedAt && msg.seq > max ? msg.seq : max),
    0,
  );

  // Mark incoming messages as read while chat sidebar is open
  useEffect(() => {
    if (!isChatVisible || !lastSeenStorageKey) return;
    if (maxMessageSeq <= lastSeenChatSeq) return;
    const nextSeq = maxMessageSeq;
    queueMicrotask(() => {
      setLastSeenChatSeq((prev) => Math.max(prev, nextSeq));
      try {
        window.localStorage.setItem(lastSeenStorageKey, String(nextSeq));
      } catch {
        // Ignore quota errors
      }
    });
  }, [isChatVisible, lastSeenStorageKey, lastSeenChatSeq, maxMessageSeq]);

  const unreadMessagesCount = isChatVisible
    ? 0
    : allMessages.filter(
        (m) =>
          !m.deletedAt &&
          m.seq > lastSeenChatSeq &&
          (!user?.id || m.authorId !== user.id),
      ).length;

  const userIdForColor = user?.id ?? client?.clientId ?? "local";
  const userColor = pickCollaboratorColor(userIdForColor);
  const userName = user?.name ?? "You";

  const canEditDoc =
    canEdit(effectiveRole) && (!isLocked || canManageSharing(effectiveRole));
  const canCommentDoc =
    canComment(effectiveRole) &&
    (!isPublic || publicAllowComments || canManageSharing(effectiveRole));
  const canManageSharingDoc = canManageSharing(effectiveRole);

  return (
    <CollabContext.Provider
      value={{
        noteId,
        surface,
        shareToken,
        client,
        snapshot,
        collabReady,
        hadServerCrdtState,
        userColor,
        userName,
        currentUserId: user?.id ?? null,
        canEditDoc,
        canCommentDoc,
        canManageSharingDoc,
        isPrimaryOwner,
        membershipType,
        canReshare,
        isLocked,
        isPublic,
        sharePolicy,
        publicAllowComments,
        publicAllowCopy,
        isSharedOrPublic,
        collaboratorCount,
        pendingRequestsCount,
        unreadMessagesCount,
        chatOpen: isChatVisible,
        setChatOpen,
        toggleChat,
        chatTab,
        setChatTab,
        shareOpen,
        setShareOpen,
        pendingAnchor,
        clearPendingAnchor,
        openThreadComposer,
        registerAnchorJumpHandler,
        jumpToAnchor,
        requestCanvasPinMode,
        setRequestCanvasPinMode,
        ensureNotePersisted,
      }}
    >
      {children}
    </CollabContext.Provider>
  );
}

export function useOptionalCollab(): CollabContextValue | null {
  return useContext(CollabContext);
}
