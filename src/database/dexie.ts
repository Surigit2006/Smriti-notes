import Dexie, { type Table } from "dexie";
import type {
  SyncEntityType,
  SyncMutationPayload,
  SyncOperation,
} from "@/lib/sync/types";

export type NoteKind = "note" | "sketchbook";

export type SketchbookMode = "notebook" | "workbench";

export type SketchbookPaperTemplate = "blank" | "ruled" | "grid" | "dotted";

export type SketchbookLayoutMode = "vertical" | "two-column" | "infinite";

export interface SketchbookSheet {
  id: string;
  width: number;
  height: number;
  template: SketchbookPaperTemplate;
  backgroundColor?: string;
  backgroundAssetId?: string | null;
}

export interface LocalWorkspace {
  id: string;
  ownerId?: string | null;
  name: string;
  icon?: string | null;
  isDefault?: boolean;
  isTrashed?: boolean;
  createdAt: string;
  updatedAt: string;
  serverUpdatedAt?: string | null;
  syncStatus: "synced" | "pending";
}

export interface LocalNote {
  id: string;
  ownerId?: string | null;
  workspaceId?: string | null;
  folderId: string | null;
  parentId?: string | null;
  title: string;
  content: string;
  kind?: NoteKind;
  icon?: string | null;
  cover?: string | null;
  sharedRole?: "OWNER" | "CO_OWNER" | "EDITOR" | "COMMENTER" | "VIEWER" | null;
  ownerName?: string | null;
  isLocked?: boolean;
  isPublic?: boolean;
  isSharedOrPublic?: boolean;
  sketchbookData?: string;
  isPinned: boolean;
  isTrashed: boolean;
  createdAt: string;
  updatedAt: string;
  lastOpenedAt: string | null;
  trashedAt: string | null;
  trashedWithFolderId?: string | null;
  serverUpdatedAt?: string | null;
  syncStatus: "synced" | "pending";
}

export interface LocalFolder {
  id: string;
  ownerId?: string | null;
  workspaceId?: string | null;
  name: string;
  isTrashed: boolean;
  isPrivate?: boolean;
  sharePolicy?: "PRIVATE" | "VIEW" | "COMMENT" | "EDIT";
  isPublic?: boolean;
  sharedRole?: "OWNER" | "CO_OWNER" | "EDITOR" | "COMMENTER" | "VIEWER" | null;
  createdAt: string;
  updatedAt: string;
  serverUpdatedAt?: string | null;
  syncStatus: "synced" | "pending";
}

export interface LocalAsset {
  id: string;
  ownerId?: string | null;
  noteId: string;
  blob: Blob;
  mime: string;
  name?: string;
  size?: number;
  storageKey?: string | null;
  needsDownload?: boolean;
  createdAt: string;
  serverUpdatedAt?: string | null;
  syncStatus?: "synced" | "pending";
}

export type StickyColor =
  | "amber"
  | "sage"
  | "sky"
  | "rose"
  | "lavender"
  | "sand";

export interface LocalStickyNote {
  id: string;
  ownerId?: string | null;
  workspaceId?: string | null;
  content: string;
  color: StickyColor;
  isPinned: boolean;
  createdAt: string;
  updatedAt: string;
  serverUpdatedAt?: string | null;
  syncStatus?: "synced" | "pending";
}

export type WorkbenchCardType =
  | "note"
  | "sticky"
  | "image"
  | "video"
  | "audio"
  | "pdf"
  | "link"
  | "file";

export type WorkbenchFontFamily =
  | "virgil"
  | "sans"
  | "serif"
  | "mono"
  | "script";

export type ScrapbookClipVariant =
  | "sticky"
  | "torn-paper"
  | "clipped-note"
  | "taped-note";

export type ScrapbookClipFastener = "binder-clip" | "washi-tape" | "pin" | "none";

