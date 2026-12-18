import type { Editor } from "@tiptap/react";
import {
  CheckSquare,
  Code2,
  Heading1,
  Heading2,
  Heading3,
  List,
  ListOrdered,
  Minus,
  PenTool,
  Pilcrow,
  Quote,
  Table2,
  type LucideIcon,
} from "lucide-react";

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
];
