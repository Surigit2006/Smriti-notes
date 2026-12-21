import type { Editor } from "@tiptap/react";
import {
  AtSign,
  Bookmark,
  CalendarDays,
  CheckSquare,
  ChevronRightSquare,
  Code2,
  Columns2,
  Columns3,
  Film,
  Hash,
  Heading1,
  Heading2,
  Heading3,
  Heading4,
  Image as ImageIcon,
  List,
  ListOrdered,
  ListTree,
  MessageSquareQuote,
  Minus,
  Paperclip,
  PenTool,
  Pilcrow,
  Quote,
  Sigma,
  Smile,
  Table2,
  type LucideIcon,
} from "lucide-react";
import { dispatchEditorMediaAction } from "./mediaAndTableActions";

export interface BlockInsertOption {
  id: string;
  label: string;
  keywords: string;
  icon: LucideIcon;
  apply: (editor: Editor, range?: { from: number; to: number }) => void;
}

export const BLOCK_INSERT_OPTIONS: BlockInsertOption[] = [
  {
    id: "paragraph",
    label: "Text",
    keywords: "text paragraph plain p",
    icon: Pilcrow,
    apply: (ed, range) => {
      const chain = ed.chain().focus();
      if (range) chain.deleteRange(range);
      chain.setParagraph().run();
    },
  },
  {
    id: "h1",
    label: "Heading 1",
    keywords: "h1 heading 1 title",
    icon: Heading1,
    apply: (ed, range) => {
      const chain = ed.chain().focus();
      if (range) chain.deleteRange(range);
      chain.setHeading({ level: 1 }).run();
    },
  },
  {
    id: "h2",
    label: "Heading 2",
    keywords: "h2 heading 2 subtitle",
    icon: Heading2,
    apply: (ed, range) => {
      const chain = ed.chain().focus();
      if (range) chain.deleteRange(range);
      chain.setHeading({ level: 2 }).run();
    },
  },
  {
    id: "h3",
    label: "Heading 3",
    keywords: "h3 heading 3 section",
    icon: Heading3,
    apply: (ed, range) => {
      const chain = ed.chain().focus();
      if (range) chain.deleteRange(range);
      chain.setHeading({ level: 3 }).run();
    },
  },
  {
    id: "h4",
    label: "Heading 4",
    keywords: "h4 heading 4 subsection",
    icon: Heading4,
    apply: (ed, range) => {
      const chain = ed.chain().focus();
      if (range) chain.deleteRange(range);
      chain.setHeading({ level: 4 }).run();
    },
  },
  {
    id: "bulletList",
    label: "Bullet list",
    keywords: "ul bullet list unordered",
    icon: List,
    apply: (ed, range) => {
      const chain = ed.chain().focus();
      if (range) chain.deleteRange(range);
      if (!ed.isActive("bulletList")) {
        chain.toggleBulletList().run();
      } else {
        chain.run();
      }
    },
  },
  {
    id: "orderedList",
    label: "Numbered list",
    keywords: "ol numbered ordered list",
    icon: ListOrdered,
    apply: (ed, range) => {
      const chain = ed.chain().focus();
      if (range) chain.deleteRange(range);
      if (!ed.isActive("orderedList")) {
        chain.toggleOrderedList().run();
      } else {
        chain.run();
      }
    },
  },
  {
    id: "taskList",
    label: "Checklist",
    keywords: "todo task checklist checkbox",
    icon: CheckSquare,
    apply: (ed, range) => {
      const chain = ed.chain().focus();
      if (range) chain.deleteRange(range);
      if (!ed.isActive("taskList")) {
        chain.toggleTaskList().run();
      } else {
        chain.run();
      }
    },
  },
  {
    id: "codeBlock",
    label: "Code block",
    keywords: "code pre snippet",
    icon: Code2,
    apply: (ed, range) => {
      const chain = ed.chain().focus();
      if (range) chain.deleteRange(range);
      chain.setCodeBlock().run();
    },
  },
  {
    id: "blockquote",
    label: "Quote",
    keywords: "quote blockquote callout",
    icon: Quote,
    apply: (ed, range) => {
      const chain = ed.chain().focus();
      if (range) chain.deleteRange(range);
      chain.setBlockquote().run();
    },
  },
  {
    id: "divider",
    label: "Divider",
    keywords: "hr divider line separator",
    icon: Minus,
    apply: (ed, range) => {
      const chain = ed.chain().focus();
      if (range) chain.deleteRange(range);
      chain.setHorizontalRule().run();
    },
  },
  {
    id: "table",
    label: "Table",
    keywords: "table grid rows columns",
    icon: Table2,
    apply: (ed, range) => {
      const chain = ed.chain().focus();
      if (range) chain.deleteRange(range);
      chain.insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run();
    },
  },
  {
    id: "excalidraw",
    label: "Drawing (Excalidraw)",
    keywords: "draw drawing sketch excalidraw diagram",
    icon: PenTool,
    apply: (ed, range) => {
      const chain = ed.chain().focus();
      if (range) chain.deleteRange(range);
      chain.setExcalidrawBlock().run();
    },
  },
  {
    id: "callout",
    label: "Callout",
    keywords: "callout info tip warning alert box note",
    icon: MessageSquareQuote,
    apply: (ed, range) => {
      const chain = ed.chain().focus();
      if (range) chain.deleteRange(range);
      chain.setCallout({ tone: "info", emoji: "💡" }).run();
    },
  },
  {
    id: "toggle",
    label: "Toggle list",
    keywords: "toggle collapse accordion details dropdown section",
    icon: ChevronRightSquare,
    apply: (ed, range) => {
      const chain = ed.chain().focus();
      if (range) chain.deleteRange(range);
      chain.setToggleBlock({ summary: "Toggle section", open: true }).run();
    },
  },
  {
    id: "columns",
    label: "2 Columns",
    keywords: "columns layout side by side two grid split",
    icon: Columns2,
    apply: (ed, range) => {
      const chain = ed.chain().focus();
      if (range) chain.deleteRange(range);
      chain.insertColumns(2).run();
    },
  },
  {
    id: "columns3",
    label: "3 Columns",
    keywords: "columns 3 layout three grid split",
    icon: Columns3,
    apply: (ed, range) => {
      const chain = ed.chain().focus();
      if (range) chain.deleteRange(range);
      chain.insertColumns(3).run();
    },
  },
  {
    id: "toc",
    label: "Table of contents",
    keywords: "toc contents outline headings summary index",
    icon: ListTree,
    apply: (ed, range) => {
      const chain = ed.chain().focus();
      if (range) chain.deleteRange(range);
      chain.insertTocBlock().run();
    },
  },
  {
    id: "image",
    label: "Image",
    keywords: "image picture photo upload png jpg",
    icon: ImageIcon,
    apply: (ed, range) => {
      const chain = ed.chain().focus();
      if (range) chain.deleteRange(range);
      chain.run();
      dispatchEditorMediaAction("insert-image");
    },
  },
  {
    id: "video",
    label: "Video / Audio",
    keywords: "video youtube vimeo audio media embed mp4",
    icon: Film,
    apply: (ed, range) => {
      const chain = ed.chain().focus();
      if (range) chain.deleteRange(range);
      chain.run();
      dispatchEditorMediaAction("insert-video");
    },
  },
  {
    id: "bookmark",
    label: "Bookmark card",
    keywords: "bookmark url website link card preview",
    icon: Bookmark,
    apply: (ed, range) => {
      const chain = ed.chain().focus();
      if (range) chain.deleteRange(range);
      chain.run();
      dispatchEditorMediaAction("insert-bookmark");
    },
  },
  {
    id: "file",
    label: "File attachment",
    keywords: "file attachment pdf zip document upload",
    icon: Paperclip,
    apply: (ed, range) => {
      const chain = ed.chain().focus();
      if (range) chain.deleteRange(range);
      chain.run();
      dispatchEditorMediaAction("insert-file");
    },
  },
  {
    id: "mathBlock",
    label: "Equation (LaTeX)",
    keywords: "math latex equation formula katex",
    icon: Sigma,
    apply: (ed, range) => {
      const chain = ed.chain().focus();
      if (range) chain.deleteRange(range);
      chain.insertBlockMath("\\sum_{i=1}^{n} i = \\frac{n(n+1)}{2}").run();
    },
  },
  {
    id: "emoji",
    label: "Emoji",
    keywords: "emoji icon smiley sticker",
    icon: Smile,
    apply: (ed, range) => {
      const chain = ed.chain().focus();
      if (range) chain.deleteRange(range);
      chain.run();
      dispatchEditorMediaAction("insert-emoji");
    },
  },
  {
    id: "mention",
    label: "Mention (@)",
    keywords: "mention user collaborator page @",
    icon: AtSign,
    apply: (ed, range) => {
      const chain = ed.chain().focus();
      if (range) chain.deleteRange(range);
      chain.insertContent("@").run();
    },
  },
  {
    id: "tag",
    label: "Tag pill (#)",
    keywords: "tag label topic #",
    icon: Hash,
    apply: (ed, range) => {
      const chain = ed.chain().focus();
      if (range) chain.deleteRange(range);
      chain.insertTagPill("topic").run();
    },
  },
  {
    id: "date",
    label: "Today's date",
    keywords: "date today time stamp calendar",
    icon: CalendarDays,
    apply: (ed, range) => {
      const formatted = new Date().toLocaleDateString(undefined, {
        year: "numeric",
        month: "short",
        day: "numeric",
      });
      const chain = ed.chain().focus();
      if (range) chain.deleteRange(range);
      chain.insertContent(`${formatted} `).run();
    },
  },
];
