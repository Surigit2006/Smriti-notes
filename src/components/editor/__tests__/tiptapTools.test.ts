import { describe, expect, it } from "vitest";
import { getSchema } from "@tiptap/core";
import { EditorState } from "@tiptap/pm/state";
import { editorExtensions } from "@/components/editor/EditorExtensions";
import { BLOCK_INSERT_OPTIONS } from "@/components/editor/blockInsertOptions";
import { getBlockTypeLabel } from "@/components/editor/blockActions";

describe("Additional Tiptap tools & schema integration", () => {
  it("registers Callout, Toggle, Columns, TOC, Kbd, CharacterCount, and media extensions", () => {
    const schema = getSchema(editorExtensions);
    const nodeNames = Object.keys(schema.nodes);

    expect(nodeNames).toContain("calloutBlock");
    expect(nodeNames).toContain("toggleBlock");
    expect(nodeNames).toContain("columnsBlock");
    expect(nodeNames).toContain("columnItem");
    expect(nodeNames).toContain("tocBlock");
    expect(nodeNames).toContain("resizableImage");
    expect(nodeNames).toContain("mediaEmbed");
    expect(nodeNames).toContain("bookmarkCard");
    expect(nodeNames).toContain("excalidrawBlock");
    expect(Object.keys(schema.marks)).toContain("kbd");
  });

  it("constructs valid Callout, Toggle, Columns, TOC, and Kbd document nodes", () => {
    const schema = getSchema(editorExtensions);
    const kbdMark = schema.marks.kbd.create();
    const paraWithKbd = schema.nodes.paragraph.create(null, [
      schema.text("Press "),
      schema.text("Ctrl+K", [kbdMark]),
    ]);

    const callout = schema.nodes.calloutBlock.create(
      { tone: "tip", emoji: "💡" },
      [schema.nodes.paragraph.create(null, schema.text("Helpful hint"))],
    );
    const toggle = schema.nodes.toggleBlock.create(
      { summary: "Details", open: true },
      [schema.nodes.paragraph.create(null, schema.text("Inside toggle"))],
    );
    const columns = schema.nodes.columnsBlock.create(
      { columns: 2 },
      [
        schema.nodes.columnItem.create(null, [
          schema.nodes.paragraph.create(null, schema.text("Left col")),
        ]),
        schema.nodes.columnItem.create(null, [
          schema.nodes.paragraph.create(null, schema.text("Right col")),
        ]),
      ],
    );
    const toc = schema.nodes.tocBlock.create();

    const state = EditorState.create({
      schema,
      doc: schema.nodes.doc.create(null, [
        paraWithKbd,
        callout,
        toggle,
        columns,
        toc,
      ]),
    });

    expect(state.doc.childCount).toBe(5);
    expect(getBlockTypeLabel(state.doc.child(1))).toBe("Callout");
    expect(getBlockTypeLabel(state.doc.child(2))).toBe("Toggle");
    expect(getBlockTypeLabel(state.doc.child(3))).toBe("Columns");
    expect(getBlockTypeLabel(state.doc.child(4))).toBe("Table of Contents");
    expect(state.doc.child(1).attrs.tone).toBe("tip");
    expect(state.doc.child(2).attrs.summary).toBe("Details");
    expect(state.doc.child(3).childCount).toBe(2);
    expect(
      state.doc.child(0).child(1).marks.some((m) => m.type.name === "kbd"),
    ).toBe(true);
  });

  it("exposes media and new Tiptap block options in BLOCK_INSERT_OPTIONS", () => {
    const ids = new Set(BLOCK_INSERT_OPTIONS.map((o) => o.id));
    expect(ids.has("image")).toBe(true);
    expect(ids.has("video")).toBe(true);
    expect(ids.has("bookmark")).toBe(true);
    expect(ids.has("excalidraw")).toBe(true);
    expect(ids.has("callout")).toBe(true);
    expect(ids.has("toggle")).toBe(true);
    expect(ids.has("columns")).toBe(true);
    expect(ids.has("toc")).toBe(true);
    expect(ids.has("date")).toBe(true);
  });
});
