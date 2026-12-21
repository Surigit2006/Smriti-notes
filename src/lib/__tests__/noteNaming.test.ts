import { describe, expect, it } from "vitest";

import {
  deriveTitleFromNoteContent,
  deriveTitleFromSketchbook,
  extractConnectedPageIds,
  hasRichTextContent,
  isEmptyUntitledNote,
  isUntitledPlaceholder,
} from "@/lib/noteNaming";
import {
  createDefaultSketchbookData,
  serializeSketchbookData,
} from "@/lib/sketchbookHelpers";

describe("Smart Note/Sketch Naming & Empty Untitled Guard", () => {
  it("detects untitled placeholder titles and empty vs non-empty rich HTML", () => {
    expect(isUntitledPlaceholder("")).toBe(true);
    expect(isUntitledPlaceholder("Untitled Page")).toBe(true);
    expect(isUntitledPlaceholder("  untitled sketchbook ")).toBe(true);
    expect(isUntitledPlaceholder("Project Plan")).toBe(false);

    expect(hasRichTextContent("")).toBe(false);
    expect(hasRichTextContent("<p></p><p><br></p>")).toBe(false);
    expect(hasRichTextContent("<p>Buy milk</p>")).toBe(true);
    expect(hasRichTextContent('<div data-type="excalidraw"></div>')).toBe(true);
  });

  it("derives concise page titles from editor HTML content", () => {
    expect(deriveTitleFromNoteContent("<p></p><h2>Weekly Standup</h2><p>Notes</p>")).toBe(
      "Weekly Standup",
    );
    expect(
      deriveTitleFromNoteContent('<div data-type="excalidraw"></div>'),
    ).toBe("Drawing");
    expect(deriveTitleFromNoteContent("<p>&nbsp;</p>")).toBe("");
    expect(
      deriveTitleFromNoteContent(
        "<p>One two three four five six seven eight nine</p>",
      ),
    ).toBe("One two three four five");

    // Splits concatenated section preambles and extracts salient keywords instead of raw prefixes
    expect(
      deriveTitleFromNoteContent(
        "<p>AbstractThe paper discusses the distributed caching protocol for low-latency mobile nodes.</p>",
      ),
    ).toBe("Distributed caching protocol low-latency mobile");

    expect(
      deriveTitleFromNoteContent(
        "<p>Project Alpha transitions our core legacy infrastructure to multi-region failover clusters.</p>",
      ),
    ).toBe("Project Alpha legacy infrastructure multi-region");

    expect(
      deriveTitleFromNoteContent(
        "<h2>Abstract</h2><h3>Vector Index Compaction</h3><p>Details here</p>",
      ),
    ).toBe("Vector Index Compaction");
  });

  it("derives sketchbook and workboard names from text strokes, cards, or template+time", () => {
    const emptySketch = serializeSketchbookData(
      createDefaultSketchbookData("notebook", "grid"),
    );
    expect(deriveTitleFromSketchbook(emptySketch, "notebook")).toBe("");

    const textSketchData = createDefaultSketchbookData("notebook", "dotted");
    textSketchData.strokes.push({
      id: "s1",
      tool: "text",
      color: "#111",
      width: 2,
      points: [{ x: 10, y: 10 }],
      text: "System Architecture\nSubline",
    });
    expect(
      deriveTitleFromSketchbook(
        serializeSketchbookData(textSketchData),
        "notebook",
      ),
    ).toBe("System Architecture");

    const drawnOnlyData = createDefaultSketchbookData("notebook", "grid");
    drawnOnlyData.strokes.push({
      id: "s2",
      tool: "pen",
      color: "#111",
      width: 2,
      points: [
        { x: 0, y: 0 },
        { x: 20, y: 20 },
      ],
    });
    expect(
      deriveTitleFromSketchbook(
        serializeSketchbookData(drawnOnlyData),
        "notebook",
        "2026-12-18T08:15:00.000Z",
      ),
    ).toMatch(/^Grid Sketch · /);

    const wbData = createDefaultSketchbookData("workbench", "grid");
    wbData.cards.push({
      id: "c1",
      type: "sticky",
      x: 0,
      y: 0,
      width: 200,
      height: 180,
      title: "Sticky Note",
      content: "Launch Checklist\nStep 1",
    });
    expect(
      deriveTitleFromSketchbook(serializeSketchbookData(wbData), "workbench"),
    ).toBe("Launch Checklist");
  });

  it("only flags untitled notes with zero data for cleanup, never named empty notes", () => {
    expect(
      isEmptyUntitledNote({
        title: "Untitled Page",
        kind: "note",
        content: "<p></p>",
      }),
    ).toBe(true);

    expect(
      isEmptyUntitledNote({
        title: "Scratch Ideas",
        kind: "note",
        content: "",
      }),
    ).toBe(false);

    expect(
      isEmptyUntitledNote({
        title: "",
        kind: "note",
        content: "<p>Hello</p>",
      }),
    ).toBe(false);

    expect(
      extractConnectedPageIds(
        '<p>See <span data-page-link="" data-page-id="p-1">One</span></p><div data-page-block="" data-page-id="p-2">Two</div><span data-page-id="p-1">Dup</span>',
      ),
    ).toEqual(["p-1", "p-2"]);
  });
});
