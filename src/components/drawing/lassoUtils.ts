import type { WorkbenchStroke } from "@/database/dexie";

export interface Point {
  x: number;
  y: number;
}

export interface RectBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

const FREEHAND_TOOLS = new Set([
  "pen",
  "fountain",
  "pencil",
  "brush",
  "highlighter",
]);

function isFreehandTool(tool: WorkbenchStroke["tool"]): boolean {
  return FREEHAND_TOOLS.has(tool);
}

export function getStrokeBounds(stroke: WorkbenchStroke): RectBounds {
  if (
    stroke.tool === "rect" ||
    stroke.tool === "diamond" ||
    stroke.tool === "ellipse" ||
    stroke.tool === "triangle" ||
    stroke.tool === "line" ||
    stroke.tool === "arrow"
  ) {
    const x1 = stroke.x ?? 0;
    const y1 = stroke.y ?? 0;
    const x2 = stroke.endX ?? x1;
    const y2 = stroke.endY ?? y1;
    return {
      x: Math.min(x1, x2),
      y: Math.min(y1, y2),
      width: Math.max(8, Math.abs(x2 - x1)),
      height: Math.max(8, Math.abs(y2 - y1)),
    };
  }

  if (stroke.tool === "text") {
    const text = stroke.text || "";
    const fontSize = stroke.fontSize || 18;
    const lines = text.split("\n");
    const maxLen = Math.max(1, ...lines.map((l) => l.length));
    return {
      x: stroke.x ?? 0,
      y: stroke.y ?? 0,
      width: Math.max(60, maxLen * fontSize * 0.62),
      height: Math.max(28, lines.length * fontSize * 1.35),
    };
  }

  if (!stroke.points.length) {
    return { x: 0, y: 0, width: 10, height: 10 };
  }

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const pt of stroke.points) {
    if (pt.x < minX) minX = pt.x;
    if (pt.y < minY) minY = pt.y;
    if (pt.x > maxX) maxX = pt.x;
    if (pt.y > maxY) maxY = pt.y;
  }
  return {
    x: minX,
    y: minY,
    width: Math.max(10, maxX - minX),
    height: Math.max(10, maxY - minY),
  };
}

export function getCombinedBounds(strokes: WorkbenchStroke[]): RectBounds | null {
  if (strokes.length === 0) return null;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const stroke of strokes) {
    const b = getStrokeBounds(stroke);
    minX = Math.min(minX, b.x);
    minY = Math.min(minY, b.y);
    maxX = Math.max(maxX, b.x + b.width);
    maxY = Math.max(maxY, b.y + b.height);
  }
  return {
    x: minX,
    y: minY,
    width: Math.max(10, maxX - minX),
    height: Math.max(10, maxY - minY),
  };
}

export function translateStroke(
  stroke: WorkbenchStroke,
  dx: number,
  dy: number,
): WorkbenchStroke {
  return {
    ...stroke,
    x: stroke.x !== undefined ? stroke.x + dx : undefined,
    y: stroke.y !== undefined ? stroke.y + dy : undefined,
    endX: stroke.endX !== undefined ? stroke.endX + dx : undefined,
    endY: stroke.endY !== undefined ? stroke.endY + dy : undefined,
    points: stroke.points.map((p) => ({ x: p.x + dx, y: p.y + dy })),
  };
}

