import * as Y from "yjs";
import type {
  SketchbookData,
  SketchbookLayoutMode,
  SketchbookMode,
  SketchbookPaperTemplate,
  WorkbenchCard,
  WorkbenchEdge,
  WorkbenchStroke,
} from "@/database/dexie";
import { createDefaultSketchbookData } from "@/lib/sketchbookHelpers";

export interface CrdtSketchStroke extends WorkbenchStroke {
  /** Monotonic ordering key so concurrent strokes render in deterministic Z-order. */
  zOrder?: number;
}

export interface CrdtDocMetaPatch {
  title?: string;
  icon?: string | null;
  cover?: string | null;
  mode?: SketchbookMode;
  layoutMode?: SketchbookLayoutMode;
  canvasTemplate?: SketchbookPaperTemplate;
}

export function getSketchStrokesMap(ydoc: Y.Doc): Y.Map<CrdtSketchStroke> {
  return ydoc.getMap<CrdtSketchStroke>("sketch-strokes");
}

export function getSketchCardsMap(ydoc: Y.Doc): Y.Map<WorkbenchCard> {
  return ydoc.getMap<WorkbenchCard>("sketch-cards");
}

export function getSketchEdgesMap(ydoc: Y.Doc): Y.Map<WorkbenchEdge> {
  return ydoc.getMap<WorkbenchEdge>("sketch-edges");
}

export function getDocMetaMap(ydoc: Y.Doc): Y.Map<unknown> {
  return ydoc.getMap<unknown>("doc-meta");
}

function stableItemEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  return JSON.stringify(a) === JSON.stringify(b);
}

/**
 * Applies minimal map diffs for strokes, cards, and edges inside one Yjs transaction
 * so concurrent collaborators mutating different items never overwrite each other.
 */
function syncArrayIntoYMap<T extends { id: string }>(
  ymap: Y.Map<T>,
  items: T[],
): void {
  const nextById = new Map<string, T>();
  for (const item of items) {
    nextById.set(item.id, item);
  }

  for (const existingId of Array.from(ymap.keys())) {
    if (!nextById.has(existingId)) {
      ymap.delete(existingId);
    }
  }

  for (const [id, item] of nextById.entries()) {
    const prev = ymap.get(id);
    if (!prev || !stableItemEqual(prev, item)) {
      ymap.set(id, item);
    }
  }
}

export function applySketchbookDataToYDoc(
  ydoc: Y.Doc,
  data: SketchbookData,
  origin = "local",
): void {
  ydoc.transact(() => {
    const yStrokes = getSketchStrokesMap(ydoc);
    const yCards = getSketchCardsMap(ydoc);
    const yEdges = getSketchEdgesMap(ydoc);
    const yMeta = getDocMetaMap(ydoc);

    const indexedStrokes: CrdtSketchStroke[] = data.strokes.map(
      (stroke, index) => ({
        ...stroke,
        zOrder:
          typeof (stroke as CrdtSketchStroke).zOrder === "number"
            ? (stroke as CrdtSketchStroke).zOrder
            : (index + 1) * 1000,
      }),
    );

    syncArrayIntoYMap(yStrokes, indexedStrokes);
    syncArrayIntoYMap(yCards, data.cards);
    syncArrayIntoYMap(yEdges, data.edges);

    if (yMeta.get("mode") !== data.mode) yMeta.set("mode", data.mode);
    if (yMeta.get("layoutMode") !== data.layoutMode) {
      yMeta.set("layoutMode", data.layoutMode);
    }
    if (
      data.canvasTemplate &&
      yMeta.get("canvasTemplate") !== data.canvasTemplate
    ) {
      yMeta.set("canvasTemplate", data.canvasTemplate);
    }
    if (
      data.paperTint !== undefined &&
      yMeta.get("paperTint") !== data.paperTint
    ) {
      yMeta.set("paperTint", data.paperTint);
    }
    if (data.excalidrawScene !== undefined) {
      const serialized = data.excalidrawScene
        ? JSON.stringify(data.excalidrawScene)
        : null;
      if (yMeta.get("excalidrawScene") !== serialized) {
        yMeta.set("excalidrawScene", serialized);
      }
    }
  }, origin);
}

