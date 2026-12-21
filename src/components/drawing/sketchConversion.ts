import type {
  SketchbookData,
  WorkbenchFontFamily,
  WorkbenchStroke,
} from "@/database/dexie";

interface ExcalidrawBaseElement {
  id: string;
  type: string;
  x: number;
  y: number;
  width: number;
  height: number;
  angle: number;
  strokeColor: string;
  backgroundColor: string;
  fillStyle: string;
  strokeWidth: number;
  strokeStyle: string;
  roughness: number;
  opacity: number;
  seed: number;
  version: number;
  versionNonce: number;
  isDeleted: boolean;
  boundElements: null;
  updated: number;
  link: null;
  locked: boolean;
  groupIds: string[];
  frameId: null;
  roundness: { type: number } | null;
  points?: Array<[number, number]>;
  pressures?: number[];
  simulatePressure?: boolean;
  lastCommittedPoint?: [number, number] | null;
  startBinding?: null;
  endBinding?: null;
  startArrowhead?: string | null;
  endArrowhead?: string | null;
  text?: string;
  fontSize?: number;
  fontFamily?: number;
  textAlign?: string;
  verticalAlign?: string;
  containerId?: null;
  originalText?: string;
  lineHeight?: number;
  autoResize?: boolean;
}

function mapFontFamilyToExcalidraw(font?: WorkbenchFontFamily): number {
  if (font === "mono") return 3; // Cascadia / monospace
  if (font === "sans" || font === "serif") return 2; // Helvetica / normal
  return 1; // Virgil hand-drawn
}

function mapExcalidrawFontFamily(id?: number): WorkbenchFontFamily {
  if (id === 3) return "mono";
  if (id === 2) return "sans";
  return "virgil";
}

function makeSeed(id: string): number {
  let hash = 0;
  for (let i = 0; i < id.length; i += 1) {
    hash = (hash * 31 + id.charCodeAt(i)) | 0;
  }
  return Math.abs(hash) || 1;
}

/**
 * Converts Smriti freehand strokes/shapes/text into Excalidraw scene elements
 * so Draw Mode content renders natively and remains editable in Excalidraw (Design Mode).
 */
