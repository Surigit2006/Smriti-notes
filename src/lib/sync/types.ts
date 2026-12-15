export type SyncEntityType = "folder" | "note" | "stickyNote" | "asset";

export type SyncOperation = "upsert" | "delete";

export interface SyncFolderPayload {
  id: string;
  name: string;
  isTrashed: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface SyncNotePayload {
  id: string;
  folderId: string | null;
  parentId: string | null;
  title: string;
  content: string;
  kind: "note" | "sketchbook";
  sketchbookData: string | null;
  isPinned: boolean;
  isTrashed: boolean;
  createdAt: string;
  updatedAt: string;
  lastOpenedAt: string | null;
  trashedAt: string | null;
  trashedWithFolderId: string | null;
}

export interface SyncStickyNotePayload {
  id: string;
  content: string;
  color: string;
  isPinned: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface SyncAssetPayload {
  id: string;
  noteId: string;
  storageKey: string;
  mime: string;
  name: string | null;
  size: number;
  createdAt: string;
}

export type SyncMutationPayload =
  | SyncFolderPayload
  | SyncNotePayload
  | SyncStickyNotePayload
  | SyncAssetPayload
  | null;

export interface SyncMutationInput {
  seq?: number;
  entityType: SyncEntityType;
  entityId: string;
  operation: SyncOperation;
  payload: SyncMutationPayload;
  clientUpdatedAt: string;
}

export interface SyncPushRequest {
  mutations: SyncMutationInput[];
}

export interface SyncPushResponse {
  appliedIds: Array<{
    seq?: number;
    entityType: SyncEntityType;
    entityId: string;
    serverUpdatedAt: string;
  }>;
  rejected: Array<{
    seq?: number;
    entityType: SyncEntityType;
    entityId: string;
    reason: string;
  }>;
  serverTime: string;
}

export interface SyncPullResponse {
  folders: Array<SyncFolderPayload & { serverUpdatedAt: string }>;
  notes: Array<SyncNotePayload & { serverUpdatedAt: string }>;
  stickyNotes: Array<SyncStickyNotePayload & { serverUpdatedAt: string }>;
  assets: Array<SyncAssetPayload & { serverUpdatedAt: string }>;
  deleted: {
    folders: string[];
    notes: string[];
    stickyNotes: string[];
    assets: string[];
  };
  serverTime: string;
}
