import { Mark, mergeAttributes } from "@tiptap/core";

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    commentAnchor: {
      setCommentAnchor: (threadId: string) => ReturnType;
      unsetCommentAnchor: () => ReturnType;
    };
  }
}

export const CommentAnchorMark = Mark.create({
  name: "commentAnchor",

  inclusive: false,

  addAttributes() {
    return {
      threadId: {
        default: null,
        parseHTML: (el) => el.getAttribute("data-comment-thread-id") || null,
        renderHTML: (attrs) =>
          attrs.threadId
            ? { "data-comment-thread-id": String(attrs.threadId) }
            : {},
      },
    };
  },

  parseHTML() {
    return [{ tag: "span[data-comment-thread-id]" }];
  },

  renderHTML({ HTMLAttributes }) {
    return [
      "span",
      mergeAttributes(HTMLAttributes, {
        class:
          "cursor-pointer rounded-xs bg-amber-400/25 underline decoration-amber-500/80 decoration-wavy underline-offset-4 transition-colors hover:bg-amber-400/35",
      }),
      0,
    ];
  },

  addCommands() {
    return {
      setCommentAnchor:
        (threadId) =>
        ({ commands }) =>
          commands.setMark(this.name, { threadId }),
      unsetCommentAnchor:
        () =>
        ({ commands }) =>
          commands.unsetMark(this.name),
    };
  },
});
