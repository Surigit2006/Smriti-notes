import * as Y from "yjs";
import { Awareness } from "y-protocols/awareness";
import { db, type LocalCollabMessage, type LocalNote } from "@/database/dexie";
import { subscribeSyncStatus } from "@/database/syncEngine";
import { applyUpdateIfHasNewChanges } from "@/lib/collab/crdtSchema";
import {
  base64ToUint8Array,
  pickCollaboratorColor,
  uint8ArrayToBase64,
  type CollabAnchorData,
  type CollabAnchorType,
  type CollabMessageDTO,
  type CollabPresenceUser,
  type CollabThreadStatus,
  type CollaboratorMembershipType,
  type CollaboratorRole,
  type LinkSharePolicy,
  type ProjectedNoteFields,
} from "@/lib/collab/types";

export type CollabConnectionState =
  | "connecting"
  | "live"
  | "reconnecting"
  | "local-only"
  | "offline";

export interface CollabRoomAccessInfo {
  effectiveRole: CollaboratorRole;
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
}

export interface CollabRoomSnapshot {
  noteId: string;
  connectionState: CollabConnectionState;
  effectiveRole: CollaboratorRole;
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
  remotePresence: CollabPresenceUser[];
  messages: LocalCollabMessage[];
  lastError: string | null;
}

type SnapshotListener = (snapshot: CollabRoomSnapshot) => void;

export interface CollabUserIdentity {
  userId: string;
  name: string;
  email?: string;
}

/**
 * Tiptap v3 CollaborationCaret accepts `{ awareness, doc }`.
 */
export interface TiptapCollabProviderLike {
  awareness: Awareness;
  doc: Y.Doc;
}

function dtoToLocalMessage(
  dto: CollabMessageDTO,
  syncState: "synced" | "pending" | "error" = "synced",
): LocalCollabMessage {
  return {
    id: dto.id,
    noteId: dto.noteId,
    threadRootId: dto.threadRootId,
    authorId: dto.authorId,
    authorName: dto.authorName,
    authorEmail: dto.authorEmail,
    body: dto.body,
    anchorType: dto.anchorType,
    anchorData: (dto.anchorData ?? null) as Record<string, unknown> | null,
    mentions: dto.mentions ?? [],
    status: dto.status,
    resolvedById: dto.resolvedById,
    resolvedAt: dto.resolvedAt,
    seq: dto.seq,
    clientMutationId: dto.clientMutationId,
    version: dto.version,
    editedAt: dto.editedAt,
    deletedAt: dto.deletedAt,
    createdAt: dto.createdAt,
    updatedAt: dto.updatedAt,
    syncState,
  };
}

export class CollabRoomClient {
  readonly noteId: string;
  readonly clientId: string;
  readonly ydoc: Y.Doc;
  readonly awareness: Awareness;
  readonly tiptapProvider: TiptapCollabProviderLike;

  private readonly shareToken: string | null;
  private readonly user: CollabUserIdentity | null;
  private readonly color: string;
  private readonly listeners = new Set<SnapshotListener>();

  private snapshot: CollabRoomSnapshot;
  private destroyed = false;
  private eventSource: EventSource | null = null;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private retryStartTimer: ReturnType<typeof setTimeout> | null = null;
  private flushTimer: ReturnType<typeof setTimeout> | null = null;
  private flushRetryTimer: ReturnType<typeof setTimeout> | null = null;
  private presenceTimer: ReturnType<typeof setTimeout> | null = null;
  private syncStatusUnsub: (() => void) | null = null;
  private pendingUpdates: Uint8Array[] = [];
  private pendingProjected: ProjectedNoteFields | null = null;
  private latestPresenceDraft: Partial<CollabPresenceUser> | null = null;
  private lastLogId = "0";
  private lastSnapshotVersion = 0;
  private lastChatSeq = 0;
  private startAttempts = 0;
  private reconnectAttempts = 0;
  private serverConfirmedNote = false;
  private inFlightFlush = false;
  private bootstrappedServer = false;
  private localCacheLoaded = false;

