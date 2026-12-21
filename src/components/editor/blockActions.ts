import type { Editor } from "@tiptap/react";
import { DOMParser as PMDOMParser, DOMSerializer, type Node as ProseMirrorNode } from "@tiptap/pm/model";
import { closeHistory } from "@tiptap/pm/history";
import { yUndoPluginKey } from "@tiptap/y-tiptap";
import {
  NodeSelection,
  TextSelection,
  type EditorState,
  type Transaction,
} from "@tiptap/pm/state";
import type { BlockInsertOption } from "./blockInsertOptions";

export interface TopLevelBlockInfo {
  index: number;
  pos: number;
  endPos: number;
  node: ProseMirrorNode;
  canMoveUp: boolean;
  canMoveDown: boolean;
}

export const TURN_INTO_OPTION_IDS = new Set([
  "paragraph",
  "h1",
  "h2",
  "h3",
  "h4",
  "bulletList",
  "orderedList",
  "taskList",
  "toggle",
  "codeBlock",
  "blockquote",
  "callout",
  "mathBlock",
  "columns",
  "columns3",
]);

export const CONVERTIBLE_BLOCK_TYPES = new Set([
  "paragraph",
  "heading",
  "bulletList",
  "orderedList",
  "taskList",
  "toggleBlock",
  "blockquote",
  "calloutBlock",
  "codeBlock",
  "pageBlock",
]);

export const BLOCK_TEXT_COLORS = [
  { name: "Default", value: "" },
  { name: "Gray", value: "#9ca3af" },
  { name: "Brown", value: "#b9743a" },
  { name: "Orange", value: "#f97316" },
  { name: "Yellow", value: "#eab308" },
  { name: "Green", value: "#22c55e" },
  { name: "Blue", value: "#3b82f6" },
  { name: "Purple", value: "#a855f7" },
  { name: "Pink", value: "#ec4899" },
  { name: "Red", value: "#ef4444" },
];

export const BLOCK_BG_COLORS = [
  { name: "Default background", value: "", swatch: "transparent" },
  { name: "Gray background", value: "rgba(148, 163, 184, 0.28)", swatch: "#64748b" },
  { name: "Brown background", value: "rgba(180, 120, 80, 0.34)", swatch: "#b47850" },
  { name: "Orange background", value: "rgba(251, 146, 60, 0.34)", swatch: "#fb923c" },
  { name: "Yellow background", value: "rgba(250, 204, 21, 0.34)", swatch: "#facc15" },
  { name: "Green background", value: "rgba(74, 222, 128, 0.30)", swatch: "#4ade80" },
  { name: "Blue background", value: "rgba(96, 165, 250, 0.34)", swatch: "#60a5fa" },
  { name: "Purple background", value: "rgba(167, 139, 250, 0.34)", swatch: "#a78bfa" },
  { name: "Pink background", value: "rgba(244, 114, 182, 0.34)", swatch: "#f472b6" },
  { name: "Red background", value: "rgba(248, 113, 113, 0.34)", swatch: "#f87171" },
];

/**
 * Resolves a top-level document child at `blockPos` along with sibling bounds.
 */
export function getTopLevelBlockInfo(
  doc: ProseMirrorNode,
  blockPos: number,
): TopLevelBlockInfo | null {
  let offset = 0;
  for (let i = 0; i < doc.childCount; i += 1) {
    const child = doc.child(i);
    if (offset === blockPos) {
      return {
        index: i,
        pos: offset,
        endPos: offset + child.nodeSize,
        node: child,
        canMoveUp: i > 0,
        canMoveDown: i < doc.childCount - 1,
      };
    }
    offset += child.nodeSize;
  }
  return null;
}

/**
 * Resolves the top-level block containing the current editor selection anchor.
 */
export function getSelectedTopLevelBlockPos(state: EditorState): number | null {
  const { $from } = state.selection;
  if ($from.depth >= 1) {
    return $from.before(1);
  }
  if (state.selection instanceof NodeSelection) {
    return state.selection.from;
  }
  return null;
}

