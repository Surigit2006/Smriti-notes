import { Node, mergeAttributes } from "@tiptap/core";
import { ReactNodeViewRenderer } from "@tiptap/react";
import PageBlockNodeView from "../PageBlockNodeView";

export interface PageBlockOptions {
  HTMLAttributes: Record<string, unknown>;
}

export type PageBlockLinkMode = "owned" | "linked";

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    pageBlock: {
      setPageBlock: (options: {
        pageId: string;
        title?: string;
        linkMode?: PageBlockLinkMode;
      }) => ReturnType;
    };
  }
}

export const PageBlock = Node.create<PageBlockOptions>({
  name: "pageBlock",

  group: "block",
  atom: true,
  draggable: true,
  selectable: true,

  addOptions() {
    return {
      HTMLAttributes: {},
    };
  },

  addAttributes() {
    return {
      pageId: {
        default: "",
        parseHTML: (element) => element.getAttribute("data-page-id") || "",
        renderHTML: (attributes) => {
          if (!attributes.pageId) return {};
          return { "data-page-id": attributes.pageId };
        },
      },
      title: {
        default: "Untitled Page",
        parseHTML: (element) =>
          element.getAttribute("data-page-title") ||
          element.textContent?.trim() ||
          "Untitled Page",
        renderHTML: (attributes) => ({
          "data-page-title": attributes.title || "Untitled Page",
        }),
      },
      linkMode: {
        default: "owned",
        parseHTML: (element) =>
          element.getAttribute("data-link-mode") === "linked"
            ? "linked"
            : "owned",
        renderHTML: (attributes) =>
          attributes.linkMode === "linked" ? { "data-link-mode": "linked" } : {},
      },
    };
  },

  parseHTML() {
    return [
      {
        tag: "div[data-page-block]",
      },
    ];
  },

  renderHTML({ HTMLAttributes }) {
    return [
      "div",
      mergeAttributes(this.options.HTMLAttributes, HTMLAttributes, {
        "data-page-block": "",
      }),
      HTMLAttributes["data-page-title"] || "Untitled Page",
    ];
  },

  addNodeView() {
    return ReactNodeViewRenderer(PageBlockNodeView);
  },

  addCommands() {
    return {
      setPageBlock:
        (options) =>
        ({ commands }) => {
          return commands.insertContent({
            type: this.name,
            attrs: {
              pageId: options.pageId,
              title: options.title?.trim() || "Untitled Page",
            },
          });
        },
    };
  },
});