  constructor(params: {
    noteId: string;
    user: CollabUserIdentity | null;
    shareToken?: string | null;
    initialRole?: CollaboratorRole | null;
    initialNote?: LocalNote | null;
    surface: "page" | "sketchbook" | "workbench";
  }) {
    this.noteId = params.noteId;
    this.shareToken = params.shareToken ?? null;
    this.user = params.user;
    this.clientId =
      typeof crypto !== "undefined" && crypto.randomUUID
        ? crypto.randomUUID()
        : `client_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

    const colorSeed = params.user?.userId || this.clientId;
    this.color = pickCollaboratorColor(colorSeed);

    this.ydoc = new Y.Doc();
    this.awareness = new Awareness(this.ydoc);
    this.tiptapProvider = {
      awareness: this.awareness,
      doc: this.ydoc,
    };

    const initialRole: CollaboratorRole =
      params.initialRole ??
      (params.initialNote?.sharedRole as CollaboratorRole | undefined) ??
      "OWNER";
    const initialSharedOrPublic = Boolean(
      params.initialNote?.isSharedOrPublic ||
        params.initialNote?.isPublic ||
        (params.initialNote?.sharedRole &&
          params.initialNote.sharedRole !== "OWNER") ||
        this.shareToken,
    );

    this.snapshot = {
      noteId: this.noteId,
      connectionState: params.user || this.shareToken ? "connecting" : "local-only",
      effectiveRole: initialRole,
      isPrimaryOwner: initialRole === "OWNER",
      membershipType: initialRole === "OWNER" ? "MEMBER" : null,
      canReshare: initialRole === "OWNER" || initialRole === "CO_OWNER",
      isLocked: Boolean(params.initialNote?.isLocked),
      isPublic: Boolean(params.initialNote?.isPublic),
      sharePolicy: "PRIVATE",
      publicAllowComments: true,
      publicAllowCopy: true,
      isSharedOrPublic: initialSharedOrPublic,
      collaboratorCount: 0,
      pendingRequestsCount: 0,
      remotePresence: [],
      messages: [],
      lastError: null,
    };

    this.awareness.setLocalStateField("user", {
      id: params.user?.userId ?? this.clientId,
      name: params.user?.name ?? "You",
      color: this.color,
      role: initialRole,
      surface: params.surface,
    });

    this.ydoc.on("update", this.handleLocalYDocUpdate);
    this.awareness.on("update", this.handleLocalAwarenessUpdate);

    if (typeof window !== "undefined") {
      window.addEventListener("online", this.handleOnline);
      window.addEventListener("offline", this.handleOffline);
      document.addEventListener("visibilitychange", this.handleVisibilityChange);
    }
  }

  private shouldRunLiveCollab(): boolean {
    return Boolean(this.snapshot.isSharedOrPublic || this.shareToken);
  }

  subscribe(listener: SnapshotListener): () => void {
    this.listeners.add(listener);
    listener(this.snapshot);
    return () => {
      this.listeners.delete(listener);
    };
  }

  getSnapshot(): CollabRoomSnapshot {
    return this.snapshot;
  }

  private emit(patch: Partial<CollabRoomSnapshot>): void {
    this.snapshot = { ...this.snapshot, ...patch };
    for (const listener of this.listeners) {
      listener(this.snapshot);
    }
  }

  private buildUrl(path: string, extraParams?: Record<string, string>): string {
    const search = new URLSearchParams(extraParams);
    if (this.shareToken) {
      search.set("shareToken", this.shareToken);
    }
    const qs = search.toString();
    return qs ? `${path}?${qs}` : path;
  }

  async start(): Promise<{
    serverNotePayload?: Record<string, unknown>;
    hadServerCrdtState: boolean;
  }> {
    // 1. Hydrate cached local Dexie CRDT snapshot and cached chat messages once
    if (!this.localCacheLoaded) {
      this.localCacheLoaded = true;
      try {
        const [cachedDoc, cachedMsgs] = await Promise.all([
          db.collabDocs.get(this.noteId),
          db.collabMessages.where("noteId").equals(this.noteId).toArray(),
        ]);

        if (cachedDoc?.yjsStateBase64) {
          const bytes = base64ToUint8Array(cachedDoc.yjsStateBase64);
          if (bytes.byteLength > 0) {
            Y.applyUpdate(this.ydoc, bytes, "local-cache");
          }
        }

        if (cachedMsgs.length > 0) {
          cachedMsgs.sort(
            (a, b) => a.seq - b.seq || a.createdAt.localeCompare(b.createdAt),
          );
          this.emit({ messages: cachedMsgs });
        }
      } catch (err) {
        console.warn("[CollabRoomClient] Local cache hydration skipped:", err);
      }
    }

    if (!this.user && !this.shareToken) {
      this.emit({ connectionState: "local-only" });
      return { hadServerCrdtState: false };
    }

    // Private solo notes sync via SyncProvider (/api/sync/push & /pull).
    // Avoid hammering /api/collab/* and opening SSE streams until the note is shared or public.
    if (!this.shouldRunLiveCollab()) {
      this.emit({ connectionState: "local-only" });
      return { hadServerCrdtState: false };
    }

    if (typeof navigator !== "undefined" && !navigator.onLine) {
      this.emit({ connectionState: "offline" });
      return { hadServerCrdtState: false };
    }

    try {
      const res = await fetch(
        this.buildUrl(`/api/collab/${encodeURIComponent(this.noteId)}/sync`),
        { credentials: "include" },
      );

      if (res.status === 401 || res.status === 403 || res.status === 404) {
        // Note may still be waiting on initial syncEngine push to cloud Postgres; keep retrying seamlessly.
        if (res.status === 404) {
          this.emit({ connectionState: "connecting" });
          this.watchSyncAndRetryStart();
        } else {
          this.emit({ connectionState: "reconnecting" });
        }
        return { hadServerCrdtState: false };
      }

      if (!res.ok) {
        throw new Error(`Collab sync failed (${res.status})`);
      }

      this.serverConfirmedNote = true;
      this.startAttempts = 0;
      if (this.retryStartTimer) {
        clearTimeout(this.retryStartTimer);
        this.retryStartTimer = null;
      }
      if (this.syncStatusUnsub) {
        this.syncStatusUnsub();
        this.syncStatusUnsub = null;
      }

      const data = (await res.json()) as {
        effectiveRole?: CollaboratorRole;
        access?: Partial<CollabRoomAccessInfo>;
        note?: Record<string, unknown>;
        yjsStateBase64?: string | null;
        lastUpdateId?: string;
        snapshotVersion?: number;
        messages?: CollabMessageDTO[];
        chatSeq?: number;
        presence?: CollabPresenceUser[];
      };

      const role =
        data.access?.effectiveRole ??
        data.effectiveRole ??
        this.snapshot.effectiveRole;
      const accessPatch: Partial<CollabRoomSnapshot> = data.access
        ? {
            effectiveRole: role,
            isPrimaryOwner:
              data.access.isPrimaryOwner ?? role === "OWNER",
            membershipType:
              data.access.membershipType ?? this.snapshot.membershipType,
            canReshare:
              data.access.canReshare ??
              (role === "OWNER" || role === "CO_OWNER"),
            isLocked: data.access.isLocked ?? this.snapshot.isLocked,
            isPublic: data.access.isPublic ?? this.snapshot.isPublic,
            sharePolicy:
              data.access.sharePolicy ?? this.snapshot.sharePolicy,
            publicAllowComments:
              data.access.publicAllowComments ??
              this.snapshot.publicAllowComments,
            publicAllowCopy:
              data.access.publicAllowCopy ?? this.snapshot.publicAllowCopy,
            isSharedOrPublic:
              data.access.isSharedOrPublic ?? this.snapshot.isSharedOrPublic,
            collaboratorCount:
              data.access.collaboratorCount ?? this.snapshot.collaboratorCount,
            pendingRequestsCount:
              data.access.pendingRequestsCount ??
              this.snapshot.pendingRequestsCount,
          }
        : { effectiveRole: role };
      let hadServerCrdtState = false;

      if (data.yjsStateBase64) {
        const bytes = base64ToUint8Array(data.yjsStateBase64);
        if (bytes.byteLength > 0) {
          hadServerCrdtState = true;
          this.bootstrappedServer = true;
          const serverSV = Y.encodeStateVectorFromUpdate(bytes);
          const unpushedLocalDiff = Y.encodeStateAsUpdate(this.ydoc, serverSV);
          applyUpdateIfHasNewChanges(this.ydoc, bytes, "remote");
          const isManagerOrEditor =
            role === "OWNER" || role === "CO_OWNER" || role === "EDITOR";
          if (unpushedLocalDiff.byteLength > 2 && isManagerOrEditor) {
            this.pendingUpdates.push(unpushedLocalDiff);
          }
          await this.persistLocalCrdtCache();
        }
      }

      if (data.lastUpdateId) {
        this.lastLogId = data.lastUpdateId;
      }
      if (typeof data.snapshotVersion === "number") {
        this.lastSnapshotVersion = data.snapshotVersion;
      }
      if (typeof data.chatSeq === "number") {
        this.lastChatSeq = data.chatSeq;
      }

      if (Array.isArray(data.messages)) {
        await this.mergeServerMessagesIntoDexie(data.messages);
      }

      this.emit({
        connectionState: "live",
        ...accessPatch,
        remotePresence: this.filterRemotePresence(data.presence ?? []),
        lastError: null,
      });

      if (!hadServerCrdtState && !this.bootstrappedServer) {
        const localBytes = Y.encodeStateAsUpdate(this.ydoc);
        if (localBytes.byteLength > 2) {
          void this.bootstrapServerOnce(this.pendingProjected ?? undefined);
        }
      }

      if (this.shouldRunLiveCollab()) {
        this.openStream();
        this.sendPresenceHeartbeat({
          surface:
            (this.awareness.getLocalState()?.user as { surface?: "page" | "sketchbook" | "workbench" } | undefined)
              ?.surface ?? "page",
        });
      }
      void this.flushPendingUpdates();
      void this.flushPendingOutboxMessages();

      return {
        serverNotePayload: data.note,
        hadServerCrdtState,
      };
    } catch (error) {
      this.emit({
        connectionState:
          typeof navigator !== "undefined" && !navigator.onLine
            ? "offline"
            : "reconnecting",
        lastError: error instanceof Error ? error.message : "Sync failed",
      });
      this.scheduleReconnect();
      return { hadServerCrdtState: false };
    }
  }

  async ensureConnected(): Promise<void> {
    if (this.destroyed) return;
    if (!this.serverConfirmedNote || !this.eventSource) {
      await this.start();
    }
    if (this.serverConfirmedNote) {
      if (!this.bootstrappedServer) {
        await this.bootstrapServerOnce(this.pendingProjected ?? undefined);
      }
      await this.flushPendingUpdates();
    }
  }

  async refreshAccessState(): Promise<void> {
    if (this.destroyed || (!this.user && !this.shareToken)) return;
    try {
      const res = await fetch(
        this.buildUrl(`/api/collab/${encodeURIComponent(this.noteId)}/sync`),
        { credentials: "include" },
      );
      if (!res.ok) return;
      const data = (await res.json()) as {
        effectiveRole?: CollaboratorRole;
        access?: Partial<CollabRoomAccessInfo>;
      };
      if (data.access) {
        const nextSharedOrPublic =
          data.access.isSharedOrPublic ?? this.snapshot.isSharedOrPublic;
        this.emit({
          effectiveRole:
            data.access.effectiveRole ??
            data.effectiveRole ??
            this.snapshot.effectiveRole,
          isPrimaryOwner:
            data.access.isPrimaryOwner ?? this.snapshot.isPrimaryOwner,
          membershipType:
            data.access.membershipType ?? this.snapshot.membershipType,
          canReshare: data.access.canReshare ?? this.snapshot.canReshare,
          isLocked: data.access.isLocked ?? this.snapshot.isLocked,
          isPublic: data.access.isPublic ?? this.snapshot.isPublic,
          sharePolicy: data.access.sharePolicy ?? this.snapshot.sharePolicy,
          publicAllowComments:
            data.access.publicAllowComments ??
            this.snapshot.publicAllowComments,
          publicAllowCopy:
            data.access.publicAllowCopy ?? this.snapshot.publicAllowCopy,
          isSharedOrPublic: nextSharedOrPublic,
          collaboratorCount:
            data.access.collaboratorCount ?? this.snapshot.collaboratorCount,
          pendingRequestsCount:
            data.access.pendingRequestsCount ??
            this.snapshot.pendingRequestsCount,
        });
        if (nextSharedOrPublic && !this.eventSource && !this.destroyed) {
          void this.start();
        } else if (!nextSharedOrPublic && !this.shareToken && this.eventSource) {
          this.eventSource.close();
          this.eventSource = null;
          this.emit({ connectionState: "local-only", remotePresence: [] });
        }
      }
    } catch {
      // Non-fatal refresh miss
    }
  }

  private watchSyncAndRetryStart(): void {
    if (this.destroyed) return;
    if (!this.syncStatusUnsub) {
      this.syncStatusUnsub = subscribeSyncStatus((snap) => {
        if (this.destroyed || this.serverConfirmedNote) return;
        if (snap.state === "synced" && snap.pendingCount === 0) {
          if (this.retryStartTimer) {
            clearTimeout(this.retryStartTimer);
            this.retryStartTimer = null;
          }
          void this.start();
        }
      });
    }
    if (!this.retryStartTimer) {
      const delay = Math.min(1200 * Math.pow(1.6, this.startAttempts), 6000);
      this.startAttempts += 1;
      this.retryStartTimer = setTimeout(() => {
        this.retryStartTimer = null;
        if (!this.destroyed && !this.serverConfirmedNote) {
          void this.start();
        }
      }, delay);
    }
  }

  private scheduleFlushRetry(): void {
    if (this.destroyed || this.flushRetryTimer) return;
    this.flushRetryTimer = setTimeout(() => {
      this.flushRetryTimer = null;
      if (!this.destroyed) {
        void this.flushPendingUpdates();
      }
    }, 1200);
  }

  async bootstrapServerOnce(projected?: ProjectedNoteFields): Promise<void> {
    if (this.bootstrappedServer || (!this.user && !this.shareToken)) return;
    if (this.snapshot.effectiveRole === "VIEWER" || this.snapshot.effectiveRole === "COMMENTER") {
      return;
    }

    const fullState = Y.encodeStateAsUpdate(this.ydoc);
    if (fullState.byteLength <= 2) return;

    this.bootstrappedServer = true;
    try {
      await fetch(
        this.buildUrl(`/api/collab/${encodeURIComponent(this.noteId)}/sync`),
        {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            clientId: this.clientId,
            shareToken: this.shareToken ?? undefined,
            bootstrapUpdateBase64: uint8ArrayToBase64(fullState),
            projected,
          }),
        },
      );
      await this.persistLocalCrdtCache();
    } catch {
      this.bootstrappedServer = false;
    }
  }

  setProjectedFields(projected: ProjectedNoteFields): void {
    this.pendingProjected = {
      ...(this.pendingProjected ?? {}),
      ...projected,
    };
  }

  sendPresenceHeartbeat(partial: Partial<CollabPresenceUser>): void {
    if (!this.shouldRunLiveCollab()) return;
    this.latestPresenceDraft = {
      ...(this.latestPresenceDraft ?? {}),
      ...partial,
      userId: this.user?.userId ?? this.clientId,
      name: this.user?.name ?? "Guest",
      color: this.color,
    };

    if (this.presenceTimer) return;
    this.presenceTimer = setTimeout(() => {
      this.presenceTimer = null;
      if (this.destroyed || (!this.user && !this.shareToken) || !this.shouldRunLiveCollab()) return;
      if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
      const draft = this.latestPresenceDraft;
      if (!draft) return;

      void fetch(
        this.buildUrl(`/api/collab/${encodeURIComponent(this.noteId)}/sync`),
        {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            clientId: this.clientId,
            shareToken: this.shareToken ?? undefined,
            presence: draft,
          }),
        },
      )
        .then((res) => (res.ok ? res.json() : null))
        .then((data: { presence?: CollabPresenceUser[] } | null) => {
          if (data?.presence && !this.destroyed) {
            this.emit({
              remotePresence: this.filterRemotePresence(data.presence),
            });
          }
        })
        .catch(() => {
          // Non-fatal presence heartbeat miss
        });
    }, 4000);
  }

  async sendMessage(params: {
    body: string;
    threadRootId?: string | null;
    anchorType?: CollabAnchorType;
    anchorData?: CollabAnchorData | null;
    mentions?: string[];
  }): Promise<LocalCollabMessage> {
    if (!this.user) {
      throw new Error("Sign in to send collaborator chat messages.");
    }

    const clientMutationId =
      typeof crypto !== "undefined" && crypto.randomUUID
        ? crypto.randomUUID()
        : `msg_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
    const nowIso = new Date().toISOString();

    const optimistic: LocalCollabMessage = {
      id: `local_${clientMutationId}`,
      noteId: this.noteId,
      threadRootId: params.threadRootId ?? null,
      authorId: this.user.userId,
      authorName: this.user.name,
      authorEmail: this.user.email ?? null,
      body: params.body.trim(),
      anchorType: params.anchorType ?? "PAGE",
      anchorData: (params.anchorData ?? null) as Record<string, unknown> | null,
      mentions: params.mentions ?? [],
      status: "OPEN",
      resolvedById: null,
      resolvedAt: null,
      seq: Number.MAX_SAFE_INTEGER,
      clientMutationId,
      version: 1,
      editedAt: null,
      deletedAt: null,
      createdAt: nowIso,
      updatedAt: nowIso,
      syncState: "pending",
    };

    await db.collabMessages.put(optimistic);
    await this.reloadMessagesFromDexie();

    void this.postMessageToServer(optimistic);
    return optimistic;
  }

