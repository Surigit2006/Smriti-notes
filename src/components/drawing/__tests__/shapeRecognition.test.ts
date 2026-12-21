import { describe, expect, it } from "vitest";
import {
  convertStrokeToRecognizedShape,
  recognizeDrawnShape,
} from "../shapeRecognition";
import type { Point } from "../lassoUtils";
import type { WorkbenchStroke } from "@/database/dexie";

function sampleCircle(
  cx: number,
  cy: number,
  r: number,
  count = 36,
  jitter = 2,
): Point[] {
  const pts: Point[] = [];
  for (let i = 0; i <= count; i++) {
    const a = (i / count) * Math.PI * 2;
    const j = (i % 2 === 0 ? 1 : -1) * jitter;
    pts.push({
      x: cx + Math.cos(a) * (r + j),
      y: cy + Math.sin(a) * (r - j * 0.5),
    });
  }
  return pts;
}

function sampleRect(x: number, y: number, w: number, h: number): Point[] {
  const pts: Point[] = [];
  const steps = 8;
  for (let i = 0; i <= steps; i++) pts.push({ x: x + (w * i) / steps, y });
  for (let i = 1; i <= steps; i++) pts.push({ x: x + w, y: y + (h * i) / steps });
  for (let i = 1; i <= steps; i++) pts.push({ x: x + w - (w * i) / steps, y: y + h });
  for (let i = 1; i <= steps; i++) pts.push({ x, y: y + h - (h * i) / steps });
  return pts;
}

function sampleTriangle(x: number, y: number, w: number, h: number): Point[] {
  const pts: Point[] = [];
  const top = { x: x + w / 2, y };
  const br = { x: x + w, y: y + h };
  const bl = { x, y: y + h };
  const lerp = (a: Point, b: Point, n = 8) => {
    for (let i = 0; i <= n; i++) {
      pts.push({ x: a.x + ((b.x - a.x) * i) / n, y: a.y + ((b.y - a.y) * i) / n });
    }
  };
  lerp(top, br);
  lerp(br, bl);
  lerp(bl, top);
  return pts;
}

describe("recognizeDrawnShape", () => {
  it("recognizes a rough freehand circle and converts it cleanly", () => {
    const pts = sampleCircle(200, 200, 60, 40, 3);
    const res = recognizeDrawnShape(pts);
    expect(res).not.toBeNull();
    expect(res?.shape).toBe("circle");

    const baseStroke: WorkbenchStroke = {
      id: "s1",
      points: pts,
      color: "#2563eb",
      width: 3,
      tool: "pen",
    };
    const converted = convertStrokeToRecognizedShape(baseStroke, res!, 0);
    expect(converted.tool).toBe("ellipse");
    expect(converted.points).toEqual([]);
    expect(converted.roughness).toBe(0);
    expect(Math.abs((converted.endX ?? 0) - (converted.x ?? 0))).toBeGreaterThan(100);
  });

  it("recognizes wide ellipses without forcing them circular", () => {
    const pts: Point[] = [];
    for (let i = 0; i <= 36; i++) {
      const a = (i / 36) * Math.PI * 2;
      pts.push({ x: 300 + Math.cos(a) * 110, y: 200 + Math.sin(a) * 45 });
    }
    const res = recognizeDrawnShape(pts);
    expect(res?.shape).toBe("ellipse");
  });

  it("recognizes rectangles and triangles", () => {
    const rectRes = recognizeDrawnShape(sampleRect(50, 60, 140, 90));
    expect(rectRes?.shape).toBe("rect");

    const triRes = recognizeDrawnShape(sampleTriangle(100, 100, 120, 100));
    expect(triRes?.shape).toBe("triangle");
  });

  it("snaps nearly horizontal lines cleanly", () => {
    const linePts: Point[] = [];
    for (let i = 0; i <= 12; i++) {
      linePts.push({ x: 40 + i * 14, y: 120 + (i % 3 === 0 ? 1 : -1) });
    }
    const res = recognizeDrawnShape(linePts);
    expect(res?.shape).toBe("line");
    expect(res?.y).toBe(linePts[0].y);
    expect(res?.endY).toBe(linePts[0].y);
  });

  it("rejects fast cursive / zig-zag handwriting and short scribbles", () => {
    const handwriting: Point[] = [];
    for (let i = 0; i < 24; i++) {
      handwriting.push({
        x: 50 + i * 9,
        y: 120 + Math.sin(i * 1.9) * 26,
      });
    }
    expect(recognizeDrawnShape(handwriting)).toBeNull();
    expect(
      recognizeDrawnShape([
        { x: 10, y: 10 },
        { x: 14, y: 12 },
        { x: 18, y: 11 },
      ]),
    ).toBeNull();
  });
});
