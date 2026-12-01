import { Node, mergeAttributes } from "@tiptap/core";
import { ReactNodeViewRenderer } from "@tiptap/react";
import ImageNodeView from "../ImageNodeView";
import type { ImageLayout } from "../ResizableImageWrapper";

export interface ResizableImageOptions {
  inline: boolean;
  allowBase64: boolean;
  HTMLAttributes: Record<string, unknown>;
}

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    resizableImage: {
      setResizableImage: (options: {
        src?: string;
        assetId?: string | null;
        alt?: string;
        caption?: string;
        width?: number | null;
        layout?: ImageLayout;
      }) => ReturnType;
    };
  }
}

export const ResizableImage = Node.create<ResizableImageOptions>({
  name: "resizableImage",

  group: "block",
  draggable: true,
  selectable: true,
  atom: true,

  addOptions() {
    return {
      inline: false,
      allowBase64: false,
      HTMLAttributes: {},
    };
  },

  addAttributes() {
    return {
      assetId: {
        default: null,
        parseHTML: (element) =>
          element.getAttribute("data-asset-id") ||
          element.querySelector("[data-asset-id]")?.getAttribute("data-asset-id") ||
          element.querySelector("img")?.getAttribute("data-asset-id") ||
          null,
        renderHTML: (attributes) => {
          if (!attributes.assetId) return {};
          return { "data-asset-id": attributes.assetId };
        },
      },
      src: {
        default: "",
        parseHTML: (element) => {
          const rawSrc =
            element.getAttribute("src") ||
            element.querySelector("img")?.getAttribute("src") ||
            "";
          const dataSrc =
            element.getAttribute("data-src") ||
            element.querySelector("img")?.getAttribute("data-src") ||
            element.getAttribute("data-original") ||
            element.querySelector("img")?.getAttribute("data-original") ||
            "";
          // If rawSrc is empty or a tiny placeholder data URI and dataSrc exists, use dataSrc
          if (
            (!rawSrc ||
              rawSrc.startsWith("data:image/gif") ||
              rawSrc.startsWith("data:image/svg") ||
              rawSrc.length < 100) &&
            dataSrc
          ) {
            return dataSrc;
          }
          return rawSrc || dataSrc;
        },
        renderHTML: (attributes) => {
          if (!attributes.src) return {};
          return { src: attributes.src };
        },
      },
      alt: {
        default: "",
        parseHTML: (element) =>
          element.getAttribute("alt") ||
          element.querySelector("img")?.getAttribute("alt") ||
          "",
        renderHTML: (attributes) => {
          if (!attributes.alt) return {};
          return { alt: attributes.alt };
        },
      },
      caption: {
        default: "",
        parseHTML: (element) =>
          element.getAttribute("data-caption") ||
          element.querySelector("[data-caption]")?.getAttribute("data-caption") ||
          "",
        renderHTML: (attributes) => {
          if (!attributes.caption) return {};
          return { "data-caption": attributes.caption };
        },
      },
      width: {
        default: null,
        parseHTML: (element) => {
          const widthAttr =
            element.getAttribute("data-width") ||
            element.getAttribute("width") ||
            element.querySelector("img")?.getAttribute("width");
          return widthAttr ? parseInt(widthAttr, 10) : null;
        },
        renderHTML: (attributes) => {
          if (!attributes.width) return {};
          return { "data-width": attributes.width };
        },
      },
      layout: {
        default: "center",
        parseHTML: (element) =>
          (element.getAttribute("data-layout") as ImageLayout) ||
          (element.querySelector("[data-layout]")?.getAttribute("data-layout") as ImageLayout) ||
          "center",
        renderHTML: (attributes) => {
          if (!attributes.layout) return {};
          return { "data-layout": attributes.layout };
        },
      },
    };
  },

  parseHTML() {
    return [
      {
        tag: "div[data-resizable-image]",
      },
      {
        tag: "figure[data-resizable-image]",
      },
      {
        tag: "img[src]",
      },
    ];
  },

  renderHTML({ HTMLAttributes }) {
    return [
      "div",
      mergeAttributes(this.options.HTMLAttributes, HTMLAttributes, {
        "data-resizable-image": "",
      }),
      [
        "img",
        {
          src: HTMLAttributes.src || "",
          alt: HTMLAttributes.alt || "",
          ...(HTMLAttributes.assetId ? { "data-asset-id": HTMLAttributes.assetId } : {}),
        },
      ],
    ];
  },

  addNodeView() {
    return ReactNodeViewRenderer(ImageNodeView);
  },

  addCommands() {
    return {
      setResizableImage:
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