export function getBlockTurnIntoId(node: ProseMirrorNode): string | null {
  if (node.type.name === "heading") {
    const level = Number(node.attrs?.level ?? 1);
    return `h${level}`;
  }
  if (node.type.name === "bulletList") return "bulletList";
  if (node.type.name === "orderedList") return "orderedList";
  if (node.type.name === "taskList") return "taskList";
  if (TURN_INTO_OPTION_IDS.has(node.type.name)) {
    return node.type.name;
  }
  return null;
}

export function getBlockTypeLabel(node: ProseMirrorNode): string {
  switch (node.type.name) {
    case "paragraph":
      return "Text";
    case "heading":
      return `Heading ${Number(node.attrs?.level ?? 1)}`;
    case "bulletList":
      return "Bulleted list";
    case "orderedList":
      return "Numbered list";
    case "taskList":
      return "To-do list";
    case "codeBlock":
      return "Code";
    case "blockquote":
      return "Quote";
    case "horizontalRule":
      return "Divider";
    case "table":
      return "Table";
    case "excalidraw":
      return "Drawing";
    case "resizableImage":
      return "Image";
    case "mediaEmbed":
      return "Media";
    case "bookmarkCard":
      return "Bookmark";
    case "calloutBlock":
      return "Callout";
    case "toggleBlock":
      return "Toggle";
    case "columnsBlock":
      return "Columns";
    case "tocBlock":
      return "Table of Contents";
    case "mathBlock":
      return "Equation";
    case "fileAttachment":
      return "File";
    case "pageBlock":
      return "Page";
    default:
      return "Block";
  }
}

export function getBlockInlineSelection(
  doc: ProseMirrorNode,
  pos: number,
  endPos: number,
): { from: number; to: number } | null {
  const clampedStart = Math.min(pos + 1, endPos);
  const clampedEnd = Math.max(clampedStart, endPos - 1);
  const startSel = TextSelection.near(doc.resolve(clampedStart), 1);
  const endSel = TextSelection.near(doc.resolve(clampedEnd), -1);
  if (startSel.from < pos || endSel.to > endPos || startSel.from > endSel.to) {
    return null;
  }
  return { from: startSel.from, to: endSel.to };
}

export function countWordsAndChars(text: string): { words: number; chars: number } {
  const trimmed = text.trim();
  const words = trimmed ? trimmed.split(/\s+/).length : 0;
  return { words, chars: text.length };
}

/**
 * Converts a top-level block at `blockPos` into `option` while cleanly lifting from lists when needed.
 */
export function applyTurnIntoOption(
  editor: Editor,
  blockPos: number,
  option: BlockInsertOption,
): boolean {
  const info = getTopLevelBlockInfo(editor.state.doc, blockPos);
  if (!info) return false;
  const currentOptionId = getBlockTurnIntoId(info.node);
  if (currentOptionId === option.id) return true;

  const range = getBlockInlineSelection(editor.state.doc, info.pos, info.endPos);
  if (!range) return false;

  const currentType = info.node.type.name;
  editor.chain().focus().setTextSelection(range).run();

  const isCurrentlyList =
    currentType === "bulletList" ||
    currentType === "orderedList" ||
    currentType === "taskList";

  if (isCurrentlyList && option.id !== currentType) {
    if (currentType === "bulletList") {
      editor.chain().focus().toggleBulletList().run();
    } else if (currentType === "orderedList") {
      editor.chain().focus().toggleOrderedList().run();
    } else if (currentType === "taskList") {
      editor.chain().focus().toggleTaskList().run();
    }
    if (option.id === "paragraph") {
      return true;
    }
  }

  const blockText = info.node.textContent.trim();
  if (option.id === "mathBlock") {
    editor
      .chain()
      .focus()
      .deleteRange({ from: info.pos, to: info.endPos })
      .insertBlockMath(blockText || "\\sum_{i=1}^{n} i = \\frac{n(n+1)}{2}")
      .run();
    return true;
  }

  if (option.id === "toggle") {
    editor
      .chain()
      .focus()
      .deleteRange({ from: info.pos, to: info.endPos })
      .setToggleBlock({ summary: blockText || "Toggle section", open: true })
      .run();
    return true;
  }

  option.apply(editor);
  return true;
}

