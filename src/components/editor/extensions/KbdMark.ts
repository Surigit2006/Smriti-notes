import { Mark, mergeAttributes } from "@tiptap/core";

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    kbdMark: {
      toggleKbd: () => ReturnType;
    };
  }
}

export const KbdMark = Mark.create({
  name: "kbd",

  excludes: "code",

  parseHTML() {
    return [{ tag: "kbd" }];
  },

  renderHTML({ HTMLAttributes }) {
    return [
      "kbd",
      mergeAttributes(HTMLAttributes, {
        class:
          "mx-0.5 inline-flex items-center rounded border border-[var(--border)] bg-[var(--surface-subtle)] px-1.5 py-0.5 font-mono text-[0.78em] font-medium text-[var(--foreground)] shadow-[inset_0_-1px_0_var(--border)]",
      }),
      0,
    ];
  },

  addCommands() {
    return {
      toggleKbd:
        () =>
        ({ commands }) =>
          commands.toggleMark(this.name),
    };
  },

  addKeyboardShortcuts() {
    return {
      "Mod-Alt-k": () => this.editor.commands.toggleKbd(),
    };
  },
});
