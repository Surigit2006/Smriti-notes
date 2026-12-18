import { describe, expect, it } from "vitest";
import { getSchema } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import { EditorState, TextSelection } from "@tiptap/pm/state";

import {
  buildDeleteBlockTransaction,
  buildDuplicateBlockTransaction,
  buildMoveBlockTransaction,
  buildTransformTextTransaction,
  countWordsAndChars,
  getBlockTypeLabel,
  getTopLevelBlockInfo,
} from "@/components/editor/blockActions";

function createTestState(texts: string[]) {
  const schema = getSchema([StarterKit]);
  const { doc, paragraph } = schema.nodes;
  const children = texts.map((text) =>
    text ? paragraph.create(null, schema.text(text)) : paragraph.create(),
  );
  return EditorState.create({
    schema,
    doc: doc.create(null, children),
  });
}

describe("Top-level block handler actions", () => {
  it("resolves top-level block bounds and sibling movement capabilities", () => {
    const state = createTestState(["First", "Second", "Third"]);
    const first = getTopLevelBlockInfo(state.doc, 0);
    expect(first?.index).toBe(0);
    expect(first?.canMoveUp).toBe(false);
    expect(first?.canMoveDown).toBe(true);

    const second = getTopLevelBlockInfo(state.doc, first!.endPos);
    expect(second?.index).toBe(1);
    expect(second?.canMoveUp).toBe(true);
    expect(second?.canMoveDown).toBe(true);

    const third = getTopLevelBlockInfo(state.doc, second!.endPos);
    expect(third?.index).toBe(2);
    expect(third?.canMoveUp).toBe(true);
    expect(third?.canMoveDown).toBe(false);
  });

  it("moves top-level blocks up and down atomically", () => {
    const state = createTestState(["Alpha", "Beta", "Gamma"]);
    const secondInfo = getTopLevelBlockInfo(state.doc, state.doc.child(0).nodeSize)!;

    const moveUp = buildMoveBlockTransaction(state, secondInfo.pos, "up")!;
    const upState = state.apply(moveUp.tr);
    expect(
      [0, 1, 2].map((i) => upState.doc.child(i).textContent),
    ).toEqual(["Beta", "Alpha", "Gamma"]);

    const moveDown = buildMoveBlockTransaction(upState, moveUp.nextPos, "down")!;
    const downState = upState.apply(moveDown.tr);
    expect(
      [0, 1, 2].map((i) => downState.doc.child(i).textContent),
    ).toEqual(["Alpha", "Beta", "Gamma"]);

    expect(buildMoveBlockTransaction(state, 0, "up")).toBeNull();
  });

  it("duplicates a block below itself and preserves non-empty doc on delete", () => {
    const state = createTestState(["One"]);
    const dup = buildDuplicateBlockTransaction(state, 0)!;
    const dupState = state.apply(dup.tr);
    expect(dupState.doc.childCount).toBe(2);
    expect(dupState.doc.child(0).textContent).toBe("One");
    expect(dupState.doc.child(1).textContent).toBe("One");

    const delSecond = buildDeleteBlockTransaction(dupState, dup.copyPos)!;
    const singleState = dupState.apply(delSecond);
    expect(singleState.doc.childCount).toBe(1);
    expect(singleState.doc.child(0).textContent).toBe("One");

    // Deleting the sole remaining block replaces it with an empty paragraph.
    const delLast = buildDeleteBlockTransaction(singleState, 0)!;
    const clearedState = singleState.apply(delLast);
    expect(clearedState.doc.childCount).toBe(1);
    expect(clearedState.doc.child(0).textContent).toBe("");
  });

  it("transforms selected text casing while preserving marks and counts words", () => {
    const schema = getSchema([StarterKit]);
    const boldMark = schema.marks.bold.create();
    const p = schema.nodes.paragraph.create(null, [
      schema.text("hello "),
      schema.text("world", [boldMark]),
    ]);
    const state = EditorState.create({
      schema,
      doc: schema.nodes.doc.create(null, [p]),
      selection: TextSelection.create(
        schema.nodes.doc.create(null, [p]),
        1,
        12,
      ),
    });

    const upperState = state.apply(buildTransformTextTransaction(state, "upper")!);
    expect(upperState.doc.textContent).toBe("HELLO WORLD");
    const boldSpan = upperState.doc.child(0).child(1);
    expect(boldSpan.marks.some((m) => m.type.name === "bold")).toBe(true);

    const titleState = upperState.apply(
      buildTransformTextTransaction(upperState, "title")!,
    );
    expect(titleState.doc.textContent).toBe("Hello World");

    expect(getBlockTypeLabel(titleState.doc.child(0))).toBe("Text");
    expect(countWordsAndChars("Hello World")).toEqual({ words: 2, chars: 11 });
  });
});
