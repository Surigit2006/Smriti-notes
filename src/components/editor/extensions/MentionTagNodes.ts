import { InputRule, Node, mergeAttributes } from "@tiptap/core";

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    mentionTagNodes: {
      insertMentionPill: (attrs: {
        id: string;
        label: string;
        kind?: "user" | "page";
      }) => ReturnType;
      insertTagPill: (tag: string) => ReturnType;
    };
  }
}

export const MentionNode = Node.create({
  name: "mention",
  group: "inline",
  inline: true,
  atom: true,
  selectable: false,

  addAttributes() {
    return {
      id: {
        default: "",
        parseHTML: (el) => el.getAttribute("data-mention-id") || "",
        renderHTML: (attrs) => ({ "data-mention-id": String(attrs.id ?? "") }),
      },
      label: {
        default: "user",
        parseHTML: (el) =>
          el.getAttribute("data-mention-label") ||
          el.textContent?.replace(/^@/, "") ||
          "user",
        renderHTML: (attrs) => ({
          "data-mention-label": String(attrs.label ?? "user"),
        }),
      },
      kind: {
        default: "user",
        parseHTML: (el) =>
          el.getAttribute("data-mention-kind") === "page" ? "page" : "user",
        renderHTML: (attrs) => ({
          "data-mention-kind": attrs.kind === "page" ? "page" : "user",
        }),
      },
    };
  },

  parseHTML() {
    return [{ tag: "span[data-mention-id]" }];
  },

  renderHTML({ HTMLAttributes }) {
    const label = String(HTMLAttributes["data-mention-label"] ?? "user");
    return [
      "span",
      mergeAttributes(HTMLAttributes, {
        class:
          "mx-0.5 inline-flex items-center rounded-md bg-[var(--accent)]/12 px-1.5 py-0.5 text-[0.92em] font-medium text-[var(--accent)]",
      }),
      `@${label}`,
    ];
  },

  addCommands() {
    return {
      insertMentionPill:
        (attrs) =>
        ({ commands }) =>
          commands.insertContent([
            {
              type: this.name,
              attrs: {
                id: attrs.id,
                label: attrs.label,
                kind: attrs.kind ?? "user",
              },
            },
            { type: "text", text: " " },
          ]),
    };
  },
});

export const TagNode = Node.create({
  name: "tagPill",
  group: "inline",
  inline: true,
  atom: true,
  selectable: false,

  addAttributes() {
    return {
      tag: {
        default: "tag",
        parseHTML: (el) =>
          el.getAttribute("data-tag") ||
          el.textContent?.replace(/^#/, "") ||
          "tag",
        renderHTML: (attrs) => ({ "data-tag": String(attrs.tag ?? "tag") }),
      },
    };
  },

  parseHTML() {
    return [{ tag: "span[data-tag]" }];
  },

  renderHTML({ HTMLAttributes }) {
    const tag = String(HTMLAttributes["data-tag"] ?? "tag");
    return [
      "span",
      mergeAttributes(HTMLAttributes, {
        class:
          "mx-0.5 inline-flex items-center rounded-full border border-[var(--border)] bg-[var(--surface-subtle)] px-2 py-0.5 text-[0.85em] font-medium text-[var(--foreground)]",
      }),
      `#${tag}`,
    ];
  },

  addCommands() {
    return {
      insertTagPill:
        (tag) =>
        ({ commands }) => {
          const clean = tag.trim().replace(/^#+/, "");
          if (!clean) return false;
          return commands.insertContent([
            { type: this.name, attrs: { tag: clean } },
            { type: "text", text: " " },
          ]);
        },
    };
  },

  addInputRules() {
    return [
      new InputRule({
        find: /(?:^|\s)#([a-zA-Z0-9_-]{2,32})\s$/,
        handler: ({ state, range, match }) => {
          const $from = state.selection.$from;
          if ($from.parent.type.spec.code) return null;
          if ($from.marks().some((m) => m.type.spec.code)) return null;

          const tag = match[1];
          if (!tag) return null;
          const prefixLen = match[0].startsWith("#") ? 0 : 1;
          const start = range.from + prefixLen;
          state.tr.replaceWith(start, range.to, [
            this.type.create({ tag }),
            state.schema.text(" "),
          ]);
        },
      }),
    ];
  },
});