/**
 * Dispatches `tr` as a standalone undo/redo step across both ProseMirror History
 * (offline) and Yjs UndoManager (signed-in collaboration), preventing merge with adjacent typing.
 */
export function dispatchIsolatedUndoableTransform(
  editor: Editor,
  tr: Transaction,
): void {
  try {
    yUndoPluginKey.getState(editor.state)?.undoManager?.stopCapturing();
  } catch {
    // Ignore when collaboration plugin is inactive
  }
  closeHistory(tr);
  editor.view.dispatch(tr.scrollIntoView());
  try {
    yUndoPluginKey.getState(editor.state)?.undoManager?.stopCapturing();
  } catch {
    // Ignore when collaboration plugin is inactive
  }
}

/**
 * Clears Yjs UndoManager stack right after initial document hydration so Ctrl+Z never empties a newly loaded note.
 */
export function clearCollabUndoHistory(editor: Editor): void {
  try {
    yUndoPluginKey.getState(editor.state)?.undoManager?.clear();
  } catch {
    // Ignore when collaboration plugin is inactive
  }
}

/**
 * Serializes a single top-level ProseMirror block node into clean HTML.
 */
export function serializeBlockNodeToHtml(
  editor: Editor,
  node: ProseMirrorNode,
): string {
  if (typeof document === "undefined") {
    return node.textContent ? `<p>${node.textContent}</p>` : "";
  }
  const wrapper = document.createElement("div");
  const serializer = DOMSerializer.fromSchema(editor.state.schema);
  wrapper.appendChild(serializer.serializeNode(node));
  return wrapper.innerHTML.trim();
}

/**
 * Unwraps a `pageBlock` at `blockPos` inline into real content blocks from the target page
 * in a single transaction, optionally converting the unwrapped content into `option`.
 */
export function unwrapPageBlockWithOption(
  editor: Editor,
  blockPos: number,
  targetHtml: string,
  fallbackTitle: string,
  option?: BlockInsertOption,
): boolean {
  const info = getTopLevelBlockInfo(editor.state.doc, blockPos);
  if (!info || info.node.type.name !== "pageBlock") return false;
  if (typeof document === "undefined") return false;

  const trimmed = targetHtml.trim();
  const safeFallback = fallbackTitle
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
  const html = trimmed || `<p>${safeFallback || "Subpage"}</p>`;

  const wrapper = document.createElement("div");
  wrapper.innerHTML = html;
  const parsedDoc = PMDOMParser.fromSchema(editor.state.schema).parse(wrapper);

  const tr = editor.state.tr;
  if (parsedDoc.content.childCount > 0) {
    tr.replaceWith(info.pos, info.endPos, parsedDoc.content);
  } else {
    const p = editor.state.schema.nodes.paragraph?.create();
    if (!p) return false;
    tr.replaceWith(info.pos, info.endPos, p);
  }

  selectInsideBlock(tr, info.pos);
  dispatchIsolatedUndoableTransform(editor, tr);
  editor.view.focus();

  if (option && option.id !== "paragraph") {
    applyTurnIntoOption(editor, info.pos, option);
  }
  return true;
}

/**
 * Transforms casing of all text runs inside the current non-empty selection, preserving marks.
 */
export function buildTransformTextTransaction(
  state: EditorState,
  mode: "upper" | "lower" | "title",
): Transaction | null {
  const { from, to, empty } = state.selection;
  if (empty || from >= to) return null;

  const replacements: Array<{
    from: number;
    to: number;
    text: string;
    marks: ProseMirrorNode["marks"];
  }> = [];

  state.doc.nodesBetween(from, to, (node, pos) => {
    if (!node.isText || !node.text) return;
    const start = Math.max(from, pos);
    const end = Math.min(to, pos + node.nodeSize);
    if (start >= end) return;
    const raw = node.text.slice(start - pos, end - pos);
    let next = raw;
    if (mode === "upper") {
      next = raw.toUpperCase();
    } else if (mode === "lower") {
      next = raw.toLowerCase();
    } else {
      next = raw.replace(/\w\S*/g, (word) =>
        word.charAt(0).toUpperCase() + word.slice(1).toLowerCase(),
      );
    }
    if (next !== raw) {
      replacements.push({ from: start, to: end, text: next, marks: node.marks });
    }
  });

  if (replacements.length === 0) return null;

  const tr = state.tr;
  for (let i = replacements.length - 1; i >= 0; i -= 1) {
    const item = replacements[i];
    tr.replaceWith(
      item.from,
      item.to,
      state.schema.text(item.text, item.marks),
    );
  }
  tr.setSelection(TextSelection.create(tr.doc, from, to));
  return tr.scrollIntoView();
}

