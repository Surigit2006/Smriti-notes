import { Node, mergeAttributes } from "@tiptap/core";
import { ReactNodeViewRenderer } from "@tiptap/react";
import PageLinkNodeView from "../PageLinkNodeView";

export interface PageLinkOptions {
  HTMLAttributes: Record<string, unknown>;
}

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    pageLink: {
      setPageLink: (options: { pageId: string; title?: string }) => ReturnType;
    };
  }
}

export const PageLink = Node.create<PageLinkOptions>({
  name: "pageLink",

  group: "inline",
  inline: true,
  atom: true,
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
    };
  },

  parseHTML() {
    return [
      {
        tag: "span[data-page-link]",
      },
    ];
  },

  renderHTML({ HTMLAttributes }) {
    return [
      "span",
      mergeAttributes(this.options.HTMLAttributes, HTMLAttributes, {
        "data-page-link": "",
      }),
      HTMLAttributes["data-page-title"] || "Untitled Page",
    ];
  },

  addNodeView() {
    return ReactNodeViewRenderer(PageLinkNodeView);
  },

  addCommands() {
    return {
      setPageLink:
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
