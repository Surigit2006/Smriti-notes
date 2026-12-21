"use client";

import { useEffect, useMemo, useState } from "react";
import type { Editor } from "@tiptap/react";
import { TextSelection } from "@tiptap/pm/state";

import { useSession } from "@/lib/auth-client";
import {
  BLOCK_INSERT_OPTIONS,
  type BlockInsertOption,
} from "./blockInsertOptions";
import {
  CONVERTIBLE_BLOCK_TYPES,
  TURN_INTO_OPTION_IDS,
  applyTurnIntoOption,
  buildDeleteBlockTransaction,
  buildDuplicateBlockTransaction,
  buildMoveBlockTransaction,
  countWordsAndChars,
  getBlockInlineSelection,
  getBlockTurnIntoId,
  getBlockTypeLabel,
  getTopLevelBlockInfo,
} from "./blockActions";

export interface SharedBlockMenuProps {
  editor: Editor;
  blockPos: number;
  anchor: { top: number; left: number };
  menuRef: React.RefObject<HTMLDivElement | null>;
  noteId?: string;
  noteUpdatedAt?: string;
  onClose: () => void;
}

export function useBlockHandlerActions({
  editor,
  blockPos,
  noteId,
  noteUpdatedAt,
  onClose,
}: Omit<SharedBlockMenuProps, "anchor" | "menuRef">) {
  const { data: session } = useSession();
  const [feedback, setFeedback] = useState<"text" | "link" | null>(null);

  useEffect(() => {
    if (!feedback) return;
    const timer = window.setTimeout(() => setFeedback(null), 1300);
    return () => window.clearTimeout(timer);
  }, [feedback]);

  const turnIntoOptions = useMemo(
    () => BLOCK_INSERT_OPTIONS.filter((opt) => TURN_INTO_OPTION_IDS.has(opt.id)),
    [],
  );

  const blockInfo = getTopLevelBlockInfo(editor.state.doc, blockPos);
  const blockLabel = blockInfo ? getBlockTypeLabel(blockInfo.node) : "Block";
  const canConvert = blockInfo
    ? CONVERTIBLE_BLOCK_TYPES.has(blockInfo.node.type.name)
    : false;
  const canColor = blockInfo
    ? blockInfo.node.type.name !== "horizontalRule"
    : false;
  const currentOptionId = blockInfo ? getBlockTurnIntoId(blockInfo.node) : null;
  const blockText = blockInfo ? blockInfo.node.textContent : "";
  const hasText = blockText.trim().length > 0;
  const { words, chars } = countWordsAndChars(blockText);
  const authorName = session?.user?.name?.trim() || "Local workspace";
  const authorInitial = authorName.charAt(0).toUpperCase() || "S";

  const formattedTime = useMemo(() => {
    if (!noteUpdatedAt) return "Saved locally";
    const ts = Date.parse(noteUpdatedAt);
    if (Number.isNaN(ts)) return "Saved locally";
    return new Date(ts).toLocaleString(undefined, {
      month: "short",
      day: "numeric",
      year: "numeric",
      hour: "numeric",
      minute: "2-digit",
    });
  }, [noteUpdatedAt]);

  const handleMove = (direction: "up" | "down") => {
    const result = buildMoveBlockTransaction(editor.state, blockPos, direction);
    if (!result) return;
    editor.view.dispatch(result.tr.scrollIntoView());
    editor.view.focus();
    onClose();
  };

  const handleDuplicate = () => {
    const result = buildDuplicateBlockTransaction(editor.state, blockPos);
    if (!result) return;
    editor.view.dispatch(result.tr.scrollIntoView());
    editor.view.focus();
    onClose();
  };

  const handleDelete = () => {
    const tr = buildDeleteBlockTransaction(editor.state, blockPos);
    if (!tr) return;
    editor.view.dispatch(tr.scrollIntoView());
    editor.view.focus();
    onClose();
  };

  const handleInsertAbove = () => {
    if (!blockInfo) return;
    const paragraphType = editor.state.schema.nodes.paragraph;
    if (!paragraphType) return;
    const tr = editor.state.tr.insert(blockInfo.pos, paragraphType.create());
    const selPos = Math.min(blockInfo.pos + 1, tr.doc.content.size);
    tr.setSelection(TextSelection.near(tr.doc.resolve(selPos)));
    editor.view.dispatch(tr.scrollIntoView());
    editor.view.focus();
    onClose();
  };

  const handleCopyText = async (closeAfter = true) => {
    if (!hasText) return;
    try {
      await navigator.clipboard?.writeText(blockText);
      setFeedback("text");
      if (closeAfter) {
        window.setTimeout(() => onClose(), 180);
      }
    } catch {
      if (closeAfter) onClose();
    }
  };

  const handleCopyLink = async (closeAfter = true) => {
    if (!blockInfo) return;
    const url = new URL(window.location.href);
    const headingId =
      typeof blockInfo.node.attrs?.id === "string"
        ? blockInfo.node.attrs.id
        : null;
    url.hash = headingId
      ? `block=${headingId}`
      : `note=${noteId ?? "local"}&block=${blockInfo.index}`;
    try {
      await navigator.clipboard?.writeText(url.toString());
      setFeedback("link");
      if (closeAfter) {
        window.setTimeout(() => onClose(), 180);
      }
    } catch {
      if (closeAfter) onClose();
    }
  };

  const handleClearFormatting = () => {
    if (!blockInfo) return;
    const range = getBlockInlineSelection(
      editor.state.doc,
      blockInfo.pos,
      blockInfo.endPos,
    );
    if (!range) return;
    editor.chain().focus().setTextSelection(range).unsetAllMarks().run();
    onClose();
  };

  const handleTurnInto = (option: BlockInsertOption) => {
    applyTurnIntoOption(editor, blockPos, option);
    onClose();
  };

  const handleApplyTextColor = (value: string) => {
    if (!blockInfo) return;
    const range = getBlockInlineSelection(
      editor.state.doc,
      blockInfo.pos,
      blockInfo.endPos,
    );
    if (!range) return;
    const chain = editor.chain().focus().setTextSelection(range);
    if (!value) chain.unsetColor().run();
    else chain.setColor(value).run();
    onClose();
  };

  const handleApplyBgColor = (value: string) => {
    if (!blockInfo) return;
    const range = getBlockInlineSelection(
      editor.state.doc,
      blockInfo.pos,
      blockInfo.endPos,
    );
    if (!range) return;
    const chain = editor.chain().focus().setTextSelection(range);
    if (!value) chain.unsetHighlight().run();
    else chain.setHighlight({ color: value }).run();
    onClose();
  };

  return {
    blockInfo,
    blockLabel,
    canConvert,
    canColor,
    currentOptionId,
    hasText,
    words,
    chars,
    turnIntoOptions,
    authorName,
    authorInitial,
    formattedTime,
    feedback,
    handleMove,
    handleDuplicate,
    handleDelete,
    handleInsertAbove,
    handleCopyText,
    handleCopyLink,
    handleClearFormatting,
    handleTurnInto,
    handleApplyTextColor,
    handleApplyBgColor,
  };
}
