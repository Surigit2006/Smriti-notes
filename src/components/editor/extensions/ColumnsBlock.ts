import { Node, mergeAttributes } from "@tiptap/core";
import { ReactNodeViewRenderer } from "@tiptap/react";
import ColumnsNodeView from "../ColumnsNodeView";

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    columnsBlock: {
      insertColumns: (cols?: 2 | 3) => ReturnType;
    };
  }
}

export const ColumnItem = Node.create({
  name: "columnItem",
  content: "block+",
  isolating: true,
  defining: true,

  parseHTML() {
    return [{ tag: "div[data-column-item]" }];
  },

  renderHTML({ HTMLAttributes }) {
    return [
      "div",
      mergeAttributes(HTMLAttributes, { "data-column-item": "" }),
      0,
    ];
  },
});

export const ColumnsBlock = Node.create({
  name: "columnsBlock",

  group: "block",
  content: "columnItem{2,3}",
  defining: true,
  draggable: true,
  isolating: true,

  addAttributes() {
    return {
      columns: {
        default: 2,
        parseHTML: (element) => {
          const val = Number(element.getAttribute("data-columns"));
          return val === 3 ? 3 : 2;
        },
        renderHTML: (attributes) => ({
          "data-columns": attributes.columns === 3 ? "3" : "2",
        }),
      },
    };
  },

  parseHTML() {
    return [{ tag: "div[data-columns-block]" }];
  },

  renderHTML({ HTMLAttributes }) {
    return [
      "div",
      mergeAttributes(HTMLAttributes, { "data-columns-block": "" }),
      0,
    ];
  },

  addCommands() {
    return {
      insertColumns:
        (cols = 2) =>
        ({ commands }) => {
          const count = cols === 3 ? 3 : 2;
          return commands.insertContent({
            type: this.name,
            attrs: { columns: count },
            content: Array.from({ length: count }, () => ({
              type: "columnItem",
              content: [{ type: "paragraph" }],
            })),
          });
        },
    };
  },

  addNodeView() {
    return ReactNodeViewRenderer(ColumnsNodeView);
  },
});
