import { Extension, type CommandProps } from "@tiptap/core";

const INDENTABLE_TYPES = ["paragraph", "heading", "blockquote"];
const MAX_INDENT = 6;

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    tabIndent: {
      indentBlock: () => ReturnType;
      outdentBlock: () => ReturnType;
    };
  }
}

export const TabIndent = Extension.create({
  name: "tabIndent",

  addGlobalAttributes() {
    return [
      {
        types: INDENTABLE_TYPES,
        attributes: {
          indent: {
            default: 0,
            parseHTML: (el) => {
              const raw = Number(el.getAttribute("data-indent") || "0");
              return Number.isFinite(raw)
                ? Math.max(0, Math.min(MAX_INDENT, raw))
                : 0;
            },
            renderHTML: (attrs) => {
              const level = Number(attrs.indent || 0);
              if (!level || level <= 0) return {};
              const clamped = Math.min(MAX_INDENT, level);
              return {
                "data-indent": String(clamped),
                style: `margin-left: ${clamped * 1.5}rem`,
              };
            },
          },
        },
      },
    ];
  },

  addCommands() {
    const adjustIndent = (delta: 1 | -1) => {
      return ({ state, tr, dispatch }: CommandProps) => {
        const { from, to } = state.selection;
        let changed = false;

        state.doc.nodesBetween(from, to, (node, pos) => {
          if (!INDENTABLE_TYPES.includes(node.type.name)) return;
          const current = Number(node.attrs.indent || 0);
          const next = Math.max(0, Math.min(MAX_INDENT, current + delta));
          if (next !== current) {
            tr.setNodeMarkup(pos, undefined, { ...node.attrs, indent: next });
            changed = true;
          }
        });

        if (changed && dispatch) dispatch(tr);
        return changed;
      };
    };

    return {
      indentBlock: () => adjustIndent(1),
      outdentBlock: () => adjustIndent(-1),
    };
  },

  addKeyboardShortcuts() {
    return {
      Tab: () => {
        if (
          this.editor.isActive("bulletList") ||
          this.editor.isActive("orderedList") ||
          this.editor.isActive("taskList") ||
          this.editor.isActive("table") ||
          this.editor.isActive("codeBlock")
        ) {
          return false;
        }
        return this.editor.commands.indentBlock();
      },
      "Shift-Tab": () => {
        if (
          this.editor.isActive("bulletList") ||
          this.editor.isActive("orderedList") ||
          this.editor.isActive("taskList") ||
          this.editor.isActive("table") ||
          this.editor.isActive("codeBlock")
        ) {
          return false;
        }
        return this.editor.commands.outdentBlock();
      },
    };
  },
});
