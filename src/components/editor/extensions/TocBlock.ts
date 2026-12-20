import { Node, mergeAttributes } from "@tiptap/core";
import { ReactNodeViewRenderer } from "@tiptap/react";
import TocNodeView from "../TocNodeView";

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    tocBlock: {
      insertTocBlock: () => ReturnType;
    };
  }
}

export const TocBlock = Node.create({
  name: "tocBlock",

  group: "block",
  atom: true,
  selectable: true,
  draggable: true,

  parseHTML() {
    return [{ tag: "div[data-toc-block]" }];
  },

  renderHTML({ HTMLAttributes }) {
    return [
      "div",
      mergeAttributes(HTMLAttributes, { "data-toc-block": "" }),
    ];
  },

  addCommands() {
    return {
      insertTocBlock:
        () =>
        ({ commands }) =>
          commands.insertContent({
            type: this.name,
          }),
    };
  },

  addNodeView() {
    return ReactNodeViewRenderer(TocNodeView);
  },
});
