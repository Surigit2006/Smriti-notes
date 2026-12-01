import Dexie, { type Table } from "dexie";

export interface LocalNote {
  id: string;
  folderId: string | null;
  parentId?: string | null;
  title: string;
  content: string;
  isPinned: boolean;
  isTrashed: boolean;
  createdAt: string;
  updatedAt: string;
  lastOpenedAt: string | null;
  trashedAt: string | null;
  syncStatus: "synced" | "pending";
}

export interface LocalFolder {
  id: string;
  name: string;
  isTrashed: boolean;
  createdAt: string;
  updatedAt: string;
  syncStatus: "synced" | "pending";
}

export interface LocalAsset {
  id: string;
  noteId: string;
  blob: Blob;
  mime: string;
  name?: string;
  createdAt: string;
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
  content: string;
  color: StickyColor;
  isPinned: boolean;
  createdAt: string;
  updatedAt: string;
}

export type WorkbenchCardType =
  | "note"
  | "sticky"
  | "image"
  | "video"
  | "pdf"
  | "link"
  | "file";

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
  mime?: string;
  fileName?: string;
  fileSize?: number;
}

export interface WorkbenchEdge {
  id: string;
  fromCardId: string;
  toCardId: string;
  label?: string;
  color?: string;
}

export interface WorkbenchStroke {
  id: string;
  points: Array<{ x: number; y: number }>;
  color: string;
  width: number;
  tool: "pen" | "highlighter";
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

class SmritiDatabase extends Dexie {
  notes!: Table<LocalNote, string>;
  folders!: Table<LocalFolder, string>;
  assets!: Table<LocalAsset, string>;
  stickyNotes!: Table<LocalStickyNote, string>;
  workbenches!: Table<LocalWorkbench, string>;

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
  }
}

export const db = new SmritiDatabase();
