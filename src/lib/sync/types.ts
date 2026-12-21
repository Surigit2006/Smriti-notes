export type SyncEntityType =
  | "workspace"
  | "folder"
  | "note"
  | "stickyNote"
  | "asset";

export type SyncOperation = "upsert" | "delete";

export interface SyncWorkspacePayload {
  id: string;
  name: string;
  icon?: string | null;
  isDefault: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface SyncFolderPayload {
  id: string;
  workspaceId?: string | null;
  name: string;
  isTrashed: boolean;
  isPrivate?: boolean;
  sharePolicy?: "PRIVATE" | "VIEW" | "COMMENT" | "EDIT";
  isPublic?: boolean;
  sharedRole?: "OWNER" | "CO_OWNER" | "EDITOR" | "COMMENTER" | "VIEWER" | null;
  createdAt: string;
  updatedAt: string;
}

export interface SyncNotePayload {
  id: string;
  ownerId?: string;
  ownerName?: string | null;
  sharedRole?: "OWNER" | "CO_OWNER" | "EDITOR" | "COMMENTER" | "VIEWER" | null;
  isLocked?: boolean;
  isPublic?: boolean;
  isSharedOrPublic?: boolean;
  workspaceId?: string | null;
  folderId: string | null;
  parentId: string | null;
  title: string;
  content: string;
  kind: "note" | "sketchbook";
  icon?: string | null;
  cover?: string | null;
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
  workspaceId?: string | null;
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
  | SyncWorkspacePayload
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
  shareToken?: string;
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
  workspaces?: Array<SyncWorkspacePayload & { serverUpdatedAt: string }>;
  folders: Array<SyncFolderPayload & { serverUpdatedAt: string }>;
  notes: Array<SyncNotePayload & { serverUpdatedAt: string }>;
  stickyNotes: Array<SyncStickyNotePayload & { serverUpdatedAt: string }>;
  assets: Array<SyncAssetPayload & { serverUpdatedAt: string }>;
  deleted: {
    workspaces?: string[];
    folders: string[];
    notes: string[];
    stickyNotes: string[];
    assets: string[];
  };
  serverTime: string;
}
