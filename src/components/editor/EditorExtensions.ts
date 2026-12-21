import * as Y from "yjs";
import StarterKit from "@tiptap/starter-kit";
import Collaboration from "@tiptap/extension-collaboration";
import CollaborationCaret from "@tiptap/extension-collaboration-caret";
import Highlight from "@tiptap/extension-highlight";
import TextAlign from "@tiptap/extension-text-align";
import { TextStyleKit } from "@tiptap/extension-text-style";
import Superscript from "@tiptap/extension-superscript";
import Subscript from "@tiptap/extension-subscript";
import TaskList from "@tiptap/extension-task-list";
import TaskItem from "@tiptap/extension-task-item";
import CodeBlockLowlight from "@tiptap/extension-code-block-lowlight";
import { common, createLowlight } from "lowlight";
import { ReactNodeViewRenderer } from "@tiptap/react";
import {
  Table,
  TableRow,
  TableHeader,
  TableCell,
} from "@tiptap/extension-table";
import { TableMap } from "@tiptap/pm/tables";

import CodeBlockView from "./Codeblockview";
import Link from "@tiptap/extension-link";
import Youtube from "@tiptap/extension-youtube";
import {
  TableOfContents,
  getHierarchicalIndexes,
} from "@tiptap/extension-table-of-contents";
import {
  CharacterCount,
  Focus,
  Placeholder,
} from "@tiptap/extensions";
import { ResizableImage } from "./extensions/ResizableImage";
import { MediaEmbed } from "./extensions/MediaEmbed";
import { BookmarkCard } from "./extensions/BookmarkCard";
import { ExcalidrawBlock } from "./extensions/ExcalidrawBlock";
import { PageLink } from "./extensions/PageLink";
import { PageBlock } from "./extensions/PageBlock";
import { CalloutBlock } from "./extensions/CalloutBlock";
import { ToggleBlock } from "./extensions/ToggleBlock";
import { ColumnItem, ColumnsBlock } from "./extensions/ColumnsBlock";
import { TocBlock } from "./extensions/TocBlock";
import { KbdMark } from "./extensions/KbdMark";
import { TypographyRules } from "./extensions/TypographyRules";
import { MathInline, MathBlock } from "./extensions/MathExtension";
import { MentionNode, TagNode } from "./extensions/MentionTagNodes";
import { CommentAnchorMark } from "./extensions/CommentAnchorMark";
import { FileAttachmentBlock } from "./extensions/FileAttachmentBlock";
import { InvisibleCharacters } from "./extensions/InvisibleCharacters";
import { BlockUniqueId } from "./extensions/BlockUniqueId";
import { TabIndent } from "./extensions/TabIndent";

// Patch prosemirror-tables known upstream bug (Tiptap Issue #7949 / PR #344)
// where TableMap throws "RangeError: No cell with offset ... found" when reading irregular tables or selections
/* eslint-disable @typescript-eslint/no-explicit-any */
function patchTableMap() {
  if (typeof TableMap === "undefined" || !TableMap.prototype) return;

  const proto = TableMap.prototype as any;
  if (proto.__patchedRangeError) return;
  proto.__patchedRangeError = true;

  const originalFindCell = proto.findCell;
  proto.findCell = function (pos: number) {
    try {
      return originalFindCell.call(this, pos);
    } catch (err) {
      if (err instanceof RangeError && err.message.includes("No cell with offset")) {
        console.warn(`[TableMap] Gracefully recovered from: ${err.message}`);
        for (let i = 0; i < this.map.length; i++) {
          if (this.map[i] != null && this.map[i] !== 0) {
            try {
              return originalFindCell.call(this, this.map[i]);
            } catch {}
          }
        }
        return { left: 0, top: 0, right: 1, bottom: 1 };
      }
      throw err;
    }
  };

  const originalColCount = proto.colCount;
  proto.colCount = function (pos: number) {
    try {
      return originalColCount.call(this, pos);
    } catch (err) {
      if (err instanceof RangeError && err.message.includes("No cell with offset")) {
        console.warn(`[TableMap] Gracefully recovered from: ${err.message}`);
        return 0;
      }
      throw err;
    }
  };

  const originalGet = (TableMap as any).get;
  if (typeof originalGet === "function") {
    (TableMap as any).get = function (table: any) {
      try {
        return originalGet.call(this, table);
      } catch (err) {
        if (err instanceof RangeError && err.message.includes("No cell with offset")) {
          console.warn(`[TableMap.get] Gracefully recovered from: ${err.message}`);
          return new TableMap(1, 1, [0], null);
        }
        throw err;
      }
    };
  }
}

patchTableMap();
/* eslint-enable @typescript-eslint/no-explicit-any */

const lowlight = createLowlight(common);

// Code block with lowlight syntax highlighting + Copy/Language NodeView
const CopyableCodeBlock = CodeBlockLowlight.extend({
  addNodeView() {
    return ReactNodeViewRenderer(CodeBlockView);
  },
}).configure({
  lowlight,
});

const SAFE_CSS_COLOR_RE =
  /^(#[0-9a-fA-F]{3,8}|(?:rgb|rgba|hsl|hsla|oklch|color-mix)\([^;{}<>\\]+\)|var\(--[a-zA-Z0-9_-]+\)|[a-zA-Z]{3,24})$/;

function sanitizeCssColor(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > 120) return null;
  return SAFE_CSS_COLOR_RE.test(trimmed) ? trimmed : null;
}