export interface WorkbenchCard {
  id: string;
  type: WorkbenchCardType;
  x: number;
  y: number;
  width: number;
  height: number;
  title: string;
  content?: string;
  url?: string;
  assetId?: string | null;
  noteId?: string | null;
  color?: StickyColor;
  clipVariant?: ScrapbookClipVariant;
  clipFastener?: ScrapbookClipFastener;
  clipPaperTone?: "kraft" | "cream" | "sage" | "sky" | "rose" | "white";
  rotation?: number;
  mime?: string;
  fileName?: string;
  fileSize?: number;
  fontFamily?: WorkbenchFontFamily;
  fontSize?: "sm" | "md" | "lg";
  zIndex?: number;
}

export interface WorkbenchEdge {
  id: string;
  fromCardId: string;
  toCardId: string;
  label?: string;
  color?: string;
}

export type WorkbenchSketchTool =
  | "pen"
  | "fountain"
  | "pencil"
  | "brush"
  | "highlighter"
  | "rect"
  | "diamond"
  | "ellipse"
  | "triangle"
  | "line"
  | "arrow"
  | "text";

export type SketchPencilTexture = "graphite" | "sketch-core" | "velvet";

export interface WorkbenchStroke {
  id: string;
  points: Array<{ x: number; y: number }>;
  pressures?: number[];
  color: string;
  width: number;
  opacity?: number;
  tool: WorkbenchSketchTool;
  pencilTexture?: SketchPencilTexture;
  x?: number;
  y?: number;
  endX?: number;
  endY?: number;
  fillColor?: string;
  fillStyle?: "none" | "hachure" | "cross-hatch" | "solid";
  strokeStyle?: "solid" | "dashed" | "dotted";
  roughness?: number;
  seed?: number;
  text?: string;
  fontFamily?: WorkbenchFontFamily;
  fontSize?: number;
}

export interface SketchbookData {
  version: 1;
  mode: SketchbookMode;
  sketchEngine?: "draw" | "design";
  layoutMode: SketchbookLayoutMode;
  canvasTemplate?: SketchbookPaperTemplate;
  paperTint?: "default" | "ivory" | "blueprint" | "obsidian";
  excalidrawScene?: {
    elements: unknown[];
    appState?: Record<string, unknown>;
    files?: Record<string, unknown>;
  } | null;
  sheets: SketchbookSheet[];
  strokes: WorkbenchStroke[];
  cards: WorkbenchCard[];
  edges: WorkbenchEdge[];
  viewport: { x: number; y: number; zoom: number };
}

export interface LocalWorkbench {
  id: string;
  title: string;
  cards: WorkbenchCard[];
  edges: WorkbenchEdge[];
  strokes: WorkbenchStroke[];
  viewport: { x: number; y: number; zoom: number };
  createdAt: string;
  updatedAt: string;
}

export interface SyncOutboxItem {
  seq?: number;
  entityType: SyncEntityType;
  entityId: string;
  operation: SyncOperation;
  payload: SyncMutationPayload;
  clientUpdatedAt: string;
  createdAt: string;
  attempts: number;
  lastError?: string | null;
}

export interface LocalCollabDoc {
  noteId: string;
  yjsStateBase64: string;
  updatedAt: string;
}

export interface LocalCollabMessage {
  id: string;
  noteId: string;
  threadRootId: string | null;
  authorId: string;
  authorName: string;
  authorEmail?: string | null;
  body: string;
  anchorType: "PAGE" | "BLOCK" | "TEXT_RANGE" | "CANVAS_CARD" | "CANVAS_POINT";
  anchorData?: Record<string, unknown> | null;
  mentions: string[];
  status: "OPEN" | "RESOLVED";
  resolvedById?: string | null;
  resolvedAt?: string | null;
  seq: number;
  clientMutationId: string;
  version: number;
  editedAt?: string | null;
  deletedAt?: string | null;
  createdAt: string;
  updatedAt: string;
  syncState: "synced" | "pending" | "error";
}

export interface SyncMetaEntry {
  key: string;
  value: string | null;
}