export function convertStrokesToExcalidrawElements(
  strokes: WorkbenchStroke[],
): ExcalidrawBaseElement[] {
  const now = Date.now();
  const out: ExcalidrawBaseElement[] = [];

  for (const stroke of strokes) {
    const opacityPct = Math.max(
      10,
      Math.min(100, Math.round((stroke.opacity ?? (stroke.tool === "highlighter" ? 0.38 : 1)) * 100)),
    );
    const seed = stroke.seed ?? makeSeed(stroke.id);
    const base: ExcalidrawBaseElement = {
      id: stroke.id,
      type: "freedraw",
      x: 0,
      y: 0,
      width: 10,
      height: 10,
      angle: 0,
      strokeColor: stroke.color || "#1e1e1e",
      backgroundColor: stroke.fillColor || "transparent",
      fillStyle:
        stroke.fillStyle === "hachure" ||
        stroke.fillStyle === "cross-hatch" ||
        stroke.fillStyle === "solid"
          ? stroke.fillStyle
          : "hachure",
      strokeWidth: Math.max(1, stroke.width || 2),
      strokeStyle: stroke.strokeStyle || "solid",
      roughness: stroke.roughness ?? 1,
      opacity: opacityPct,
      seed,
      version: 1,
      versionNonce: seed + 7,
      isDeleted: false,
      boundElements: null,
      updated: now,
      link: null,
      locked: false,
      groupIds: [],
      frameId: null,
      roundness: null,
    };

    if (
      stroke.tool === "rect" ||
      stroke.tool === "diamond" ||
      stroke.tool === "ellipse"
    ) {
      const x1 = stroke.x ?? stroke.points[0]?.x ?? 0;
      const y1 = stroke.y ?? stroke.points[0]?.y ?? 0;
      const x2 = stroke.endX ?? stroke.points[stroke.points.length - 1]?.x ?? x1 + 80;
      const y2 = stroke.endY ?? stroke.points[stroke.points.length - 1]?.y ?? y1 + 60;
      const minX = Math.min(x1, x2);
      const minY = Math.min(y1, y2);
      out.push({
        ...base,
        type: stroke.tool === "rect" ? "rectangle" : stroke.tool,
        x: minX,
        y: minY,
        width: Math.max(2, Math.abs(x2 - x1)),
        height: Math.max(2, Math.abs(y2 - y1)),
        roundness: stroke.tool === "rect" ? { type: 3 } : { type: 2 },
      });
      continue;
    }

    if (stroke.tool === "triangle") {
      const x1 = stroke.x ?? stroke.points[0]?.x ?? 0;
      const y1 = stroke.y ?? stroke.points[0]?.y ?? 0;
      const x2 = stroke.endX ?? x1 + 80;
      const y2 = stroke.endY ?? y1 + 80;
      const minX = Math.min(x1, x2);
      const minY = Math.min(y1, y2);
      const w = Math.max(2, Math.abs(x2 - x1));
      const h = Math.max(2, Math.abs(y2 - y1));
      out.push({
        ...base,
        type: "line",
        x: minX,
        y: minY,
        width: w,
        height: h,
        points: [
          [w / 2, 0],
          [w, h],
          [0, h],
          [w / 2, 0],
        ],
      });
      continue;
    }

    if (stroke.tool === "line" || stroke.tool === "arrow") {
      const x1 = stroke.x ?? stroke.points[0]?.x ?? 0;
      const y1 = stroke.y ?? stroke.points[0]?.y ?? 0;
      const x2 = stroke.endX ?? stroke.points[stroke.points.length - 1]?.x ?? x1 + 60;
      const y2 = stroke.endY ?? stroke.points[stroke.points.length - 1]?.y ?? y1;
      const dx = x2 - x1;
      const dy = y2 - y1;
      out.push({
        ...base,
        type: stroke.tool,
        x: x1,
        y: y1,
        width: Math.max(1, Math.abs(dx)),
        height: Math.max(1, Math.abs(dy)),
        points: [
          [0, 0],
          [dx, dy],
        ],
        lastCommittedPoint: [dx, dy],
        startBinding: null,
        endBinding: null,
        startArrowhead: null,
        endArrowhead: stroke.tool === "arrow" ? "arrow" : null,
        roundness: { type: 2 },
      });
      continue;
    }

    if (stroke.tool === "text") {
      const x1 = stroke.x ?? stroke.points[0]?.x ?? 0;
      const y1 = stroke.y ?? stroke.points[0]?.y ?? 0;
      const fontSize = stroke.fontSize ?? 18;
      const text = stroke.text ?? "";
      const lines = text.split("\n");
      const longestLine = Math.max(1, ...lines.map((l) => l.length));
      out.push({
        ...base,
        type: "text",
        x: x1,
        y: y1,
        width: Math.max(24, longestLine * fontSize * 0.62),
        height: Math.max(22, lines.length * fontSize * 1.25),
        text,
        originalText: text,
        fontSize,
        fontFamily: mapFontFamilyToExcalidraw(stroke.fontFamily),
        textAlign: "left",
        verticalAlign: "top",
        containerId: null,
        lineHeight: 1.25,
        autoResize: true,
      });
      continue;
    }

    // Freehand ink tools: pen, fountain, pencil, brush, highlighter
    const pts = stroke.points;
    if (!pts || pts.length === 0) continue;
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const p of pts) {
      if (p.x < minX) minX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.x > maxX) maxX = p.x;
      if (p.y > maxY) maxY = p.y;
    }
    const relPoints: Array<[number, number]> = pts.map((p) => [
      p.x - minX,
      p.y - minY,
    ]);
    if (relPoints.length === 1) {
      relPoints.push([relPoints[0][0] + 0.5, relPoints[0][1] + 0.5]);
    }
    out.push({
      ...base,
      type: "freedraw",
      x: minX,
      y: minY,
      width: Math.max(2, maxX - minX),
      height: Math.max(2, maxY - minY),
      points: relPoints,
      pressures: stroke.pressures ?? relPoints.map(() => 0.5),
      simulatePressure: false,
      lastCommittedPoint: relPoints[relPoints.length - 1] ?? null,
    });
  }

  return out;
}

/**
 * Converts active Excalidraw scene elements back to Smriti WorkbenchStroke[],
 * enabling round-trip Draw <-> Design (Excalidraw) synchronization without data loss.
 */
