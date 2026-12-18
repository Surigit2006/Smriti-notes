"use client";

import { useEffect, useMemo, useState } from "react";
import type { Editor } from "@tiptap/react";

import {
  BLOCK_INSERT_OPTIONS,
  type BlockInsertOption,
} from "./blockInsertOptions";
import {
  CONVERTIBLE_BLOCK_TYPES,
  TURN_INTO_OPTION_IDS,
  applyTurnIntoOption,
  buildDuplicateBlockTransaction,
  buildTransformTextTransaction,
  getBlockTurnIntoId,
  getBlockTypeLabel,
  getSelectedTopLevelBlockPos,
  getTopLevelBlockInfo,
} from "./blockActions";

export interface SharedSelectionMenuProps {
  editor: Editor;
  anchor: { x: number; y: number };
  onClose: () => void;
  onOpenFullContextMenu?: (pos: { x: number; y: number }) => void;
  onOpenPagePicker?: () => void;
}

/**
 * Shared selection lifecycle listeners (Escape, outside pointerdown, external scroll)
 * and editor mark/block/text transforms used across all selection menu UI styles.
 */
export function useSelectionMenuActions({
  editor,
  onClose,
  containerRef,
}: {
  editor: Editor;
  onClose: () => void;
  containerRef: React.RefObject<HTMLDivElement | null>;
}) {
  const [copied, setCopied] = useState(false);
  const [, setRenderTick] = useState(0);

  useEffect(() => {
    const sync = () => setRenderTick((t) => t + 1);
    editor.on("selectionUpdate", sync);
    editor.on("transaction", sync);
    return () => {
      editor.off("selectionUpdate", sync);
      editor.off("transaction", sync);
    };
  }, [editor]);

  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), 1200);
    return () => window.clearTimeout(timer);
  }, [copied]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    const handlePointerDown = (e: PointerEvent) => {
      if (
        e.button === 2 ||
        (e.buttons & 2) !== 0 ||
        (e.ctrlKey && e.button === 0)
      ) {
        return;
      }
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        onClose();
      }
    };
    const handleScroll = (e: Event) => {
      if (containerRef.current?.contains(e.target as Node)) return;
      onClose();
    };

    const rafId = window.requestAnimationFrame(() => {
      window.addEventListener("keydown", handleKeyDown);
      window.addEventListener("pointerdown", handlePointerDown, true);
      window.addEventListener("scroll", handleScroll, true);
    });
    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("pointerdown", handlePointerDown, true);
      window.removeEventListener("scroll", handleScroll, true);
    };
  }, [containerRef, onClose]);

  const turnIntoOptions = useMemo(
    () => BLOCK_INSERT_OPTIONS.filter((opt) => TURN_INTO_OPTION_IDS.has(opt.id)),
    [],
  );

  const { from, to, empty } = editor.state.selection;
  const selectedText = empty ? "" : editor.state.doc.textBetween(from, to, "\n");
  const topBlockPos = getSelectedTopLevelBlockPos(editor.state);
  const blockInfo =
    topBlockPos !== null
      ? getTopLevelBlockInfo(editor.state.doc, topBlockPos)
      : null;

  const blockLabel = blockInfo ? getBlockTypeLabel(blockInfo.node) : "Text";
  const currentOptionId = blockInfo ? getBlockTurnIntoId(blockInfo.node) : null;
  const currentOption =
    turnIntoOptions.find((opt) => opt.id === currentOptionId) ??
    turnIntoOptions[0];
  const canConvert = blockInfo
    ? CONVERTIBLE_BLOCK_TYPES.has(blockInfo.node.type.name)
    : true;

  const activeTextColor =
    (editor.getAttributes("textStyle").color as string | undefined) ?? "";
  const activeHighlight =
    (editor.getAttributes("highlight").color as string | undefined) ?? "";
  const activeHref =
    (editor.getAttributes("link").href as string | undefined) ?? "";

  const handleCopy = async () => {
    if (!selectedText) return;
    try {
      await navigator.clipboard?.writeText(selectedText);
      setCopied(true);
    } catch {
      // Ignore clipboard permission errors
    }
  };

  const handleCut = async () => {
    if (!selectedText) return;
    try {
      await navigator.clipboard?.writeText(selectedText);
    } catch {
      // Ignore clipboard errors
    }
    editor.chain().focus().deleteSelection().run();
    onClose();
  };

  const handleDuplicateBlock = () => {
    if (topBlockPos === null) return;
    const result = buildDuplicateBlockTransaction(editor.state, topBlockPos);
    if (!result) return;
    editor.view.dispatch(result.tr.scrollIntoView());
    editor.view.focus();
    onClose();
  };

  const handleCaseTransform = (mode: "upper" | "lower" | "title") => {
    const tr = buildTransformTextTransaction(editor.state, mode);
    if (!tr) return;
    editor.view.dispatch(tr);
    editor.view.focus();
  };

  const handleTurnInto = (option: BlockInsertOption) => {
    if (topBlockPos !== null) {
      applyTurnIntoOption(editor, topBlockPos, option);
    } else {
      option.apply(editor);
    }
    onClose();
  };

  const applyLink = (rawUrl: string, range?: { from: number; to: number }) => {
    const targetRange = range ?? { from, to };
    const trimmed = rawUrl.trim();
    const chain = editor.chain().focus().setTextSelection(targetRange);
    if (!trimmed) {
      chain.unsetLink().run();
    } else {
      const normalized = /^https?:\/\//i.test(trimmed)
        ? trimmed
        : `https://${trimmed}`;
      chain.setLink({ href: normalized }).run();
    }
  };

  const unsetLink = (range?: { from: number; to: number }) => {
    const targetRange = range ?? { from, to };
    editor.chain().focus().setTextSelection(targetRange).unsetLink().run();
  };

  const applyTextColor = (value: string) => {
    const chain = editor.chain().focus();
    if (!value) chain.unsetColor().run();
    else chain.setColor(value).run();
  };

  const applyBgColor = (value: string) => {
    const chain = editor.chain().focus();
    if (!value) chain.unsetHighlight().run();
    else chain.setHighlight({ color: value }).run();
  };

  return {
    from,
    to,
    selectedText,
    topBlockPos,
    blockLabel,
    currentOptionId,
    currentOption,
    canConvert,
    turnIntoOptions,
    activeTextColor,
    activeHighlight,
    activeHref,
    copied,
    handleCopy,
    handleCut,
    handleDuplicateBlock,
    handleCaseTransform,
    handleTurnInto,
    applyLink,
    unsetLink,
    applyTextColor,
    applyBgColor,
  };
}
