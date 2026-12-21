import { Extension } from "@tiptap/core";
import { Plugin, PluginKey } from "@tiptap/pm/state";

const BLOCK_TYPES_WITH_ID = [
  "paragraph",
  "heading",
  "bulletList",
  "orderedList",
  "taskList",
  "blockquote",
  "codeBlock",
  "table",
  "calloutBlock",
  "toggleBlock",
  "columnsBlock",
];

const UNIQUE_ID_KEY = new PluginKey("smriti-block-unique-id");

function makeBlockId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID().slice(0, 8);
  }
  return Math.random().toString(36).slice(2, 10);
}

export const BlockUniqueId = Extension.create({
  name: "blockUniqueId",

  addGlobalAttributes() {
    return [
      {
        types: BLOCK_TYPES_WITH_ID,
        attributes: {
          blockId: {
            default: null,
            parseHTML: (el) => el.getAttribute("data-block-id") || null,
            renderHTML: (attrs) =>
              attrs.blockId
                ? { "data-block-id": String(attrs.blockId) }
                : {},
          },
        },
      },
    ];
  },

  addProseMirrorPlugins() {
    const allowed = new Set(BLOCK_TYPES_WITH_ID);

    return [
      new Plugin({
        key: UNIQUE_ID_KEY,
        appendTransaction(transactions, _oldState, newState) {
          if (!transactions.some((tr) => tr.docChanged)) return null;
          if (transactions.some((tr) => tr.getMeta("y-sync$"))) return null;

          const seen = new Set<string>();
          let modified = false;
          const tr = newState.tr;

          newState.doc.forEach((child, offset) => {
            if (!allowed.has(child.type.name)) return;
            const currentId = child.attrs.blockId as string | null | undefined;
            if (!currentId || seen.has(currentId)) {
              const nextId = makeBlockId();
              seen.add(nextId);
              tr.setNodeMarkup(offset, undefined, {
                ...child.attrs,
                blockId: nextId,
              });
              modified = true;
            } else {
              seen.add(currentId);
            }
          });

          return modified ? tr : null;
        },
      }),
    ];
  },
});
