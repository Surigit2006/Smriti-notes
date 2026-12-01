import { Node, mergeAttributes } from "@tiptap/core";
import { ReactNodeViewRenderer } from "@tiptap/react";
import BookmarkCardNodeView from "../BookmarkCardNodeView";

export interface BookmarkCardOptions {
  HTMLAttributes: Record<string, unknown>;
}

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    bookmarkCard: {
      setBookmarkCard: (options: {
        url: string;
        title?: string;
        description?: string;
        siteName?: string;
        favicon?: string;
      }) => ReturnType;
    };
  }
}

export const BookmarkCard = Node.create<BookmarkCardOptions>({
  name: "bookmarkCard",

  group: "block",
  draggable: true,
  selectable: true,
  atom: true,

  addOptions() {
    return {
      HTMLAttributes: {},
    };
  },

  addAttributes() {
    return {
      url: {
        default: "",
        parseHTML: (element) =>
          element.getAttribute("data-url") ||
          element.querySelector("a")?.getAttribute("href") ||
          "",
        renderHTML: (attributes) => {
          if (!attributes.url) return {};
          return { "data-url": attributes.url };
        },
      },
      title: {
        default: "",
        parseHTML: (element) => element.getAttribute("data-title") || "",
        renderHTML: (attributes) => {
          if (!attributes.title) return {};
          return { "data-title": attributes.title };
        },
      },
      description: {
        default: "",
        parseHTML: (element) => element.getAttribute("data-description") || "",
        renderHTML: (attributes) => {
          if (!attributes.description) return {};
          return { "data-description": attributes.description };
        },
      },
      siteName: {
        default: "",
        parseHTML: (element) => element.getAttribute("data-site-name") || "",
        renderHTML: (attributes) => {
          if (!attributes.siteName) return {};
          return { "data-site-name": attributes.siteName };
        },
      },
      favicon: {
        default: "",
        parseHTML: (element) => element.getAttribute("data-favicon") || "",
        renderHTML: (attributes) => {
          if (!attributes.favicon) return {};
          return { "data-favicon": attributes.favicon };
        },
      },
    };
  },

  parseHTML() {
    return [
      {
        tag: "div[data-bookmark-card]",
      },
    ];
  },

  renderHTML({ HTMLAttributes }) {
    return [
      "div",
      mergeAttributes(this.options.HTMLAttributes, HTMLAttributes, {
        "data-bookmark-card": "",
      }),
    ];
  },

  addNodeView() {
    return ReactNodeViewRenderer(BookmarkCardNodeView);
  },

  addCommands() {
    return {
      setBookmarkCard:
        (options) =>
        ({ commands }) => {
          return commands.insertContent({
            type: this.name,
            attrs: options,
          });
        },
    };
  },
});
