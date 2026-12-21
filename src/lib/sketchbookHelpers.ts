import type {
  LocalNote,
  LocalWorkbench,
  SketchbookData,
  SketchbookLayoutMode,
  SketchbookMode,
  SketchbookPaperTemplate,
  SketchbookSheet,
} from "@/database/dexie";

export const DEFAULT_SHEET_WIDTH = 794;
export const DEFAULT_SHEET_HEIGHT = 1123;
export const SHEET_GAP = 32;

export function createSketchbookSheet(
  template: SketchbookPaperTemplate = "blank",
  overrides?: Partial<SketchbookSheet>,
): SketchbookSheet {
  return {
    id:
      typeof crypto !== "undefined" && crypto.randomUUID
        ? crypto.randomUUID()
        : `sheet_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    width: DEFAULT_SHEET_WIDTH,
    height: DEFAULT_SHEET_HEIGHT,
    template,
    ...overrides,
  };
}

export function createDefaultSketchbookData(
  mode: SketchbookMode = "notebook",
  template: SketchbookPaperTemplate = "grid",
  sketchEngine?: "draw" | "design",
): SketchbookData {
  if (mode === "workbench") {
    return {
      version: 1,
      mode: "workbench",
      layoutMode: "infinite",
      sheets: [],
      strokes: [],
      cards: [],
      edges: [],
      viewport: { x: 0, y: 0, zoom: 1 },
    };
  }

  return {
    version: 1,
    mode: "notebook",
    sketchEngine: sketchEngine ?? "draw",
    layoutMode: "infinite",
    canvasTemplate: template,
    sheets: [],
    strokes: [],
    cards: [],
    edges: [],
    viewport: { x: 0, y: 0, zoom: 1 },
  };
}

export function parseSketchbookData(
  raw?: string | null,
  fallbackMode: SketchbookMode = "notebook",
): SketchbookData {
  if (!raw) {
    return createDefaultSketchbookData(fallbackMode);
  }
  try {
    const parsed = JSON.parse(raw) as Partial<SketchbookData>;
    const mode: SketchbookMode =
      parsed.mode === "workbench" ? "workbench" : "notebook";
    const layoutMode: SketchbookLayoutMode =
      parsed.layoutMode === "two-column" ||
      parsed.layoutMode === "infinite" ||
      parsed.layoutMode === "vertical"
        ? parsed.layoutMode
        : mode === "workbench"
          ? "infinite"
          : "vertical";
    const sheets = Array.isArray(parsed.sheets) ? parsed.sheets : [];
    const canvasTemplate: SketchbookPaperTemplate =
      parsed.canvasTemplate === "blank" ||
      parsed.canvasTemplate === "ruled" ||
      parsed.canvasTemplate === "grid" ||
      parsed.canvasTemplate === "dotted"
        ? parsed.canvasTemplate
        : sheets[0]?.template ?? "grid";
    return {
      version: 1,
      mode,
      ...(parsed.sketchEngine === "draw" || parsed.sketchEngine === "design"
        ? { sketchEngine: parsed.sketchEngine }
        : {}),
      layoutMode,
      canvasTemplate,
      ...(parsed.paperTint ? { paperTint: parsed.paperTint } : {}),
      ...(parsed.excalidrawScene ? { excalidrawScene: parsed.excalidrawScene } : {}),
      sheets,
      strokes: Array.isArray(parsed.strokes) ? parsed.strokes : [],
      cards: Array.isArray(parsed.cards) ? parsed.cards : [],
      edges: Array.isArray(parsed.edges) ? parsed.edges : [],
      viewport:
        parsed.viewport &&
        typeof parsed.viewport.x === "number" &&
        typeof parsed.viewport.y === "number" &&
        typeof parsed.viewport.zoom === "number"
          ? parsed.viewport
          : { x: 0, y: 0, zoom: 1 },
    };
  } catch {
    return createDefaultSketchbookData(fallbackMode);
  }
}

export function serializeSketchbookData(data: SketchbookData): string {
  return JSON.stringify(data);
}

export function isSketchbookNote(note?: Pick<LocalNote, "kind"> | null): boolean {
  return note?.kind === "sketchbook";
}

export function isWorkbenchSketchbook(
  note?: Pick<LocalNote, "kind" | "sketchbookData"> | null,
): boolean {
  if (!note || note.kind !== "sketchbook") return false;
  return parseSketchbookData(note.sketchbookData).mode === "workbench";
}

export function noteToWorkbench(note: LocalNote): LocalWorkbench {
  const data = parseSketchbookData(note.sketchbookData, "workbench");
  return {
    id: note.id,
    title: note.title || "Untitled Workbench",
    cards: data.cards,
    edges: data.edges,
    strokes: data.strokes,
    viewport: data.viewport,
    createdAt: note.createdAt,
    updatedAt: note.updatedAt,
  };
}

export function getSketchbookSummary(note: LocalNote): string {
  const data = parseSketchbookData(note.sketchbookData);
  const strokeCount = data.strokes.length;
  if (data.mode === "workbench") {
    const cardCount = data.cards.length;
    return `Workbench · ${cardCount} ${cardCount === 1 ? "item" : "items"} · ${strokeCount} ${strokeCount === 1 ? "stroke" : "strokes"}`;
  }
  return `Sketch Page · ${strokeCount} ${strokeCount === 1 ? "stroke" : "strokes"}`;
}

export function getSketchbookSearchText(note: LocalNote): string {
  const data = parseSketchbookData(note.sketchbookData);
  const parts: string[] = [];
  for (const s of data.strokes) {
    if (s.text) parts.push(s.text);
  }
  for (const c of data.cards) {
    if (c.title) parts.push(c.title);
    if (c.content) parts.push(c.content);
    if (c.fileName) parts.push(c.fileName);
  }
  return parts.join(" ");
}

export function getSheetRects(
  sheets: SketchbookSheet[],
  layoutMode: SketchbookLayoutMode,
): Array<{ sheet: SketchbookSheet; x: number; y: number; index: number }> {
  if (layoutMode === "infinite" || sheets.length === 0) {
    return [];
  }

  if (layoutMode === "two-column") {
    const result: Array<{
      sheet: SketchbookSheet;
      x: number;
      y: number;
      index: number;
    }> = [];
    let currentY = 0;
    for (let i = 0; i < sheets.length; i += 2) {
      const left = sheets[i];
      const right = sheets[i + 1];
      const rowHeight = Math.max(left.height, right?.height ?? 0);
      result.push({ sheet: left, x: 0, y: currentY, index: i });
      if (right) {
        result.push({
          sheet: right,
          x: left.width + SHEET_GAP,
          y: currentY,
          index: i + 1,
        });
      }
      currentY += rowHeight + SHEET_GAP;
    }
    return result;
  }

  // Vertical single column
  const result: Array<{
    sheet: SketchbookSheet;
    x: number;
    y: number;
    index: number;
  }> = [];
  let currentY = 0;
  for (let i = 0; i < sheets.length; i++) {
    const sheet = sheets[i];
    result.push({ sheet, x: 0, y: currentY, index: i });
    currentY += sheet.height + SHEET_GAP;
  }
  return result;
}