export function isPointInPolygon(pt: Point, polygon: Point[]): boolean {
  if (polygon.length < 3) return false;
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const xi = polygon[i].x;
    const yi = polygon[i].y;
    const xj = polygon[j].x;
    const yj = polygon[j].y;

    const intersect =
      yi > pt.y !== yj > pt.y &&
      pt.x < ((xj - xi) * (pt.y - yi)) / (yj - yi + 1e-9) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function getStrokeSamplePoints(stroke: WorkbenchStroke): Point[] {
  if (isFreehandTool(stroke.tool)) {
    return stroke.points;
  }
  const b = getStrokeBounds(stroke);
  return [
    { x: b.x + b.width / 2, y: b.y + b.height / 2 },
    { x: b.x, y: b.y },
    { x: b.x + b.width, y: b.y },
    { x: b.x + b.width, y: b.y + b.height },
    { x: b.x, y: b.y + b.height },
  ];
}

export function isStrokeInLasso(
  stroke: WorkbenchStroke,
  polygon: Point[],
): boolean {
  if (polygon.length < 3) return false;
  const samples = getStrokeSamplePoints(stroke);
  if (samples.length === 0) return false;

  // Match if at least one sample point (or >=25% for freehand) falls inside lasso
  if (isFreehandTool(stroke.tool)) {
    let hits = 0;
    const step = Math.max(1, Math.floor(samples.length / 24));
    let total = 0;
    for (let i = 0; i < samples.length; i += step) {
      total++;
      if (isPointInPolygon(samples[i], polygon)) hits++;
    }
    return total > 0 && hits / total >= 0.25;
  }

  // Shapes & text: center inside or >= 2 corners inside
  if (isPointInPolygon(samples[0], polygon)) return true;
  let cornerHits = 0;
  for (let i = 1; i < samples.length; i++) {
    if (isPointInPolygon(samples[i], polygon)) cornerHits++;
  }
  return cornerHits >= 2;
}

function distToSegment(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return Math.hypot(p.x - a.x, p.y - a.y);
  let t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

function segmentsDistance(a1: Point, a2: Point, b1: Point, b2: Point): number {
  // Check bounding intersection or endpoint-to-segment min distance
  const ccw = (p1: Point, p2: Point, p3: Point) =>
    (p3.y - p1.y) * (p2.x - p1.x) > (p2.y - p1.y) * (p3.x - p1.x);
  if (
    ccw(a1, b1, b2) !== ccw(a2, b1, b2) &&
    ccw(a1, a2, b1) !== ccw(a1, a2, b2)
  ) {
    return 0;
  }
  return Math.min(
    distToSegment(a1, b1, b2),
    distToSegment(a2, b1, b2),
    distToSegment(b1, a1, a2),
    distToSegment(b2, a1, a2),
  );
}

export function doesEraserSegmentHitStroke(
  p1: Point,
  p2: Point,
  stroke: WorkbenchStroke,
  eraserRadius = 10,
): boolean {
  const threshold = eraserRadius + Math.max(2, stroke.width * 0.6);

  if (isFreehandTool(stroke.tool)) {
    const pts = stroke.points;
    if (pts.length === 0) return false;
    if (pts.length === 1) {
      return distToSegment(pts[0], p1, p2) <= threshold;
    }
    for (let i = 1; i < pts.length; i++) {
      if (segmentsDistance(p1, p2, pts[i - 1], pts[i]) <= threshold) {
        return true;
      }
    }
    return false;
  }

  if (stroke.tool === "line" || stroke.tool === "arrow") {
    const a: Point = { x: stroke.x ?? 0, y: stroke.y ?? 0 };
    const b: Point = { x: stroke.endX ?? a.x, y: stroke.endY ?? a.y };
    return segmentsDistance(p1, p2, a, b) <= threshold;
  }

  const b = getStrokeBounds(stroke);
  const pad = threshold;
  const minX = b.x - pad;
  const minY = b.y - pad;
  const maxX = b.x + b.width + pad;
  const maxY = b.y + b.height + pad;

  const segMinX = Math.min(p1.x, p2.x);
  const segMaxX = Math.max(p1.x, p2.x);
  const segMinY = Math.min(p1.y, p2.y);
  const segMaxY = Math.max(p1.y, p2.y);

  if (segMaxX < minX || segMinX > maxX || segMaxY < minY || segMinY > maxY) {
    return false;
  }

  if (stroke.tool === "text" || (stroke.fillStyle && stroke.fillStyle !== "none")) {
    return true;
  }

  // For hollow shapes, hit if segment touches border edges
  const tl = { x: b.x, y: b.y };
  const tr = { x: b.x + b.width, y: b.y };
  const br = { x: b.x + b.width, y: b.y + b.height };
  const bl = { x: b.x, y: b.y + b.height };
  return (
    segmentsDistance(p1, p2, tl, tr) <= threshold ||
    segmentsDistance(p1, p2, tr, br) <= threshold ||
    segmentsDistance(p1, p2, br, bl) <= threshold ||
    segmentsDistance(p1, p2, bl, tl) <= threshold
  );
}
