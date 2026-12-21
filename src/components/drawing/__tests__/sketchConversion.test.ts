import { describe, expect, it } from "vitest";

import type { WorkbenchStroke } from "@/database/dexie";
import {
  buildMergedExcalidrawScene,
  convertExcalidrawElementsToStrokes,
  convertStrokesToExcalidrawElements,
} from "../sketchConversion";

describe("sketchConversion (Draw <-> Excalidraw Design)", () => {
  it("converts ink strokes, shapes, arrows, and text to Excalidraw elements and back without loss", () => {
    const strokes: WorkbenchStroke[] = [
      {
        id: "stroke-ink-1",
        tool: "pen",
        points: [
          { x: 100, y: 120 },
          { x: 140, y: 150 },
          { x: 180, y: 160 },
        ],
        color: "#2563eb",
        width: 4,
        opacity: 1,
      },
      {
        id: "stroke-rect-1",
        tool: "rect",
        points: [],
        color: "#dc2626",
        width: 2,
        x: 20,
        y: 30,
        endX: 120,
        endY: 90,
        fillColor: "#fecaca",
        fillStyle: "solid",
      },
      {
        id: "stroke-arrow-1",
        tool: "arrow",
        points: [],
        color: "#16a34a",
        width: 3,
        x: 10,
        y: 10,
        endX: 90,
        endY: 50,
      },
      {
        id: "stroke-text-1",
        tool: "text",
        points: [],
        color: "#111827",
        width: 2,
        x: 50,
        y: 200,
        text: "Architecture Flow",
        fontSize: 20,
        fontFamily: "mono",
      },
    ];

    const excalidrawEls = convertStrokesToExcalidrawElements(strokes);
    expect(excalidrawEls).toHaveLength(4);
    expect(excalidrawEls[0].type).toBe("freedraw");
    expect(excalidrawEls[0].x).toBe(100);
    expect(excalidrawEls[0].y).toBe(120);
    expect(excalidrawEls[1].type).toBe("rectangle");
    expect(excalidrawEls[1].width).toBe(100);
    expect(excalidrawEls[2].type).toBe("arrow");
    expect(excalidrawEls[3].type).toBe("text");
    expect(excalidrawEls[3].fontFamily).toBe(3);

    const roundTrip = convertExcalidrawElementsToStrokes(excalidrawEls);
    expect(roundTrip).toHaveLength(4);
    expect(roundTrip[0].points[0]).toEqual({ x: 100, y: 120 });
    expect(roundTrip[0].points[2]).toEqual({ x: 180, y: 160 });
    expect(roundTrip[1].tool).toBe("rect");
    expect(roundTrip[2].tool).toBe("arrow");
    expect(roundTrip[3].text).toBe("Architecture Flow");
    expect(roundTrip[3].fontFamily).toBe("mono");
  });

  it("merges new Draw strokes into an existing Excalidraw scene while deduplicating existing IDs", () => {
    const strokes: WorkbenchStroke[] = [
      {
        id: "s1",
        tool: "pen",
        points: [
          { x: 10, y: 10 },
          { x: 30, y: 30 },
        ],
        color: "#000000",
        width: 2,
      },
      {
        id: "s2",
        tool: "ellipse",
        points: [],
        color: "#2563eb",
        width: 2,
        x: 50,
        y: 50,
        endX: 100,
        endY: 110,
      },
    ];

    const merged = buildMergedExcalidrawScene(strokes, {
      elements: [{ id: "s1", type: "freedraw", x: 10, y: 10 }],
      appState: { gridSize: 20 },
      files: {},
    });

    expect(merged.elements).toHaveLength(2);
    expect((merged.appState as { gridSize?: number }).gridSize).toBe(20);
  });
});