class SmritiDatabase extends Dexie {
  workspaces!: Table<LocalWorkspace, string>;
  notes!: Table<LocalNote, string>;
  folders!: Table<LocalFolder, string>;
  assets!: Table<LocalAsset, string>;
  stickyNotes!: Table<LocalStickyNote, string>;
  workbenches!: Table<LocalWorkbench, string>;
  syncOutbox!: Table<SyncOutboxItem, number>;
  syncMeta!: Table<SyncMetaEntry, string>;
  collabDocs!: Table<LocalCollabDoc, string>;
  collabMessages!: Table<LocalCollabMessage, string>;

  constructor() {
    super("SmritiDatabase");

    // Version 1: Initial notes database.
    this.version(1).stores({
      notes: "id, folderId, isPinned, isTrashed, updatedAt, syncStatus",
    });

    // Version 2: Recently opened notes.
    this.version(2).stores({
      notes:
        "id, folderId, isPinned, isTrashed, updatedAt, lastOpenedAt, syncStatus",
    });

    // Version 3: Persistent folders.
    this.version(3).stores({
      notes:
        "id, folderId, isPinned, isTrashed, updatedAt, lastOpenedAt, syncStatus",
      folders: "id, name, isTrashed, updatedAt",
    });

    // Version 4: Local media assets (images, videos) stored as binary blobs.
    this.version(4).stores({
      notes:
        "id, folderId, isPinned, isTrashed, updatedAt, lastOpenedAt, syncStatus",
      folders: "id, name, isTrashed, updatedAt",
      assets: "id, noteId, createdAt",
    });

    // Version 5: Schema sync.
    this.version(5).stores({
      notes:
        "id, folderId, isPinned, isTrashed, updatedAt, lastOpenedAt, syncStatus",
      folders: "id, name, isTrashed, updatedAt",
      assets: "id, noteId, createdAt",
    });

    // Version 6: Subpages (parentId hierarchy).
    this.version(6).stores({
      notes:
        "id, folderId, parentId, isPinned, isTrashed, updatedAt, lastOpenedAt, syncStatus",
      folders: "id, name, isTrashed, updatedAt",
      assets: "id, noteId, createdAt",
    });

    // Version 7: Sticky notes on the Home dashboard.
    this.version(7).stores({
      notes:
        "id, folderId, parentId, isPinned, isTrashed, updatedAt, lastOpenedAt, syncStatus",
      folders: "id, name, isTrashed, updatedAt",
      assets: "id, noteId, createdAt",
      stickyNotes: "id, isPinned, updatedAt",
    });

    // Version 8: Visual Workbench boards.
    this.version(8).stores({
      notes:
        "id, folderId, parentId, isPinned, isTrashed, updatedAt, lastOpenedAt, syncStatus",
      folders: "id, name, isTrashed, updatedAt",
      assets: "id, noteId, createdAt",
      stickyNotes: "id, isPinned, updatedAt",
      workbenches: "id, updatedAt",
    });

    // Version 9: Unified Sketchbooks (with Workbench as a special spatial mode of Sketchbook).
    this.version(9)
      .stores({
        notes:
          "id, folderId, parentId, kind, isPinned, isTrashed, updatedAt, lastOpenedAt, syncStatus",
        folders: "id, name, isTrashed, updatedAt",
        assets: "id, noteId, createdAt",
        stickyNotes: "id, isPinned, updatedAt",
        workbenches: "id, updatedAt",
      })
      .upgrade(async (tx) => {
        const notesTable = tx.table<LocalNote, string>("notes");
        const workbenchesTable = tx.table<LocalWorkbench, string>("workbenches");
        const assetsTable = tx.table<LocalAsset, string>("assets");

        const existingWorkbenches = await workbenchesTable.toArray();
        for (const wb of existingWorkbenches) {
          const alreadyExists = await notesTable.get(wb.id);
          if (!alreadyExists) {
            const sketchbookData: SketchbookData = {
              version: 1,
              mode: "workbench",
              layoutMode: "infinite",
              sheets: [],
              strokes: Array.isArray(wb.strokes) ? wb.strokes : [],
              cards: Array.isArray(wb.cards) ? wb.cards : [],
              edges: Array.isArray(wb.edges) ? wb.edges : [],
              viewport: wb.viewport ?? { x: 0, y: 0, zoom: 1 },
            };

            await notesTable.put({
              id: wb.id,
              folderId: null,
              parentId: null,
              title: wb.title || "Untitled Workbench",
              content: "",
              kind: "sketchbook",
              sketchbookData: JSON.stringify(sketchbookData),
              isPinned: false,
              isTrashed: false,
              createdAt: wb.createdAt,
              updatedAt: wb.updatedAt,
              lastOpenedAt: wb.updatedAt,
              trashedAt: null,
              syncStatus: "pending",
            });
          }
        }

        const assets = await assetsTable.toArray();
        for (const asset of assets) {
          if (asset.noteId.startsWith("workbench_")) {
            await assetsTable.update(asset.id, {
              noteId: asset.noteId.slice("workbench_".length),
            });
          }
        }

        await workbenchesTable.clear();
      });

    // Version 10: Transactional Sync Outbox, Sync Metadata, and Sync Status tracking.
    this.version(10)
      .stores({
        notes:
          "id, ownerId, folderId, parentId, kind, isPinned, isTrashed, updatedAt, lastOpenedAt, syncStatus",
        folders: "id, ownerId, name, isTrashed, updatedAt, syncStatus",
        assets: "id, ownerId, noteId, createdAt, syncStatus",
        stickyNotes: "id, ownerId, isPinned, updatedAt, syncStatus",
        workbenches: "id, updatedAt",
        syncOutbox: "++seq, [entityType+entityId], entityType, entityId, createdAt",
        syncMeta: "key",
      })
      .upgrade(async (tx) => {
        await tx
          .table<LocalStickyNote, string>("stickyNotes")
          .toCollection()
          .modify((sticky) => {
            if (!sticky.syncStatus) sticky.syncStatus = "pending";
            if (sticky.ownerId === undefined) sticky.ownerId = null;
          });

        await tx
          .table<LocalAsset, string>("assets")
          .toCollection()
          .modify((asset) => {
            if (!asset.syncStatus) asset.syncStatus = "pending";
            if (asset.ownerId === undefined) asset.ownerId = null;
            if (asset.size === undefined && asset.blob) {
              asset.size = asset.blob.size;
            }
          });
      });

    // Version 11: Local CRDT binary snapshot cache and offline collaborator chat queue.
    this.version(11).stores({
      notes:
        "id, ownerId, folderId, parentId, kind, isPinned, isTrashed, updatedAt, lastOpenedAt, syncStatus",
      folders: "id, ownerId, name, isTrashed, updatedAt, syncStatus",
      assets: "id, ownerId, noteId, createdAt, syncStatus",
      stickyNotes: "id, ownerId, isPinned, updatedAt, syncStatus",
      workbenches: "id, updatedAt",
      syncOutbox: "++seq, [entityType+entityId], entityType, entityId, createdAt",
      syncMeta: "key",
      collabDocs: "noteId, updatedAt",
      collabMessages: "id, noteId, seq, clientMutationId, syncState",
    });

    // Version 12: Multi-workspace support (workspaces table + workspaceId indexes).
    this.version(12).stores({
      workspaces: "id, ownerId, name, isDefault, isTrashed, updatedAt, syncStatus",
      notes:
        "id, ownerId, workspaceId, folderId, parentId, kind, isPinned, isTrashed, updatedAt, lastOpenedAt, syncStatus",
      folders: "id, ownerId, workspaceId, name, isTrashed, updatedAt, syncStatus",
      assets: "id, ownerId, noteId, createdAt, syncStatus",
      stickyNotes: "id, ownerId, workspaceId, isPinned, updatedAt, syncStatus",
      workbenches: "id, updatedAt",
      syncOutbox: "++seq, [entityType+entityId], entityType, entityId, createdAt",
      syncMeta: "key",
      collabDocs: "noteId, updatedAt",
      collabMessages: "id, noteId, seq, clientMutationId, syncState",
    });
  }
}

export const db = new SmritiDatabase();