// Adds a saved background color to table cells
const cellBackground = {
  backgroundColor: {
    default: null as string | null,
    parseHTML: (element: HTMLElement) =>
      sanitizeCssColor(
        element.getAttribute("data-bg") || element.style.backgroundColor,
      ),
    renderHTML: (attributes: Record<string, unknown>) => {
      const safeColor = sanitizeCssColor(attributes.backgroundColor);
      return safeColor
        ? {
            "data-bg": safeColor,
            style: `background-color: ${safeColor}`,
          }
        : {};
    },
  },
};

const ColoredTableCell = TableCell.extend({
  addAttributes() {
    return { ...this.parent?.(), ...cellBackground };
  },
});

const ColoredTableHeader = TableHeader.extend({
  addAttributes() {
    return { ...this.parent?.(), ...cellBackground };
  },
});

export interface TiptapCollabConfig {
  ydoc: Y.Doc;
  provider: { awareness: unknown; doc: Y.Doc };
  user: { name: string; color: string };
}

export function createEditorExtensions(collab?: TiptapCollabConfig | null) {
  return [
    StarterKit.configure({
      ...(collab ? { undoRedo: false } : {}),
      heading: {
        levels: [1, 2, 3, 4, 5, 6],
      },

    bulletList: {
      keepMarks: false,
      keepAttributes: false,
    },

    orderedList: {
      keepMarks: false,
      keepAttributes: false,
    },

    listItem: {},

    // Themed drop cursor for moving nodes around
    dropcursor: {
      color: "var(--accent)",
      width: 2,
    },

    // Replaced by CopyableCodeBlock below
    codeBlock: false,

    // Replaced by configured Link extension below
    link: false,
  }),

  CopyableCodeBlock,

  TextStyleKit.configure({
    color: {
      types: ["textStyle"],
    },

    fontFamily: {
      types: ["textStyle"],
    },

    fontSize: {
      types: ["textStyle"],
    },
  }),

  Superscript,
  Subscript,

  Highlight.configure({
    multicolor: true,
  }),

  TextAlign.configure({
    types: ["heading", "paragraph"],
    defaultAlignment: "left",
  }),

  TaskList,

  TaskItem.configure({
    nested: true,
  }),

  Table.configure({
    resizable: true,
  }),
  TableRow,
  ColoredTableHeader,
  ColoredTableCell,

  Link.configure({
    openOnClick: false,
    autolink: true,
    defaultProtocol: "https",
    HTMLAttributes: {
      class:
        "text-[var(--accent)] underline underline-offset-2 hover:opacity-80 transition-opacity cursor-pointer",
      rel: "noopener noreferrer",
      target: "_blank",
    },
  }),

  Youtube.configure({
    nocookie: true,
    controls: true,
    allowFullscreen: true,
    modestBranding: true,
  }),

  TableOfContents.configure({
    getIndex: getHierarchicalIndexes,
    scrollParent: () =>
      (typeof document !== "undefined"
        ? (document.querySelector("[data-editor-scroll]") as HTMLElement | null)
        : null) ?? (typeof window !== "undefined" ? window : ({} as Window)),
  }),

  CharacterCount,
  Focus.configure({
    className: "smriti-block-focus",
    mode: "shallowest",
  }),
  Placeholder.configure({
    showOnlyWhenEditable: true,
    showOnlyCurrent: true,
    includeChildren: false,
    placeholder: ({ node, editor }) => {
      if (node.type.name === "heading") {
        return `Heading ${Number(node.attrs.level ?? 1)}`;
      }
      if (editor.isActive("calloutBlock")) {
        return "Callout note...";
      }
      if (editor.isActive("toggleBlock")) {
        return "Toggle content...";
      }
      if (editor.isActive("columnsBlock")) {
        return "Column block...";
      }
      return "Type '/' for commands, or start writing...";
    },
  }),

  MediaEmbed,
  BookmarkCard,
  ResizableImage,
  ExcalidrawBlock,
  PageLink,
  PageBlock,
  CalloutBlock,
  ToggleBlock,
  ColumnItem,
  ColumnsBlock,
  TocBlock,
  KbdMark,
  TypographyRules,
  MathInline,
  MathBlock,
  MentionNode,
  TagNode,
  CommentAnchorMark,
  FileAttachmentBlock,
  InvisibleCharacters,
  BlockUniqueId,
  TabIndent,
  ...(collab
    ? [
        Collaboration.configure({
          document: collab.ydoc,
          field: "prosemirror",
        }),
        CollaborationCaret.configure({
          provider: collab.provider,
          user: collab.user,
          render: (user) => {
            const cursor = document.createElement("span");
            cursor.classList.add("collaboration-carets__caret");
            cursor.style.borderColor = String(user.color || "#2563eb");

            const label = document.createElement("span");
            label.classList.add("collaboration-carets__label");
            label.style.backgroundColor = String(user.color || "#2563eb");
            label.textContent = String(user.name || "Collaborator");

            cursor.appendChild(label);
            return cursor;
          },
        }),
      ]
    : []),
  ];
}

export const editorExtensions = createEditorExtensions(null);
