import { InputRule, Node, mergeAttributes } from "@tiptap/core";
import { ReactNodeViewRenderer } from "@tiptap/react";
import MathNodeView from "../MathNodeView";

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    mathExtension: {
      insertInlineMath: (latex?: string) => ReturnType;
      insertBlockMath: (latex?: string) => ReturnType;
    };
  }
}

export const MathInline = Node.create({
  name: "mathInline",
  group: "inline",
  inline: true,
  atom: true,
  selectable: true,

  addAttributes() {
    return {
      latex: {
        default: "E = mc^2",
        parseHTML: (element) =>
          element.getAttribute("data-latex") || element.textContent || "E = mc^2",
        renderHTML: (attributes) => ({
          "data-latex": String(attributes.latex ?? ""),
        }),
      },
    };
  },

  parseHTML() {
    return [{ tag: "span[data-math-inline]" }];
  },

  renderHTML({ HTMLAttributes }) {
    return [
      "span",
      mergeAttributes(HTMLAttributes, { "data-math-inline": "" }),
      String(HTMLAttributes["data-latex"] ?? ""),
    ];
  },

  addCommands() {
    return {
      insertInlineMath:
        (latex = "E = mc^2") =>
        ({ commands }) =>
          commands.insertContent({
            type: this.name,
            attrs: { latex },
          }),
    };
  },

  addInputRules() {
    return [
      new InputRule({
        find: /(?:^|\s)\$([^$\n]+)\$$/,
        handler: ({ state, range, match }) => {
          const $from = state.selection.$from;
          if ($from.parent.type.spec.code) return null;
          if ($from.marks().some((m) => m.type.spec.code)) return null;

          const latex = match[1]?.trim();
          if (!latex) return null;
          const prefixLen = match[0].startsWith("$") ? 0 : 1;
          const start = range.from + prefixLen;
          const node = this.type.create({ latex });
          state.tr.replaceWith(start, range.to, node);
        },
      }),
    ];
  },

  addNodeView() {
    return ReactNodeViewRenderer(MathNodeView);
  },
});

export const MathBlock = Node.create({
  name: "mathBlock",
  group: "block",
  atom: true,
  selectable: true,
  draggable: true,

  addAttributes() {
    return {
      latex: {
        default: "\\sum_{i=1}^{n} i = \\frac{n(n+1)}{2}",
        parseHTML: (element) =>
          element.getAttribute("data-latex") ||
          element.textContent ||
          "\\sum_{i=1}^{n} i = \\frac{n(n+1)}{2}",
        renderHTML: (attributes) => ({
          "data-latex": String(attributes.latex ?? ""),
        }),
      },
    };
  },

  parseHTML() {
    return [{ tag: "div[data-math-block]" }];
  },

  renderHTML({ HTMLAttributes }) {
    return [
      "div",
      mergeAttributes(HTMLAttributes, { "data-math-block": "" }),
      String(HTMLAttributes["data-latex"] ?? ""),
    ];
  },

  addCommands() {
    return {
      insertBlockMath:
        (latex = "\\sum_{i=1}^{n} i = \\frac{n(n+1)}{2}") =>
        ({ commands }) =>
          commands.insertContent([
            {
              type: this.name,
              attrs: { latex },
            },
            { type: "paragraph" },
          ]),
    };
  },

  addInputRules() {
    return [
      new InputRule({
        find: /^\$\$\s$/,
        handler: ({ state, range }) => {
          const $from = state.selection.$from;
          if ($from.parent.type.spec.code) return null;
          const node = this.type.create({
            latex: "\\sum_{i=1}^{n} i = \\frac{n(n+1)}{2}",
          });
          state.tr.replaceWith(range.from, range.to, node);
        },
      }),
    ];
  },

  addNodeView() {
    return ReactNodeViewRenderer(MathNodeView);
  },
});
