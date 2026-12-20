import { Node, mergeAttributes } from "@tiptap/core";
import { ReactNodeViewRenderer } from "@tiptap/react";
import CalloutNodeView from "../CalloutNodeView";

export type CalloutTone = "info" | "tip" | "warning" | "danger" | "note";

export interface CalloutOptions {
  HTMLAttributes: Record<string, unknown>;
}

const VALID_TONES = new Set<CalloutTone>([
  "info",
  "tip",
  "warning",
  "danger",
  "note",
]);

export const CALLOUT_DEFAULT_EMOJI: Record<CalloutTone, string> = {
  info: "ℹ️",
  tip: "💡",
  warning: "⚠️",
  danger: "🚨",
  note: "📌",
};

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    calloutBlock: {
      setCallout: (attrs?: { tone?: CalloutTone; emoji?: string }) => ReturnType;
      toggleCallout: (attrs?: { tone?: CalloutTone; emoji?: string }) => ReturnType;
    };
  }
}

export const CalloutBlock = Node.create<CalloutOptions>({
  name: "calloutBlock",

  group: "block",
  content: "block+",
  defining: true,
  draggable: true,

  addOptions() {
    return {
      HTMLAttributes: {},
    };
  },

  addAttributes() {
    return {
      tone: {
        default: "info" as CalloutTone,
        parseHTML: (element) => {
          const raw = element.getAttribute("data-tone") as CalloutTone | null;
          return raw && VALID_TONES.has(raw) ? raw : "info";
        },
        renderHTML: (attributes) => ({
          "data-tone": attributes.tone || "info",
        }),
      },
      emoji: {
        default: "💡",
        parseHTML: (element) =>
          element.getAttribute("data-emoji") ||
          CALLOUT_DEFAULT_EMOJI[
            (element.getAttribute("data-tone") as CalloutTone) || "info"
          ] ||
          "💡",
        renderHTML: (attributes) => ({
          "data-emoji": attributes.emoji || "💡",
        }),
      },
    };
  },

  parseHTML() {
    return [
      {
        tag: "div[data-callout-block]",
      },
    ];
  },

  renderHTML({ HTMLAttributes }) {
    return [
      "div",
      mergeAttributes(this.options.HTMLAttributes, HTMLAttributes, {
        "data-callout-block": "",
      }),
      0,
    ];
  },

  addCommands() {
    return {
      setCallout:
        (attrs) =>
        ({ commands }) => {
          const tone = attrs?.tone ?? "info";
          const emoji = attrs?.emoji ?? CALLOUT_DEFAULT_EMOJI[tone] ?? "💡";
          return commands.wrapIn(this.name, { tone, emoji });
        },
      toggleCallout:
        (attrs) =>
        ({ commands }) => {
          const tone = attrs?.tone ?? "info";
          const emoji = attrs?.emoji ?? CALLOUT_DEFAULT_EMOJI[tone] ?? "💡";
          return commands.toggleWrap(this.name, { tone, emoji });
        },
    };
  },

  addNodeView() {
    return ReactNodeViewRenderer(CalloutNodeView);
  },
});
