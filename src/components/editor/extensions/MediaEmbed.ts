import { Node, mergeAttributes } from "@tiptap/core";
import { ReactNodeViewRenderer } from "@tiptap/react";
import MediaEmbedNodeView, {
  type MediaEmbedAlign,
} from "../MediaEmbedNodeView";

export interface MediaEmbedOptions {
  HTMLAttributes: Record<string, unknown>;
}

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    mediaEmbed: {
      setMediaEmbed: (options: {
        url?: string;
        embedUrl?: string;
        assetId?: string | null;
        provider?: "youtube" | "vimeo" | "video" | "audio" | string;
        align?: MediaEmbedAlign;
        caption?: string;
      }) => ReturnType;
    };
  }
}

export const MediaEmbed = Node.create<MediaEmbedOptions>({
  name: "mediaEmbed",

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
      assetId: {
        default: null,
        parseHTML: (element) =>
          element.getAttribute("data-asset-id") ||
          element.querySelector("[data-asset-id]")?.getAttribute("data-asset-id") ||
          null,
        renderHTML: (attributes) => {
          if (!attributes.assetId) return {};
          return { "data-asset-id": attributes.assetId };
        },
      },
      url: {
        default: "",
        parseHTML: (element) =>
          element.getAttribute("data-url") ||
          element.querySelector("iframe, video, audio")?.getAttribute("src") ||
          "",
        renderHTML: (attributes) => {
          const raw = typeof attributes.url === "string" ? attributes.url : "";
          if (!raw || (attributes.assetId && raw.startsWith("blob:"))) {
            return {};
          }
          return { "data-url": raw };
        },
      },
      embedUrl: {
        default: "",
        parseHTML: (element) =>
          element.getAttribute("data-embed-url") ||
          element.querySelector("iframe, video, audio")?.getAttribute("src") ||
          "",
        renderHTML: (attributes) => {
          const raw =
            typeof attributes.embedUrl === "string" ? attributes.embedUrl : "";
          if (!raw || (attributes.assetId && raw.startsWith("blob:"))) {
            return {};
          }
          return { "data-embed-url": raw };
        },
      },
      provider: {
        default: "youtube",
        parseHTML: (element) =>
          element.getAttribute("data-provider") || "youtube",
        renderHTML: (attributes) => {
          if (!attributes.provider) return {};
          return { "data-provider": attributes.provider };
        },
      },
      align: {
        default: "center",
        parseHTML: (element) =>
          (element.getAttribute("data-align") as MediaEmbedAlign) || "center",
        renderHTML: (attributes) => {
          if (!attributes.align) return {};
          return { "data-align": attributes.align };
        },
      },
      caption: {
        default: "",
        parseHTML: (element) => element.getAttribute("data-caption") || "",
        renderHTML: (attributes) => {
          if (!attributes.caption) return {};
          return { "data-caption": attributes.caption };
        },
      },
    };
  },

  parseHTML() {
    return [
      {
        tag: "div[data-media-embed]",
      },
    ];
  },

  renderHTML({ HTMLAttributes }) {
    return [
      "div",
      mergeAttributes(this.options.HTMLAttributes, HTMLAttributes, {
        "data-media-embed": "",
      }),
    ];
  },

  addNodeView() {
    return ReactNodeViewRenderer(MediaEmbedNodeView);
  },

  addCommands() {
    return {
      setMediaEmbed:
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