  async updateMessage(params: {
    messageId: string;
    expectedVersion: number;
    body?: string;
    status?: CollabThreadStatus;
    softDelete?: boolean;
  }): Promise<void> {
    const res = await fetch(
      this.buildUrl(
        `/api/collab/${encodeURIComponent(this.noteId)}/messages/${encodeURIComponent(params.messageId)}`,
      ),
      {
        method: "PATCH",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          expectedVersion: params.expectedVersion,
          body: params.body,
          status: params.status,
          softDelete: params.softDelete,
          shareToken: this.shareToken ?? undefined,
        }),
      },
    );

    if (res.status === 409) {
      // OCC conflict: pull fresh messages immediately so UI converges cleanly
      await this.refreshMessages();
      const errData = (await res.json().catch(() => ({}))) as { error?: string };
      throw new Error(
        errData.error || "Updated by another collaborator. Refreshed.",
      );
    }

    if (!res.ok) {
      const errData = (await res.json().catch(() => ({}))) as { error?: string };
      throw new Error(errData.error || "Failed to update message.");
    }

    const data = (await res.json()) as { message: CollabMessageDTO };
    await this.mergeServerMessagesIntoDexie([data.message]);
  }

  async refreshMessages(): Promise<void> {
    if (!this.user && !this.shareToken) return;
    const res = await fetch(
      this.buildUrl(`/api/collab/${encodeURIComponent(this.noteId)}/messages`, {
        sinceSeq: "0",
      }),
      { credentials: "include" },
    );
    if (!res.ok) return;
    const data = (await res.json()) as {
      messages: CollabMessageDTO[];
      chatSeq: number;
    };
    this.lastChatSeq = data.chatSeq;
    await this.mergeServerMessagesIntoDexie(data.messages);
  }

  destroy(): void {
    this.destroyed = true;
    this.ydoc.off("update", this.handleLocalYDocUpdate);
    this.awareness.off("update", this.handleLocalAwarenessUpdate);

    if (typeof window !== "undefined") {
      window.removeEventListener("online", this.handleOnline);
      window.removeEventListener("offline", this.handleOffline);
      document.removeEventListener("visibilitychange", this.handleVisibilityChange);
    }
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    if (this.retryStartTimer) clearTimeout(this.retryStartTimer);
    if (this.flushTimer) clearTimeout(this.flushTimer);
    if (this.flushRetryTimer) clearTimeout(this.flushRetryTimer);
    if (this.presenceTimer) clearTimeout(this.presenceTimer);
    if (this.syncStatusUnsub) {
      this.syncStatusUnsub();
      this.syncStatusUnsub = null;
    }

    if (this.eventSource) {
      this.eventSource.close();
      this.eventSource = null;
    }

    if (
      (this.user || this.shareToken) &&
      this.shouldRunLiveCollab() &&
      typeof fetch !== "undefined"
    ) {
      void fetch(
        this.buildUrl(`/api/collab/${encodeURIComponent(this.noteId)}/sync`),
        {
          method: "POST",
          credentials: "include",
          keepalive: true,
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            clientId: this.clientId,
            shareToken: this.shareToken ?? undefined,
            leave: true,
          }),
        },
      ).catch(() => {
        // Ignore leave errors during teardown
      });
    }

    this.awareness.destroy();
    this.ydoc.destroy();
  }

  private handleOnline = () => {
    if (this.destroyed) return;
    if (!this.shouldRunLiveCollab()) return;
    this.reconnectAttempts = 0;
    this.emit({ connectionState: "reconnecting" });
    void this.flushPendingUpdates();
    void this.flushPendingOutboxMessages();
    this.openStream();
  };

  private handleOffline = () => {
    if (this.destroyed) return;
    if (this.eventSource) {
      this.eventSource.close();
      this.eventSource = null;
    }
    this.emit({ connectionState: "offline" });
  };

  private handleVisibilityChange = () => {
    if (this.destroyed || !this.shouldRunLiveCollab()) return;
    if (document.visibilityState === "hidden") {
      if (this.reconnectTimer) {
        clearTimeout(this.reconnectTimer);
        this.reconnectTimer = null;
      }
      if (this.eventSource) {
        this.eventSource.close();
        this.eventSource = null;
      }
    } else if (document.visibilityState === "visible" && navigator.onLine) {
      this.reconnectAttempts = 0;
      if (!this.eventSource) {
        this.openStream();
      }
      void this.flushPendingOutboxMessages();
    }
  };

  private handleLocalYDocUpdate = (update: Uint8Array, origin: unknown) => {
    if (origin === "remote" || origin === "local-cache") {
      return;
    }

    void this.persistLocalCrdtCache();

    if ((!this.user && !this.shareToken) || !this.shouldRunLiveCollab()) return;
    const role = this.snapshot.effectiveRole;
    const canModify =
      (role === "OWNER" || role === "CO_OWNER" || role === "EDITOR") &&
      (!this.snapshot.isLocked || role === "OWNER" || role === "CO_OWNER");
    if (!canModify) {
      return;
    }

    this.pendingUpdates.push(update);
    if (this.flushTimer) clearTimeout(this.flushTimer);
    this.flushTimer = setTimeout(() => {
      this.flushTimer = null;
      void this.flushPendingUpdates();
    }, 250);
  };

  private handleLocalAwarenessUpdate = () => {
    const localState = this.awareness.getLocalState() as
      | { user?: { surface?: "page" | "sketchbook" | "workbench" }; cursor?: unknown }
      | null;
    if (!localState) return;
    this.sendPresenceHeartbeat({
      surface: localState.user?.surface ?? "page",
    });
  };

  private async persistLocalCrdtCache(): Promise<void> {
    try {
      const encoded = Y.encodeStateAsUpdate(this.ydoc);
      await db.collabDocs.put({
        noteId: this.noteId,
        yjsStateBase64: uint8ArrayToBase64(encoded),
        updatedAt: new Date().toISOString(),
      });
    } catch {
      // Ignore cache write errors
    }
  }

  private async flushPendingUpdates(): Promise<void> {
    if (this.destroyed || this.inFlightFlush) return;
    if (this.pendingUpdates.length === 0 && !this.pendingProjected) return;
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      this.emit({ connectionState: "offline" });
      return;
    }

    this.inFlightFlush = true;
    const batch = this.pendingUpdates.splice(0, this.pendingUpdates.length);
    const projected = this.pendingProjected ?? undefined;
    this.pendingProjected = null;

    const mergedUpdate =
      batch.length === 0
        ? new Uint8Array(0)
        : batch.length === 1
          ? batch[0]
          : Y.mergeUpdates(batch);

    const includeStateVector =
      !this.eventSource || !this.serverConfirmedNote;
    const localSV = includeStateVector ? Y.encodeStateVector(this.ydoc) : null;

    try {
      const res = await fetch(
        this.buildUrl(`/api/collab/${encodeURIComponent(this.noteId)}/sync`),
        {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            clientId: this.clientId,
            shareToken: this.shareToken ?? undefined,
            updateBase64:
              mergedUpdate.byteLength > 0
                ? uint8ArrayToBase64(mergedUpdate)
                : undefined,
            ...(localSV
              ? { stateVectorBase64: uint8ArrayToBase64(localSV) }
              : {}),
            projected,
          }),
        },
      );

      if (!res.ok) {
        if (batch.length > 0) {
          this.pendingUpdates.unshift(mergedUpdate);
        }
        if (projected) {
          this.pendingProjected = {
            ...projected,
            ...(this.pendingProjected ?? {}),
          };
        }
        if (res.status === 404) {
          this.watchSyncAndRetryStart();
          this.scheduleFlushRetry();
        } else if (res.status >= 500) {
          this.scheduleFlushRetry();
        }
        return;
      }

      const data = (await res.json()) as {
        logId?: string;
        diffBase64?: string | null;
        presence?: CollabPresenceUser[];
      };

      if (data.logId) {
        this.lastLogId = data.logId;
      }
      if (data.diffBase64) {
        const diff = base64ToUint8Array(data.diffBase64);
        if (applyUpdateIfHasNewChanges(this.ydoc, diff, "remote")) {
          await this.persistLocalCrdtCache();
        }
      }
      if (data.presence) {
        this.emit({
          connectionState: "live",
          remotePresence: this.filterRemotePresence(data.presence),
        });
      }
    } catch {
      if (batch.length > 0) {
        this.pendingUpdates.unshift(mergedUpdate);
      }
      if (projected) {
        this.pendingProjected = {
          ...projected,
          ...(this.pendingProjected ?? {}),
        };
      }
      this.scheduleFlushRetry();
    } finally {
      this.inFlightFlush = false;
      if (this.pendingUpdates.length > 0 && !this.destroyed) {
        this.flushTimer = setTimeout(() => {
          this.flushTimer = null;
          void this.flushPendingUpdates();
        }, 250);
      }
    }
  }

  private openStream(): void {
    if (
      this.destroyed ||
      typeof EventSource === "undefined" ||
      !this.shouldRunLiveCollab()
    ) {
      return;
    }
    if (typeof document !== "undefined" && document.visibilityState === "hidden") {
      return;
    }
    if (this.eventSource) {
      this.eventSource.close();
      this.eventSource = null;
    }

    const streamUrl = this.buildUrl(
      `/api/collab/${encodeURIComponent(this.noteId)}/stream`,
      {
        sinceLogId: this.lastLogId,
        sinceSnapshotVersion: String(this.lastSnapshotVersion),
        sinceChatSeq: String(this.lastChatSeq),
      },
    );

    const es = new EventSource(streamUrl, { withCredentials: true });
    this.eventSource = es;

    es.onopen = () => {
      if (!this.destroyed) {
        this.reconnectAttempts = 0;
        this.emit({ connectionState: "live", lastError: null });
      }
    };

    es.addEventListener("reconnect", () => {
      if (this.destroyed) return;
      es.close();
      if (this.eventSource === es) {
        this.eventSource = null;
      }
      this.reconnectAttempts = 0;
      // Add randomized jitter so concurrent collaborators do not stampede at once
      this.scheduleReconnect(1000 + Math.floor(Math.random() * 800));
    });

    es.addEventListener("crdt", (event) => {
      if (this.destroyed) return;
      try {
        const payload = JSON.parse((event as MessageEvent<string>).data) as {
          lastUpdateId?: string;
          snapshotVersion?: number;
          yjsStateBase64?: string;
        };
        if (payload.lastUpdateId) {
          this.lastLogId = payload.lastUpdateId;
        }
        if (typeof payload.snapshotVersion === "number") {
          this.lastSnapshotVersion = payload.snapshotVersion;
        }
        if (payload.yjsStateBase64) {
          const bytes = base64ToUint8Array(payload.yjsStateBase64);
          if (applyUpdateIfHasNewChanges(this.ydoc, bytes, "remote")) {
            void this.persistLocalCrdtCache();
          }
        }
      } catch {
        // Ignore malformed SSE event
      }
    });

    es.addEventListener("chat", (event) => {
      if (this.destroyed) return;
      try {
        const payload = JSON.parse((event as MessageEvent<string>).data) as {
          messages: CollabMessageDTO[];
          chatSeq: number;
        };
        this.lastChatSeq = Math.max(this.lastChatSeq, payload.chatSeq);
        void this.mergeServerMessagesIntoDexie(payload.messages);
      } catch {
        // Ignore malformed chat event
      }
    });

    es.addEventListener("presence", (event) => {
      if (this.destroyed) return;
      try {
        const payload = JSON.parse((event as MessageEvent<string>).data) as {
          presence: CollabPresenceUser[];
        };
        this.emit({
          remotePresence: this.filterRemotePresence(payload.presence),
        });
      } catch {
        // Ignore malformed presence event
      }
    });

    es.addEventListener("access", (event) => {
      if (this.destroyed) return;
      try {
        const payload = JSON.parse(
          (event as MessageEvent<string>).data,
        ) as Partial<CollabRoomAccessInfo> & { effectiveRole?: CollaboratorRole | null };
        const nextRole =
          payload.effectiveRole ?? this.snapshot.effectiveRole;
        const prevRole = this.snapshot.effectiveRole;
        const prevLocked = this.snapshot.isLocked;
        this.emit({
          effectiveRole: nextRole,
          isPrimaryOwner: payload.isPrimaryOwner ?? nextRole === "OWNER",
          membershipType: payload.membershipType ?? null,
          canReshare: payload.canReshare ?? false,
          isLocked: payload.isLocked ?? false,
          isPublic: payload.isPublic ?? false,
          sharePolicy: payload.sharePolicy ?? "PRIVATE",
          publicAllowComments: payload.publicAllowComments ?? true,
          publicAllowCopy: payload.publicAllowCopy ?? true,
          isSharedOrPublic: payload.isSharedOrPublic ?? false,
          collaboratorCount: payload.collaboratorCount ?? 0,
          pendingRequestsCount: payload.pendingRequestsCount ?? 0,
        });
        if (
          prevRole !== nextRole ||
          prevLocked !== Boolean(payload.isLocked)
        ) {
          this.awareness.setLocalStateField("user", {
            ...(this.awareness.getLocalState()?.user ?? {}),
            role: nextRole,
          });
          if (
            (nextRole === "OWNER" ||
              nextRole === "CO_OWNER" ||
              nextRole === "EDITOR") &&
            (!payload.isLocked ||
              nextRole === "OWNER" ||
              nextRole === "CO_OWNER")
          ) {
            void this.flushPendingUpdates();
          }
        }
      } catch {
        // Ignore malformed access event
      }
    });

    es.onerror = () => {
      if (this.destroyed) return;
      es.close();
      if (this.eventSource === es) {
        this.eventSource = null;
      }
      this.emit({
        connectionState:
          typeof navigator !== "undefined" && !navigator.onLine
            ? "offline"
            : "reconnecting",
      });
      this.scheduleReconnect();
    };
  }

  private scheduleReconnect(explicitDelayMs?: number): void {
    if (this.destroyed || this.reconnectTimer || !this.shouldRunLiveCollab()) return;
    if (typeof navigator !== "undefined" && !navigator.onLine) return;
    if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
    const delay =
      explicitDelayMs ??
      Math.min(3000 * Math.pow(2, this.reconnectAttempts), 30_000);
    if (explicitDelayMs === undefined) {
      this.reconnectAttempts = Math.min(this.reconnectAttempts + 1, 6);
    }
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      if (!this.destroyed && this.shouldRunLiveCollab()) {
        this.openStream();
      }
    }, delay);
  }

  private filterRemotePresence(list: CollabPresenceUser[]): CollabPresenceUser[] {
    return list.filter((u) => u.clientId !== this.clientId);
  }

  private async postMessageToServer(
    localMsg: LocalCollabMessage,
    attempt = 0,
  ): Promise<void> {
    try {
      const res = await fetch(
        this.buildUrl(`/api/collab/${encodeURIComponent(this.noteId)}/messages`),
        {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            body: localMsg.body,
            threadRootId: localMsg.threadRootId,
            anchorType: localMsg.anchorType,
            anchorData: localMsg.anchorData,
            mentions: localMsg.mentions,
            clientMutationId: localMsg.clientMutationId,
            shareToken: this.shareToken ?? undefined,
          }),
        },
      );

      if (!res.ok) {
        if (res.status >= 400 && res.status < 500) {
          await db.collabMessages.update(localMsg.id, { syncState: "error" });
          await this.reloadMessagesFromDexie();
        } else if (attempt < 3 && !this.destroyed) {
          const retryDelay = 1500 * Math.pow(2, attempt);
          setTimeout(() => {
            if (!this.destroyed) {
              void this.postMessageToServer(localMsg, attempt + 1);
            }
          }, retryDelay);
        }
        return;
      }

      const data = (await res.json()) as { message: CollabMessageDTO };
      await db.transaction("rw", db.collabMessages, async () => {
        await db.collabMessages.delete(localMsg.id);
        await db.collabMessages.put(dtoToLocalMessage(data.message, "synced"));
      });
      this.lastChatSeq = Math.max(this.lastChatSeq, data.message.seq);
      await this.reloadMessagesFromDexie();
    } catch {
      if (attempt < 3 && !this.destroyed && (typeof navigator === "undefined" || navigator.onLine)) {
        const retryDelay = 1500 * Math.pow(2, attempt);
        setTimeout(() => {
          if (!this.destroyed) {
            void this.postMessageToServer(localMsg, attempt + 1);
          }
        }, retryDelay);
      }
      // Stays queued in Dexie with syncState: "pending" for next online retry
    }
  }

  private async flushPendingOutboxMessages(): Promise<void> {
    const pending = await db.collabMessages
      .where("noteId")
      .equals(this.noteId)
      .filter((m) => m.syncState === "pending")
      .toArray();

    for (const msg of pending) {
      await this.postMessageToServer(msg);
    }
  }

  private async mergeServerMessagesIntoDexie(
    serverMessages: CollabMessageDTO[],
  ): Promise<void> {
    if (serverMessages.length === 0) return;

    await db.transaction("rw", db.collabMessages, async () => {
      for (const dto of serverMessages) {
        // Remove matching optimistic local row by clientMutationId if present
        const localDup = await db.collabMessages
          .where("clientMutationId")
          .equals(dto.clientMutationId)
          .first();
        if (localDup && localDup.id !== dto.id) {
          await db.collabMessages.delete(localDup.id);
        }
        await db.collabMessages.put(dtoToLocalMessage(dto, "synced"));
      }
    });

    await this.reloadMessagesFromDexie();
  }

  private async reloadMessagesFromDexie(): Promise<void> {
    const all = await db.collabMessages
      .where("noteId")
      .equals(this.noteId)
      .toArray();
    all.sort(
      (a, b) => a.seq - b.seq || a.createdAt.localeCompare(b.createdAt),
    );
    if (!this.destroyed) {
      this.emit({ messages: all });
    }
  }
}