export function extractSketchbookDataFromYDoc(
  ydoc: Y.Doc,
  localViewport: { x: number; y: number; zoom: number },
  fallbackMode: SketchbookMode = "notebook",
): SketchbookData {
  const yStrokes = getSketchStrokesMap(ydoc);
  const yCards = getSketchCardsMap(ydoc);
  const yEdges = getSketchEdgesMap(ydoc);
  const yMeta = getDocMetaMap(ydoc);

  const rawMode = yMeta.get("mode");
  const mode: SketchbookMode =
    rawMode === "workbench" || rawMode === "notebook" ? rawMode : fallbackMode;

  const base = createDefaultSketchbookData(mode);
  const rawLayout = yMeta.get("layoutMode");
  const layoutMode: SketchbookLayoutMode =
    rawLayout === "vertical" ||
    rawLayout === "two-column" ||
    rawLayout === "infinite"
      ? rawLayout
      : base.layoutMode;

  const rawTemplate = yMeta.get("canvasTemplate");
  const canvasTemplate: SketchbookPaperTemplate | undefined =
    rawTemplate === "blank" ||
    rawTemplate === "ruled" ||
    rawTemplate === "grid" ||
    rawTemplate === "dotted"
      ? rawTemplate
      : base.canvasTemplate;

  const rawPaperTint = yMeta.get("paperTint");
  const paperTint: SketchbookData["paperTint"] =
    rawPaperTint === "default" ||
    rawPaperTint === "ivory" ||
    rawPaperTint === "blueprint" ||
    rawPaperTint === "obsidian"
      ? rawPaperTint
      : undefined;

  const rawExcalidrawScene = yMeta.get("excalidrawScene");
  let excalidrawScene: SketchbookData["excalidrawScene"] = undefined;
  if (typeof rawExcalidrawScene === "string" && rawExcalidrawScene.trim()) {
    try {
      excalidrawScene = JSON.parse(
        rawExcalidrawScene,
      ) as SketchbookData["excalidrawScene"];
    } catch {
      excalidrawScene = undefined;
    }
  } else if (
    rawExcalidrawScene &&
    typeof rawExcalidrawScene === "object"
  ) {
    excalidrawScene = rawExcalidrawScene as SketchbookData["excalidrawScene"];
  }

  const strokes = Array.from(yStrokes.values()).sort((a, b) => {
    const za = typeof a.zOrder === "number" ? a.zOrder : 0;
    const zb = typeof b.zOrder === "number" ? b.zOrder : 0;
    if (za !== zb) return za - zb;
    return a.id.localeCompare(b.id);
  });

  const cards = Array.from(yCards.values()).sort(
    (a, b) => (a.zIndex ?? 0) - (b.zIndex ?? 0) || a.id.localeCompare(b.id),
  );

  const edges = Array.from(yEdges.values()).sort((a, b) =>
    a.id.localeCompare(b.id),
  );

  return {
    version: 1,
    mode,
    layoutMode,
    ...(canvasTemplate ? { canvasTemplate } : {}),
    ...(paperTint ? { paperTint } : {}),
    ...(excalidrawScene ? { excalidrawScene } : {}),
    sheets: [],
    strokes,
    cards,
    edges,
    viewport: localViewport,
  };
}

export function patchDocMetaInYDoc(
  ydoc: Y.Doc,
  patch: CrdtDocMetaPatch,
  origin = "local",
): void {
  ydoc.transact(() => {
    const yMeta = getDocMetaMap(ydoc);
    for (const [key, value] of Object.entries(patch)) {
      if (value !== undefined && yMeta.get(key) !== value) {
        yMeta.set(key, value);
      }
    }
  }, origin);
}

export function readDocMetaFromYDoc(ydoc: Y.Doc): CrdtDocMetaPatch {
  const yMeta = getDocMetaMap(ydoc);
  const title = yMeta.get("title");
  const icon = yMeta.get("icon");
  const cover = yMeta.get("cover");
  const mode = yMeta.get("mode");
  const layoutMode = yMeta.get("layoutMode");
  const canvasTemplate = yMeta.get("canvasTemplate");

  return {
    ...(typeof title === "string" ? { title } : {}),
    ...(icon === null || typeof icon === "string" ? { icon } : {}),
    ...(cover === null || typeof cover === "string" ? { cover } : {}),
    ...(mode === "notebook" || mode === "workbench" ? { mode } : {}),
    ...(layoutMode === "vertical" ||
    layoutMode === "two-column" ||
    layoutMode === "infinite"
      ? { layoutMode }
      : {}),
    ...(canvasTemplate === "blank" ||
    canvasTemplate === "ruled" ||
    canvasTemplate === "grid" ||
    canvasTemplate === "dotted"
      ? { canvasTemplate }
      : {}),
  };
}

/**
 * Applies a Yjs update only if it contains operations not yet present in `ydoc`.
 * Prevents redundant server CRDT echoes from firing `"remote"` transactions.
 */
export function applyUpdateIfHasNewChanges(
  ydoc: Y.Doc,
  updateBytes: Uint8Array,
  origin = "remote",
): boolean {
  if (updateBytes.byteLength === 0) return false;
  const localSV = Y.encodeStateVector(ydoc);
  const delta = Y.diffUpdate(updateBytes, localSV);
  if (delta.byteLength <= 2) {
    return false;
  }
  Y.applyUpdate(ydoc, delta, origin);
  return true;
}

/**
 * Returns the set of changed keys for `ymap` inside a Yjs transaction, or `null` if untouched.
 */
export function getYjsChangedKeys<T>(
  tx: unknown,
  ymap: Y.Map<T>,
): Set<string | null> | null {
  const changed = (tx as { changed?: Map<unknown, Set<string | null>> })?.changed;
  const keys = changed?.get(ymap);
  return keys && keys.size > 0 ? keys : null;
}

/**
 * Merges incoming remote cards with uncommitted local card edits so active typing
 * inside a sticky note or card cannot be overwritten by a lagging snapshot.
 */
export function mergeCardsPreservingDirty(
  remoteCards: WorkbenchCard[],
  localCards: WorkbenchCard[],
  dirtyCardIds: ReadonlySet<string>,
  deletedCardIds?: ReadonlySet<string>,
): WorkbenchCard[] {
  const localById = new Map(localCards.map((c) => [c.id, c]));
  const seen = new Set<string>();
  const merged: WorkbenchCard[] = [];

  for (const remote of remoteCards) {
    if (deletedCardIds?.has(remote.id)) continue;
    seen.add(remote.id);
    if (dirtyCardIds.has(remote.id)) {
      const localCard = localById.get(remote.id);
      if (localCard) {
        merged.push(localCard);
        continue;
      }
    }
    merged.push(remote);
  }

  for (const id of dirtyCardIds) {
    if (seen.has(id) || deletedCardIds?.has(id)) continue;
    const localCard = localById.get(id);
    if (localCard) {
      merged.push(localCard);
    }
  }

  return merged;
}