export function convertExcalidrawElementsToStrokes(
  elements: readonly unknown[],
): WorkbenchStroke[] {
  const strokes: WorkbenchStroke[] = [];

  for (const raw of elements) {
    if (!raw || typeof raw !== "object") continue;
    const el = raw as Partial<ExcalidrawBaseElement>;
    if (el.isDeleted) continue;

    const id = typeof el.id === "string" ? el.id : crypto.randomUUID();
    const x = typeof el.x === "number" ? el.x : 0;
    const y = typeof el.y === "number" ? el.y : 0;
    const width = typeof el.width === "number" ? el.width : 0;
    const height = typeof el.height === "number" ? el.height : 0;
    const color = typeof el.strokeColor === "string" ? el.strokeColor : "#1e1e1e";
    const strokeWidth = typeof el.strokeWidth === "number" ? el.strokeWidth : 2;
    const opacity =
      typeof el.opacity === "number"
        ? Math.max(0.1, Math.min(1, el.opacity / 100))
        : 1;
    const fillColor =
      typeof el.backgroundColor === "string" &&
      el.backgroundColor !== "transparent"
        ? el.backgroundColor
        : undefined;
    const fillStyle: WorkbenchStroke["fillStyle"] =
      fillColor
        ? el.fillStyle === "hachure" ||
          el.fillStyle === "cross-hatch" ||
          el.fillStyle === "solid"
          ? el.fillStyle
          : "solid"
        : "none";
    const strokeStyle: WorkbenchStroke["strokeStyle"] =
      el.strokeStyle === "dashed" || el.strokeStyle === "dotted"
        ? el.strokeStyle
        : "solid";

    if (el.type === "freedraw" && Array.isArray(el.points)) {
      const worldPts = el.points.map((p) => ({
        x: x + (p[0] ?? 0),
        y: y + (p[1] ?? 0),
      }));
      if (worldPts.length === 0) continue;
      strokes.push({
        id,
        tool: opacity < 0.7 ? "highlighter" : "pen",
        points: worldPts,
        pressures: Array.isArray(el.pressures) ? el.pressures : undefined,
        color,
        width: strokeWidth,
        opacity,
        seed: typeof el.seed === "number" ? el.seed : undefined,
      });
      continue;
    }

    if (
      el.type === "rectangle" ||
      el.type === "diamond" ||
      el.type === "ellipse"
    ) {
      strokes.push({
        id,
        tool: el.type === "rectangle" ? "rect" : el.type,
        points: [],
        color,
        width: strokeWidth,
        opacity,
        x,
        y,
        endX: x + width,
        endY: y + height,
        fillColor,
        fillStyle,
        strokeStyle,
        roughness: typeof el.roughness === "number" ? el.roughness : 1,
        seed: typeof el.seed === "number" ? el.seed : undefined,
      });
      continue;
    }

    if (
      (el.type === "line" || el.type === "arrow") &&
      Array.isArray(el.points) &&
      el.points.length >= 2
    ) {
      const first = el.points[0];
      const last = el.points[el.points.length - 1];
      const startX = x + (first?.[0] ?? 0);
      const startY = y + (first?.[1] ?? 0);
      const endX = x + (last?.[0] ?? width);
      const endY = y + (last?.[1] ?? height);
      if (el.type === "line" && el.points.length > 2) {
        strokes.push({
          id,
          tool: "pen",
          points: el.points.map((p) => ({
            x: x + (p[0] ?? 0),
            y: y + (p[1] ?? 0),
          })),
          color,
          width: strokeWidth,
          opacity,
          strokeStyle,
        });
      } else {
        strokes.push({
          id,
          tool: el.type === "arrow" ? "arrow" : "line",
          points: [],
          color,
          width: strokeWidth,
          opacity,
          x: startX,
          y: startY,
          endX,
          endY,
          strokeStyle,
        });
      }
      continue;
    }

    if (el.type === "text" && typeof el.text === "string") {
      strokes.push({
        id,
        tool: "text",
        points: [],
        color,
        width: 2,
        opacity,
        x,
        y,
        text: el.text,
        fontSize: typeof el.fontSize === "number" ? el.fontSize : 18,
        fontFamily: mapExcalidrawFontFamily(el.fontFamily),
      });
    }
  }

  return strokes;
}

/**
 * Merges Draw strokes into an Excalidraw scene without losing either source.
 */
export function buildMergedExcalidrawScene(
  strokes: WorkbenchStroke[],
  existingScene?: SketchbookData["excalidrawScene"] | null,
): NonNullable<SketchbookData["excalidrawScene"]> {
  const existingElements = Array.isArray(existingScene?.elements)
    ? existingScene.elements
    : [];
  const existingIds = new Set(
    existingElements
      .map((el) => (el && typeof el === "object" ? (el as { id?: string }).id : null))
      .filter((id): id is string => Boolean(id)),
  );
  const converted = convertStrokesToExcalidrawElements(strokes).filter(
    (el) => !existingIds.has(el.id),
  );
  return {
    elements: [...existingElements, ...converted],
    appState: existingScene?.appState ?? {},
    files: existingScene?.files ?? {},
  };
}