function selectInsideBlock(tr: Transaction, blockPos: number): void {
  const node = tr.doc.nodeAt(blockPos);
  if (!node) return;
  if (node.isTextblock) {
    tr.setSelection(TextSelection.near(tr.doc.resolve(blockPos + 1)));
    return;
  }
  if (node.isAtom) {
    tr.setSelection(NodeSelection.create(tr.doc, blockPos));
    return;
  }
  tr.setSelection(
    TextSelection.near(
      tr.doc.resolve(Math.min(blockPos + 1, tr.doc.content.size)),
    ),
  );
}

/**
 * Builds a transaction that swaps a top-level block up or down with its neighbor.
 */
export function buildMoveBlockTransaction(
  state: EditorState,
  blockPos: number,
  direction: "up" | "down",
): { tr: Transaction; nextPos: number } | null {
  const info = getTopLevelBlockInfo(state.doc, blockPos);
  if (!info) return null;

  if (direction === "up" && !info.canMoveUp) return null;
  if (direction === "down" && !info.canMoveDown) return null;

  const tr = state.tr;
  const slice = state.doc.slice(info.pos, info.endPos);

  if (direction === "up") {
    const prevNode = state.doc.child(info.index - 1);
    const prevPos = info.pos - prevNode.nodeSize;
    tr.delete(info.pos, info.endPos);
    tr.insert(prevPos, slice.content);
    selectInsideBlock(tr, prevPos);
    return { tr: tr.scrollIntoView(), nextPos: prevPos };
  }

  const nextNode = state.doc.child(info.index + 1);
  const insertPos = info.endPos + nextNode.nodeSize;
  tr.insert(insertPos, slice.content);
  tr.delete(info.pos, info.endPos);
  const movedPos = insertPos - info.node.nodeSize;
  selectInsideBlock(tr, movedPos);
  return { tr: tr.scrollIntoView(), nextPos: movedPos };
}

/**
 * Builds a transaction duplicating a top-level block immediately below itself.
 */
export function buildDuplicateBlockTransaction(
  state: EditorState,
  blockPos: number,
): { tr: Transaction; copyPos: number } | null {
  const info = getTopLevelBlockInfo(state.doc, blockPos);
  if (!info) return null;

  const tr = state.tr;
  const copy = info.node.copy(info.node.content);
  tr.insert(info.endPos, copy);
  selectInsideBlock(tr, info.endPos);
  return { tr: tr.scrollIntoView(), copyPos: info.endPos };
}

/**
 * Builds a transaction deleting a top-level block while ensuring the document never ends empty.
 */
export function buildDeleteBlockTransaction(
  state: EditorState,
  blockPos: number,
): Transaction | null {
  const info = getTopLevelBlockInfo(state.doc, blockPos);
  if (!info) return null;

  const tr = state.tr;
  if (state.doc.childCount === 1) {
    const emptyPara = state.schema.nodes.paragraph?.createAndFill();
    if (!emptyPara) return null;
    tr.replaceWith(info.pos, info.endPos, emptyPara);
    tr.setSelection(TextSelection.near(tr.doc.resolve(1)));
    return tr.scrollIntoView();
  }

  tr.delete(info.pos, info.endPos);
  const clampedPos = Math.min(info.pos + 1, tr.doc.content.size);
  tr.setSelection(TextSelection.near(tr.doc.resolve(Math.max(0, clampedPos))));
  return tr.scrollIntoView();
}
