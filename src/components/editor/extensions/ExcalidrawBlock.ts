import { Node, mergeAttributes } from "@tiptap/core";
import { ReactNodeViewRenderer } from "@tiptap/react";
import ExcalidrawNodeView from "../ExcalidrawNodeView";

export interface ExcalidrawBlockOptions {
  HTMLAttributes: Record<string, unknown>;
}

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    excalidrawBlock: {
      setExcalidrawBlock: (options?: {
        elements?: string;
        appState?: string;
        files?: string;
      }) => ReturnType;
    };
  }
}

export const ExcalidrawBlock = Node.create<ExcalidrawBlockOptions>({
  name: "excalidrawBlock",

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
      elements: {
        default: "[]",
        parseHTML: (element) => element.getAttribute("data-elements") || "[]",
        renderHTML: (attributes) => ({
          "data-elements": attributes.elements || "[]",
        }),
      },
      appState: {
        default: "{}",
        parseHTML: (element) => element.getAttribute("data-app-state") || "{}",
        renderHTML: (attributes) => ({
          "data-app-state": attributes.appState || "{}",
        }),
      },
      files: {
        default: "{}",
        parseHTML: (element) => element.getAttribute("data-files") || "{}",
        renderHTML: (attributes) => ({
          "data-files": attributes.files || "{}",
        }),
      },
    };
  },

  parseHTML() {
    return [
      {
        tag: "div[data-excalidraw-block]",
      },
    ];
  },

  renderHTML({ HTMLAttributes }) {
    return [
      "div",
      mergeAttributes(this.options.HTMLAttributes, HTMLAttributes, {
        "data-excalidraw-block": "",
      }),
    ];
  },

  addNodeView() {
    return ReactNodeViewRenderer(ExcalidrawNodeView);
  },

  addCommands() {
    return {
      setExcalidrawBlock:
        (options = {}) =>
        ({ commands }) => {
          return commands.insertContent({
            type: this.name,
            attrs: {
              elements: options.elements ?? "[]",
              appState: options.appState ?? "{}",
              files: options.files ?? "{}",
            },
          });
        },
    };
  },
});
