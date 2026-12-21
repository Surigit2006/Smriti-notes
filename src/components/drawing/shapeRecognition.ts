import type { WorkbenchStroke } from "@/database/dexie";
import type { Point } from "./lassoUtils";

export type RecognizedShapeResult =
  | {
      shape: "circle" | "ellipse";
      x: number;
      y: number;
      endX: number;
      endY: number;
    }
  | {
      shape: "line";
      x: number;
      y: number;
      endX: number;
      endY: number;
    }
  | {
      shape: "rect";
      x: number;
      y: number;
      endX: number;
      endY: number;
    }
  | {
      shape: "triangle";
      x: number;
      y: number;
      endX: number;
      endY: number;
    };

/**
 * Safely recognizes an intentional rough hand-drawn shape (line, circle, ellipse, rectangle,
 * or triangle) from a finished or held pointer stroke. Designed to reject short/cursive
 * handwriting and rapid strokes so normal note-taking is unaffected.
 */
export function recognizeDrawnShape(
  points: Point[],
): RecognizedShapeResult | null {
  if (points.length < 8) return null;

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let pathLength = 0;

  for (let i = 0; i < points.length; i++) {
    const p = points[i];
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
    if (i > 0) {
      pathLength += Math.hypot(p.x - points[i - 1].x, p.y - points[i - 1].y);
    }
  }

  const width = maxX - minX;
  const height = maxY - minY;
  const diag = Math.hypot(width, height);
  if (diag < 28 || pathLength < 30) return null;

  const first = points[0];
  const last = points[points.length - 1];
  const endToEndDist = Math.hypot(last.x - first.x, last.y - first.y);

  // 1. Straight line detection (open stroke whose endpoints span almost the full path)
  const straightness = endToEndDist / pathLength;
  if (straightness >= 0.93 && endToEndDist >= 32) {
    // Subtle snap for nearly-horizontal or nearly-vertical lines (within ~5 degrees)
    const dx = last.x - first.x;
    const dy = last.y - first.y;
    const angleDeg = Math.abs((Math.atan2(dy, dx) * 180) / Math.PI);
    let snapEndX = last.x;
    let snapEndY = last.y;
    if (angleDeg <= 5 || angleDeg >= 175) {
      snapEndY = first.y;
    } else if (Math.abs(angleDeg - 90) <= 5) {
      snapEndX = first.x;
    }
    return {
      shape: "line",
      x: first.x,
      y: first.y,
      endX: snapEndX,
      endY: snapEndY,
    };
  }

  // Must be reasonably closed for 2D shapes (circles, ellipses, rectangles, triangles)
  const closureRatio = endToEndDist / diag;
  if (closureRatio > 0.34) return null;

  // Reject tiny tight scribbles or multi-loop cursive signatures
  if (pathLength > diag * 4.6) return null;

  // 2. Rectangle detection BEFORE ellipse using axis-normalized corner boxes:
  //    Inscribed ellipses mathematically never enter corner boxes (< 15% from both edges),
  //    while rectangles hug the edges and occupy >= 3 corners.
  if (width >= 24 && height >= 24) {
    const edgeBandX = Math.max(8, width * 0.13);
    const edgeBandY = Math.max(8, height * 0.13);
    const cornerW = Math.max(10, width * 0.15);
    const cornerH = Math.max(10, height * 0.15);
    let onPerimeterCount = 0;
    const cornersHit = [false, false, false, false];
    for (const p of points) {
      const nearEdge =
        Math.abs(p.x - minX) <= edgeBandX ||
        Math.abs(p.x - maxX) <= edgeBandX ||
        Math.abs(p.y - minY) <= edgeBandY ||
        Math.abs(p.y - maxY) <= edgeBandY;
      if (nearEdge) onPerimeterCount += 1;
      if (p.x <= minX + cornerW && p.y <= minY + cornerH) cornersHit[0] = true;
      if (p.x >= maxX - cornerW && p.y <= minY + cornerH) cornersHit[1] = true;
      if (p.x >= maxX - cornerW && p.y >= maxY - cornerH) cornersHit[2] = true;
      if (p.x <= minX + cornerW && p.y >= maxY - cornerH) cornersHit[3] = true;
    }
    const cornerCount = cornersHit.filter(Boolean).length;
    const perimeterRatio = onPerimeterCount / points.length;
    if (perimeterRatio >= 0.78 && cornerCount >= 3) {
      return {
        shape: "rect",
        x: Math.round(minX),
        y: Math.round(minY),
        endX: Math.round(maxX),
        endY: Math.round(maxY),
      };
    }
  }

  // 3. Circle / Ellipse detection via normalized radial variance around centroid
  const cx = (minX + maxX) / 2;
  const cy = (minY + maxY) / 2;
  const rx = Math.max(8, width / 2);
  const ry = Math.max(8, height / 2);

  // Measure normalized distance to ideal ellipse boundary
  const normDistances: number[] = [];
  for (const p of points) {
    const nx = (p.x - cx) / rx;
    const ny = (p.y - cy) / ry;
    normDistances.push(Math.hypot(nx, ny));
  }
  const meanNormR =
    normDistances.reduce((sum, v) => sum + v, 0) / normDistances.length;
  const variance =
    normDistances.reduce((sum, v) => sum + (v - meanNormR) ** 2, 0) /
    normDistances.length;
  const stdNormR = Math.sqrt(variance);
  const cv = meanNormR > 0 ? stdNormR / meanNormR : 1;

  if (cv <= 0.19 && Math.abs(meanNormR - 1) <= 0.25) {
    const aspect = width / Math.max(1, height);
    if (aspect >= 0.78 && aspect <= 1.28) {
      const diameter = Math.round((width + height) / 2);
      const half = diameter / 2;
      return {
        shape: "circle",
        x: Math.round(cx - half),
        y: Math.round(cy - half),
        endX: Math.round(cx + half),
        endY: Math.round(cy + half),
      };
    }
    return {
      shape: "ellipse",
      x: Math.round(minX),
      y: Math.round(minY),
      endX: Math.round(maxX),
      endY: Math.round(maxY),
    };
  }

  // 4. Triangle detection: higher perimeter concentrated near 3 vertices / triangular edges
  if (width >= 28 && height >= 28 && cv > 0.2) {
    const topBandPts = points.filter((p) => p.y < minY + height * 0.22);
    const botBandPts = points.filter((p) => p.y > maxY - height * 0.22);
    if (topBandPts.length > 0 && botBandPts.length > 0) {
      const topSpan =
        Math.max(...topBandPts.map((p) => p.x)) -
        Math.min(...topBandPts.map((p) => p.x));
      const botSpan =
        Math.max(...botBandPts.map((p) => p.x)) -
        Math.min(...botBandPts.map((p) => p.x));
      // One apex narrow (< 38% width) and opposite base wide (> 62% width)
      if (
        (topSpan < width * 0.38 && botSpan > width * 0.62) ||
        (botSpan < width * 0.38 && topSpan > width * 0.62)
      ) {
        return {
          shape: "triangle",
          x: Math.round(minX),
          y: Math.round(minY),
          endX: Math.round(maxX),
          endY: Math.round(maxY),
        };
      }
    }
  }

  return null;
}

/**
 * Converts a raw freehand stroke + recognized geometry into a crisp vector shape stroke.
 */
export function convertStrokeToRecognizedShape(
  stroke: WorkbenchStroke,
  recognized: RecognizedShapeResult,
  roughness = 0,
): WorkbenchStroke {
  const toolMap: Record<RecognizedShapeResult["shape"], WorkbenchStroke["tool"]> = {
    circle: "ellipse",
    ellipse: "ellipse",
    line: "line",
    rect: "rect",
    triangle: "triangle",
  };
  return {
    ...stroke,
    tool: toolMap[recognized.shape],
    points: [],
    pressures: undefined,
    x: recognized.x,
    y: recognized.y,
    endX: recognized.endX,
    endY: recognized.endY,
    roughness,
    seed: stroke.seed ?? Math.floor(Math.random() * 100000),
  };
}
