import { Node, mergeAttributes } from "@tiptap/core";
import { ReactNodeViewRenderer } from "@tiptap/react";
import ToggleNodeView from "../ToggleNodeView";

export interface ToggleOptions {
  HTMLAttributes: Record<string, unknown>;
}

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    toggleBlock: {
      setToggleBlock: (attrs?: { summary?: string; open?: boolean }) => ReturnType;
    };
  }
}

export const ToggleBlock = Node.create<ToggleOptions>({
  name: "toggleBlock",

  group: "block",
  content: "block+",
  defining: true,
  draggable: true,

  addOptions() {
    return {
      HTMLAttributes: {},
    };
  },

  addAttributes() {
    return {
      summary: {
        default: "Toggle section",
        parseHTML: (element) =>
          element.getAttribute("data-summary") || "Toggle section",
        renderHTML: (attributes) => ({
          "data-summary":
            typeof attributes.summary === "string"
              ? attributes.summary
              : "Toggle section",
        }),
      },
      open: {
        default: true,
        parseHTML: (element) =>
          element.getAttribute("data-open") !== "false",
        renderHTML: (attributes) => ({
          "data-open": attributes.open === false ? "false" : "true",
        }),
      },
    };
  },

  parseHTML() {
    return [
      {
        tag: "div[data-toggle-block]",
      },
    ];
  },

  renderHTML({ HTMLAttributes }) {
    return [
      "div",
      mergeAttributes(this.options.HTMLAttributes, HTMLAttributes, {
        "data-toggle-block": "",
      }),
      0,
    ];
  },

  addCommands() {
    return {
      setToggleBlock:
        (attrs) =>
        ({ commands }) =>
          commands.insertContent({
            type: this.name,
            attrs: {
              summary: attrs?.summary ?? "Toggle section",
              open: attrs?.open ?? true,
            },
            content: [{ type: "paragraph" }],
          }),
    };
  },

  addNodeView() {
    return ReactNodeViewRenderer(ToggleNodeView);
  },
});
